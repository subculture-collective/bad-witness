import { describe, expect, it } from "vitest";
import { ballotFrom, checkVote, decide, JURY, PHASE_MS, WHO, type JuryBallot, type Room } from "../src/index.ts";
import { apply, endPhase, lobby, started } from "./helpers.ts";

const juryRound = (count = 4) => started(count, "seed", true);
const reporting = () => endPhase(endPhase(juryRound()));
const abstain: JuryBallot = { picks: {}, accused: null };
const close = (room: Room, jury: JuryBallot): Room => apply(room, { type: "tick", jury }, room.deadline!);

describe("opening a jury", () => {
  it("adds the jury to the next round, and closing it takes it out again", () => {
    const open = apply(lobby(4), { type: "openJury", playerId: "p1", code: "VIEWER" }, 0);
    expect(open.juryCode).toBe("VIEWER");
    expect(decide(open, { type: "openJury", playerId: "p2", code: "OTHERS" }, 0)).toEqual([]);
    expect(Object.keys(apply(open, { type: "start", playerId: "p1", seed: "s" }, 0).dealt!.altered)).toContain(JURY);
    const closed = apply(open, { type: "closeJury", playerId: "p2" }, 0);
    expect(Object.keys(apply(closed, { type: "start", playerId: "p1", seed: "s" }, 0).dealt!.altered)).not.toContain(JURY);
  });
  it("needs a seat, and waits for the round to end", () => {
    expect(() => apply(lobby(4), { type: "openJury", playerId: "x", code: "VIEWER" }, 0)).toThrow("not in this room");
    expect(() => apply(started(4), { type: "openJury", playerId: "p1", code: "VIEWER" }, 0)).toThrow("when the round ends");
    expect(() => apply(juryRound(), { type: "closeJury", playerId: "p1" }, 0)).toThrow("when the round ends");
  });
});

describe("the jury phase", () => {
  it("follows the accusations, whether time ran out or everyone voted", () => {
    const accusing = endPhase(reporting());
    expect(endPhase(accusing).phase).toBe("jury");
    let room = accusing;
    for (const [from, to] of [["p1", "p2"], ["p2", "p1"], ["p3", "p1"], ["p4", "p1"]] as const) {
      room = apply(room, { type: "accuse", playerId: from, target: to }, room.startedAt!);
    }
    expect(room.phase).toBe("jury");
    expect(room.deadline! - room.startedAt!).toBe(PHASE_MS.jury);
    expect(close(room, abstain).phase).toBe("replay");
  });

  it("counts the jury as one voter on answers and on the accomplice", () => {
    let room = reporting();
    const { questions, truth, accomplice } = room.dealt!;
    const { fact, options } = questions[0]!;
    const wrong = options.find((o) => o !== truth[fact])!;
    // Two players against two: the jury decides.
    room.roundPlayers.forEach((playerId, i) => {
      room = apply(room, { type: "pick", playerId, fact, option: i < 2 ? truth[fact]! : wrong }, room.startedAt!);
    });
    room = endPhase(room);
    const [a, b] = room.roundPlayers.filter((id) => id !== accomplice) as [string, string];
    room = apply(room, { type: "accuse", playerId: a, target: accomplice }, room.startedAt!);
    room = apply(room, { type: "accuse", playerId: accomplice, target: b }, room.startedAt!);
    room = endPhase(room);

    expect(close(room, abstain).result).toMatchObject({ filed: { [fact]: null }, mostAccused: null });
    const ballot: JuryBallot = { picks: { [fact]: truth[fact]! }, accused: accomplice };
    expect(close(room, ballot).result).toMatchObject({ filed: { [fact]: truth[fact] }, mostAccused: accomplice, jury: ballot });
  });
});

describe("a viewer's vote", () => {
  it("is open from the report to the end of the jury phase, and naming someone from the accusations", () => {
    const report = reporting();
    const { fact, options } = report.dealt!.questions[0]!;
    const answer = (room: Room, now = room.startedAt!) => () => checkVote(room, fact, options[0]!, now);
    const name = (room: Room, now = room.startedAt!) => () => checkVote(room, WHO, "p2", now);
    const accuse = endPhase(report);
    const jury = endPhase(accuse);
    for (const room of [report, accuse, jury]) expect(answer(room)).not.toThrow();
    for (const room of [accuse, jury]) expect(name(room)).not.toThrow();
    for (const early of [answer(juryRound()), answer(endPhase(juryRound())), name(report)]) expect(early).toThrow("not voting on that now");
    for (const late of [answer(jury, jury.deadline!), name(jury, jury.deadline!), answer(close(jury, abstain))]) expect(late).toThrow("not voting on that now");
  });
  it("must be one of the answers or players, in a round that has a jury", () => {
    const room = endPhase(reporting());
    const { fact } = room.dealt!.questions[0]!;
    for (const [question, option] of [[fact, "__proto__"], [WHO, JURY], [WHO, "x"], ["constructor", "name"]] as const) {
      expect(() => checkVote(room, question, option, room.startedAt!)).toThrow("not one of the answers");
    }
    const without = endPhase(endPhase(started(4)));
    expect(() => checkVote(without, fact, "red", without.startedAt!)).toThrow("joins the next round");
  });
});

it("turns counted votes into one ballot and leaves out ties", () => {
  expect(ballotFrom([
    { question: "loot", option: "lamp", count: 3 },
    { question: "loot", option: "trophy", count: 40 },
    { question: "sign", option: "fish", count: 5 },
    { question: "sign", option: "key", count: 5 },
    { question: WHO, option: "p2", count: 1 },
  ])).toEqual({ picks: { loot: "trophy" }, accused: "p2" });
  expect(ballotFrom([])).toEqual(abstain);
});
