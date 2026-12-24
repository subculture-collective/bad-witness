import { randomBytes, randomInt } from "node:crypto";
import {
  decide, evolve, RuleError, viewFor,
  type ClientMessage, type Command, type Room, type ServerMessage,
} from "@bad-witness/game";
import { VersionConflict, type NewSeat, type Store } from "./store.ts";

/** No vowels and no look-alikes: easy to read aloud, hard to spell anything with. */
const CODE_LETTERS = "BCDFGHJKLMNPQRSTVWXZ";
const CODE_LENGTH = 5;
const RETRY_MS = 1_000;

/** One open connection. `playerId` is null for the stage and for people not seated yet. */
export type Client = { playerId: string | null; stage: boolean; send(message: ServerMessage): void };

type Live = {
  code: string;
  room: Room;
  version: number;
  clients: Set<Client>;
  queue: Promise<unknown>;
  timer: NodeJS.Timeout | null;
};

/**
 * Runs the rooms. The journal is the authority: the copy here is only a cache,
 * and it changes after the database has accepted an event, never before.
 */
export class Hub {
  #store: Store;
  #now: () => number;
  #live = new Map<string, Promise<Live | null>>();
  #closed = false;

  constructor(store: Store, now: () => number = Date.now) {
    this.#store = store;
    this.#now = now;
  }

  /** Picks up every round that was running when the server last stopped. */
  async resume(): Promise<void> {
    for (const code of await this.#store.roomsOnTheClock()) {
      const live = await this.#get(code);
      if (live) this.#schedule(live);
    }
  }

  async createRoom(): Promise<string> {
    for (let attempt = 0; attempt < 20; attempt++) {
      const code = Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join("");
      if (await this.#store.createRoom(code)) return code;
    }
    throw new Error("Could not find a free room code");
  }

  exists(code: string): Promise<boolean> {
    return this.#store.roomExists(code);
  }

  async connect(code: string, client: Client): Promise<boolean> {
    for (;;) {
      const pending = this.#get(code);
      const live = await pending;
      if (!live) return false;
      // The last person may have left while this waited, dropping that copy of the room.
      if (this.#live.get(code) !== pending) continue;
      live.clients.add(client);
      this.#broadcast(live);
      return true;
    }
  }

  async disconnect(code: string, client: Client): Promise<void> {
    const live = await this.#get(code);
    if (!live?.clients.delete(client)) return;
    this.#broadcast(live);
    this.#release(live);
  }

  async handle(code: string, client: Client, message: ClientMessage): Promise<void> {
    if (client.stage) return;
    try {
      if (message.t === "resume") return await this.#resumeSeat(code, client, message.token);
      if (message.t === "join") return await this.#join(code, client, message.name);
      if (!client.playerId) throw new RuleError("NOT_SEATED", "Join the room first.");
      await this.#dispatch(code, toCommand(message, client.playerId));
      if (message.t === "leave") {
        const live = await this.#get(code);
        for (const other of live?.clients ?? []) if (other.playerId === client.playerId && other !== client) other.playerId = null;
        client.playerId = null;
        if (live) this.#broadcast(live);
      }
    } catch (error) {
      if (error instanceof RuleError) return client.send({ t: "error", code: error.code, message: error.message });
      console.error(`room ${code}: ${message.t} failed:`, error);
      client.send({ t: "error", code: "SERVER", message: "That did not go through. Try again." });
    }
  }

  /** Moves a room on if its deadline has passed. Timers call this; so do tests. */
  async wake(code: string): Promise<void> {
    await this.#dispatch(code, { type: "tick" });
  }

  async forget(codes: readonly string[]): Promise<void> {
    for (const code of codes) {
      const live = await this.#live.get(code);
      if (live?.timer) clearTimeout(live.timer);
      this.#live.delete(code);
    }
  }

  async close(): Promise<void> {
    this.#closed = true;
    for (const pending of this.#live.values()) {
      const live = await pending;
      if (live?.timer) clearTimeout(live.timer);
      await live?.queue.catch(() => {});
    }
  }

  async #join(code: string, client: Client, rawName: string): Promise<void> {
    if (client.playerId) return;
    const seat: NewSeat = { playerId: randomBytes(6).toString("hex"), token: randomBytes(24).toString("base64url") };
    // Control and direction-changing characters could disguise one name as another.
    const name = rawName.normalize("NFKC").replace(/\p{C}/gu, "");
    await this.#dispatch(code, { type: "join", playerId: seat.playerId, name }, seat);
    client.playerId = seat.playerId;
    client.send({ t: "seat", token: seat.token, playerId: seat.playerId });
    const live = await this.#get(code);
    if (live) this.#broadcast(live);
  }

  async #resumeSeat(code: string, client: Client, token: string): Promise<void> {
    const playerId = await this.#store.playerForToken(code, token);
    if (!playerId) throw new RuleError("SEAT_GONE", "That seat is no longer yours. Join again.");
    client.playerId = playerId;
    const live = await this.#get(code);
    if (live) this.#broadcast(live);
  }

