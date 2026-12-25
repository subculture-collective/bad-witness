import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import sirv from "sirv";
import { WebSocketServer, type WebSocket } from "ws";
import { z } from "zod";
import { RuleError, type ClientMessage, type ServerMessage } from "@bad-witness/game";
import type { Client, Hub } from "./hub.ts";
import { RateLimit } from "./limits.ts";
import type { Store } from "./store.ts";
import type { Purpose, Twitch, Visitor } from "./twitch.ts";

const MAX_MESSAGE_BYTES = 2_048;
const MAX_BUFFERED_BYTES = 256 * 1_024;
const HEARTBEAT_MS = 30_000;
const LOGIN_COOKIE = "bw_login";

const clientMessage: z.ZodType<ClientMessage> = z.discriminatedUnion("t", [
  z.strictObject({ t: z.literal("join"), name: z.string().max(200) }),
  z.strictObject({ t: z.literal("resume"), token: z.string().max(100) }),
  z.strictObject({ t: z.literal("leave") }),
  z.strictObject({ t: z.literal("start") }),
  z.strictObject({ t: z.literal("pick"), fact: z.string().max(50), option: z.string().max(50) }),
  z.strictObject({ t: z.literal("accuse"), target: z.string().max(50) }),
  z.strictObject({ t: z.literal("jury"), open: z.boolean() }),
  z.strictObject({ t: z.literal("juror"), token: z.string().regex(/^[\w-]{20,64}$/) }),
  z.strictObject({ t: z.literal("vote"), question: z.string().max(50), option: z.string().max(50) }),
]);

const loginRequest = z.union([
  z.strictObject({ room: z.string().regex(/^[A-Z]{5}$/), token: z.string().max(100), who: z.enum(["twitch", "followers", "subscribers"]) }),
  z.strictObject({ jury: z.string().regex(/^[A-Z]{6}$/) }),
]);

export type ServerOptions = {
  hub: Hub;
  store: Store;
  webDir?: string | undefined;
  /** Header the reverse proxy sets to the visitor's address. Unset means no proxy. */
  clientIpHeader?: string | undefined;
  /** Without it, juries are open to anyone with the link. */
  twitch?: Twitch | undefined;
};

export type GameServer = { http: Server; stop(): Promise<void> };

