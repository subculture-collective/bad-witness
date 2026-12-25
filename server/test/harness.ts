import type { AddressInfo } from "node:net";
import pg from "pg";
import { WebSocket } from "ws";
import type { ClientMessage, JuryStatus, ServerMessage, View } from "@bad-witness/game";
import { Hub } from "../src/hub.ts";
import { createGameServer } from "../src/server.ts";
import { Store } from "../src/store.ts";
import { Twitch, type TwitchOptions } from "../src/twitch.ts";

const ADMIN_URL = process.env.TEST_DATABASE_URL ?? "postgres://postgres:dev@127.0.0.1:55439/postgres";

/** Creates an empty database for one test file and returns how to reach and drop it. */
export async function freshDatabase(): Promise<{ url: string; drop(): Promise<void> }> {
  const name = `bw_test_${process.pid}_${Math.random().toString(36).slice(2, 8)}`;
  const admin = async (sql: string) => {
    const db = new pg.Client({ connectionString: ADMIN_URL });
    await db.connect();
    await db.query(sql).finally(() => db.end());
  };
  await admin(`create database ${name}`);
  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;
  return { url: url.href, drop: () => admin(`drop database ${name} with (force)`) };
}

export class FlakyStore extends Store {
  failing = false;
  override append(...args: Parameters<Store["append"]>): ReturnType<Store["append"]> {
    return this.failing ? Promise.reject(new Error("planned test failure")) : super.append(...args);
  }
}

export type Running = { hub: Hub; store: FlakyStore; origin: string; stop(): Promise<void> };

export async function startServer(
  databaseUrl: string,
  clock: { now: number },
  { port = 0, webDir, twitch: options }: { port?: number; webDir?: string; twitch?: TwitchOptions | undefined } = {},
): Promise<Running> {
  const store = new FlakyStore(databaseUrl);
  await store.migrate();
  const twitch = options && new Twitch(options, () => clock.now);
  const hub = new Hub(store, () => clock.now, twitch && ((juryCode, pass) => twitch.isPass(juryCode, pass)));
  await hub.resume();
  const game = createGameServer({ hub, store, webDir, twitch });
  await new Promise<void>((done) => game.http.listen(port, "127.0.0.1", done));
  const origin = `127.0.0.1:${(game.http.address() as AddressInfo).port}`;
  if (options) options.publicUrl = `http://${origin}`;
  return {
    hub, store, origin,
    async stop() {
      await game.stop();
      await hub.close();
      await store.close();
    },
  };
}

export async function createRoom(server: Running): Promise<string> {
  const res = await fetch(`http://${server.origin}/api/rooms`, { method: "POST" });
  return ((await res.json()) as { code: string }).code;
}

/** A player, stage or viewer as the browser sees it: only what came over the socket. */
export class Guest {
  received: ServerMessage[] = [];
  token = "";
  id = "";
  closed: number | null = null;
  #socket: WebSocket;
  #waiting = new Set<() => void>();

  constructor(server: Running, code: string, role: "play" | "stage" | "jury" = "play") {
    this.#socket = new WebSocket(`ws://${server.origin}/api/${role === "jury" ? `jury/${code}` : `rooms/${code}/${role}`}`);
    this.#socket.on("message", (data) => {
      const message = JSON.parse(String(data)) as ServerMessage;
      this.received.push(message);
      if (message.t === "seat") { this.token = message.token; this.id = message.playerId; }
      for (const check of this.#waiting) check();
    });
    this.#socket.on("close", (code) => { this.closed = code; for (const check of this.#waiting) check(); });
    this.#socket.on("error", () => {});
  }

  get view(): View {
    const last = this.received.findLast((m) => m.t === "view");
    if (last?.t !== "view") throw new Error("No view yet");
    return last.view;
  }
  get connected(): string[] {
    const last = this.received.findLast((m) => m.t === "view");
    return last?.t === "view" ? last.connected : [];
  }
  /** What this guest was last told about the jury. */
  get jury(): JuryStatus | null {
    const last = this.received.findLast((m) => m.t === "view");
    return last?.t === "view" ? last.jury : null;
  }
  /** A viewer's own votes, as the server last confirmed them. */
  get votes(): Record<string, string> {
    const last = this.received.findLast((m) => m.t === "ballot");
    return last?.t === "ballot" ? last.votes : {};
  }
  get errors(): string[] {
    return this.received.flatMap((m) => (m.t === "error" ? [m.code] : []));
  }

  async until(what: string, ready: (guest: this) => boolean): Promise<this> {
    const ok = () => { try { return ready(this); } catch { return false; } };
    if (ok()) return this;
    await new Promise<void>((resolve, reject) => {
      const check = () => { if (ok()) { clearTimeout(timer); this.#waiting.delete(check); resolve(); } };
      const timer = setTimeout(() => { this.#waiting.delete(check); reject(new Error(`Timed out waiting for ${what}`)); }, 5_000);
      this.#waiting.add(check);
    });
    return this;
  }
  async open(): Promise<this> {
    return this.until("the first view", (g) => g.view !== undefined);
  }
  send(message: ClientMessage | object): void { this.#socket.send(JSON.stringify(message)); }
  sendRaw(text: string): void { this.#socket.send(text); }
  leaveTab(): void { this.#socket.terminate(); }
}

export async function seat(server: Running, code: string, names: string[]): Promise<Guest[]> {
  const guests: Guest[] = [];
  for (const name of names) {
    const guest = await new Guest(server, code).open();
    guest.send({ t: "join", name });
    guests.push(await guest.until("a seat", (g) => g.id !== "" && g.view.me !== null));
  }
  return guests;
}