  /** Commands for one room run one at a time, in the order they arrived. */
  async #dispatch(code: string, command: Command, seat?: NewSeat): Promise<void> {
    const live = await this.#get(code);
    if (!live) throw new RuleError("NO_ROOM", "That room does not exist.");
    const run = live.queue.catch(() => {}).then(() => this.#apply(live, command, seat));
    live.queue = run;
    await run;
  }

  async #apply(live: Live, command: Command, seat?: NewSeat): Promise<void> {
    for (let attempt = 0; ; attempt++) {
      const events = decide(live.room, command, this.#now());
      if (events.length === 0) return this.#schedule(live);
      const after = events.reduce(evolve, live.room);
      try {
        live.version = await this.#store.append(live.code, live.version, events, after, seat);
        live.room = after;
        break;
      } catch (error) {
        if (!(error instanceof VersionConflict) || attempt > 0) throw error;
        const fresh = await this.#store.load(live.code);
        if (!fresh) throw new RuleError("NO_ROOM", "That room does not exist.");
        Object.assign(live, fresh);
      }
    }
    this.#schedule(live);
    this.#broadcast(live);
    this.#release(live);
  }

  /** How many rooms are held in memory. */
  async size(): Promise<number> {
    return (await Promise.all(this.#live.values())).length;
  }

  #get(code: string): Promise<Live | null> {
    const known = this.#live.get(code);
    if (known) return known;
    const loading = this.#store.load(code).then(
      (loaded): Live | null => {
        if (loaded) return { code, ...loaded, clients: new Set(), queue: Promise.resolve(), timer: null };
        this.#live.delete(code);
        return null;
      },
      (error: unknown) => {
        this.#live.delete(code);
        throw error;
      },
    );
    this.#live.set(code, loading);
    return loading;
  }

  /** Drops the cached copy of a room nobody is watching and no timer needs. */
  #release(live: Live): void {
    if (live.clients.size === 0 && live.room.deadline === null) this.#live.delete(live.code);
  }

  #schedule(live: Live, retry = false): void {
    if (live.timer) clearTimeout(live.timer);
    live.timer = null;
    if (this.#closed || live.room.deadline === null) return;
    const wait = retry ? RETRY_MS : Math.max(0, live.room.deadline - this.#now());
    live.timer = setTimeout(() => {
      this.wake(live.code).catch((error: unknown) => {
        console.error(`room ${live.code}: could not move on, retrying:`, error);
        this.#schedule(live, true);
      });
    }, wait);
  }

  #broadcast(live: Live): void {
    const seated = new Set<string>();
    for (const { playerId } of live.clients) if (playerId) seated.add(playerId);
    const connected = [...seated].sort();
    const now = this.#now();
    for (const client of live.clients) {
      const audience = client.playerId ? ({ kind: "player", id: client.playerId } as const) : ({ kind: "stage" } as const);
      client.send({ t: "view", view: viewFor(live.room, audience), connected, now });
    }
  }
}

function toCommand(message: Exclude<ClientMessage, { t: "join" | "resume" }>, playerId: string): Command {
  switch (message.t) {
    case "leave": return { type: "leave", playerId };
    case "start": return { type: "start", playerId, seed: randomBytes(16).toString("hex") };
    case "pick": return { type: "pick", playerId, fact: message.fact, option: message.option };
    case "accuse": return { type: "accuse", playerId, target: message.target };
  }
}
