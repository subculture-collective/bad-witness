import { randomBytes, randomInt } from "node:crypto";
import {
  ballotFrom, checkVote, decide, evolve, hasJury, RuleError, viewFor,
  type ClientMessage, type Command, type JuryBallot, type JuryRule, type JuryStatus, type Room, type ServerMessage,
} from "@bad-witness/game";
import { VersionConflict, type NewSeat, type Store } from "./store.ts";

/** No vowels and no look-alikes: easy to read aloud, hard to spell anything with. */
const CODE_LETTERS = "BCDFGHJKLMNPQRSTVWXZ";
const CODE_LENGTH = 5;
/** Longer than a room code, so nobody mistakes one for the other. */
const JURY_CODE_LENGTH = 6;
const RETRY_MS = 1_000;
/** Votes are counted at most this often, however many viewers there are. */
const COUNT_JURY_MS = 1_000;
const MAX_JURORS = 2_000;
/** Slows down one person voting many times. Asking for a Twitch login is what stops it. */
const MAX_VOTERS_PER_ADDRESS = 30;

/** One open connection. */
export type Client = {
  kind: "play" | "stage" | "jury";
  address: string;
  /** Null until this person takes a seat. */
  playerId: string | null;
  /** A viewer's own token. Null until they send it. */
  voter: string | null;
  send(message: ServerMessage): void;
  /** Ends the connection because what it was for is gone. */
  dismiss(): void;
};
/** The room a client joined, or why it could not. */
export type Entry = { room: string } | { refused: "missing" | "full" };

type Live = {
  code: string;
  room: Room;
  version: number;
  clients: Set<Client>;
  queue: Promise<unknown>;
  timer: NodeJS.Timeout | null;
  jurors: Set<Client>;
  juryTimer: NodeJS.Timeout | null;
  /** The jury's answers when last counted, and the round they belong to. */
  leaning: { round: number; picks: JuryBallot["picks"] };
  /** What viewers were last sent, so they hear only about changes. */
  jurySaw: string;
  voters: Map<string, Set<string>>;
};

/**
 * Runs the rooms. The journal is the authority: the copy here is only a cache,
 * and it changes after the database has accepted an event, never before.
 */
export class Hub {
  #store: Store;
  #now: () => number;
  #isPass: (juryCode: string, pass: string) => boolean;
  #live = new Map<string, Promise<Live | null>>();
  #closed = false;

  /** `isPass` checks the pass a viewer gets for logging in. Without it nobody can join a jury that needs one. */
  constructor(store: Store, now: () => number = Date.now, isPass: (juryCode: string, pass: string) => boolean = () => false) {
    this.#store = store;
    this.#now = now;
    this.#isPass = isPass;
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
      const code = randomCode(CODE_LENGTH);
      if (await this.#store.createRoom(code)) return code;
    }
    throw new Error("Could not find a free room code");
  }

  exists(code: string): Promise<boolean> {
    return this.#store.roomExists(code);
  }

