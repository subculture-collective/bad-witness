import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkLocation, factsAt, LOCATION_FILES, STREET, type LocationFile } from "@bad-witness/game";
import { format } from "../../packages/game/src/locations/format.ts";
import { idsIn, indexOf } from "../editor-files.ts";
import { SHARED_VALUES } from "../src/art/Drawn.tsx";

const files = Object.values(LOCATION_FILES);

describe("locations", () => {
  it.each(files.map((file) => [file.id, file] as const))("%s has nothing wrong with it", (_id, file) => {
    expect(checkLocation(file, SHARED_VALUES)).toEqual([]);
  });

  it("have different IDs, none of them the street's", () => {
    expect(new Set([STREET, ...files.map((file) => file.id)]).size).toBe(files.length + 1);
    expect(Object.keys(factsAt(STREET)).length).toBeGreaterThanOrEqual(20);
  });

  /** Breaks the platform in one way and returns what the check says. */
  const broken = (change: (file: LocationFile) => void): string[] => {
    const file = structuredClone(LOCATION_FILES.platform!);
    change(file);
    return checkLocation(file, SHARED_VALUES);
  };
  const item = (file: LocationFile, name: string) => file.items.find((i) => i.name === name)!;

  it.each<[string, (file: LocationFile) => void, string]>([
    ["a missing drawing", (f) => { delete f.parts.posters!.whale; }, 'Poster: the set "posters" has no drawing for "whale".'],
    ["a fact nothing shows", (f) => { f.facts.weather = { subject: "station", question: "What was the weather?", values: ["rain", "snow"] }; }, "Nothing in the picture shows weather."],
    ["an unknown fact", (f) => { item(f, "Snack machine").color = { fact: "nothing" }; }, 'Snack machine: there is no fact "nothing".'],
    ["a color that is not one", (f) => { item(f, "Snack machine").color = { fact: "cargo" }; }, 'Snack machine: "cargo" is not a color.'],
    ["an animal that is not one", (f) => { item(f, "Thief on foot").draw = { animal: "whale", coat: "red" }; }, "Thief on foot: its animal has no drawing."],
    ["stops out of order", (f) => { item(f, "Cat").at = { x: [[500, 1], [200, 2]] }; }, "Cat: the stops for x must be in order of time."],
    ["a question that gives an answer away", (f) => { f.facts.thiefCoat!.question = "What color was the raccoon's coat? A raccoon?"; }, 'The question for thiefCoat says "raccoon", which is an answer. Name things by their part in the crime.'],
    ["the same answer twice", (f) => { f.facts.cargo!.values = ["piano", "piano"]; }, "cargo needs at least two answers, all different."],
    ["too few facts", (f) => { for (const id of Object.keys(f.facts).slice(0, 7)) delete f.facts[id]; }, "There are 19 facts. A location needs at least 20."],
    ["too few subjects", (f) => { for (const fact of Object.values(f.facts)) fact.subject = "all"; }, "A round asks 6 questions and at most two about one subject, so more subjects are needed."],
  ])("reports %s", (_what, change, expected) => {
    expect(broken(change)).toContain(expected);
  });
});

describe("the folder of locations", () => {
  const folder = "packages/game/src/locations/";
  const ids = readdirSync(folder).filter((name) => name.endsWith(".json")).map((name) => name.slice(0, -5));

  it("holds only finished locations, all of them listed", () => {
    const index = readFileSync(`${folder}index.ts`, "utf8");
    expect(idsIn(index).sort()).toEqual(ids.sort());
    expect(index).toBe(indexOf(idsIn(index)));
    expect(files.map(({ id }) => id).sort()).toEqual(ids);
  });

  it.each(ids)("holds %s as the editor would write it", (id) => {
    const text = readFileSync(`${folder}${id}.json`, "utf8");
    expect(text).toBe(`${format(JSON.parse(text))}\n`);
  });
});
