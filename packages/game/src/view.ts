import { JURY, sceneFor, type Question } from "./case.ts";
import type { FactId, Scene } from "./facts.ts";
import type { JuryRule } from "./jury.ts";
import { hasJury, type Phase, type Picks, type Player, type Result, type Room } from "./room.ts";

export type Audience = { kind: "player"; id: string } | { kind: "stage" } | { kind: "jury" };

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
  /** The public code for viewers, while a jury is open. */
  juryCode: string | null;
  juryRule: JuryRule | null;
  /** Whether the jury votes in this round. */
  juryVotes: boolean;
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
  /** By player id, and `JURY` when it took part. */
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
  const asked = phase !== "lobby" && phase !== "role" && phase !== "watch";
  // Viewers see the players' picks on the stream. Leaving them out keeps thousands
  // of viewers from being sent every click.
  const viewer = audience.kind === "jury";
  return {
    phase,
    round: room.round,
    players: room.players,
    roundPlayers: room.roundPlayers,
    startedAt: room.startedAt,
    deadline: room.deadline,
    questions: asked && dealt ? dealt.questions : [],
    picks: viewer ? {} : room.picks,
    voted: viewer ? [] : Object.keys(room.accusations).sort(),
    juryCode: room.juryCode,
    juryRule: room.juryRule,
    juryVotes: hasJury(room),
    me: audience.kind === "player" ? meFor(room, audience.id) : viewer ? juryOf(room) : null,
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
            truth: dealt.truth[fact]!,
            falseVersion: dealt.falseVersions[fact] ?? null,
          }))
        : null,
    accused: room.accusations[id] ?? null,
  };
}

/**
 * What every viewer sees. The crime stays available through the report, because
 * a stream runs late and people arrive in the middle.
 */
function juryOf(room: Room): Me | null {
  const { phase, dealt } = room;
  if (!dealt || !hasJury(room)) return null;
  const scene = phase === "watch" || phase === "report" ? sceneFor(dealt, JURY) : null;
  return { id: JURY, role: "witness", scene, caseFile: null, accused: null };
}

function replayOf(room: Room): Replay | null {
  const { dealt, result } = room;
  if (!dealt || !result) return null;
  return {
    truth: dealt.truth,
    accomplice: dealt.accomplice,
    scenes: Object.fromEntries(Object.keys(dealt.altered).map((id) => [id, sceneFor(dealt, id)])),
    accusations: room.accusations,
    result,
  };
}
