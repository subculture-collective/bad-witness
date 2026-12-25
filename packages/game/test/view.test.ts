import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ANIMALS, dealCase, JURY, sceneFor, viewFor, type Audience, type Room } from "../src/index.ts";
import { endPhase, started } from "./helpers.ts";

/** Every state of a round before the replay, with some picks and votes made. */
function secretStates(seed: string, count: number, jury: boolean): Room[] {
  const role = started(count, seed, jury);
  const watch = endPhase(role);
  const report = endPhase(watch);
  const { fact, options } = report.dealt!.questions[0]!;
  const picked: Room = { ...report, picks: { p1: { [fact]: options[0]! } } };
  const accuse = endPhase(picked);
  const accused: Room = { ...accuse, accusations: { p1: "p2" } };
  return [role, watch, report, picked, accuse, accused, ...(jury ? [endPhase(accused)] : [])];
}

const everyRound = (check: (room: Room) => void): Promise<void> =>
  fc.assert(
    fc.property(fc.string(), fc.integer({ min: 4, max: 8 }), fc.boolean(), (seed, count, jury) => secretStates(seed, count, jury).forEach(check)),
    { numRuns: 300 },
  );

describe("what may leave the server before the replay", () => {
  it("shows an innocent player and the jury exactly what they would see if their version were true", async () => {
    await everyRound((room) => {
      const dealt = room.dealt!;
      const voters = Object.keys(dealt.altered);
      for (const id of voters.filter((p) => p !== dealt.accomplice)) {
        const other = room.roundPlayers.find((p) => p !== id && p !== dealt.accomplice)!;
        const imagined: Room = {
          ...room,
          dealt: {
            ...dealt,
            truth: sceneFor(dealt, id),
            accomplice: other,
            falseVersions: {},
            altered: Object.fromEntries(voters.map((p) => [p, []])),
          },
        };
        const audience: Audience = id === JURY ? { kind: "jury" } : { kind: "player", id };
        expect(viewFor(room, audience)).toEqual(viewFor(imagined, audience));
      }
    });
  });

  it("shows the stage nothing that depends on the case beyond the questions", async () => {
    await everyRound((room) => {
      const swapped = { ...dealCase("unrelated", room.roundPlayers, { jury: room.juryCode !== null }), questions: room.dealt!.questions };
      expect(viewFor(room, { kind: "stage" })).toEqual(viewFor({ ...room, dealt: swapped }, { kind: "stage" }));
    });
  });

  it("holds the questions back until the crime is over", async () => {
    await everyRound((room) => {
      const early = room.phase === "role" || room.phase === "watch";
      for (const audience of [{ kind: "stage" } as const, { kind: "jury" } as const, { kind: "player", id: room.dealt!.accomplice } as const]) {
        expect(viewFor(room, audience).questions.length).toBe(early ? 0 : 6);
      }
    });
  });

  it("sends a scene only while the crime plays", async () => {
    await everyRound((room) => {
      for (const id of room.roundPlayers) {
        expect(viewFor(room, { kind: "player", id }).me!.scene !== null).toBe(room.phase === "watch");
      }
    });
  });

  it("shows viewers one shared version, and never the players' picks or votes", async () => {
    await everyRound((room) => {
      const view = viewFor(room, { kind: "jury" });
      expect(view.picks).toEqual({});
      expect(view.voted).toEqual([]);
      const playing = room.juryCode !== null && (room.phase === "watch" || room.phase === "report");
      expect(view.me?.scene ?? null).toEqual(playing ? sceneFor(room.dealt!, JURY) : null);
    });
  });
});

describe("the accomplice's case file", () => {
  it("lists true and false answers during the report, without names", async () => {
    await everyRound((room) => {
      const { accomplice, truth, falseVersions } = room.dealt!;
      const file = viewFor(room, { kind: "player", id: accomplice }).me!.caseFile;
      if (room.phase !== "report") return expect(file).toBeNull();
      for (const entry of file!) {
        expect(entry).toEqual({ fact: entry.fact, truth: truth[entry.fact], falseVersion: falseVersions[entry.fact] ?? null });
      }
    });
  });
});

it("reveals everyone's version at the replay", () => {
  const replay = viewFor(endPhase(secretStates("end", 6, true).at(-1)!), { kind: "stage" }).replay!;
  expect(Object.keys(replay.scenes)).toHaveLength(7);
  expect(replay.scenes[JURY]).not.toEqual(replay.truth);
  expect(replay.scenes[replay.accomplice]).toEqual(replay.truth);
  expect(ANIMALS).toContain(replay.truth.thiefAnimal);
});
