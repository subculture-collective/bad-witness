import type { ReactNode } from "react";

const INK = "#17151b";
const CREAM = "#fbf3e2";
type Colored = (fill: string) => ReactNode;

/** Worn on a head. The origin is the middle of the brim. */
export const HATS: Record<string, Colored> = {
  fedora: (c) => (<><path d="M-34 0Q-36-46-12-44Q0-36 12-44Q36-46 34 0Z" fill={c} /><path className="flat" d="M-34-12H34V0H-34Z" fill={INK} stroke={CREAM} strokeWidth={2} /><ellipse cy={2} rx={62} ry={10} fill={c} /></>),
  beanie: (c) => (<><path d="M-42 6Q-44-48 0-48Q44-48 42 6Z" fill={c} /><rect x={-46} y={-8} width={92} height={20} rx={8} fill={c} /><circle cy={-52} r={14} fill={CREAM} /></>),
  "top hat": (c) => (<><path d="M-34 0L-38-84H38L34 0Z" fill={c} /><path className="flat" d="M-35-20H35L34-4H-34Z" fill={CREAM} stroke={INK} strokeWidth={2} /><ellipse cy={2} rx={58} ry={9} fill={c} /></>),
  "shower cap": (c) => (<><path d="M-50 8Q-62-52 0-54Q62-52 50 8Z" fill={c} /><path d="M-54 8q9-14 18 0q9-14 18 0q9-14 18 0q9-14 18 0q9-14 18 0q9-14 18 0v8H-54Z" fill={c} /><g className="flat" fill={CREAM} stroke={INK} strokeWidth={1.5}><circle cx={-24} cy={-22} r={6} /><circle cx={4} cy={-36} r={6} /><circle cx={26} cy={-16} r={6} /></g></>),
  "traffic cone": (c) => (<><path d="M-10-96H10L34 0H-34Z" fill={c} /><path className="flat" d="M-20-56H20L26-32H-26Z" fill={CREAM} stroke={INK} strokeWidth={2} /><rect x={-50} y={-4} width={100} height={14} rx={4} fill={c} /></>),
  "bowler hat": (c) => (<><path d="M-36 0Q-38-50 0-50Q38-50 36 0Z" fill={c} /><path className="flat" d="M-36-10H36V0H-36Z" fill={CREAM} stroke={INK} strokeWidth={2} /><path d="M-56-6Q0 14 56-6Q54 12 0 12Q-54 12-56-6Z" fill={c} /></>),
};

/** Held upright. The origin is the grip. */
export const TOOLS: Record<string, ReactNode> = {
  crowbar: <path d="M-6 40V-70Q-6-92 16-92L30-86L26-74Q8-80 8-66V40Z" fill="#8d939f" />,
  plunger: (<><rect x={-5} y={-60} width={10} height={100} fill="#d9a869" /><path d="M-30-58Q-28-92 0-92Q28-92 30-58Z" fill="#d0443a" /></>),
  baguette: (<><rect x={-13} y={-94} width={26} height={136} rx={13} fill="#dfa24e" /><path className="flat" d="M-8-70l16 10M-8-44l16 10M-8-18l16 10M-8 8l16 10" stroke="#fbe3b0" strokeWidth={5} /></>),
  "fishing rod": (<><path d="M-4 44L-2-128H3L5 44Z" fill="#a4713f" /><path className="flat" d="M0-128Q50-120 54-60" fill="none" stroke={CREAM} strokeWidth={3} /><path className="flat" d="M54-60q8 14-4 16" fill="none" stroke="#c9ced8" strokeWidth={4} /><circle cx={9} cy={16} r={10} fill="#8d939f" /></>),
  "golf club": (<><rect x={-4} y={-90} width={8} height={132} fill="#c9ced8" /><path d="M-6-104H34Q42-92 28-84H-6Z" fill="#5b616e" /></>),
};

