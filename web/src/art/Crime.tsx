import { memo, type ReactNode } from "react";
import type { Scene } from "@bad-witness/game";
import { AnimalHead, HEADS } from "./animals.tsx";
import { paper } from "./palette.ts";
import { CARRIED, HATS, LOOT, SIGNS, TOOLS, TRASH, VEHICLES } from "./things.tsx";

export const CRIME_MS = 20_000;
/** Paper moves by hand: 15 pictures a second, which is also easy on phones. */
export const FRAME_MS = 1_000 / 15;
const INK = "#17151b";
const CREAM = "#fbf3e2";
const GROUND = 800;

/** Value at time t along [time, value] stops, easing between them. */
function along(t: number, stops: readonly (readonly [number, number])[]): number {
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

const at = (x: number, y: number, extra = "") => `translate(${x.toFixed(1)} ${y.toFixed(1)}) ${extra}`;

/** A cutout with its shadow on the paper behind it. */
function Cut({ children, lift = 7 }: { children: ReactNode; lift?: number }) {
  return (
    <>
      <g className="shadow" transform={`translate(${lift} ${lift + 2})`}>{children}</g>
      {children}
    </>
  );
}

type FigureProps = {
  animal: string;
  coat: string;
  /** Milliseconds, or null when standing still. */
  walk: number | null;
  hat?: ReactNode;
  children?: ReactNode;
};

/** Stands with its feet on the origin, about 300 units tall. */
function Figure({ animal, coat, walk, hat, children }: FigureProps) {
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

const Backdrop = memo(function Backdrop() {
  const windows = [
    [40, 260], [130, 260], [40, 380], [130, 380], [40, 500], [130, 500],
    [1270, 210], [1370, 210], [1470, 210], [1470, 330], [1470, 450], [1270, 570], [1370, 570], [1470, 570],
  ] as const;
  const lit = ["#f7d021", "#f0851b", "#8bd0e8", "#e8455f", "#3fae9b", "#f7a8c9", "#6a5fa8"];
  return (
    <>
      <rect width={1600} height={900} fill="#2c3156" />
      <circle cx={1180} cy={110} r={62} fill="#f8ecc4" />
      <path d="M0 330L90 250L170 320L260 190L360 300L450 230L560 330L700 210L830 320L960 220L1090 330L1200 240L1330 320L1600 220V800H0Z" fill="#3c4274" />
      <path d="M-10 210H230V800H-10Z" fill="#574a7d" />
      <path d="M1230 160H1610V800H1230Z" fill="#4a5a86" />
      {windows.map(([x, y], i) => <rect key={i} x={x} y={y} width={58} height={82} fill={i % 3 === 1 ? "#262a48" : lit[i % lit.length]} />)}
      <rect y={GROUND - 24} width={1600} height={130} fill="#6c6784" />
      <rect y={GROUND + 32} width={1600} height={90} fill="#37364f" />
      <path className="flat" d="M0 868H1600" stroke="#f0d98a" strokeWidth={7} strokeDasharray="70 50" />
    </>
  );
});

const StreetProps = memo(function StreetProps() {
  return (
    <>
      <Cut><path d="M300 806V330Q300 296 336 296H376V312H340Q318 312 318 334V806Z" fill="#23202b" /><path d="M356 306H414L426 340H344Z" fill="#f0851b" /></Cut>
      <path className="flat" d="M346 342H424L520 806H230Z" fill="#fff2b0" opacity={0.13} />
      <Cut><g transform="translate(1160 800)"><path d="M-22 0V-62Q-22-86 0-86Q22-86 22-62V0Z" fill="#c3182b" /><rect x={-34} y={-56} width={68} height={18} rx={6} fill="#c3182b" /><rect x={-28} y={-10} width={56} height={14} rx={3} fill="#c3182b" /></g></Cut>
      <Cut><g transform="translate(1520 800)"><path d="M-42 0V-96Q-42-134 0-134Q42-134 42-96V0Z" fill="#2f74d8" /><rect x={-28} y={-100} width={56} height={10} fill={INK} /></g></Cut>
      <Cut><rect x={62} y={610} width={100} height={132} fill={CREAM} transform="rotate(-3 112 676)" /><path d="M80 712L112 640L146 712Z" fill="#6a2f9b" transform="rotate(-3 112 676)" /></Cut>
    </>
  );
});

const WIRE = (x: number) => 158 + 26 * Math.sin((Math.PI * x) / 1600);
const BIRDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };

function Birds({ count, t }: { count: string; t: number }) {
  const spots = [420, 520, 590, 700, 780].slice(0, BIRDS[count] ?? 0);
  return (
    <>
      <path className="flat" d="M0 158Q800 210 1600 158" fill="none" stroke={INK} strokeWidth={4} />
      {spots.map((x, i) => (
        <Cut key={x} lift={4}>
          <g transform={at(x, WIRE(x) - 2 - Math.max(0, Math.sin(t / 310 + i * 2.1) - 0.86) * 60)}>
            <path d="M-26-6Q-22-40 6-38Q20-52 30-36L42-32L30-28Q26 2-4 2L-38 10Z" fill="#8f88b8" />
            <circle className="flat" cx={20} cy={-36} r={3} fill={INK} />
          </g>
        </Cut>
      ))}
    </>
  );
}

const HOURS: Record<string, number> = { "3 o'clock": 90, "6 o'clock": 180, "9 o'clock": 270, "12 o'clock": 0 };

function Clock({ time }: { time: string }) {
  return (
    <Cut>
      <g transform="translate(1358 396)">
        <circle r={64} fill="#d9b040" />
        <circle className="flat" r={52} fill={CREAM} />
        <g className="flat" stroke={INK} strokeLinecap="round">
          {[0, 90, 180, 270].map((a) => <path key={a} d="M0-46V-38" strokeWidth={6} transform={`rotate(${a})`} />)}
          <path d="M0 0V-26" strokeWidth={10} transform={`rotate(${HOURS[time] ?? 0})`} />
          <path d="M0 0V-38" strokeWidth={5} />
        </g>
      </g>
    </Cut>
  );
}

function Shopkeeper({ scene, t }: { scene: Scene; t: number }) {
  const { keeperDoing: doing } = scene;
  const startled = t > 11_300;
  const jump = along(t, [[11_300, 0], [11_480, -34], [11_700, 0]]);
  const bob = Math.sin(t / 420) * 3;
  const asleep = doing === "sleeping" && !startled;
  return (
    <g transform={at(960, 700 + jump)}>
      <Cut>
        <path d="M-58 20L-46-108Q0-128 46-108L58 20Z" fill="#dcd6cb" />
        <path d="M-32 20V-70H32V20Z" fill={paper(scene.keeperApron)} />
        <path className="flat" d="M-28-70L-20-116M28-70L20-116" stroke={paper(scene.keeperApron)} strokeWidth={9} />
        <g transform={`translate(0 ${-142 + (asleep ? 14 + bob : 0)}) scale(-0.86 0.86) rotate(${asleep ? 22 : 0})`}><AnimalHead animal={scene.keeperAnimal} /></g>
      </Cut>
      {!startled && <Cut lift={4}>{pastime(doing, t, bob)}</Cut>}
      {startled && <text className="flat" x={-76} y={-160} fontSize={92} fontWeight={900} fill={CREAM}>!</text>}
    </g>
  );
}

function pastime(doing: string, t: number, bob: number): ReactNode {
  switch (doing) {
    case "sleeping":
      return [0, 1, 2].map((i) => {
        const p = ((t / 1_900 + i / 3) % 1 + 1) % 1;
        return <text key={i} x={-64 - p * 34} y={-186 - p * 70} fontSize={24 + p * 26} fontWeight={900} fill={CREAM} opacity={1 - p}>Z</text>;
      });
    case "reading":
      return (<g transform={at(-40, -40 + bob)}><path d="M-62-50L0-38L62-50V28L0 40L-62 28Z" fill={CREAM} /><path className="flat" d="M0-38V40M-50-32L-10-24M-50-16L-10-8M-50 0L-10 8M10-24L50-32M10-8L50-16M10 8L50 0" stroke={INK} strokeWidth={4} /></g>);
    case "eating noodles":
      return (<g transform={at(-34, -26)}><path className="flat" d={`M-8-8Q-14-50 10-${84 + bob}M4-8Q2-50 18-${84 + bob}M16-8Q18-50 26-${84 + bob}`} fill="none" stroke="#f3d98b" strokeWidth={6} /><path d="M-46-14H46Q40 34 0 34Q-40 34-46-14Z" fill="#e8455f" /><path className="flat" d="M2-60L78-104M2-50L82-88" stroke="#8a5a2a" strokeWidth={6} /></g>);
    case "on the phone":
      return (<g transform={at(-46, -134, `rotate(${-14 + bob})`)}><path d="M-12-52Q-30-52-28-34L-12-30Q-4 0-12 30L-28 34Q-30 52-12 52Q22 40 22 0Q22-40-12-52Z" fill="#e8455f" /><path className="flat" d="M-14 52q-18 14 0 26q18 12 0 26q-18 14 0 26" fill="none" stroke="#e8455f" strokeWidth={5} /></g>);
    default:
      return (<g transform={at(-36, -30)}><path d="M-46-34H30V22H-46Z" fill="#3fae9b" /><path className="flat" d="M-46-20H30M-46-6H30M-46 8H30" stroke={CREAM} strokeWidth={5} /><g transform={`rotate(${bob * 3} 0 -34)`}><path d="M-34-28L28-84L34-78L-26-22Z" fill="#cf9a55" /></g><g transform={`rotate(${-bob * 3} 0 -34)`}><path d="M24-28L-44-82L-50-76L16-22Z" fill="#cf9a55" /></g><circle cx={-74} cy={20} r={22} fill="#3fae9b" /></g>);
  }
}

function Shop({ scene, t }: { scene: Scene; t: number }) {
  const open = along(t, [[8_300, 1], [8_900, 0.16], [12_600, 0.16], [13_200, 1]]);
  const inside = t > 9_000 && t < 12_100;
  const thiefX = along(t, [[9_000, 640], [10_100, 740], [11_300, 740], [12_000, 640]]);
  const lootTaken = t > 10_700;
  return (
    <>
      <Cut lift={12}><path d="M470 300H1130V800H470Z" fill="#8a5470" /></Cut>
      <rect x={676} y={436} width={410} height={264} fill="#f3cf83" />
      <path className="flat" d="M676 470H1086M676 540H1086" stroke="#c99a55" strokeWidth={8} />
      {[[706, "#6a5fa8"], [890, "#3fae9b"], [1040, "#e8455f"]].map(([x, c]) => <rect key={x} x={x as number} y={492} width={30} height={44} fill={c as string} />)}
      <g clipPath="url(#shop-window)">
        <Shopkeeper scene={scene} t={t} />
        {inside && <g transform={at(thiefX, 830)}><Thief scene={scene} t={t} walk={t > 10_100 && t < 11_300 ? null : t} loaded={lootTaken} /></g>}
        <Cut lift={4}><path d="M676 676H1090V706H676Z" fill="#7a4a35" /></Cut>
        {!lootTaken && <Cut lift={4}><path d="M786 700V648H854V700Z" fill={CREAM} /><g transform="translate(820 604) scale(0.86)">{LOOT[scene.loot]}</g></Cut>}
      </g>
      <path className="flat" d="M676 436H1086V700H676Z" fill="none" stroke="#4d2f42" strokeWidth={14} />
      <rect x={520} y={480} width={126} height={320} fill="#1d1a26" />
      <g transform={`translate(520 0) scale(${open} 1)`}>
        <rect y={480} width={126} height={320} fill={paper(scene.doorColor)} />
        <rect className="flat" x={22} y={510} width={82} height={92} fill="#8bd0e8" stroke={INK} strokeWidth={4} />
        <circle cx={106} cy={652} r={9} fill="#d9b040" />
      </g>
      <Cut><path d={awning()} fill={paper(scene.awningColor)} /></Cut>
      <path className="flat" d="M480 344H1120" stroke={INK} strokeWidth={4} opacity={0.35} />
      <Cut><rect x={690} y={196} width={220} height={112} rx={10} fill="#3a3550" /><g transform="translate(800 252)">{SIGNS[scene.sign]}</g></Cut>
    </>
  );
}

function awning(): string {
  const scallops = Array.from({ length: 11 }, () => "q-30.9 38-61.8 0").join("");
  return `M486 322H1114L1140 412${scallops}Z`;
}

type ThiefProps = { scene: Scene; t: number; walk: number | null; loaded: boolean; tool?: number | null };

function Thief({ scene, walk, loaded, tool = null }: ThiefProps) {
  return (
    <Figure
      animal={scene.thiefAnimal}
      coat={paper(scene.thiefCoat)}
      walk={walk}
      hat={HATS[scene.thiefHat]?.(paper(scene.thiefHatColor))}
    >
      <g transform="translate(-54 -108)">
        <Cut lift={5}>
          {loaded && <g transform="translate(-14 -58) scale(0.8) rotate(-12)">{LOOT[scene.loot]}</g>}
          <path d="M-16-38Q-62-26-58 24Q-52 58-10 58Q34 58 38 22Q40-24-2-38Z" fill={paper(scene.bagColor)} />
          <path className="flat" d="M-20-34H4" stroke={INK} strokeWidth={8} strokeLinecap="round" />
        </Cut>
      </g>
      {tool !== null && <g transform={`translate(66 -118) rotate(${tool})`}><Cut lift={5}>{TOOLS[scene.thiefTool]}<circle r={14} fill={CREAM} /></Cut></g>}
    </Figure>
  );
}

function ThiefOutside({ scene, t }: { scene: Scene; t: number }) {
  if (t < 3_600 || (t > 9_000 && t < 12_100) || t > 14_300) return null;
  const arriving = t <= 9_000;
  const x = arriving
    ? along(t, [[3_600, -140], [6_300, 470], [8_500, 470], [9_000, 583]])
    : along(t, [[12_100, 583], [13_300, 700], [13_700, 700], [14_300, 780]]);
  const y = arriving ? GROUND : GROUND + along(t, [[12_100, 0], [13_300, 34]]) - 90 * Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 13_700) / 600)));
  const working = t > 6_300 && t < 8_500;
  const waiting = t > 13_300 && t < 13_700;
  const swing = working ? 24 + 26 * Math.sin(t / 110) : 12;
  return (
    <g transform={at(x, y)}>
      <Thief scene={scene} t={t} walk={working || waiting ? null : t} loaded={!arriving} tool={arriving && t < 8_600 ? swing : null} />
    </g>
  );
}