export function createGameServer({ hub, store, webDir, clientIpHeader, twitch }: ServerOptions): GameServer {
  const newRooms = new RateLimit(20, 10 * 60_000);
  const lookups = new RateLimit(120, 60_000);
  const serveWeb = webDir ? sirv(webDir, { single: true, etag: true }) : null;

  const addressOf = (req: IncomingMessage): string => {
    const forwarded = clientIpHeader ? req.headers[clientIpHeader.toLowerCase()] : undefined;
    return (typeof forwarded === "string" && forwarded) || req.socket.remoteAddress || "unknown";
  };

  const http = createServer((req, res) => {
    route(req, res).catch((error: unknown) => {
      // Only the path: the query of a login holds a code.
      console.error(`${req.method} ${pathOf(req)} failed:`, error);
      if (!res.headersSent) json(res, 500, { error: "Something went wrong." });
      else res.end();
    });
  });

  async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    const path = pathOf(req);
    if (path === "/healthz") {
      await store.ping();
      return json(res, 200, { ok: true });
    }
    if (path === "/api/rooms" && req.method === "POST") {
      if (!sameOrigin(req)) return json(res, 403, { error: "Wrong origin." });
      if (!newRooms.take(addressOf(req))) return json(res, 429, { error: "Too many new rooms. Wait a few minutes." });
      return json(res, 201, { code: await hub.createRoom() });
    }
    if (path === "/api/config" && req.method === "GET") return json(res, 200, { twitch: twitch !== undefined });
    if (twitch && path === "/api/twitch/login" && req.method === "POST") return beginLogin(twitch, req, res);
    if (twitch && path === "/api/twitch/callback" && req.method === "GET") return finishLogin(twitch, req, res);
    const code = /^\/api\/rooms\/([A-Z]{5})$/.exec(path)?.[1];
    if (code && req.method === "GET") {
      if (!lookups.take(addressOf(req))) return json(res, 429, { error: "Too many tries. Wait a minute." });
      return (await hub.exists(code)) ? json(res, 200, { code }) : json(res, 404, { error: "That room does not exist." });
    }
    if (path.startsWith("/api/") || !serveWeb) return json(res, 404, { error: "Not found." });
    serveWeb(req, res);
  }

  async function beginLogin(twitch: Twitch, req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!sameOrigin(req)) return json(res, 403, { error: "Wrong origin." });
    if (!lookups.take(addressOf(req))) return json(res, 429, { error: "Too many tries. Wait a minute." });
    const request = loginRequest.safeParse(parseJson(await readBody(req)));
    if (!request.success) return json(res, 400, { error: "That request was not understood." });
    let begun;
    if ("room" in request.data) {
      const { room, token, who } = request.data;
      const playerId = await store.playerForToken(room, token);
      if (!playerId) return json(res, 403, { error: "You are not in this room." });
      begun = twitch.begin({ for: "host", room, playerId, who }, "twitch");
    } else {
      const { jury } = request.data;
      const rule = await hub.juryRule(jury);
      if (!rule) return json(res, 404, { error: "This jury is closed." });
      begun = twitch.begin({ for: "viewer", jury }, rule.who);
    }
    res.setHeader("Set-Cookie", loginCookie(begun.nonce, 600));
    json(res, 200, { url: begun.url });
  }

  /** Twitch sends people back here. What happened goes in the fragment, which browsers do not send on. */
  async function finishLogin(twitch: Twitch, req: IncomingMessage, res: ServerResponse): Promise<void> {
    const query = new URL(req.url ?? "/", "http://localhost").searchParams;
    const nonce = new RegExp(`(?:^|; )${LOGIN_COOKIE}=([\\w-]+)`).exec(req.headers.cookie ?? "")?.[1] ?? "";
    const purpose = twitch.readState(query.get("state") ?? "", nonce);
    res.setHeader("Set-Cookie", loginCookie("", 0));
    if (!purpose) return redirect(res, "/#login=expired");
    const page = purpose.for === "host" ? `/r/${purpose.room}` : `/j/${purpose.jury}`;
    const code = query.get("code");
    if (!code) return redirect(res, `${page}#login=cancelled`);
    let outcome = "login=failed";
    try {
      outcome = await twitch.as(code, (visitor) => admit(twitch, purpose, visitor));
    } catch (error) {
      if (!(error instanceof RuleError)) console.error("a Twitch login failed:", error);
    }
    redirect(res, `${page}#${outcome}`);
  }

  async function admit(twitch: Twitch, purpose: Purpose, visitor: Visitor): Promise<string> {
    if (purpose.for === "host") {
      const { room, playerId, who } = purpose;
      if (who === "subscribers" && !visitor.canHaveSubscribers) return "login=no-subscribers";
      await hub.openJury(room, playerId, { who, channel: visitor.channel });
      return "login=done";
    }
    const rule = await hub.juryRule(purpose.jury);
    if (!rule) return "login=done"; // The page itself says that the jury is closed.
    return (await visitor.meets(rule)) ? `pass=${twitch.passFor(purpose.jury, visitor.id)}` : "login=refused";
  }

  const loginCookie = (value: string, seconds: number): string =>
    `${LOGIN_COOKIE}=${value}; Path=/api/twitch; HttpOnly; SameSite=Lax; Max-Age=${seconds}${twitch?.secure ? "; Secure" : ""}`;

  const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });
  const alive = new WeakSet<WebSocket>();
  const heartbeat = setInterval(() => {
    for (const socket of sockets.clients) {
      if (!alive.has(socket)) { socket.terminate(); continue; }
      alive.delete(socket);
      socket.ping();
    }
  }, HEARTBEAT_MS);

  http.on("upgrade", (req, stream, head) => {
    stream.on("error", () => stream.destroy());
    const refuse = (status: string) => stream.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
    const path = pathOf(req);
    const [, roomCode, seatKind] = /^\/api\/rooms\/([A-Z]{5})\/(play|stage)$/.exec(path) ?? [];
    const code = roomCode ?? /^\/api\/jury\/([A-Z]{6})$/.exec(path)?.[1];
    if (!code) return refuse("404 Not Found");
    if (!sameOrigin(req)) return refuse("403 Forbidden");
    if (!lookups.take(addressOf(req))) return refuse("429 Too Many Requests");
    const kind = seatKind === "play" || seatKind === "stage" ? seatKind : "jury";
    sockets.handleUpgrade(req, stream, head, (socket) => attach(socket, code, kind, addressOf(req)));
  });

  function attach(socket: WebSocket, code: string, kind: Client["kind"], address: string): void {
    alive.add(socket);
    const messages = new RateLimit(40, 5_000);
    const client: Client = {
      kind,
      address,
      playerId: null,
      voter: null,
      send(message: ServerMessage) {
        if (socket.readyState !== socket.OPEN) return;
        if (socket.bufferedAmount > MAX_BUFFERED_BYTES) return socket.terminate();
        socket.send(JSON.stringify(message));
      },
      dismiss: () => socket.close(4404, "Closed"),
    };
    let room: string | null = null;
    // Messages can arrive before the room has loaded, so they wait for it, in order.
    let work: Promise<unknown> = hub.connect(code, client).then(
      (entry) => {
        if ("room" in entry) room = entry.room;
        else if (entry.refused === "full") socket.close(4409, "Full");
        else client.dismiss();
      },
      (error: unknown) => {
        console.error(`room ${code}: could not connect:`, error);
        socket.close(1011, "Try again");
      },
    );
    socket.on("pong", () => alive.add(socket));
    socket.on("error", () => socket.terminate());
    socket.on("message", (data) => {
      if (!messages.take("all")) return socket.close(1008, "Too many messages");
      const parsed = clientMessage.safeParse(parseJson(String(data)));
      if (!parsed.success) return client.send({ t: "error", code: "BAD_MESSAGE", message: "That message was not understood." });
      work = work.then(() => { if (room) return hub.handle(room, client, parsed.data); });
    });
    socket.on("close", () => {
      work = work.then(() => { if (room) return hub.disconnect(room, client); }).catch((error: unknown) => {
        console.error(`room ${code}: could not disconnect:`, error);
      });
    });
  }

  return {
    http,
    /** Ends every connection. Players' pages reconnect by themselves. */
    async stop() {
      clearInterval(heartbeat);
      const closed = new Promise((done) => http.close(done));
      for (const socket of sockets.clients) socket.terminate();
      http.closeAllConnections();
      await closed;
    },
  };
}

/** Browsers send Origin on every cross-site request that matters here. Other tools may omit it. */
function sameOrigin(req: IncomingMessage): boolean {
  const { origin, host } = req.headers;
  if (!origin) return true;
  return URL.canParse(origin) && new URL(origin).host === host;
}

const pathOf = (req: IncomingMessage): string => (req.url ?? "/").split("?", 1)[0] as string;

function parseJson(text: string): unknown {
  try { return JSON.parse(text); } catch { return undefined; }
}

async function readBody(req: IncomingMessage): Promise<string> {
  let body = "";
  for await (const chunk of req) {
    body += String(chunk);
    if (body.length > MAX_MESSAGE_BYTES) break;
  }
  return body;
}

function redirect(res: ServerResponse, location: string): void {
  res.writeHead(303, { Location: location, "Cache-Control": "no-store" });
  res.end();
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}
