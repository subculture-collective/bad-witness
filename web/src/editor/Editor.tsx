/** The scene editor (/editor.html). It runs on the development server only, and saves files in this repository. */
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type PointerEvent } from "react";
import { createRoot } from "react-dom/client";
import { buildScene, checkLocation, COLORS, createRng, readFacts, type Item, type LocationFile, type Scene } from "@bad-witness/game";
import { Crime, CRIME_MS, FRAME_MS } from "../art/Crime.tsx";
import "../art/crime.css";
import { now, SHARED_VALUES } from "../art/Drawn.tsx";
import { unseen, type Unseen } from "../art/visible.tsx";
import "./editor.css";
import { FactsTab } from "./FactsTab.tsx";
import { withStop } from "./fields.tsx";
import { ItemsTab, find } from "./ItemsTab.tsx";
import { PartsTab } from "./PartsTab.tsx";

export type Change = (edit: (file: LocationFile) => void, sameStep?: boolean) => void;

type History = { past: LocationFile[]; file: LocationFile; future: LocationFile[] };
type Step = "undo" | "redo" | { open: LocationFile } | { edit: (file: LocationFile) => void; sameStep: boolean };

function history(state: History, step: Step): History {
  const { past, file, future } = state;
  if (step === "undo") return past.length ? { past: past.slice(0, -1), file: past.at(-1)!, future: [file, ...future] } : state;
  if (step === "redo") return future.length ? { past: [...past, file], file: future[0]!, future: future.slice(1) } : state;
  if ("open" in step) return { past: [], file: step.open, future: [] };
  const next = structuredClone(file);
  step.edit(next);
  return { past: step.sameStep ? past : [...past.slice(-200), file], file: next, future: [] };
}

const EMPTY: Omit<LocationFile, "id" | "name"> = {
  description: "",
  facts: {
    thiefAnimal: { subject: "thief", question: "What animal was the thief?", values: "animals" },
    thiefCoat: { subject: "thief", question: "What color was the thief's coat?", values: "colors" },
  },
  parts: {},
  items: [
    { name: "Background", draw: { svg: '<rect width="1600" height="900" fill="{color}"/>' }, color: "blue", lift: 0 },
    { name: "Thief", draw: { animal: { fact: "thiefAnimal" }, coat: { fact: "thiefCoat" }, walk: [[2000, 6000]] }, at: { x: [[2000, -100], [6000, 800]], y: 830 } },
  ],
};

/** Facts without answers yet are left out. */
const newScene = (file: LocationFile, seed: string): Scene =>
  buildScene(createRng(seed), file.id, Object.fromEntries(Object.entries(readFacts(file)).filter(([, { values }]) => values.length)));

