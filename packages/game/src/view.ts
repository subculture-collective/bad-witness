import { sceneFor, type Question } from "./case.ts";
import type { FactId, Scene } from "./facts.ts";
import type { Phase, Picks, Player, Result, Room } from "./room.ts";

export type Audience = { kind: "player"; id: string } | { kind: "stage" };

export type CaseFile = { fact: FactId; truth: string; falseVersion: string | null }[];

export type View = {
  phase: Phase;
  round: number;
  players: Player[];
  roundPlayers: string[];
  startedAt: number | null;
  deadline: number | null;
  questions: Question[];
  picks: Picks;
  /** Who has voted. Whom they accused stays hidden until the replay. */
  voted: string[];
  me: Me | null;
  replay: Replay | null;
};

export type Me = {
  id: string;
  role: "witness" | "accomplice" | null;
  scene: Scene | null;
  caseFile: CaseFile | null;
  accused: string | null;
};

export type Replay = {
  truth: Scene;
  accomplice: string;
  scenes: Record<string, Scene>;
  accusations: Record<string, string>;
  result: Result;
};

/**
 * The only way room state may leave the server. Before the replay, nothing here
 * may depend on the truth, the accomplice or who was misled, except in the
 * accomplice's own view. The view tests hold it to that.
 */
export function viewFor(room: Room, audience: Audience): View {
  const { phase, dealt } = room;
  const asked = phase === "report" || phase === "accuse" || phase === "replay";
  return {
    phase,
    round: room.round,
    players: room.players,
    roundPlayers: room.roundPlayers,
    startedAt: room.startedAt,
    deadline: room.deadline,
    questions: asked && dealt ? dealt.questions : [],
    picks: room.picks,
    voted: Object.keys(room.accusations).sort(),
    me: audience.kind === "player" ? meFor(room, audience.id) : null,
    replay: phase === "replay" ? replayOf(room) : null,
  };
}

function meFor(room: Room, id: string): Me {
  const { phase, dealt } = room;
  if (!dealt || !room.roundPlayers.includes(id)) {
    return { id, role: null, scene: null, caseFile: null, accused: null };
  }
  const isAccomplice = dealt.accomplice === id;
  return {
    id,
    role: isAccomplice ? "accomplice" : "witness",
    scene: phase === "watch" ? sceneFor(dealt, id) : null,
    caseFile:
      isAccomplice && phase === "report"
        ? dealt.questions.map(({ fact }) => ({
            fact,
            truth: dealt.truth[fact],
            falseVersion: dealt.falseVersions[fact] ?? null,
          }))
        : null,
    accused: room.accusations[id] ?? null,
  };
}

function replayOf(room: Room): Replay | null {
  const { dealt, result } = room;
  if (!dealt || !result) return null;
  return {
    truth: dealt.truth,
    accomplice: dealt.accomplice,
    scenes: Object.fromEntries(room.roundPlayers.map((id) => [id, sceneFor(dealt, id)])),
    accusations: room.accusations,
    result,
  };
}
