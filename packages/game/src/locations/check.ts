import { QUESTION_COUNT } from "../case.ts";
import { ANIMALS, COLORS, type FactId } from "../facts.ts";
import { readFacts, type Choice, type Item, type LocationFile, type Moving } from "../locations.ts";

const MIN_FACTS = 20;
const list = (values: readonly string[]) => values.map((v) => `"${v}"`).join(", ");
const words = (text: string) => ` ${text.toLowerCase().replace(/[^a-z0-9']+/g, " ").trim()} `;
const inOrder = (times: readonly number[]) => times.every((time, i) => i === 0 || time > times[i - 1]!);

export function* everyItem(items: readonly Item[]): Generator<Item> {
  for (const item of items) {
    yield item;
    yield* everyItem(item.holding ?? []);
  }
}

/**
 * What is wrong with a location, in words for the person who made it. Empty when
 * nothing is. Whether people can see each fact is measured from pictures instead,
 * in web/src/art/visible.ts.
 *
 * `shared` holds the values each set of shared drawings covers.
 */
export function checkLocation(file: LocationFile, shared: Record<string, readonly string[]>): string[] {
  const problems: string[] = [];
  const facts = readFacts(file);
  const ids = Object.keys(facts);
  const used = new Set<FactId>();

  if (!/^[a-z][a-z-]*$/.test(file.id)) problems.push("The location's ID may only have lowercase letters and dashes.");
  if (!file.name.trim()) problems.push("The location needs a name.");
  if (!file.description.trim()) problems.push("The location needs a description for people who cannot see it.");

  if (ids.length < MIN_FACTS) problems.push(`There are ${ids.length} facts. A location needs at least ${MIN_FACTS}.`);
  const perSubject = Object.values(Object.groupBy(ids, (id) => facts[id]!.subject));
  if (perSubject.reduce((sum, group) => sum + Math.min(2, group!.length), 0) < QUESTION_COUNT) {
    problems.push(`A round asks ${QUESTION_COUNT} questions and at most two about one subject, so more subjects are needed.`);
  }
  const said = [...ANIMALS, ...COLORS, ...Object.values(file.facts).flatMap(({ values }) => (Array.isArray(values) ? values : []))];
  for (const id of ids) {
    const { subject, question, values } = facts[id]!;
    if (!/^[a-z][A-Za-z0-9]*$/.test(id) || id === "location") problems.push(`"${id}" cannot be a fact's ID. Use letters and digits, starting with a lowercase letter.`);
    if (!subject.trim()) problems.push(`${id} needs a subject.`);
    if (!question.endsWith("?")) problems.push(`${id} needs a question that ends with a question mark.`);
    if (values.length < 2 || new Set(values).size !== values.length || values.some((v) => !v.trim())) problems.push(`${id} needs at least two answers, all different.`);
    // One question must not answer another.
    const giveaway = said.find((value) => words(question).includes(words(value)));
    if (giveaway) problems.push(`The question for ${id} says "${giveaway}", which is an answer. Name things by their part in the crime.`);
  }

  for (const item of everyItem(file.items)) {
    const wrong = (text: string) => problems.push(`${item.name || "An item without a name"}: ${text}`);
    /** The values a choice can have. */
    const values = (choice: Choice): readonly string[] => {
      if (typeof choice === "string") return [choice];
      used.add(choice.fact);
      if (!facts[choice.fact]) wrong(`there is no fact "${choice.fact}".`);
      return facts[choice.fact]?.values ?? [];
    };
    const part = (set: string, value: Choice) => {
      const missing = values(value).filter((v) => file.parts[set]?.[v] === undefined && !shared[set]?.includes(v));
      if (missing.length) wrong(`the set "${set}" has no drawing for ${list(missing)}.`);
    };
    const color = (choice: Choice) => {
      if (typeof choice !== "string" && values(choice).some((v) => !(COLORS as readonly string[]).includes(v))) wrong(`"${choice.fact}" is not a color.`);
    };
    const moving = (name: string, value: Moving | undefined) => {
      if (Array.isArray(value) && (value.length === 0 || !inOrder(value.map(([time]) => time)))) wrong(`the stops for ${name} must be in order of time.`);
    };
    const spans = (name: string, value: [number, number][] | undefined) => {
      if (value && !inOrder(value.flat())) wrong(`the times for ${name} must be in order.`);
    };

    if (!item.name.trim()) wrong("it needs one.");
    const { draw, at = {} } = item;
    if ("part" in draw) part(draw.part, draw.value);
    if ("animal" in draw) {
      if (values(draw.animal).some((v) => !(ANIMALS as readonly string[]).includes(v))) wrong("its animal has no drawing.");
      color(draw.coat);
      if (draw.hat) {
        part(draw.hat.part, draw.hat.value);
        color(draw.hat.color);
      }
      spans("walking", draw.walk);
    }
    if (item.color) color(item.color);
    if (item.mirror && !values({ fact: item.mirror.fact }).includes(item.mirror.is)) wrong(`it flips when ${item.mirror.fact} is "${item.mirror.is}", which never happens.`);
    for (const [name, value] of Object.entries(at)) moving(name, value);
    spans("being seen", item.show);
  }

  for (const id of ids) if (!used.has(id)) problems.push(`Nothing in the picture shows ${id}.`);
  return problems;
}