function Preview({ file, scene, t, selected, onSelect, onMove }: {
  file: LocationFile; scene: Scene; t: number; selected: string | null;
  onSelect(path: string): void; onMove(path: string, dx: number, dy: number, sameStep: boolean): void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const outline = useRef<SVGRectElement>(null);
  const drag = useRef<{ path: string; from: DOMPoint; toParent: DOMMatrix; mirrored: boolean; moved: boolean } | null>(null);
  const element = (path: string | null) => (path === null ? null : box.current!.querySelector<SVGGElement>(`[data-path="${path}"]`));

  // Follows the item as it moves.
  useLayoutEffect(() => {
    const el = element(selected);
    const size = el?.getBBox();
    const frame = outline.current!;
    frame.style.display = size?.width ? "" : "none";
    if (!el || !size) return;
    const toScene = frame.ownerSVGElement!.getScreenCTM()!.inverse().multiply(el.getScreenCTM()!);
    frame.setAttribute("transform", `matrix(${[toScene.a, toScene.b, toScene.c, toScene.d, toScene.e, toScene.f].join(" ")})`);
    for (const side of ["x", "y", "width", "height"] as const) frame.setAttribute(side, String(size[side]));
  });

  const down = (e: PointerEvent) => {
    const target = e.target as Element;
    // Pressing on the selected item moves it, even where something it holds is on top.
    const path = element(selected)?.contains(target) ? selected! : target.closest<SVGGElement>("[data-path]")?.dataset.path;
    if (path === undefined) return;
    onSelect(path);
    const { mirror } = find(file, path)[0]!;
    drag.current = {
      path, from: new DOMPoint(e.clientX, e.clientY), toParent: element(path)!.getScreenCTM()!.inverse(),
      mirrored: mirror !== undefined && scene[mirror.fact] === mirror.is, moved: false,
    };
    box.current!.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const held = drag.current;
    if (!held || (!held.moved && Math.hypot(e.clientX - held.from.x, e.clientY - held.from.y) < 4)) return;
    const a = held.from.matrixTransform(held.toParent);
    const b = new DOMPoint(e.clientX, e.clientY).matrixTransform(held.toParent);
    onMove(held.path, (b.x - a.x) * (held.mirrored ? -1 : 1), b.y - a.y, held.moved);
    held.moved = true;
    held.from = new DOMPoint(e.clientX, e.clientY);
  };

  return (
    <div className="preview" ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
      <Crime scene={scene} t={t} editing={file}><rect ref={outline} className="outline flat" /></Crime>
    </div>
  );
}

function Editor({ files: loaded }: { files: LocationFile[] }) {
  const [files, setFiles] = useState(loaded);
  const [{ past, file, future }, step] = useReducer(history, { past: [], file: loaded[0]!, future: [] });
  const [scene, setScene] = useState<Scene>(() => newScene(file, "editor"));
  const [t, setT] = useState(8000);
  const [playing, setPlaying] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<"Items" | "Facts" | "Drawings">("Items");
  const [message, setMessage] = useState("");
  const [looks, setLooks] = useState<{ of: LocationFile; at: number; all: number; found: Unseen[] } | null>(null);

  const change: Change = (edit, sameStep = false) => step({ edit, sameStep });
  const problems = useMemo(() => checkLocation(file, SHARED_VALUES), [file]);
  const saved = files.find(({ id }) => id === file.id) === file;
  // An answer that was just added, renamed or removed is not in the scene yet.
  const facts = readFacts(file);
  const shown: Scene = { ...newScene(file, "editor"), ...Object.fromEntries(Object.entries(scene).filter(([id, value]) => facts[id]?.values.includes(value!))), location: file.id };

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setT((old) => (old + FRAME_MS) % CRIME_MS), FRAME_MS);
    return () => clearInterval(timer);
  }, [playing]);

  const open = (next: LocationFile) => {
    step({ open: next });
    setScene(newScene(next, "editor"));
    setSelected(null);
    setLooks(null);
    setMessage("");
  };
  const create = (from: Omit<LocationFile, "id" | "name">) => {
    const name = prompt("What is the new location called?")?.trim();
    if (!name) return;
    const id = name.toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");
    if (!id || files.some((other) => other.id === id) || id === "street") return setMessage(`There is already a location called "${id}", or that name has no letters.`);
    open({ ...structuredClone(from), id, name });
  };
  const save = async () => {
    const ready = problems.length === 0;
    const res = await fetch("/editor/locations", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ file, ready }) });
    if (!res.ok) return setMessage(`Not saved: ${await res.text()}`);
    setFiles((old) => [...old.filter(({ id }) => id !== file.id), file].sort((a, b) => a.id.localeCompare(b.id)));
    setMessage(ready ? "Saved. Rounds can happen here once the server restarts." : "Saved. Rounds cannot happen here until the problems below are gone.");
  };
  const look = async () => {
    const ids = Object.keys(file.facts);
    const found: Unseen[] = [];
    for (const [at, id] of ids.entries()) {
      setLooks({ of: file, at, all: ids.length, found: [...found] });
      found.push(...await unseen(shown, id, file));
    }
    setLooks({ of: file, at: ids.length, all: ids.length, found });
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const press = { s: () => void save(), z: () => step(e.shiftKey ? "redo" : "undo"), y: () => step("redo") }[e.key.toLowerCase()];
      if (!press) return;
      e.preventDefault();
      press();
    };
    const leave = (e: BeforeUnloadEvent) => { if (!saved) e.preventDefault(); };
    addEventListener("keydown", key);
    addEventListener("beforeunload", leave);
    return () => { removeEventListener("keydown", key); removeEventListener("beforeunload", leave); };
  });

  /** Moves an item by a distance, now. If it moves over time, only the stop at this moment changes. */
  const moveBy = (path: string, dx: number, dy: number, sameStep: boolean) => {
    setPlaying(false);
    change((draft) => {
      const item = find(draft, path)[0] as Item;
      const place = item.at ?? {};
      item.at = {
        ...place,
        x: withStop(place.x, t, Math.round((now(place.x, t, 0) + dx) * 10) / 10),
        y: withStop(place.y, t, Math.round((now(place.y, t, 0) + dy) * 10) / 10),
      };
    }, sameStep);
  };

  const tabs = { Items: ItemsTab, Facts: FactsTab, Drawings: PartsTab };
  const Tab = tabs[tab];
  return (
    <main>
      <datalist id="colors">{COLORS.map((name) => <option key={name} value={name} />)}</datalist>
      <section className="stage">
        <div className="row">
          <select aria-label="Location" value={file.id} onChange={(e) => (saved || confirm("Leave without saving?")) && open(files.find(({ id }) => id === e.target.value)!)}>
            {!files.some(({ id }) => id === file.id) && <option value={file.id}>{file.name}</option>}
            {files.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
          <button onClick={() => create(EMPTY)}>New location</button>
          <button onClick={() => create(file)}>Copy this one</button>
          <span className="space" />
          <button disabled={!past.length} onClick={() => step("undo")}>Undo</button>
          <button disabled={!future.length} onClick={() => step("redo")}>Redo</button>
          <button className="main" disabled={saved} onClick={() => void save()}>Save</button>
        </div>
        <Preview file={file} scene={shown} t={t} selected={selected} onSelect={(path) => { setSelected(path); setTab("Items"); }} onMove={moveBy} />
        <div className="row">
          <button onClick={() => setPlaying(!playing)}>{playing ? "Pause" : "Play"}</button>
          <input type="range" aria-label="Time" min={0} max={CRIME_MS} step={100} value={t} onChange={(e) => { setPlaying(false); setT(e.target.valueAsNumber); }} />
          <output>{(t / 1000).toFixed(1)} s</output>
          <button onClick={() => setScene(newScene(file, String(Math.random())))}>Another scene</button>
        </div>
        <p role="status">{message}</p>
        <h2>{problems.length ? `${problems.length} ${problems.length === 1 ? "problem" : "problems"}` : "Nothing is missing"}</h2>
        <ul>{problems.map((text) => <li key={text}>{text}</li>)}</ul>
        <div className="row">
          <button disabled={problems.length > 0 || (looks !== null && looks.at < looks.all)} onClick={() => void look()}>Check what people can see</button>
          {looks && (looks.at < looks.all ? <progress value={looks.at} max={looks.all} />
            : <span>{looks.found.length ? "People could not tell these apart in this scene:" : "People can see every fact in this scene."}{looks.of !== file && " You changed something since."}</span>)}
        </div>
        <ul>{looks?.found.map(({ fact, between, seconds }) => <li key={fact + between.join()}>{fact}: {between.join(" and ")} ({seconds ? `the difference is small, or on screen for only ${seconds} s` : "no visible difference"})</li>)}</ul>
      </section>
      <section className="side">
        <div className="tabs row">{(Object.keys(tabs) as (keyof typeof tabs)[]).map((name) => <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>)}</div>
        <Tab file={file} change={change} scene={shown} setScene={setScene} t={t} selected={selected} select={setSelected} />
      </section>
    </main>
  );
}

export type TabProps = {
  file: LocationFile; change: Change; scene: Scene; setScene(scene: Scene): void; t: number;
  selected: string | null; select(path: string | null): void;
};

const files = await (await fetch("/editor/locations")).json() as LocationFile[];
createRoot(document.getElementById("root")!).render(<Editor files={files} />);