function Passerby({ scene, t }: { scene: Scene; t: number }) {
  if (t < 400 || t > 9_400) return null;
  const x = -220 + (2_040 * (t - 400)) / 9_000;
  return (
    <g transform={at(x, GROUND + 26)}>
      <Figure animal={scene.passerbyAnimal} coat="#b9b3a6" walk={t}>
        <g transform="translate(78 -120)"><Cut lift={5}>{CARRIED[scene.passerbyCarrying]}</Cut></g>
        <Cut lift={5}>
          <path d="M-50-130L-40-420H-32L-42-130Z" fill="#c9ced8" />
          <path d="M-190-384Q-160-500-36-506Q88-500 118-384q-26-24-51 0q-26-24-51 0q-26-24-52 0q-26-24-51 0q-26-24-52 0q-26-24-51 0Z" fill={paper(scene.umbrellaColor)} />
        </Cut>
      </Figure>
    </g>
  );
}

function Getaway({ scene, t }: { scene: Scene; t: number }) {
  if (t < 11_600) return null;
  const vehicle = VEHICLES[scene.getaway];
  if (!vehicle) return null;
  const right = scene.getawaySide === "right";
  const travelled = along(t, [[11_600, -1_050], [13_200, 0], [14_700, 0], [18_600, 1_250]]);
  const rattle = t > 13_200 && t < 14_700 ? Math.sin(t / 45) * 1.5 : Math.sin(t / 70) * 4;
  const [seatX, seatY] = vehicle.seat;
  return (
    <g transform={at(780 + (right ? travelled : -travelled), GROUND + 84 + rattle, right ? "" : "scale(-1 1)")}>
      <Cut>{vehicle.art(paper(scene.getawayColor))}</Cut>
      {t >= 14_300 && <g transform={at(seatX, seatY, "scale(0.94)")}><Thief scene={scene} t={t} walk={null} loaded /></g>}
      <Cut>{vehicle.front?.(paper(scene.getawayColor))}</Cut>
    </g>
  );
}

