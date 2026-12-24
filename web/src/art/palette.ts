import type { COLORS } from "@bad-witness/game";

export type ColorName = (typeof COLORS)[number];

/** Chosen to stay apart in lightness as well as hue. palette.test.ts checks them for color-blind players. */
export const PAPER: Record<ColorName, string> = {
  white: "#fbf7ec",
  yellow: "#f7d021",
  orange: "#f0851b",
  pink: "#f7a8c9",
  red: "#e02134",
  green: "#3fa35a",
  blue: "#2f74d8",
  purple: "#6a2f9b",
  brown: "#805018",
  black: "#17151b",
};

export const paper = (name: string): string => PAPER[name as ColorName] ?? "#ff00ff";
