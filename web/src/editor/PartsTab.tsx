import { useState } from "react";
import { paper } from "../art/palette.ts";
import { Fitted } from "../art/Fitted.tsx";
import type { TabProps } from "./Editor.tsx";
import { TextField } from "./fields.tsx";
import { importSvg } from "./svg.ts";

/** An SVG drawing as text, or read from a file. */
export function SvgField({ value, name, onChange }: { value: string; name: string; onChange(svg: string): void }) {
  const [problem, setProblem] = useState("");
  const read = async (file: File | undefined) => {
    if (!file) return;
    try {
      onChange(importSvg(await file.text(), 200, name));
      setProblem("");
    } catch (error) {
      setProblem((error as Error).message);
    }
  };
  return (
    <>
      <TextField label='SVG. {color} becomes the color of the item. Shapes get a paper edge unless they have a stroke or class="flat".' lines={4} value={value} onChange={onChange} />
      <label>Or take it from an SVG file, 200 units tall and standing on its spot
        <input type="file" accept=".svg,image/svg+xml" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {problem && <p role="alert">{problem}</p>}
    </>
  );
}

export function PartsTab({ file, change }: TabProps) {
  const [open, setOpen] = useState<string | null>(null);
  const [set, value] = open?.split("\n") ?? [];
  const svg = set === undefined || value === undefined ? undefined : file.parts[set]?.[value];

  const addTo = (name: string) => {
    const drawing = prompt(`Which answer is the new drawing in "${name}" for?`)?.trim();
    if (!drawing || file.parts[name]?.[drawing] !== undefined) return;
    change((draft) => { (draft.parts[name] ??= {})[drawing] = '<rect x="-50" y="-100" width="100" height="100" rx="10" fill="{color}"/>'; });
    setOpen(`${name}\n${drawing}`);
  };
  return (
    <>
      <p>A set has one drawing for each answer to a question. An item then shows the one that fits.</p>
      {Object.entries(file.parts).map(([name, drawings]) => (
        <fieldset key={name}>
          <legend>{name}</legend>
          <div className="drawings">
            {Object.entries(drawings).map(([answer, drawing]) => (
              <button key={answer} aria-pressed={open === `${name}\n${answer}`} onClick={() => setOpen(`${name}\n${answer}`)}>
                <Fitted svg={drawing.replaceAll("{color}", paper("red"))} key={drawing} />{answer}
              </button>
            ))}
            <button onClick={() => addTo(name)}>Add a drawing</button>
          </div>
          {name === set && value !== undefined && svg !== undefined && (
            <div className="form">
              <h3>{value}</h3>
              <SvgField key={open} value={svg} name={value} onChange={(next) => change((draft) => { draft.parts[name]![value] = next; })} />
              <button onClick={() => change((draft) => {
                delete draft.parts[name]![value];
                if (!Object.keys(draft.parts[name]!).length) delete draft.parts[name];
              })}>Delete this drawing</button>
            </div>
          )}
        </fieldset>
      ))}
      <button onClick={() => { const name = prompt("What is the new set called?")?.trim(); if (name && !file.parts[name]) addTo(name); }}>Add a set</button>
    </>
  );
}