const Trash = memo(function Trash({ item }: { item: string }) {
  return (
    <g transform="translate(1290 806)">
      <Cut><g transform="translate(0 -112)">{TRASH[item]}</g><path d="M-46-112H46L36 0H-36Z" fill="#8d939f" /><rect x={-54} y={-122} width={108} height={18} rx={7} fill="#a9afba" /><path className="flat" d="M-20-92L-16-14M0-92V-14M20-92L16-14" stroke="#5b616e" strokeWidth={5} /></Cut>
    </g>
  );
});

const RAIN = Array.from({ length: 70 }, (_, i) => [(i * 379) % 1760, (i * 677) % 1000, 34 + ((i * 53) % 30)] as const);

function Rain({ t }: { t: number }) {
  const fall = (t * 0.9) % 1_000;
  return (
    <g className="flat" stroke="#cfd8f5" strokeWidth={3} strokeLinecap="round" opacity={0.34}>
      {[fall - 1_000, fall].map((y, i) => (
        <g key={i} transform={`translate(${-y * 0.16} ${y})`}>{RAIN.map(([x, ry, len], n) => <path key={n} d={`M${x} ${ry}l${-len * 0.16} ${len}`} />)}</g>
      ))}
    </g>
  );
}

/** You are watching from your own window. */
const Blinds = memo(function Blinds() {
  return (
    <g className="flat" fill="#0f0d18">
      <path d="M0 0H1600V20L0 26Z M0 36L1600 29V47L0 55Z M0 66L1600 58V72L0 81Z" />
      <path d="M118 0h5V84h-5ZM1476 0h5V74h-5ZM1536 0h4V318h-4Z" />
      <path d="M1530 314h16l5 34h-26Z" />
      <path d="M0 884H1600V900H0Z" />
    </g>
  );
});

/** The whole crime at one moment. It depends only on the scene and the time, so versions replay in step. */
export function Crime({ scene, t, className }: { scene: Scene; t: number; className?: string }) {
  return (
    <svg className={`crime ${className ?? ""}`} viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid meet" role="img" aria-label="A robbery on a rainy street">
      <defs>
        <clipPath id="shop-window"><rect x={676} y={436} width={410} height={264} /></clipPath>
        <linearGradient id="night" x1="0" y1="0" x2="0" y2="1"><stop offset="0.55" stopColor="#0d0b1a" stopOpacity="0" /><stop offset="1" stopColor="#0d0b1a" stopOpacity="0.4" /></linearGradient>
      </defs>
      <Backdrop />
      <Birds count={scene.birds} t={t} />
      <Clock time={scene.clock} />
      <Shop scene={scene} t={t} />
      <StreetProps />
      <Trash item={scene.bin} />
      <ThiefOutside scene={scene} t={t} />
      <Passerby scene={scene} t={t} />
      <Getaway scene={scene} t={t} />
      <Rain t={t} />
      <rect className="flat" width={1600} height={900} fill="url(#night)" />
      <Blinds />
    </svg>
  );
}
