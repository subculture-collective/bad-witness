/**
 * Measures from pictures whether people can see each fact. Swapping one answer
 * for another has to change enough of the picture for long enough, or a round
 * can ask about something nobody could have noticed.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { dealCase, factsAt, readFacts, type FactId, type LocationFile, type Scene } from "@bad-witness/game";
import { Crime, CRIME_MS } from "./Crime.tsx";
import css from "./crime.css?inline";

/** The size of a crime on the smallest phone we care about, 667 by 375, halved for speed. */
const WIDTH = 334;
const HEIGHT = 188;
const PIXEL = 4;
/** Difference in red, green and blue together that counts as another color. */
const DIFFERENT = 40;
/** The hands of a clock are about this large, in square points on that phone. */
const SMALLEST = 100;
/** How long the difference must be on screen, and how much of it: something small needs longer. */
const SECONDS = 3;
const POINT_SECONDS = 2000;

const canvas = document.createElement("canvas");
canvas.width = WIDTH;
canvas.height = HEIGHT;
const pen = canvas.getContext("2d", { willReadFrequently: true })!;

async function photograph(scene: Scene, t: number, editing?: LocationFile): Promise<Uint8ClampedArray> {
  const svg = renderToStaticMarkup(<Crime scene={scene} t={t} editing={editing} />)
    .replace("<svg ", `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" `)
    .replace("<defs>", `<defs><style>${css}</style>`);
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  const image = new Image();
  image.src = url;
  await image.decode();
  URL.revokeObjectURL(url);
  pen.clearRect(0, 0, WIDTH, HEIGHT);
  pen.drawImage(image, 0, 0);
  return pen.getImageData(0, 0, WIDTH, HEIGHT).data;
}

/** The area that differs, in square points on that phone. */
function difference(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let count = 0;
  for (let i = 0; i < a.length; i += PIXEL) {
    if (Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!) > DIFFERENT) count++;
  }
  return count * 4;
}

/** Two answers that look too much alike, or are not on screen for long enough. */
export type Unseen = { fact: FactId; between: [string, string]; seconds: number; pointSeconds: number };

/** Pairs of answers people could not tell apart in this scene. It stops looking at a pair once it has seen enough. */
export async function unseen(scene: Scene, fact: FactId, editing?: LocationFile): Promise<Unseen[]> {
  const { values } = (editing ? readFacts(editing) : factsAt(scene.location))[fact]!;
  let open = values.flatMap((a, i) => values.slice(i + 1).map((b): Unseen => ({ fact, between: [a, b], seconds: 0, pointSeconds: 0 })));
  for (let t = 500; t < CRIME_MS && open.length; t += 1000) {
    const pictures: Record<string, Uint8ClampedArray> = {};
    for (const value of new Set(open.flatMap(({ between }) => between))) pictures[value] = await photograph({ ...scene, [fact]: value }, t, editing);
    for (const pair of open) {
      const area = difference(pictures[pair.between[0]]!, pictures[pair.between[1]]!);
      if (area < SMALLEST) continue;
      pair.seconds++;
      pair.pointSeconds += area;
    }
    open = open.filter(({ seconds, pointSeconds }) => seconds < SECONDS || pointSeconds < POINT_SECONDS);
  }
  return open;
}

/** The same for every fact of a location, in one scene made from a seed. */
export async function unseenAt(at: string, seed: string): Promise<Unseen[]> {
  const scene = dealCase(seed, ["a", "b", "c", "d"], { at }).truth;
  const all: Unseen[] = [];
  for (const fact of Object.keys(factsAt(at))) all.push(...await unseen(scene, fact));
  return all;
}
