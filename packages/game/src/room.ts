import { dealCase, JURY, MAX_PLAYERS, MIN_PLAYERS, type Case } from "./case.ts";
import type { FactId } from "./facts.ts";
import { STREET } from "./locations.ts";
import type { JuryBallot, JuryRule } from "./jury.ts";

export type Phase = "lobby" | "role" | "watch" | "report" | "accuse" | "jury" | "replay";
type TimedPhase = Exclude<Phase, "lobby" | "role" | "replay">;

/** The jury phase is long enough for a stream that runs 20 seconds behind. */
export const PHASE_MS = { role: 10_000, watch: 20_000, report: 180_000, accuse: 45_000, jury: 30_000 } as const;
const NEXT_PHASE = { role: "watch", watch: "report", report: "accuse" } as const;
/** Wrong answers the accomplice needs, on top of escaping the vote. */
export const WRONG_ANSWERS_TO_WIN = 2;
const MAX_NAME_LENGTH = 20;

export type Player = { id: string; name: string };
export type Picks = Record<string, Partial<Record<FactId, string>>>;
export type Result = {
  /** The group's answer to each question. Null when tied or unanswered. */
  filed: Partial<Record<FactId, string | null>>;
  wrong: number;
  mostAccused: string | null;
  winner: "witnesses" | "accomplice";
  /** How the jury voted, when there was one. */
  jury?: JuryBallot;
};

/** Server-side state. It holds the secrets, so only a View may leave the server. */
export type Room = {
  phase: Phase;
  players: Player[];
  round: number;
  startedAt: number | null;
  deadline: number | null;
  /** Stored whole, so a deploy that changes the dealer cannot change a live round. */
  dealt: Case | null;
  /** Who is in the current round. Later arrivals wait for the next one. */
  roundPlayers: string[];
  picks: Picks;
  accusations: Record<string, string>;
  result: Result | null;
  /** The public code viewers use. Null when no jury is open. */
  juryCode: string | null;
  /** Null when anyone with the code may vote. */
  juryRule: JuryRule | null;
};

export type Command =
  | { type: "join"; playerId: string; name: string }
  | { type: "leave"; playerId: string }
  | { type: "start"; playerId: string; seed: string }
  | { type: "pick"; playerId: string; fact: string; option: string }
  | { type: "accuse"; playerId: string; target: string }
  | { type: "openJury"; playerId: string; code: string; rule?: JuryRule }
  | { type: "closeJury"; playerId: string }
  /** `jury` is how the viewers voted. It matters only when the jury phase ends. */
  | { type: "tick"; jury?: JuryBallot };

export type RoomEvent =
  | { type: "player.joined"; id: string; name: string }
  | { type: "player.left"; id: string }
  | { type: "round.started"; dealt: Case; playerIds: string[]; at: number; deadline: number }
  | { type: "phase.started"; phase: TimedPhase; at: number; deadline: number }
  | { type: "answer.picked"; playerId: string; fact: FactId; option: string }
  | { type: "accusation.made"; playerId: string; target: string }
  | { type: "round.finished"; result: Result; at: number }
  | { type: "jury.opened"; code: string; rule?: JuryRule }
  | { type: "jury.closed" };

export class RuleError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "RuleError";
    this.code = code;
  }
}

export const emptyRoom = (): Room => ({
  phase: "lobby", players: [], round: 0, startedAt: null, deadline: null,
  dealt: null, roundPlayers: [], picks: {}, accusations: {}, result: null,
  juryCode: null, juryRule: null,
});

/** Whether this round was dealt with a jury in it. */
export const hasJury = (room: Room): boolean => room.dealt !== null && JURY in room.dealt.altered;

const betweenRounds = (room: Room): boolean => room.phase === "lobby" || room.phase === "replay";

