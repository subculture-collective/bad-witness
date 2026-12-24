import type { ReactNode } from "react";

const INK = "#17151b";
const eye = (x: number, y: number, r = 6) => (
  <g className="flat">
    <circle cx={x} cy={y} r={r + 4} fill="#fff" />
    <circle cx={x + 2} cy={y} r={r - 1} fill={INK} />
  </g>
);

type Head = { art: ReactNode; /** Where a hat sits. */ hat: [x: number, y: number] };

/** Heads face right, centered near the origin, about 100 units across. */
export const HEADS: Record<string, Head> = {
  raccoon: {
    hat: [0, -32],
    art: (
      <>
        <circle cx={-30} cy={-32} r={16} fill="#5d616d" />
        <circle cx={30} cy={-32} r={16} fill="#5d616d" />
        <ellipse rx={50} ry={42} fill="#9a9eab" />
        <path className="flat" d="M-46-8Q-20-26 0-10Q22-26 48-8Q38 16 16 10Q0 2-14 10Q-38 16-46-8Z" fill="#2b2932" />
        {eye(-16, -4)}{eye(24, -4)}
        <ellipse cx={8} cy={22} rx={20} ry={13} fill="#efe9dc" />
        <circle className="flat" cx={14} cy={15} r={7} fill={INK} />
      </>
    ),
  },
  pigeon: {
    hat: [0, -34],
    art: (
      <>
        <path d="M-26 20Q0 10 28 20L34 60H-34Z" fill="#3f9c86" />
        <circle r={40} fill="#8295b3" />
        <path d="M32-10L70 4L32 14Z" fill="#e7a63a" />
        <circle className="flat" cx={33} cy={-9} r={8} fill="#fff" />
        <circle className="flat" cx={12} cy={-8} r={12} fill="#f07a2a" />
        <circle className="flat" cx={13} cy={-8} r={6} fill={INK} />
      </>
    ),
  },
  frog: {
    hat: [0, -42],
    art: (
      <>
        <circle cx={-28} cy={-30} r={20} fill="#6fb544" />
        <circle cx={28} cy={-30} r={20} fill="#6fb544" />
        <ellipse rx={58} ry={38} fill="#6fb544" />
        {eye(-28, -32, 8)}{eye(28, -32, 8)}
        <path className="flat" d="M-40 8Q0 34 42 8" fill="none" stroke={INK} strokeWidth={5} strokeLinecap="round" />
        <circle className="flat" cx={-6} cy={-4} r={3} fill={INK} />
        <circle className="flat" cx={8} cy={-4} r={3} fill={INK} />
      </>
    ),
  },
  goose: {
    hat: [6, -58],
    art: (
      <>
        <path d="M-20 60Q-24 0-18-30H22Q14 0 24 60Z" fill="#f4f0e4" />
        <ellipse cx={6} cy={-34} rx={36} ry={30} fill="#f4f0e4" />
        <path d="M34-48Q74-40 82-26Q56-18 34-22Z" fill="#ef8a1f" />
        <path className="flat" d="M36-32L78-27" stroke={INK} strokeWidth={3} />
        <circle className="flat" cx={18} cy={-42} r={6} fill={INK} />
        <path className="flat" d="M8-54L26-49" stroke={INK} strokeWidth={5} strokeLinecap="round" />
      </>
    ),
  },
  possum: {
    hat: [-10, -34],
    art: (
      <>
        <circle cx={-36} cy={-32} r={17} fill="#2b2932" />
        <circle cx={12} cy={-36} r={17} fill="#2b2932" />
        <path d="M-50 0Q-46-42-6-40Q22-38 74 10Q76 22 60 24Q10 44-26 34Q-50 26-50 0Z" fill="#ece7de" />
        <path className="flat" d="M-48-6Q-42-40-6-38Q-16-16-22 8Z" fill="#a19ca3" />
        <circle className="flat" cx={8} cy={-8} r={8} fill={INK} />
        <circle className="flat" cx={11} cy={-11} r={2.5} fill="#fff" />
        <circle className="flat" cx={70} cy={13} r={9} fill="#f0809f" />
        <path className="flat" d="M20 24l5 10 5-11 5 9 5-11" fill="#fff" stroke={INK} strokeWidth={2} />
      </>
    ),
  },
  fox: {
    hat: [0, -30],
    art: (
      <>
        <path d="M-46-14L-42-66L-10-34Z" fill="#d8601c" />
        <path d="M46-14L42-66L10-34Z" fill="#d8601c" />
        <path d="M-50-14Q0-52 50-14Q44 18 12 44Q0 50-12 44Q-44 18-50-14Z" fill="#e2701f" />
        <path className="flat" d="M-48-8Q-26 6-8 42Q-40 24-48-8ZM48-8Q26 6 8 42Q40 24 48-8Z" fill="#fbf3e2" />
        {eye(-18, -8, 5)}{eye(18, -8, 5)}
        <circle className="flat" cy={38} r={8} fill={INK} />
      </>
    ),
  },
  walrus: {
    hat: [0, -40],
    art: (
      <>
        <ellipse rx={56} ry={48} fill="#8c5b48" />
        <path d="M-18 24L-14 80L-2 26ZM18 24L14 80L2 26Z" fill="#fffbee" />
        <ellipse cx={-18} cy={18} rx={25} ry={19} fill="#c4957b" />
        <ellipse cx={18} cy={18} rx={25} ry={19} fill="#c4957b" />
        <ellipse className="flat" cy={2} rx={12} ry={8} fill={INK} />
        <g className="flat" fill={INK}>
          <circle cx={-28} cy={-16} r={5} /><circle cx={28} cy={-16} r={5} />
          {[-26, -14, 14, 26].map((x) => <circle key={x} cx={x} cy={18} r={2.5} />)}
        </g>
      </>
    ),
  },
  crocodile: {
    hat: [-14, -36],
    art: (
      <>
        <circle cx={-2} cy={-30} r={17} fill="#2f7048" />
        <path d="M-52 6Q-52-34-14-34Q14-32 30-10L92-6Q104 2 98 14L92 18H-20Q-52 30-52 6Z" fill="#37835a" />
        <path className="flat" d="M22 17l8 13 8-13 8 13 8-13 8 13 8-13 8 13 8-13" fill="#fff" stroke={INK} strokeWidth={2} />
        <path className="flat" d="M8 16H96" stroke={INK} strokeWidth={4} />
        {eye(0, -30, 6)}
        <circle className="flat" cx={90} cy={-1} r={4} fill={INK} />
      </>
    ),
  },
  rabbit: {
    hat: [0, -30],
    art: (
      <>
        <ellipse cx={-20} cy={-68} rx={14} ry={42} fill="#dcc7a8" transform="rotate(-8 -20 -68)" />
        <ellipse cx={18} cy={-68} rx={14} ry={42} fill="#dcc7a8" transform="rotate(10 18 -68)" />
        <ellipse className="flat" cx={-20} cy={-66} rx={6} ry={30} fill="#f0a4b0" transform="rotate(-8 -20 -66)" />
        <ellipse className="flat" cx={18} cy={-66} rx={6} ry={30} fill="#f0a4b0" transform="rotate(10 18 -66)" />
        <circle r={42} fill="#dcc7a8" />
        {eye(-14, -6)}{eye(18, -6)}
        <path className="flat" d="M-4 10h14l-7 8z" fill="#ee7f96" />
        <path className="flat" d="M-6 21H3V38H-6ZM3 21H12V38H3Z" fill="#fff" stroke={INK} strokeWidth={2} />
      </>
    ),
  },
  moose: {
    hat: [0, -42],
    art: (
      <>
        <path d="M-22-34Q-60-30-70-60L-96-54L-92-76L-110-88L-86-92L-84-112L-62-92Q-40-84-14-46Z" fill="#c39a5e" />
        <path d="M22-34Q60-30 70-60L96-54L92-76L110-88L86-92L84-112L62-92Q40-84 14-46Z" fill="#c39a5e" />
        <path d="M-34-40Q0-58 34-40Q38 0 34 34Q24 58 0 58Q-24 58-34 34Q-38 0-34-40Z" fill="#754e35" />
        <ellipse cy={34} rx={36} ry={25} fill="#9c7353" />
        {eye(-16, -14)}{eye(16, -14)}
        <ellipse className="flat" cx={-13} cy={30} rx={5} ry={7} fill={INK} />
        <ellipse className="flat" cx={13} cy={30} rx={5} ry={7} fill={INK} />
      </>
    ),
  },
};

export function AnimalHead({ animal }: { animal: string }) {
  return <>{HEADS[animal]?.art}</>;
}