/** Stolen goods, centered on the origin, about 90 units across. */
export const LOOT: Record<string, ReactNode> = {
  diamond: (<><path d="M-44-14L-24-38H24L44-14L0 42Z" fill="#a9ecf4" /><path className="flat" d="M-44-14H44M-24-38L-14-14L0 42L14-14L24-38M-14-14L0-38L14-14" fill="none" stroke="#3a94a8" strokeWidth={3} /></>),
  trophy: (<><path d="M-28-28Q-56-28-48-6Q-42 8-22 6M28-28Q56-28 48-6Q42 8 22 6" fill="none" stroke="#e9b62c" strokeWidth={8} /><path d="M-30-42H30Q32 10 0 14Q-32 10-30-42Z" fill="#f4c838" /><path d="M-6 12H6V28H-6ZM-26 26H26V42H-26Z" fill="#8a5a2a" /></>),
  "whole ham": (<><path d="M-44 6Q-40-36 2-34Q36-32 38 0Q36 34-4 36Q-40 36-44 6Z" fill="#e58a86" /><path d="M32-12L58-22Q66-30 70-20Q78-16 70-8L38 6Z" fill={CREAM} /><path className="flat" d="M-26-14L10 20M-6-24L24 6M-34 6L-10 28" stroke="#a8433f" strokeWidth={4} /></>),
  accordion: (<><rect x={-52} y={-34} width={26} height={68} rx={4} fill="#a8263a" /><path d="M-26-30l9 6 9-6 9 6 9-6 8 6 8-6V30l-8-6-8 6-9-6-9 6-9-6-9 6Z" fill={CREAM} /><rect x={26} y={-34} width={26} height={68} rx={4} fill="#a8263a" /><g className="flat" fill={CREAM}><rect x={-46} y={-26} width={14} height={7} /><rect x={-46} y={-12} width={14} height={7} /><rect x={-46} y={2} width={14} height={7} /><circle cx={39} cy={-18} r={4} /><circle cx={39} cy={0} r={4} /><circle cx={39} cy={18} r={4} /></g></>),
  "goldfish bowl": (<><path d="M-26-40H26L22-28Q46-14 42 12Q36 40 0 40Q-36 40-42 12Q-46-14-22-28Z" fill="#bfe6f5" /><path className="flat" d="M-40 0Q0-10 41 0Q40 36 0 38Q-38 36-40 0Z" fill="#5fb4dc" /><path d="M-18 14Q-2-4 14 12L28 2V26L14 18Q-2 32-18 14Z" fill="#f58220" /></>),
  lamp: (<><path d="M-20-42H20L42 0H-42Z" fill="#3fae9b" /><path d="M-6 0H6V28H-6Z" fill="#c79a3b" /><ellipse cy={34} rx={26} ry={9} fill="#c79a3b" /></>),
};

/** Carried by the passerby. The origin is the hand. */
export const CARRIED: Record<string, ReactNode> = {
  balloon: (<><path className="flat" d="M0 0Q14-70 4-128" fill="none" stroke={CREAM} strokeWidth={3} /><ellipse cx={4} cy={-168} rx={34} ry={42} fill="#e8455f" /><path d="M-4-128H12L4-138Z" fill="#e8455f" /></>),
  ladder: (<g transform="rotate(8)"><path d="M-130-16H130V-6H-130ZM-130 18H130V28H-130Z" fill="#cf9a55" /><path d="M-106-10h9v32h-9zM-62-10h9v32h-9zM-18-10h9v32h-9zM26-10h9v32h-9zM70-10h9v32h-9zM108-10h9v32h-9z" fill="#cf9a55" /></g>),
  cake: (<><ellipse cy={4} rx={54} ry={9} fill="#d5dbe6" /><rect x={-42} y={-32} width={84} height={34} rx={6} fill="#8b5636" /><path d="M-42-32q0-10 10-10h64q10 0 10 10v8q-7 12-14 0q-7 12-14 0q-7 12-14 0q-7 12-14 0q-7 12-14 0q-7 12-14 0Z" fill="#f8b7cf" /><rect x={-24} y={-66} width={48} height={26} rx={5} fill="#8b5636" /><circle cy={-72} r={10} fill="#d3283d" /></>),
  "cello case": (<path d="M-8-116H10V-74Q34-70 32-44Q30-30 22-22Q42-6 40 26Q36 62 0 62Q-36 62-40 26Q-42-6-22-22Q-32-32-32-46Q-32-70-8-74Z" fill="#4c3b35" />),
  "potted plant": (<><path d="M0-30Q-52-50-46-100Q-10-90 0-40Q-4-100 26-124Q46-84 8-40Q30-78 62-66Q52-30 0-26Z" fill="#4fa04a" /><path d="M-32-30H32L24 20H-24Z" fill="#c8643a" /></>),
};

