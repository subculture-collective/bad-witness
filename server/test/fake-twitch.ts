import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { TwitchOptions } from "../src/twitch.ts";

type Person = { login: string; follows?: string[]; subscribes?: string[]; affiliate?: boolean };

/** Answers like the parts of Twitch that the server calls, for the people listed. */
export async function startFakeTwitch(people: Record<string, Person>) {
  /** Who is logged in to Twitch in the browser that comes by next. */
  const state = { visitor: "", down: false, liveTokens: new Set<string>(), scopes: [] as string[] };
  const http = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://twitch.test");
    const reply = (status: number, body?: unknown) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body ?? {}));
    let text = "";
    for await (const chunk of req) text += String(chunk);
    const form = new URLSearchParams(text);
    if (url.pathname === "/id/authorize") {
      state.scopes.push(url.searchParams.get("scope")!);
      const back = new URL(url.searchParams.get("redirect_uri")!);
      back.searchParams.set("state", url.searchParams.get("state")!);
      if (state.visitor) back.searchParams.set("code", `code-${state.visitor}`);
      else back.searchParams.set("error", "access_denied");
      return res.writeHead(302, { Location: back.href }).end();
    }
    if (state.down) return reply(503);
    if (url.pathname === "/id/token") {
      if (form.get("client_secret") !== "test-secret" || !form.get("code")?.startsWith("code-")) return reply(400);
      const token = `token-${form.get("code")!.slice(5)}`;
      state.liveTokens.add(token);
      return reply(200, { access_token: token, refresh_token: "unused", expires_in: 100, scope: [], token_type: "bearer" });
    }
    if (url.pathname === "/id/revoke") {
      state.liveTokens.delete(form.get("token")!);
      return reply(200);
    }
    const token = req.headers.authorization?.replace("Bearer ", "") ?? "";
    if (!state.liveTokens.has(token) || req.headers["client-id"] !== "test-client") return reply(401);
    const id = token.slice(6);
    const me = people[id]!;
    if (url.pathname === "/api/users") {
      return reply(200, { data: [{ id, login: me.login, display_name: me.login, broadcaster_type: me.affiliate ? "affiliate" : "", type: "" }] });
    }
    if (url.searchParams.get("user_id") !== id) return reply(401);
    const channel = url.searchParams.get("broadcaster_id")!;
    if (url.pathname === "/api/channels/followed") return reply(200, { data: me.follows?.includes(channel) ? [{ broadcaster_id: channel }] : [], total: 9 });
    if (url.pathname === "/api/subscriptions/user") return me.subscribes?.includes(channel) ? reply(200, { data: [{ tier: "1000" }] }) : reply(404);
    reply(404);
  });
  await new Promise<void>((done) => http.listen(0, "127.0.0.1", done));
  const origin = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  const options: TwitchOptions = {
    clientId: "test-client", clientSecret: "test-secret", publicUrl: "", idUrl: `${origin}/id`, apiUrl: `${origin}/api`,
  };
  return { state, options, stop: () => new Promise((done) => { http.close(done); http.closeAllConnections(); }) };
}
export type FakeTwitch = Awaited<ReturnType<typeof startFakeTwitch>>;
