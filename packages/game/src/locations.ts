import { ANIMALS, COLORS, STREET_FACTS, type FactId, type Facts, type Scene } from "./facts.ts";
import ready from "./locations/index.ts";

/** Time in milliseconds and the value at that time, in order. Values ease from one stop to the next. */
export type Stops = [time: number, value: number][];
export type Moving = number | Stops;
/** Either a fixed value or the value of a fact. */
export type Choice = string | { fact: FactId };

export type Placement = { x?: Moving; y?: Moving; scale?: Moving; turn?: Moving };
/** A steady back-and-forth on top of the placement. */
export type Wave = { on: "x" | "y" | "turn"; size: number; every: number };

/** What an item looks like. `{color}` in an SVG string becomes the item's color. */
export type Drawing =
  | { svg: string }
  | { part: string; value: Choice }
  | { animal: Choice; coat: Choice; hat?: { part: string; value: Choice; color: Choice }; walk?: [from: number, until: number][] }
  | { group: true };

export type Item = {
  name: string;
  draw: Drawing;
  /** A paper color by name or fact, or any CSS color. */
  color?: Choice;
  at?: Placement;
  waves?: Wave[];
  /** When it can be seen. Always, if missing. */
  show?: [from: number, until: number][];
  /** Faces the other way. */
  flip?: boolean;
  /** How far the shadow falls. 0 is printed on the paper behind it. */
  lift?: number;
  /** Flips it, and the way it moves, around `about` when a fact has this value. */
  mirror?: { fact: FactId; is: string; about: number };
  /** Drawn on top, and moving with it. */
  holding?: Item[];
};

/** A location made of data. The scene editor (pnpm dev:web, then /editor.html) writes these files. */
export type LocationFile = {
  id: string;
  name: string;
  /** Said to people who cannot see the picture. It must not give anything away. */
  description: string;
  facts: Record<FactId, { subject: string; question: string; values: "colors" | "animals" | string[] }>;
  /** Drawings that belong to this location, by set and then by value. */
  parts: Record<string, Record<string, string>>;
  /** From back to front. */
  items: Item[];
};

const FILES = ready as unknown as LocationFile[];

/** Adds what "colors" and "animals" stand for. No two characters in a scene are the same animal. */
export function readFacts(file: LocationFile): Facts {
  return Object.fromEntries(Object.entries(file.facts).map(([id, { subject, question, values }]) => [
    id,
    values === "animals" ? { subject, question, values: ANIMALS, distinct: "animal" }
      : { subject, question, values: values === "colors" ? COLORS : values },
  ]));
}

export const STREET = "street";
export const LOCATION_FILES: Record<string, LocationFile> = Object.fromEntries(FILES.map((file) => [file.id, file]));
const FACTS: Record<string, Facts> = {
  [STREET]: STREET_FACTS,
  ...Object.fromEntries(FILES.map((file) => [file.id, readFacts(file)])),
};

export const LOCATIONS = Object.keys(FACTS);
export const factsAt = (location: string = STREET): Facts => {
  const facts = FACTS[location];
  if (!facts) throw new Error(`No such location: ${location}`);
  return facts;
};

/** The facts on which two versions of the same crime differ. */
export const differences = (a: Scene, b: Scene): FactId[] => Object.keys(factsAt(a.location)).filter((id) => a[id] !== b[id]);
