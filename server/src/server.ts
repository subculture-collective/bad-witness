import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import sirv from "sirv";
import { WebSocketServer, type WebSocket } from "ws";
import { z } from "zod";
import type { ClientMessage, ServerMessage } from "@bad-witness/game";
import type { Client, Hub } from "./hub.ts";
import { RateLimit } from "./limits.ts";
import type { Store } from "./store.ts";

const MAX_MESSAGE_BYTES = 2_048;
const MAX_BUFFERED_BYTES = 256 * 1_024;
const HEARTBEAT_MS = 30_000;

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

export type ServerOptions = {
  hub: Hub;
  store: Store;
  webDir?: string | undefined;
  /** Header the reverse proxy sets to the visitor's address. Unset means no proxy. */
  clientIpHeader?: string | undefined;
};

export type GameServer = { http: Server; stop(): Promise<void> };

export function createGameServer({ hub, store, webDir, clientIpHeader }: ServerOptions): GameServer {
  const newRooms = new RateLimit(20, 10 * 60_000);
  const lookups = new RateLimit(120, 60_000);
  const serveWeb = webDir ? sirv(webDir, { single: true, etag: true }) : null;

  const addressOf = (req: IncomingMessage): string => {
    const forwarded = clientIpHeader ? req.headers[clientIpHeader.toLowerCase()] : undefined;
    return (typeof forwarded === "string" && forwarded) || req.socket.remoteAddress || "unknown";
  };

  const http = createServer((req, res) => {
    route(req, res).catch((error: unknown) => {
      console.error(`${req.method} ${req.url} failed:`, error);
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
    const code = /^\/api\/rooms\/([A-Z]{5})$/.exec(path)?.[1];
    if (code && req.method === "GET") {
      if (!lookups.take(addressOf(req))) return json(res, 429, { error: "Too many tries. Wait a minute." });
      return (await hub.exists(code)) ? json(res, 200, { code }) : json(res, 404, { error: "That room does not exist." });
    }
    if (path.startsWith("/api/") || !serveWeb) return json(res, 404, { error: "Not found." });
    serveWeb(req, res);
  }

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

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}
