import { memo, type ReactNode } from "react";
import { STREET_FACTS, type Choice, type Item, type LocationFile, type Moving, type Placement, type Scene, type Wave } from "@bad-witness/game";
import { AnimalHead, HEADS } from "./animals.tsx";
import { along, at, Cut, Figure } from "./cutouts.tsx";
import { PAPER, paper } from "./palette.ts";
import { ClockFace, pastime } from "./Street.tsx";
import { CARRIED, HATS, LOOT, SIGNS, TOOLS, TRASH } from "./things.tsx";

type SharedPart = {
  values: readonly string[];
  draw(value: string, color: string, t: number): ReactNode;
  /** Moves by itself. */
  lively?: true;
};
const set = (drawings: Record<string, ReactNode>): SharedPart => ({ values: Object.keys(drawings), draw: (value) => drawings[value] });

/** Drawings every location can use, by set. */
export const SHARED_PARTS: Record<string, SharedPart> = {
  heads: { values: Object.keys(HEADS), draw: (value) => <AnimalHead animal={value} /> },
  hats: { values: Object.keys(HATS), draw: (value, color) => HATS[value]?.(color) },
  tools: set(TOOLS),
  loot: set(LOOT),
  carried: set(CARRIED),
  signs: set(SIGNS),
  trash: set(TRASH),
  clock: { values: STREET_FACTS.clock.values, draw: (value) => <ClockFace time={value} /> },
  pastimes: { values: STREET_FACTS.keeperDoing.values, draw: (value, _color, t) => pastime(value, t, Math.sin(t / 420) * 3), lively: true },
};
export const SHARED_VALUES = Object.fromEntries(Object.entries(SHARED_PARTS).map(([name, { values }]) => [name, values]));

/** An SVG string from a location file. Those files are ours: strings from players would need cleaning first. */
const Markup = memo(function Markup({ svg, color }: { svg: string; color: string }) {
  return <g dangerouslySetInnerHTML={{ __html: svg.replaceAll("{color}", color) }} />;
});

const pick = (choice: Choice, scene: Scene): string => (typeof choice === "string" ? choice : scene[choice.fact] ?? "");
const colorOf = (choice: Choice, scene: Scene): string => {
  const name = pick(choice, scene);
  return name in PAPER ? paper(name) : name;
};

export const now = (moving: Moving | undefined, t: number, rest: number): number =>
  moving === undefined ? rest : typeof moving === "number" ? moving : along(t, moving);

export function transformOf(place: Placement = {}, waves: readonly Wave[] = [], t: number): string {
  const wave = (on: Wave["on"]) => waves.reduce((sum, w) => (w.on === on ? sum + w.size * Math.sin((2 * Math.PI * t) / w.every) : sum), 0);
  const turn = now(place.turn, t, 0) + wave("turn");
  const scale = now(place.scale, t, 1);
  return at(now(place.x, t, 0) + wave("x"), now(place.y, t, 0) + wave("y"),
    `${turn ? `rotate(${turn.toFixed(1)})` : ""}${scale === 1 ? "" : `scale(${scale.toFixed(3)})`}`);
}

/** Whether an item ever changes. The ones that do not are drawn once. */
const still = new WeakMap<Item, boolean>();
function isStill(item: Item): boolean {
  let known = still.get(item);
  if (known === undefined) {
    const { draw, at: place = {}, waves, show, holding = [] } = item;
    known = !waves?.length && !show && !Object.values(place).some((v) => typeof v === "object")
      && !("walk" in draw && draw.walk?.length) && !("part" in draw && SHARED_PARTS[draw.part]?.lively) && holding.every(isStill);
    still.set(item, known);
  }
  return known;
}

type PieceProps = {
  item: Item;
  file: LocationFile;
  scene: Scene;
  t: number;
  /** Where the item is in the file, such as "4.0". Only the editor marks items with it. */
  path?: string | undefined;
};

const Piece = memo(function Piece({ item, file, scene, t, path }: PieceProps) {
  const { draw, show, holding, mirror, lift = 7 } = item;
  if (show && !show.some(([from, until]) => t >= from && t < until)) return null;
  const held = holding && <Pieces items={holding} file={file} scene={scene} t={t} path={path} />;
  const color = item.color ? colorOf(item.color, scene) : "#ff00ff";
  const part = (set: string, value: Choice, fill: string): ReactNode => {
    const name = pick(value, scene);
    const own = file.parts[set]?.[name];
    return own === undefined ? SHARED_PARTS[set]?.draw(name, fill, t) : <Markup svg={own} color={fill} />;
  };

  let drawn: ReactNode;
  if ("animal" in draw) {
    const step = draw.walk?.some(([from, until]) => t >= from && t < until) ? t : null;
    const hat = draw.hat && part(draw.hat.part, draw.hat.value, colorOf(draw.hat.color, scene));
    drawn = <Figure animal={pick(draw.animal, scene)} coat={colorOf(draw.coat, scene)} walk={step} hat={hat}>{held}</Figure>;
  } else {
    const picture = "svg" in draw ? <Markup svg={draw.svg} color={color} /> : "part" in draw ? part(draw.part, draw.value, color) : null;
    drawn = <>{picture && (lift ? <Cut lift={lift}>{picture}</Cut> : picture)}{held}</>;
  }
  const placed = <g transform={`${transformOf(item.at, item.waves, t)}${item.flip ? "scale(-1 1)" : ""}`}>{drawn}</g>;
  const turned = mirror && scene[mirror.fact] === mirror.is ? <g transform={`translate(${2 * mirror.about} 0) scale(-1 1)`}>{placed}</g> : placed;
  return path === undefined ? turned : <g data-path={path}>{turned}</g>;
});

function Pieces({ items, path, ...rest }: Omit<PieceProps, "item"> & { items: readonly Item[] }) {
  return items.map((item, i) => (
    <Piece key={i} item={item} {...rest} t={isStill(item) ? 0 : rest.t} path={path === undefined ? undefined : path ? `${path}.${i}` : `${i}`} />
  ));
}

/** Draws a location that is a file instead of code. */
export function Drawn({ file, scene, t, marked }: { file: LocationFile; scene: Scene; t: number; marked?: boolean }) {
  return <Pieces items={file.items} file={file} scene={scene} t={t} path={marked ? "" : undefined} />;
}
