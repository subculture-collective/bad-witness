/**
 * Everything in a scene that can differ and be asked about.
 *
 * Questions name people by their part in the crime ("the thief"), never by a
 * fact that can change ("the raccoon"), so one question cannot answer another.
 */
export const COLORS = [
  "white", "yellow", "orange", "pink", "red", "green", "blue", "purple", "brown", "black",
] as const;

export const ANIMALS = [
  "raccoon", "pigeon", "frog", "goose", "possum", "fox", "walrus", "crocodile", "rabbit", "moose",
] as const;

export type FactDefinition = {
  subject: string;
  question: string;
  values: readonly string[];
  /** Facts in the same group never share a value within one scene. */
  distinct?: string;
};

/** The first location, drawn in web/src/art/Street.tsx. Others are files in locations/. */
export const STREET_FACTS = {
  thiefAnimal: { subject: "thief", question: "What animal was the thief?", values: ANIMALS, distinct: "animal" },
  thiefCoat: { subject: "thief", question: "What color was the thief's coat?", values: COLORS },
  thiefHat: { subject: "thief", question: "What was the thief wearing on their head?", values: ["fedora", "beanie", "top hat", "shower cap", "traffic cone", "bowler hat"] },
  thiefHatColor: { subject: "thief", question: "What color was the thing on the thief's head?", values: COLORS },
  thiefTool: { subject: "thief", question: "What did the thief use to get in?", values: ["crowbar", "plunger", "baguette", "fishing rod", "golf club"] },
  loot: { subject: "loot", question: "What was stolen?", values: ["diamond", "trophy", "whole ham", "accordion", "goldfish bowl", "lamp"] },
  bagColor: { subject: "loot", question: "What color was the thief's bag?", values: COLORS },
  keeperAnimal: { subject: "keeper", question: "What animal was the shopkeeper?", values: ANIMALS, distinct: "animal" },
  keeperDoing: { subject: "keeper", question: "What was the shopkeeper doing when the thief came in?", values: ["sleeping", "reading", "eating noodles", "on the phone", "knitting"] },
  keeperApron: { subject: "keeper", question: "What color was the shopkeeper's apron?", values: COLORS },
  passerbyAnimal: { subject: "passerby", question: "What animal walked past the shop?", values: ANIMALS, distinct: "animal" },
  passerbyCarrying: { subject: "passerby", question: "What was the passerby carrying?", values: ["balloon", "ladder", "cake", "cello case", "potted plant"] },
  umbrellaColor: { subject: "passerby", question: "What color was the passerby's umbrella?", values: COLORS },
  getaway: { subject: "getaway", question: "What did the thief escape in?", values: ["taxi", "ice cream van", "scooter", "shopping cart", "rowing boat"] },
  getawayColor: { subject: "getaway", question: "What color was the getaway vehicle?", values: COLORS },
  getawaySide: { subject: "getaway", question: "Which way did the thief escape?", values: ["left", "right"] },
  awningColor: { subject: "street", question: "What color was the shop's awning?", values: COLORS },
  doorColor: { subject: "street", question: "What color was the shop door?", values: COLORS },
  sign: { subject: "street", question: "What was on the sign above the shop?", values: ["fish", "crown", "boot", "teapot", "key"] },
  clock: { subject: "street", question: "What time was on the clock?", values: ["3 o'clock", "6 o'clock", "9 o'clock", "12 o'clock"] },
  birds: { subject: "street", question: "How many birds sat on the wire?", values: ["one", "two", "three", "four", "five"] },
  bin: { subject: "street", question: "What was sticking out of the trash can?", values: ["fish bone", "guitar", "mannequin leg", "umbrella", "flowers"] },
} as const satisfies Record<string, FactDefinition>;
export type StreetScene = Record<keyof typeof STREET_FACTS, string>;

export type FactId = string;
export type Facts = Record<FactId, FactDefinition>;
/** What happened, by fact, and where. Rounds from before there were locations have none. */
export type Scene = Record<FactId, string> & { location?: string };