/** Getaway vehicles face right, wheels on y = 0. `seat` is where the thief's feet go. */
export const VEHICLES: Record<string, { art: Colored; seat: [number, number]; front?: Colored }> = {
  taxi: {
    seat: [-10, -34],
    art: (c) => (<><rect x={-34} y={-176} width={56} height={26} rx={5} fill={CREAM} /><path className="flat" d="M-24-163H12" stroke={INK} strokeWidth={6} strokeDasharray="8 5" /><path d="M-110-86L-74-150H56L96-86Z" fill={c} /><path className="flat" d="M-90-90L-64-138H-14V-90ZM-2-90V-138H48L78-90Z" fill="#cfe5ee" stroke={INK} strokeWidth={3} /></>),
    front: (c) => (<><path d="M-176-26V-72Q-174-90-150-90H110Q170-86 178-58V-26Z" fill={c} /><g className="flat">{Array.from({ length: 14 }, (_, i) => <rect key={i} x={-164 + i * 24} y={i % 2 ? -66 : -54} width={24} height={12} fill={INK} />)}</g>{wheel(-108, 32)}{wheel(112, 32)}</>),
  },
  "ice cream van": {
    seat: [44, -40],
    art: (c) => (<><rect x={-170} y={-206} width={236} height={180} rx={14} fill={c} /><path d="M62-190H110Q134-186 150-122L176-112V-26H62Z" fill={c} /><path className="flat" d="M74-176H108Q122-172 134-122H74Z" fill="#cfe5ee" stroke={INK} strokeWidth={3} /></>),
    front: (c) => (<><path d="M-176-84H180V-26H-176Z" fill={c} /><rect x={-144} y={-182} width={132} height={62} fill="#4d3b52" /><path d="M-152-184H-4V-160q-12 14-25 0q-12 14-25 0q-12 14-25 0q-12 14-25 0q-12 14-25 0q-12 14-23 0Z" fill={CREAM} /><path d="M-72-206L-46-284L-98-284Z" fill="#dda556" transform="rotate(180 -72 -244)" /><circle cx={-72} cy={-290} r={32} fill="#f8b7cf" />{wheel(-106, 32)}{wheel(116, 32)}</>),
  },
  scooter: {
    seat: [-18, -34],
    art: () => null,
    front: (c) => (<><path d="M-96-34Q-90-92-40-88H-4L10-44H52L74-122H56V-136H96L104-60Q112-34 86-34Z" fill={c} /><rect x={-66} y={-104} width={74} height={20} rx={9} fill="#4d3b52" /><circle cx={92} cy={-112} r={12} fill="#fff3b8" />{wheel(-70, 28)}{wheel(92, 28)}</>),
  },
  "shopping cart": {
    seat: [0, -50],
    art: () => null,
    front: (c) => (<><path d="M-118-150H-86L-66-42H86L104-128H-62" fill="none" stroke={CREAM} strokeWidth={16} strokeLinejoin="round" /><path className="flat" d="M-118-150H-86L-66-42H86L104-128H-78M-72-100H98M-68-70H92M-40-128V-42M-8-128V-42M24-128V-42M56-128V-42" fill="none" stroke={c} strokeWidth={10} strokeLinejoin="round" />{wheel(-52, 16)}{wheel(72, 16)}</>),
  },
  "rowing boat": {
    seat: [-20, -46],
    art: () => null,
    front: (c) => (<><path d="M-190-104H190Q172-26 110-24H-124Q-172-26-190-104Z" fill={c} /><path className="flat" d="M-180-82H180" stroke={CREAM} strokeWidth={7} /><path d="M-10-124L132-30L124-18L-18-112Z" fill="#cf9a55" /><ellipse cx={142} cy={-14} rx={28} ry={11} fill="#cf9a55" transform="rotate(34 142 -14)" />{wheel(-96, 22)}{wheel(92, 22)}</>),
  },
};

