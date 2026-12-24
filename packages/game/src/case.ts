import { FACT_IDS, factOf, type FactId, type Scene } from "./facts.ts";
import { createRng, type Rng } from "./rng.ts";

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 8;
export const QUESTION_COUNT = 6;
export const CONTESTED_COUNT = 4;
const MAX_PER_SUBJECT = 2;
const MAX_OPTIONS = 4;

export type Question = { fact: FactId; text: string; options: string[] };

/** The full secret record of one round. Never send this to a client. */
export type Case = {
  truth: Scene;
  accomplice: string;
  questions: Question[];
  /** False value in play for each contested fact. */
  falseVersions: Partial<Record<FactId, string>>;
  /** Which facts each player saw wrongly. Empty for the accomplice. */
  altered: Record<string, FactId[]>;
};

/** Most innocent players who may see a false version of the same fact. */
export function maxMisled(playerCount: number): number {
  return Math.floor((playerCount - 2) / 2);
}

export function dealCase(seed: string, playerIds: readonly string[]): Case {
  const count = playerIds.length;
  if (count < MIN_PLAYERS || count > MAX_PLAYERS) {
    throw new Error(`A round needs ${MIN_PLAYERS} to ${MAX_PLAYERS} players, got ${count}`);
  }
  if (new Set(playerIds).size !== count) throw new Error("Player ids must be unique");

  const rng = createRng(seed);
  const truth = buildScene(rng);
  const accomplice = rng.pick(playerIds);
  const innocents = playerIds.filter((id) => id !== accomplice);
  const asked = pickFacts(rng);
  const contested = rng.shuffle(asked).slice(0, CONTESTED_COUNT);
  const falseVersions = pickFalseVersions(rng, truth, contested);
  const altered = dealAlterations(rng, playerIds, innocents, contested);
  const questions = asked.map((fact) => buildQuestion(rng, truth, falseVersions, fact));
  return { truth, accomplice, questions, falseVersions, altered };
}

/** The crime as one player saw it. */
export function sceneFor(dealt: Case, playerId: string): Scene {
  const altered = dealt.altered[playerId];
  if (!altered) throw new Error(`No such player in this case: ${playerId}`);
  const scene = { ...dealt.truth };
  for (const fact of altered) scene[fact] = dealt.falseVersions[fact] as string;
  return scene;
}

function buildScene(rng: Rng): Scene {
  const scene = {} as Scene;
  const used = new Map<string, Set<string>>();
  for (const id of FACT_IDS) {
    const { values, distinct } = factOf(id);
    const taken = distinct ? (used.get(distinct) ?? new Set<string>()) : new Set<string>();
    const value = rng.pick(values.filter((v) => !taken.has(v)));
    scene[id] = value;
    if (distinct) used.set(distinct, taken.add(value));
  }
  return scene;
}

function pickFacts(rng: Rng): FactId[] {
  const perSubject = new Map<string, number>();
  const picked: FactId[] = [];
  for (const id of rng.shuffle(FACT_IDS)) {
    const { subject } = factOf(id);
    const used = perSubject.get(subject) ?? 0;
    if (used >= MAX_PER_SUBJECT) continue;
    perSubject.set(subject, used + 1);
    picked.push(id);
    if (picked.length === QUESTION_COUNT) return picked;
  }
  throw new Error("Not enough facts to fill a report");
}

function pickFalseVersions(rng: Rng, truth: Scene, contested: readonly FactId[]): Partial<Record<FactId, string>> {
  const out: Partial<Record<FactId, string>> = {};
  for (const id of contested) {
    const { values, distinct } = factOf(id);
    const taken = new Set([truth[id]]);
    if (distinct) {
      for (const other of FACT_IDS) {
        if (factOf(other).distinct !== distinct) continue;
        taken.add(truth[other]);
        const otherFalse = out[other];
        if (otherFalse) taken.add(otherFalse);
      }
    }
    out[id] = rng.pick(values.filter((v) => !taken.has(v)));
  }
  return out;
}

/** Gives every innocent player one or two wrong details, within maxMisled. */
function dealAlterations(
  rng: Rng,
  playerIds: readonly string[],
  innocents: readonly string[],
  contested: readonly FactId[],
): Record<string, FactId[]> {
  const cap = maxMisled(playerIds.length);
  const sizes = contested.map(() => 1);
  const ceiling = Math.min(innocents.length * 2, cap * contested.length);
  const target = Math.max(sizes.length, innocents.length + rng.int(ceiling - innocents.length + 1));
  for (let total = sizes.length; total < target; total++) {
    const open = sizes.flatMap((size, index) => (size < cap ? [index] : []));
    const index = rng.pick(open);
    sizes[index] = (sizes[index] as number) + 1;
  }

  const altered: Record<string, FactId[]> = Object.fromEntries(playerIds.map((id) => [id, []]));
  contested.forEach((fact, index) => {
    // Least-burdened players first keeps everyone within one of each other.
    const order = rng.shuffle(innocents).sort((a, b) => altered[a]!.length - altered[b]!.length);
    for (const id of order.slice(0, sizes[index])) altered[id]!.push(fact);
  });
  return altered;
}

function buildQuestion(rng: Rng, truth: Scene, falseVersions: Partial<Record<FactId, string>>, fact: FactId): Question {
  const { question, values } = factOf(fact);
  const falseValue = falseVersions[fact];
  const required = falseValue ? [truth[fact], falseValue] : [truth[fact]];
  const fillers = rng.shuffle(values.filter((v) => !required.includes(v)));
  const options = rng.shuffle([...required, ...fillers].slice(0, MAX_OPTIONS));
  return { fact, text: question, options };
}
