import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  CONTESTED_COUNT, JURY, LOCATIONS, MAX_PLAYERS, MIN_PLAYERS, QUESTION_COUNT,
  dealCase, differences, factsAt, maxMisled, sceneFor, type Case, type Facts,
} from "../src/index.ts";

const players = (count: number) => Array.from({ length: count }, (_, i) => `p${i + 1}`);

/** Every location. `ids` is everyone with a vote: the players, and the jury in half of the cases. */
function everyCase(check: (dealt: Case, ids: string[], facts: Facts) => void): Promise<void> {
  return fc.assert(
    fc.property(fc.string(), fc.integer({ min: MIN_PLAYERS, max: MAX_PLAYERS }), fc.boolean(), fc.constantFrom(...LOCATIONS), (seed, count, jury, at) => {
      const ids = players(count);
      check(dealCase(seed, ids, { jury, at }), jury ? [...ids, JURY] : ids, factsAt(at));
    }),
    { numRuns: 2000 },
  );
}

describe("dealing a case", () => {
  it("gives the truth more innocent witnesses than any false version", async () => {
    await everyCase((dealt, ids) => {
      const innocents = ids.filter((id) => id !== dealt.accomplice);
      for (const { fact } of dealt.questions) {
        const misled = innocents.filter((id) => sceneFor(dealt, id)[fact] !== dealt.truth[fact]).length;
        expect(misled).toBeLessThanOrEqual(maxMisled(ids.length));
        expect(innocents.length - misled).toBeGreaterThan(misled);
      }
    });
  });

  it("gives every innocent player one or two wrong details, all asked about", async () => {
    await everyCase((dealt, ids) => {
      const asked = dealt.questions.map((q) => q.fact);
      for (const id of ids.filter((p) => p !== dealt.accomplice)) {
        const wrong = differences(sceneFor(dealt, id), dealt.truth);
        expect(wrong.length).toBeGreaterThanOrEqual(1);
        expect(wrong.length).toBeLessThanOrEqual(2);
        for (const fact of wrong) expect(asked).toContain(fact);
      }
    });
  });

  it("shows the accomplice the true crime, and never picks the jury for it", async () => {
    await everyCase((dealt) => {
      expect(sceneFor(dealt, dealt.accomplice)).toEqual(dealt.truth);
      expect(dealt.accomplice).not.toBe(JURY);
    });
  });

  it("puts a false version in play for exactly the contested questions", async () => {
    await everyCase((dealt, ids) => {
      const contested = Object.keys(dealt.falseVersions);
      expect(contested).toHaveLength(CONTESTED_COUNT);
      for (const fact of contested) {
        expect(ids.some((id) => dealt.altered[id]!.includes(fact as never))).toBe(true);
      }
    });
  });

  it("offers the truth and the false version without marking either", async () => {
    await everyCase((dealt, _ids, facts) => {
      expect(dealt.questions).toHaveLength(QUESTION_COUNT);
      for (const { fact, options, ...rest } of dealt.questions) {
        expect(new Set(options).size).toBe(options.length);
        expect(options).toHaveLength(Math.min(4, facts[fact]!.values.length));
        expect(options).toContain(dealt.truth[fact]);
        const falseValue = dealt.falseVersions[fact];
        if (falseValue) expect(options).toContain(falseValue);
        expect(Object.keys(rest)).toEqual(["text"]);
      }
    });
  });

  it("never shows a player two characters of the same animal", async () => {
    await everyCase((dealt, ids, facts) => {
      for (const id of ids) {
        const scene = sceneFor(dealt, id);
        const animals = Object.keys(facts).filter((fact) => facts[fact]!.distinct === "animal").map((fact) => scene[fact]);
        expect(new Set(animals).size).toBe(animals.length);
      }
    });
  });

  it("deals the same case for the same seed and players", () => {
    expect(dealCase("rainy-night", players(6))).toEqual(dealCase("rainy-night", players(6)));
  });

  it("lets some false memories be shared at six players", () => {
    const shared = Array.from({ length: 200 }, (_, i) => dealCase(`s${i}`, players(6))).filter((dealt) =>
      Object.keys(dealt.falseVersions).some(
        (fact) => Object.values(dealt.altered).filter((facts) => facts.includes(fact as never)).length === 2,
      ),
    );
    expect(shared.length).toBe(200);
  });

  it("never happens in the same place twice in a row, but can happen anywhere", () => {
    for (const notAt of LOCATIONS) {
      const places = new Set(Array.from({ length: 200 }, (_, i) => dealCase(`p${i}`, players(6), { notAt }).truth.location));
      expect([...places].sort()).toEqual(LOCATIONS.filter((id) => id !== notAt).sort());
    }
  });

  it.each([3, 9])("refuses %i players", (count) => {
    expect(() => dealCase("x", players(count))).toThrow(/needs 4 to 8 players/);
  });
});