function wheel(x: number, r: number): ReactNode {
  return (<g key={x} transform={`translate(${x} ${-r})`}><circle r={r} fill={INK} /><circle className="flat" r={r * 0.45} fill="#c9ced8" /></g>);
}

/** Shop signs, centered on the origin. */
export const SIGNS: Record<string, ReactNode> = {
  fish: (<><path d="M-60 0Q-20-44 34 0L64-28V28L34 0Q-20 44-60 0Z" fill="#5fb4dc" /><circle className="flat" cx={-34} cy={-7} r={5} fill={INK} /></>),
  crown: <path d="M-56 32L-62-30L-28 0L0-42L28 0L62-30L56 32Z" fill="#f4c838" />,
  boot: <path d="M-34-46H16V6Q56 8 58 38H-34Z" fill="#a4613a" />,
  teapot: (<><path d="M36-12Q66-26 62 2Q58 20 32 18" fill="none" stroke="#d3725f" strokeWidth={10} /><path d="M-34-14L-66-24L-60-10L-36 22Q-26 36 0 36Q40 34 40-2Q38-28 0-28Q-26-28-34-14Z" fill="#d3725f" /><circle cy={-34} r={9} fill="#d3725f" /></>),
  key: (<><path d="M-14-9H62V26H46V9H34V20H20V9H-14Z" fill="#d9b040" /><circle cx={-34} r={27} fill="#d9b040" /><circle className="flat" cx={-36} r={11} fill="#3a3550" /></>),
};

/** Sticking out of the trash can. The origin is the rim. */
export const TRASH: Record<string, ReactNode> = {
  "fish bone": (<g transform="rotate(14)"><path className="flat" d="M0 20V-70M-20-6H20M-24-26H24M-20-46H20" stroke={CREAM} strokeWidth={9} strokeLinecap="round" /><path d="M-22-68Q0-118 22-68Z" fill={CREAM} /><circle className="flat" cx={5} cy={-82} r={4} fill={INK} /></g>),
  guitar: (<g transform="rotate(-18)"><path d="M-7 10V-108H7V10Z" fill="#6e4322" /><path d="M-13-108H13V-138H-13Z" fill="#3d2a1d" /><path d="M-34 24Q-36-20 0-20Q36-20 34 24Z" fill="#d98a3d" /></g>),
  "mannequin leg": (<g transform="rotate(10)"><path d="M-17 20L-13-80Q-12-94 0-98L42-110Q52-102 44-92L17-76L17 20Z" fill="#f2c9a5" /></g>),
  umbrella: (<g transform="rotate(20)"><path d="M-4 20V-40H4V20Z" fill="#c9ced8" /><path d="M-22-36L0-126L22-36Q0-22-22-36Z" fill="#3fae9b" /></g>),
  flowers: (<><path className="flat" d="M-20 20L-28-50M0 20V-72M20 20L30-48" stroke="#4fa04a" strokeWidth={7} />{([[-28, -58, "#f4c838"], [0, -82, "#e8455f"], [30, -56, "#c98be0"]] as const).map(([x, y, c]) => (<g key={x} transform={`translate(${x} ${y})`}>{[0, 72, 144, 216, 288].map((a) => <circle key={a} cx={13 * Math.cos((a * Math.PI) / 180)} cy={13 * Math.sin((a * Math.PI) / 180)} r={10} fill={c} />)}<circle className="flat" r={7} fill={CREAM} /></g>))}</>),
};