  /** Who may vote on a jury, or null when it is closed or open to anyone. */
  async juryRule(juryCode: string): Promise<JuryRule | null> {
    const code = await this.#store.roomForJury(juryCode);
    return (code && (await this.#store.load(code))?.room.juryRule) || null;
  }

  /** Opens a jury that only some Twitch users may vote on. */
  async openJury(code: string, playerId: string, rule: JuryRule): Promise<void> {
    await this.#dispatch(code, { type: "openJury", playerId, code: randomCode(JURY_CODE_LENGTH), rule });
  }

  /** `code` is the room's code, or the jury's code for a viewer. */
  async connect(code: string, client: Client): Promise<Entry> {
    const room = client.kind === "jury" ? await this.#store.roomForJury(code) : code;
    if (!room) return { refused: "missing" };
    for (;;) {
      const pending = this.#get(room);
      const live = await pending;
      if (!live) return { refused: "missing" };
      // The last person may have left while this waited, dropping that copy of the room.
      if (this.#live.get(room) !== pending) continue;
      if (client.kind === "jury") {
        if (live.room.juryCode !== code) {
          this.#release(live);
          return { refused: "missing" };
        }
        if (live.jurors.size >= MAX_JURORS) return { refused: "full" };
        live.jurors.add(client);
        client.send(this.#juryMessage(live));
      } else {
        live.clients.add(client);
        this.#broadcast(live);
      }
      this.#juryChanged(live);
      return { room };
    }
  }

  async disconnect(code: string, client: Client): Promise<void> {
    const live = await this.#get(code);
    if (live?.jurors.delete(client)) this.#juryChanged(live);
    else if (live?.clients.delete(client)) this.#broadcast(live);
    else return;
    this.#release(live);
  }

  async handle(code: string, client: Client, message: ClientMessage): Promise<void> {
    if (client.kind === "stage") return;
    try {
      if (message.t === "juror" || message.t === "vote" || client.kind === "jury") return await this.#hearJuror(code, client, message);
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
      if (live) stopTimers(live);
      this.#live.delete(code);
    }
  }

  async close(): Promise<void> {
    this.#closed = true;
    for (const pending of this.#live.values()) {
      const live = await pending;
      if (live) stopTimers(live);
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

  async #hearJuror(code: string, client: Client, message: ClientMessage): Promise<void> {
    const live = await this.#get(code);
    if (!live || client.kind !== "jury") throw new RuleError("NOT_JURY", "That is for the jury.");
    if (message.t === "juror") {
      const { juryCode, juryRule } = live.room;
      if (juryRule) {
        if (!juryCode || !this.#isPass(juryCode, message.token)) throw new RuleError("LOGIN_NEEDED", "Log in with Twitch to vote.");
      } else {
        const known = live.voters.get(client.address) ?? new Set<string>();
        if (!known.has(message.token) && known.size >= MAX_VOTERS_PER_ADDRESS) {
          throw new RuleError("TOO_MANY_VOTERS", "Too many people are voting from your network.");
        }
        live.voters.set(client.address, known.add(message.token));
      }
      client.voter = message.token;
      this.#juryChanged(live);
    } else {
      if (message.t !== "vote" || !client.voter) throw new RuleError("NOT_JURY", "Join the jury first.");
      checkVote(live.room, message.question, message.option, this.#now());
      await this.#store.castVote(code, live.room.round, client.voter, message.question, message.option);
      this.#juryChanged(live);
    }
    const { round } = live.room;
    client.send({ t: "ballot", round, votes: await this.#store.votesOf(code, round, client.voter) });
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
    let events;
    for (let attempt = 0; ; attempt++) {
      if (command.type === "tick" && live.room.phase === "jury") {
        command = { type: "tick", jury: ballotFrom(await this.#store.countVotes(live.code, live.room.round)) };
      }
      events = decide(live.room, command, this.#now());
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
    if (events.some((event) => event.type === "jury.closed")) {
      for (const juror of live.jurors) juror.dismiss();
      live.jurors.clear();
      live.voters.clear();
    }
    this.#release(live);
  }

  /** Whether this room is held in memory. */
  holds(code: string): boolean {
    return this.#live.has(code);
  }

  #get(code: string): Promise<Live | null> {
    const known = this.#live.get(code);
    if (known) return known;
    const loading = this.#store.load(code).then(
      (loaded): Live | null => {
        if (loaded) {
          return {
            code, ...loaded, clients: new Set(), queue: Promise.resolve(), timer: null, jurors: new Set(),
            juryTimer: null, leaning: { round: 0, picks: {} }, jurySaw: "", voters: new Map(),
          };
        }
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
    if (live.clients.size > 0 || live.jurors.size > 0 || live.room.deadline !== null) return;
    stopTimers(live);
    this.#live.delete(live.code);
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
    const { room, leaning } = live;
    const jury: JuryStatus | null = room.juryCode
      ? { watching: countVoters(live), leaning: leaning.round === room.round ? leaning.picks : {} }
      : null;
    for (const client of live.clients) {
      const audience = client.playerId ? ({ kind: "player", id: client.playerId } as const) : ({ kind: "stage" } as const);
      client.send({ t: "view", view: viewFor(room, audience), connected, jury, now });
    }
    if (live.jurors.size === 0) return;
    const message = this.#juryMessage(live);
    const saw = JSON.stringify(message.view);
    if (saw === live.jurySaw) return;
    live.jurySaw = saw;
    for (const juror of live.jurors) juror.send(message);
  }

  #juryMessage(live: Live): Extract<ServerMessage, { t: "view" }> {
    return { t: "view", view: viewFor(live.room, { kind: "jury" }), connected: [], jury: null, now: this.#now() };
  }

  /** Counts the votes soon and tells the players. Many changes in a row cause one count. */
  #juryChanged(live: Live): void {
    if (live.juryTimer || this.#closed || !live.room.juryCode) return;
    live.juryTimer = setTimeout(async () => {
      live.juryTimer = null;
      const { round } = live.room;
      try {
        if (hasJury(live.room)) live.leaning = { round, picks: ballotFrom(await this.#store.countVotes(live.code, round)).picks };
        this.#broadcast(live);
      } catch (error) {
        if (!this.#closed) console.error(`room ${live.code}: could not count the jury:`, error);
      }
    }, COUNT_JURY_MS);
  }
}

/** Viewers who still have to log in are not on the jury yet. */
function countVoters(live: Live): number {
  let count = 0;
  for (const { voter } of live.jurors) if (voter) count++;
  return count;
}

const randomCode = (length: number): string =>
  Array.from({ length }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join("");

function stopTimers(live: Live): void {
  if (live.timer) clearTimeout(live.timer);
  if (live.juryTimer) clearTimeout(live.juryTimer);
  live.timer = live.juryTimer = null;
}

function toCommand(message: Exclude<ClientMessage, { t: "join" | "resume" | "juror" | "vote" }>, playerId: string): Command {
  switch (message.t) {
    case "leave": return { type: "leave", playerId };
    case "start": return { type: "start", playerId, seed: randomBytes(16).toString("hex") };
    case "pick": return { type: "pick", playerId, fact: message.fact, option: message.option };
    case "accuse": return { type: "accuse", playerId, target: message.target };
    case "jury": return message.open ? { type: "openJury", playerId, code: randomCode(JURY_CODE_LENGTH) } : { type: "closeJury", playerId };
  }
}
