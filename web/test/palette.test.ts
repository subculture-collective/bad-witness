import { describe, expect, it } from "vitest";
import { COLORS } from "@bad-witness/game";
import { PAPER } from "../src/art/palette.ts";

type Triple = [number, number, number];
/** Full color-vision deficiency, linear RGB (Machado, Oliveira and Fernandes, 2009). */
const VISION: Record<string, Triple[]> = {
  "full color vision": [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
const times = (m: Triple[], v: Triple): Triple => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]) as Triple;

function lab(hex: string, vision: Triple[]): Triple {
  const linear = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as Triple;
  const seen = times(vision, linear).map((c) => Math.min(1, Math.max(0, c))) as Triple;
  const xyz = times([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]], seen);
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const [x, y, z] = [f(xyz[0] / 0.95047), f(xyz[1]), f(xyz[2] / 1.08883)];
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

describe.each(Object.entries(VISION))("with %s", (_name, vision) => {
  it("keeps every pair of paper colors clearly apart", () => {
    const close: string[] = [];
    COLORS.forEach((a, i) => COLORS.slice(i + 1).forEach((b) => {
      const [p, q] = [lab(PAPER[a], vision), lab(PAPER[b], vision)];
      const distance = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      if (distance < 15) close.push(`${a}/${b} ${distance.toFixed(1)}`);
    }));
    expect(close).toEqual([]);
  });
});