/** Checks a command against the rules and returns what happened. Changes nothing. */
export function decide(room: Room, command: Command, now: number): RoomEvent[] {
  switch (command.type) {
    case "join": {
      if (room.players.some((p) => p.id === command.playerId)) return [];
      const name = command.name.trim().replace(/\s+/g, " ");
      if (!name || [...name].length > MAX_NAME_LENGTH) {
        throw new RuleError("BAD_NAME", `Names need 1 to ${MAX_NAME_LENGTH} characters.`);
      }
      if (room.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
        throw new RuleError("NAME_TAKEN", "Someone in this room already has that name.");
      }
      if (room.players.length >= MAX_PLAYERS) throw new RuleError("ROOM_FULL", "This room is full.");
      if (!betweenRounds(room)) throw new RuleError("ROUND_RUNNING", "A round is running. Join when it ends.");
      return [{ type: "player.joined", id: command.playerId, name }];
    }
    case "leave":
      requireSeat(room, command.playerId);
      if (!betweenRounds(room)) throw new RuleError("ROUND_RUNNING", "You can leave when the round ends.");
      return [{ type: "player.left", id: command.playerId }];
    case "start": {
      requireSeat(room, command.playerId);
      if (!betweenRounds(room)) throw new RuleError("ROUND_RUNNING", "A round is already running.");
      if (room.players.length < MIN_PLAYERS) {
        throw new RuleError("TOO_FEW_PLAYERS", `You need at least ${MIN_PLAYERS} players.`);
      }
      const playerIds = room.players.map((p) => p.id);
      const dealt = dealCase(command.seed, playerIds, {
        jury: room.juryCode !== null,
        notAt: room.dealt ? room.dealt.truth.location ?? STREET : undefined,
      });
      return [{ type: "round.started", dealt, playerIds, at: now, deadline: now + PHASE_MS.role }];
    }
    case "pick": {
      requirePhase(room, command.playerId, "report", now);
      const question = room.dealt?.questions.find((q) => q.fact === command.fact);
      if (!question?.options.includes(command.option)) {
        throw new RuleError("BAD_PICK", "That is not one of the answers.");
      }
      if (room.picks[command.playerId]?.[question.fact] === command.option) return [];
      return [{ type: "answer.picked", playerId: command.playerId, fact: question.fact, option: command.option }];
    }
    case "accuse": {
      requirePhase(room, command.playerId, "accuse", now);
      if (command.target === command.playerId) throw new RuleError("BAD_TARGET", "You cannot accuse yourself.");
      if (!room.roundPlayers.includes(command.target)) throw new RuleError("BAD_TARGET", "That player is not in this round.");
      if (room.accusations[command.playerId] === command.target) return [];
      const made: RoomEvent = { type: "accusation.made", playerId: command.playerId, target: command.target };
      const after = evolve(room, made);
      const everyoneVoted = room.roundPlayers.every((id) => after.accusations[id]);
      return everyoneVoted ? [made, closeAccusations(after, now)] : [made];
    }
    case "openJury":
      requireSeat(room, command.playerId);
      if (!betweenRounds(room)) throw new RuleError("ROUND_RUNNING", "You can open a jury when the round ends.");
      return room.juryCode ? [] : [{ type: "jury.opened", code: command.code, ...(command.rule && { rule: command.rule }) }];
    case "closeJury":
      requireSeat(room, command.playerId);
      if (!betweenRounds(room)) throw new RuleError("ROUND_RUNNING", "You can close the jury when the round ends.");
      return room.juryCode ? [{ type: "jury.closed" }] : [];
    case "tick": {
      if (room.deadline === null || now < room.deadline) return [];
      if (room.phase === "accuse") return [closeAccusations(room, now)];
      if (room.phase === "jury") return [finish(room, now, command.jury)];
      if (room.phase === "lobby" || room.phase === "replay") return [];
      return [startPhase(NEXT_PHASE[room.phase], now)];
    }
  }
}

/** Applies one event. Must keep working for every event already in the journal. */
export function evolve(room: Room, event: RoomEvent): Room {
  switch (event.type) {
    case "player.joined":
      return { ...room, players: [...room.players, { id: event.id, name: event.name }] };
    case "player.left":
      return { ...room, players: room.players.filter((p) => p.id !== event.id) };
    case "round.started":
      return {
        ...room, phase: "role", round: room.round + 1, startedAt: event.at, deadline: event.deadline,
        dealt: event.dealt, roundPlayers: event.playerIds, picks: {}, accusations: {}, result: null,
      };
    case "phase.started":
      return { ...room, phase: event.phase, startedAt: event.at, deadline: event.deadline };
    case "answer.picked":
      return {
        ...room,
        picks: { ...room.picks, [event.playerId]: { ...room.picks[event.playerId], [event.fact]: event.option } },
      };
    case "accusation.made":
      return { ...room, accusations: { ...room.accusations, [event.playerId]: event.target } };
    case "round.finished":
      return { ...room, phase: "replay", startedAt: event.at, deadline: null, result: event.result };
    case "jury.opened":
      return { ...room, juryCode: event.code, juryRule: event.rule ?? null };
    case "jury.closed":
      return { ...room, juryCode: null, juryRule: null };
  }
}

function requireSeat(room: Room, playerId: string): void {
  if (!room.players.some((p) => p.id === playerId)) throw new RuleError("NOT_SEATED", "You are not in this room.");
}

function requirePhase(room: Room, playerId: string, phase: Phase, now: number): void {
  if (!room.roundPlayers.includes(playerId)) throw new RuleError("NOT_IN_ROUND", "You are not in this round.");
  if (room.phase !== phase || (room.deadline !== null && now >= room.deadline)) {
    throw new RuleError("WRONG_PHASE", "Too late for that.");
  }
}

/** Counted from now, not the old deadline: after an outage people still get the whole phase. */
const startPhase = (phase: TimedPhase, now: number): RoomEvent =>
  ({ type: "phase.started", phase, at: now, deadline: now + PHASE_MS[phase] });

const closeAccusations = (room: Room, now: number): RoomEvent =>
  hasJury(room) ? startPhase("jury", now) : finish(room, now);

function count(values: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
}

/** The single most common value, or null when there is a tie or nothing. */
export function plurality(counts: ReadonlyMap<string, number>): string | null {
  const top = Math.max(0, ...counts.values());
  const leaders = [...counts].filter(([, count]) => count === top);
  return leaders.length === 1 ? (leaders[0]?.[0] ?? null) : null;
}

function finish(room: Room, now: number, jury?: JuryBallot): RoomEvent {
  const dealt = room.dealt;
  if (!dealt) throw new Error("Cannot finish a round that was never dealt");
  const filed: Result["filed"] = {};
  let wrong = 0;
  for (const { fact } of dealt.questions) {
    const picks = [...room.roundPlayers.map((id) => room.picks[id]), jury?.picks].flatMap((p) => p?.[fact] ?? []);
    const answer = plurality(count(picks));
    filed[fact] = answer;
    if (answer !== dealt.truth[fact]) wrong++;
  }
  const mostAccused = plurality(count([...Object.values(room.accusations), ...(jury?.accused ? [jury.accused] : [])]));
  const escaped = mostAccused !== dealt.accomplice;
  const winner = wrong >= WRONG_ANSWERS_TO_WIN && escaped ? "accomplice" : "witnesses";
  return { type: "round.finished", at: now, result: { filed, wrong, mostAccused, winner, ...(jury && { jury }) } };
}
