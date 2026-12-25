import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { JuryRule } from "@bad-witness/game";

export type TwitchOptions = {
  clientId: string;
  clientSecret: string;
  /** Where people reach this server, such as https://badwitness.subcult.tv. */
  publicUrl: string;
  /** Changed only by tests. */
  idUrl?: string;
  apiUrl?: string;
};

const who = z.enum(["twitch", "followers", "subscribers"]);
/** What someone is logging in for. It travels to Twitch and back inside a signed `state`. */
const purpose = z.discriminatedUnion("for", [
  z.object({ for: z.literal("host"), room: z.string(), playerId: z.string(), who }),
  z.object({ for: z.literal("viewer"), jury: z.string() }),
]);
export type Purpose = z.infer<typeof purpose>;
const signedState = z.object({ purpose, nonce: z.string(), expires: z.number() });

const tokenReply = z.object({ access_token: z.string() });
const usersReply = z.object({
  data: z.array(z.object({ id: z.string(), login: z.string(), display_name: z.string(), broadcaster_type: z.string() })).length(1),
});
const listReply = z.object({ data: z.array(z.unknown()) });

const LOGIN_MS = 10 * 60_000;
const REPLY_MS = 8_000;
const SCOPES = { twitch: "", followers: "user:read:follows", subscribers: "user:read:subscriptions" } as const;

/**
 * Logs people in with Twitch and keeps nothing about them. The access token is
 * used for one check and then revoked. A viewer leaves with a pass, which is
 * computed from their account and the jury's code: the same account always gets
 * the same pass, so it has one vote on any number of devices.
 */
export class Twitch {
  #options: TwitchOptions;
  #key: Buffer;
  #idUrl: string;
  #apiUrl: string;
  #now: () => number;

  constructor(options: TwitchOptions, now: () => number = Date.now) {
    this.#options = options;
    this.#key = createHmac("sha256", options.clientSecret).update("bad-witness").digest();
    this.#idUrl = options.idUrl ?? "https://id.twitch.tv/oauth2";
    this.#apiUrl = options.apiUrl ?? "https://api.twitch.tv/helix";
    this.#now = now;
  }

  /** Whether cookies can be limited to HTTPS. */
  get secure(): boolean {
    return this.#options.publicUrl.startsWith("https:");
  }

  /** The nonce belongs in a cookie, so a login can finish only in the browser that began it. */
  begin(forWhat: Purpose, scopeFor: JuryRule["who"]): { url: string; nonce: string } {
    const nonce = randomBytes(16).toString("base64url");
    const body = Buffer.from(JSON.stringify({ purpose: forWhat, nonce, expires: this.#now() + LOGIN_MS })).toString("base64url");
    const url = `${this.#idUrl}/authorize?${new URLSearchParams({
      response_type: "code",
      client_id: this.#options.clientId,
      redirect_uri: this.#redirectUri,
      scope: SCOPES[scopeFor],
      state: `${body}.${this.#sign("state", body)}`,
    })}`;
    return { url, nonce };
  }

  /** What the login was for, or null if it was forged, is too old or began in another browser. */
  readState(state: string, nonce: string): Purpose | null {
    const [body = "", signature = ""] = state.split(".");
    if (!same(signature, this.#sign("state", body))) return null;
    const read = signedState.parse(JSON.parse(Buffer.from(body, "base64url").toString()));
    return same(read.nonce, nonce) && this.#now() < read.expires ? read.purpose : null;
  }

  /** Exchanges the code from Twitch, runs `check` as that person, then gives the access back. */
  async as<T>(code: string, check: (visitor: Visitor) => Promise<T>): Promise<T> {
    const { clientId, clientSecret } = this.#options;
    const reply = await this.#post("token", {
      client_id: clientId, client_secret: clientSecret, code, grant_type: "authorization_code", redirect_uri: this.#redirectUri,
    });
    if (!reply.ok) throw new Error(`Twitch refused the login code: ${reply.status}`);
    const { access_token: token } = tokenReply.parse(await reply.json());
    try {
      const get = (path: string) =>
        fetch(`${this.#apiUrl}/${path}`, {
          headers: { Authorization: `Bearer ${token}`, "Client-Id": clientId },
          signal: AbortSignal.timeout(REPLY_MS),
        });
      const users = await get("users");
      if (!users.ok) throw new Error(`Twitch did not say who this is: ${users.status}`);
      return await check(new Visitor(usersReply.parse(await users.json()).data[0]!, get));
    } finally {
      await this.#post("revoke", { client_id: clientId, token }).catch((error: unknown) => {
        console.error("could not give a Twitch token back:", error);
      });
    }
  }

  passFor(juryCode: string, userId: string): string {
    const voter = this.#sign("voter", `${juryCode}:${userId}`);
    return voter + this.#sign("pass", `${juryCode}:${voter}`);
  }

  isPass(juryCode: string, pass: string): boolean {
    const half = pass.length / 2;
    return same(pass.slice(half), this.#sign("pass", `${juryCode}:${pass.slice(0, half)}`));
  }

  get #redirectUri(): string {
    return `${this.#options.publicUrl}/api/twitch/callback`;
  }

  #post(path: string, body: Record<string, string>): Promise<Response> {
    return fetch(`${this.#idUrl}/${path}`, { method: "POST", body: new URLSearchParams(body), signal: AbortSignal.timeout(REPLY_MS) });
  }

  /** 128 bits, which is 22 characters. The purpose keeps one kind of signature from passing as another. */
  #sign(kind: string, text: string): string {
    return createHmac("sha256", this.#key).update(`${kind}:${text}`).digest().subarray(0, 16).toString("base64url");
  }
}

export class Visitor {
  readonly id: string;
  readonly channel: JuryRule["channel"];
  /** Only affiliates and partners can have subscribers. */
  readonly canHaveSubscribers: boolean;
  #get: (path: string) => Promise<Response>;

  constructor(user: z.infer<typeof usersReply>["data"][number], get: (path: string) => Promise<Response>) {
    this.id = user.id;
    this.channel = { id: user.id, login: user.login, name: user.display_name };
    this.canHaveSubscribers = user.broadcaster_type !== "";
    this.#get = get;
  }

  async meets({ who, channel }: JuryRule): Promise<boolean> {
    if (who === "twitch" || this.id === channel.id) return true;
    const query = new URLSearchParams({ user_id: this.id, broadcaster_id: channel.id });
    const reply = await this.#get(`${who === "followers" ? "channels/followed" : "subscriptions/user"}?${query}`);
    // For subscriptions, "not found" is the answer no.
    if (who === "subscribers" && reply.status === 404) return false;
    if (!reply.ok) throw new Error(`Twitch could not check ${who}: ${reply.status}`);
    return listReply.parse(await reply.json()).data.length > 0;
  }
}

function same(a: string, b: string): boolean {
  const [left, right] = [Buffer.from(a), Buffer.from(b)];
  return left.length === right.length && timingSafeEqual(left, right);
}
