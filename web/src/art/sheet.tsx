/** Development page (/art.html): every part at once, or one moment of a scene with ?t=. */
import { createRoot } from "react-dom/client";
import { COLORS, dealCase, LOCATION_FILES, type Scene } from "@bad-witness/game";
import { AnimalHead, HEADS } from "./animals.tsx";
import { Crime } from "./Crime.tsx";
import "./crime.css";
import { paper } from "./palette.ts";
import { CARRIED, HATS, LOOT, SIGNS, TOOLS, TRASH, VEHICLES } from "./things.tsx";

const query = new URLSearchParams(location.search);
const scene: Scene = {
  ...dealCase(query.get("seed") ?? "sheet", ["a", "b", "c", "d"], { at: query.get("at") ?? undefined }).truth,
  ...(JSON.parse(query.get("set") ?? "{}") as Scene),
};

const cell = (name: string, art: React.ReactNode, scale = 0.8, y = 110) => (
  <figure key={name}>
    <svg className="crime" viewBox="0 0 200 200"><g transform={`translate(100 ${y}) scale(${scale})`}>{art}</g></svg>
    <figcaption>{name}</figcaption>
  </figure>
);

/** Drawings in files come in any size. */
function Fitted({ name, svg }: { name: string; svg: string }) {
  const fit = (el: SVGSVGElement | null) => {
    const box = el && (el.firstElementChild as SVGGElement).getBBox();
    if (box) el.setAttribute("viewBox", `${box.x - 12} ${box.y - 12} ${box.width + 24} ${box.height + 24}`);
  };
  return (
    <figure>
      <svg className="crime" ref={fit} style={{ aspectRatio: 1 }}><g dangerouslySetInnerHTML={{ __html: svg }} /></svg>
      <figcaption>{name}</figcaption>
    </figure>
  );
}

const parts = (
  <main>
    <style>{`body{margin:0;background:#1d2033;color:#fff;font:14px sans-serif}main{display:grid;grid-template-columns:repeat(12,1fr);gap:8px;padding:8px}figure{margin:0}figcaption{text-align:center}`}</style>
    {Object.keys(HEADS).map((n) => cell(n, <AnimalHead animal={n} />, 0.85, 118))}
    {COLORS.map((n) => cell(n, <rect x={-70} y={-70} width={140} height={140} fill={paper(n)} />, 0.8, 100))}
    {Object.entries(HATS).map(([n, art], i) => cell(n, art(paper(COLORS[i + 3]!)), 1, 130))}
    {Object.entries(TOOLS).map(([n, art]) => cell(n, art, 0.9, 140))}
    {Object.entries(LOOT).map(([n, art]) => cell(n, art, 1.2, 100))}
    {Object.entries(CARRIED).map(([n, art]) => cell(n, art, 0.7, 150))}
    {Object.entries(SIGNS).map(([n, art]) => cell(n, art, 1, 100))}
    {Object.entries(TRASH).map(([n, art]) => cell(n, art, 0.9, 150))}
    {Object.entries(VEHICLES).map(([n, v], i) => cell(n, <>{v.art(paper(COLORS[i + 2]!))}{v.front?.(paper(COLORS[i + 2]!))}</>, 0.48, 165))}
    {Object.values(LOCATION_FILES).flatMap((file) => Object.entries(file.parts).flatMap(([set, drawings], s) =>
      Object.entries(drawings).map(([value, svg], i) => (
        <Fitted key={`${file.id} ${set} ${value}`} name={value} svg={svg.replaceAll("{color}", paper(COLORS[(s + i) % COLORS.length]!))} />
      ))))}
  </main>
);

createRoot(document.getElementById("root")!).render(
  query.has("t") ? <Crime scene={scene} t={Number(query.get("t"))} /> : parts,
);
