import { describe, expect, it } from "vitest";
import { dealCase, decide, evolve, PHASE_MS, STREET, viewFor, type Room, type RoomEvent } from "../src/index.ts";
import { apply, endPhase, lobby, started } from "./helpers.ts";

const reporting = (count = 6) => endPhase(endPhase(started(count)));

/** Everyone answers truthfully except on the first `wrong` questions. */
function answer(room: Room, wrong: number): Room {
  const { questions, truth } = room.dealt!;
  questions.forEach(({ fact, options }, index) => {
    const option = index < wrong ? options.find((o) => o !== truth[fact])! : truth[fact]!;
    for (const playerId of room.roundPlayers) {
      room = apply(room, { type: "pick", playerId, fact, option }, room.startedAt!);
    }
  });
  return room;
}

function accuseAll(room: Room, target: string): Room {
  const other = room.roundPlayers.find((id) => id !== target)!;
  for (const playerId of room.roundPlayers) {
    room = apply(room, { type: "accuse", playerId, target: playerId === target ? other : target }, room.startedAt!);
  }
  return room;
}

describe("the lobby", () => {
  it("needs four players to start", () => {
    expect(() => started(3)).toThrow("at least 4 players");
    expect(started(4).phase).toBe("role");
  });
  it("refuses a ninth player, a repeated name and an empty name", () => {
    expect(() => lobby(9)).toThrow("full");
    expect(() => apply(lobby(2), { type: "join", playerId: "x", name: " player 1 " }, 0)).toThrow("already has that name");
    expect(() => apply(lobby(2), { type: "join", playerId: "x", name: "  " }, 0)).toThrow("1 to 20 characters");
  });
  it("treats a repeated join from the same player as already done", () => {
    expect(decide(lobby(2), { type: "join", playerId: "p1", name: "Someone else" }, 0)).toEqual([]);
  });
  it("refuses joining and leaving during a round", () => {
    expect(() => apply(started(4), { type: "join", playerId: "x", name: "Late" }, 0)).toThrow("round is running");
    expect(() => apply(started(4), { type: "leave", playerId: "p1" }, 0)).toThrow("when the round ends");
  });
});

describe("a round", () => {
  it("runs role, watch, report, accuse, replay on the clock", () => {
    let room = started(6);
    const seen = [room.phase];
    while (room.deadline !== null) seen.push((room = endPhase(room)).phase);
    expect(seen).toEqual(["role", "watch", "report", "accuse", "replay"]);
  });
  it("does nothing before the deadline", () => {
    expect(decide(started(6), { type: "tick" }, PHASE_MS.role - 1)).toEqual([]);
  });
  it("gives a whole next phase after an outage", () => {
    const late = apply(started(6), { type: "tick" }, 3_600_000);
    expect(late.phase).toBe("watch");
    expect(late.deadline).toBe(3_600_000 + PHASE_MS.watch);
  });
  it("lets a pick change until time runs out, then refuses it", () => {
    let room = reporting();
    const { fact, options } = room.dealt!.questions[0]!;
    room = apply(room, { type: "pick", playerId: "p1", fact, option: options[0]! }, room.startedAt!);
    room = apply(room, { type: "pick", playerId: "p1", fact, option: options[1]! }, room.startedAt!);
    expect(room.picks.p1![fact]).toBe(options[1]);
    expect(() => apply(room, { type: "pick", playerId: "p1", fact, option: options[0]! }, room.deadline!)).toThrow("Too late");
  });
  it("refuses an answer that was not offered and accusing yourself", () => {
    const room = reporting();
    const { fact } = room.dealt!.questions[0]!;
    expect(() => apply(room, { type: "pick", playerId: "p1", fact, option: "__proto__" }, room.startedAt!)).toThrow("not one of the answers");
    const accusing = endPhase(room);
    expect(() => apply(accusing, { type: "accuse", playerId: "p1", target: "p1" }, accusing.startedAt!)).toThrow("yourself");
  });
  it("ends the vote as soon as everyone has voted", () => {
    expect(accuseAll(endPhase(reporting()), "p2").phase).toBe("replay");
  });
  it("counts a tie as a wrong answer", () => {
    let room = reporting(4);
    const { fact, options } = room.dealt!.questions[0]!;
    room.roundPlayers.forEach((playerId, i) => {
      room = apply(room, { type: "pick", playerId, fact, option: options[i % 2]! }, room.startedAt!);
    });
    const done = endPhase(endPhase(room));
    expect(done.result!.filed[fact]).toBeNull();
    expect(done.result!.wrong).toBe(6);
  });
  it("can be played again with a new case", () => {
    const again = apply(endPhase(endPhase(reporting())), { type: "start", playerId: "p3", seed: "other" }, 9);
    expect(again).toMatchObject({ phase: "role", round: 2, picks: {}, accusations: {}, result: null });
    expect(again.dealt!.truth.location).not.toBe(reporting().dealt!.truth.location);
  });
  it("still plays rounds from before there were locations, which were all on the street", () => {
    const old = structuredClone(started(6));
    old.dealt = dealCase("old", old.roundPlayers, { at: STREET });
    delete old.dealt.truth.location;
    const done = endPhase(endPhase(endPhase(endPhase(old))));
    expect(viewFor(done, { kind: "player", id: "p1" }).replay!.truth).toHaveProperty("getaway");
    for (const seed of ["a", "b", "c", "d"]) {
      expect(apply(done, { type: "start", playerId: "p1", seed }, 9).dealt!.truth.location).not.toBe(STREET);
    }
  });
});

describe("who wins", () => {
  const play = (wrong: number, caught: boolean) => {
    const room = endPhase(answer(reporting(), wrong));
    const { accomplice } = room.dealt!;
    return accuseAll(room, caught ? accomplice : room.roundPlayers.find((id) => id !== accomplice)!).result!;
  };
  it.each([
    [0, false, "witnesses"],
    [1, false, "witnesses"],
    [2, false, "accomplice"],
    [2, true, "witnesses"],
    [6, true, "witnesses"],
  ] as const)("%i wrong, caught %s: %s", (wrong, caught, winner) => {
    expect(play(wrong, caught)).toMatchObject({ wrong, winner });
  });
});

it("rebuilds the same room from its stored events", () => {
  const log: RoomEvent[] = [];
  let room = lobby(5);
  const base = room;
  const run = (command: Parameters<typeof decide>[1], now: number) => {
    const events = decide(room, command, now);
    log.push(...events);
    room = events.reduce(evolve, room);
  };
  run({ type: "start", playerId: "p1", seed: "journal" }, 0);
  while (room.deadline !== null) run({ type: "tick" }, room.deadline);
  expect((JSON.parse(JSON.stringify(log)) as RoomEvent[]).reduce(evolve, base)).toEqual(room);
});
