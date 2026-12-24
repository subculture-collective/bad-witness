import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ANIMALS, dealCase, sceneFor, viewFor, type Room } from "../src/index.ts";
import { endPhase, started } from "./helpers.ts";

/** Every state of a round before the replay, with some picks and votes made. */
function secretStates(seed: string, count: number): Room[] {
  const role = started(count, seed);
  const watch = endPhase(role);
  const report = endPhase(watch);
  const { fact, options } = report.dealt!.questions[0]!;
  const picked: Room = { ...report, picks: { p1: { [fact]: options[0]! } } };
  const accuse = endPhase(picked);
  return [role, watch, report, picked, accuse, { ...accuse, accusations: { p1: "p2" } }];
}

const everyRound = (check: (room: Room) => void): Promise<void> =>
  fc.assert(
    fc.property(fc.string(), fc.integer({ min: 4, max: 8 }), (seed, count) => secretStates(seed, count).forEach(check)),
    { numRuns: 300 },
  );

describe("what may leave the server before the replay", () => {
  it("shows an innocent player exactly what they would see if their version were true", async () => {
    await everyRound((room) => {
      const dealt = room.dealt!;
      for (const id of room.roundPlayers.filter((p) => p !== dealt.accomplice)) {
        const other = room.roundPlayers.find((p) => p !== id && p !== dealt.accomplice)!;
        const imagined: Room = {
          ...room,
          dealt: {
            ...dealt,
            truth: sceneFor(dealt, id),
            accomplice: other,
            falseVersions: {},
            altered: Object.fromEntries(room.roundPlayers.map((p) => [p, []])),
          },
        };
        const audience = { kind: "player", id } as const;
        expect(viewFor(room, audience)).toEqual(viewFor(imagined, audience));
      }
    });
  });

  it("shows the stage nothing that depends on the case beyond the questions", async () => {
    await everyRound((room) => {
      const swapped = { ...dealCase("unrelated", room.roundPlayers), questions: room.dealt!.questions };
      expect(viewFor(room, { kind: "stage" })).toEqual(viewFor({ ...room, dealt: swapped }, { kind: "stage" }));
    });
  });

  it("holds the questions back until the crime is over", async () => {
    await everyRound((room) => {
      const early = room.phase === "role" || room.phase === "watch";
      for (const audience of [{ kind: "stage" } as const, { kind: "player", id: room.dealt!.accomplice } as const]) {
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
  const replay = viewFor(endPhase(secretStates("end", 6)[4]!), { kind: "stage" }).replay!;
  expect(Object.keys(replay.scenes)).toHaveLength(6);
  expect(replay.scenes[replay.accomplice]).toEqual(replay.truth);
  expect(ANIMALS).toContain(replay.truth.thiefAnimal);
});
