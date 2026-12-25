import type { ReactNode } from "react";
import { AnimalHead, HEADS } from "./animals.tsx";

export const CRIME_MS = 20_000;
/** Paper moves by hand: 15 pictures a second, which is also easy on phones. */
export const FRAME_MS = 1_000 / 15;
export const INK = "#17151b";
export const CREAM = "#fbf3e2";

/** Value at time t along [time, value] stops, easing between them. */
export function along(t: number, stops: readonly (readonly [number, number])[]): number {
  const first = stops[0]!;
  if (t <= first[0]) return first[1];
  for (let i = 1; i < stops.length; i++) {
    const [t1, v1] = stops[i]!;
    if (t > t1) continue;
    const [t0, v0] = stops[i - 1]!;
    const x = (t - t0) / (t1 - t0);
    return v0 + (v1 - v0) * (x * x * (3 - 2 * x));
  }
  return stops.at(-1)![1];
}

export const at = (x: number, y: number, extra = "") => `translate(${x.toFixed(1)} ${y.toFixed(1)}) ${extra}`;

/** A cutout with its shadow on the paper behind it. */
export function Cut({ children, lift = 7 }: { children: ReactNode; lift?: number }) {
  return (
    <>
      <g className="shadow" transform={`translate(${lift} ${lift + 2})`}>{children}</g>
      {children}
    </>
  );
}

export type FigureProps = {
  animal: string;
  coat: string;
  /** Milliseconds, or null when standing still. */
  walk: number | null;
  hat?: ReactNode;
  children?: ReactNode;
};

/** Stands with its feet on the origin, about 300 units tall. */
export function Figure({ animal, coat, walk, hat, children }: FigureProps) {
  const step = walk === null ? 0 : Math.sin(walk / 95);
  const [hatX, hatY] = HEADS[animal]?.hat ?? [0, 0];
  return (
    <g transform={`translate(0 ${-Math.abs(step) * 7}) rotate(${step * 2.5})`}>
      <Cut>
        <rect x={-32} y={-62} width={22} height={60} rx={6} fill="#3b3748" transform={`rotate(${step * 24} -21 -60)`} />
        <rect x={10} y={-62} width={22} height={60} rx={6} fill="#3b3748" transform={`rotate(${-step * 24} 21 -60)`} />
        <path d="M-40-196Q0-212 40-196L62-44H-62Z" fill={coat} />
        <path className="flat" d="M0-200V-46" stroke={INK} strokeWidth={3} />
        <path d="M-34-200L0-150L34-200L14-208H-14Z" fill={CREAM} />
        <g transform="translate(0 -236)"><AnimalHead animal={animal} /></g>
        {hat && <g transform={at(hatX, -236 + hatY)}>{hat}</g>}
      </Cut>
      {children}
    </g>
  );
}
