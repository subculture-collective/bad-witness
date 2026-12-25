import { useState, type ReactNode } from "react";
import { COLORS, type Choice, type FactId, type Moving } from "@bad-witness/game";
import { now } from "../art/Drawn.tsx";

export function TextField({ label, value, onChange, list, lines }: { label: string; value: string; onChange(value: string): void; list?: string; lines?: number }) {
  return (
    <label className={lines ? "wide" : undefined}>{label}
      {lines ? <textarea rows={lines} value={value} spellCheck={false} onChange={(e) => onChange(e.target.value)} />
        : <input value={value} list={list} onChange={(e) => onChange(e.target.value)} />}
    </label>
  );
}

export function NumberField({ label, value, onChange, step = 1 }: { label: string; value: number; onChange(value: number): void; step?: number }) {
  // What is being typed. "-" is not a number yet.
  const [typing, setTyping] = useState<string | null>(null);
  return (
    <label>{label}
      <input type="number" step={step} value={typing ?? value} onBlur={() => setTyping(null)} onChange={(e) => {
        setTyping(e.target.value);
        if (!Number.isNaN(e.target.valueAsNumber)) onChange(e.target.valueAsNumber);
      }} />
    </label>
  );
}

export function SelectField({ label, value, options, onChange }: { label: string; value: string; options: readonly (string | readonly [value: string, text: string])[]; onChange(value: string): void }) {
  return (
    <label>{label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((option) => { const [v, text] = typeof option === "string" ? [option, option] : option; return <option key={v} value={v}>{text}</option>; })}
      </select>
    </label>
  );
}

/** Something that is always the same, or follows a fact. */
export function ChoiceField({ label, value, facts, always, onChange }: { label: string; value: Choice; facts: readonly FactId[]; always: readonly string[]; onChange(value: Choice): void }) {
  const fixed = typeof value === "string";
  return (
    <>
      <SelectField label={label} value={fixed ? "" : value.fact} options={[["", "Always the same"], ...facts.map((id) => [id, `Depends on ${id}`] as const)]}
        onChange={(fact) => onChange(fact ? { fact } : always[0] ?? "")} />
      {fixed && (always === COLORS
        ? <TextField label="Which" value={value} list="colors" onChange={onChange} />
        : <SelectField label="Which" value={value} options={always.includes(value) ? always : [value, ...always]} onChange={onChange} />)}
    </>
  );
}

const Rows = ({ title, children }: { title: string; children: ReactNode }) => <fieldset><legend>{title}</legend>{children}</fieldset>;

/** A number, or stops in time that it moves between. */
export function MovingField({ label, value, rest, t, step, onChange }: { label: string; value: Moving | undefined; rest: number; t: number; step?: number; onChange(value: Moving): void }) {
  if (typeof value !== "object") {
    return (
      <div className="row">
        <NumberField label={label} value={value ?? rest} step={step ?? 1} onChange={onChange} />
        <button onClick={() => onChange([[Math.round(t), value ?? rest]])}>Move over time</button>
      </div>
    );
  }
  const set = (i: number, stop: [number, number]) => onChange(value.map((old, j) => (j === i ? stop : old)));
  return (
    <Rows title={`${label} over time`}>
      {value.map(([time, v], i) => (
        <div className="row" key={i}>
          <NumberField label="At second" step={0.1} value={time / 1000} onChange={(s) => set(i, [Math.round(s * 1000), v])} />
          <NumberField label={label} step={step ?? 1} value={v} onChange={(next) => set(i, [time, next])} />
          <button aria-label="Remove this stop" onClick={() => onChange(value.length > 1 ? value.filter((_, j) => j !== i) : v)}>✕</button>
        </div>
      ))}
      <button onClick={() => onChange(withStop(value, t, now(value, t, rest)))}>Add a stop now</button>
    </Rows>
  );
}

/** Sets the value at a time. A stop close to it is changed instead of adding another. */
export function withStop(value: Moving | undefined, t: number, next: number): Moving {
  if (typeof value !== "object") return next;
  const near = value.findIndex(([time]) => Math.abs(time - t) < 100);
  if (near >= 0) return value.map(([time, v], i) => [time, i === near ? next : v]);
  return [...value, [Math.round(t), next] as [number, number]].sort((a, b) => a[0] - b[0]);
}

/** Stretches of time. */
export function SpansField({ title, empty, value, t, onChange }: { title: string; empty: string; value: [number, number][] | undefined; t: number; onChange(value: [number, number][] | undefined): void }) {
  const spans = value ?? [];
  const set = (i: number, span: [number, number]) => onChange(spans.map((old, j) => (j === i ? span : old)));
  return (
    <Rows title={title}>
      {spans.length === 0 && <p>{empty}</p>}
      {spans.map(([from, until], i) => (
        <div className="row" key={i}>
          <NumberField label="From second" step={0.1} value={from / 1000} onChange={(s) => set(i, [Math.round(s * 1000), until])} />
          <NumberField label="Until" step={0.1} value={until / 1000} onChange={(s) => set(i, [from, Math.round(s * 1000)])} />
          <button aria-label="Remove these times" onClick={() => onChange(spans.length > 1 ? spans.filter((_, j) => j !== i) : undefined)}>✕</button>
        </div>
      ))}
      <button onClick={() => onChange([...spans, [Math.round(t), Math.round(t) + 2000]])}>Add times</button>
    </Rows>
  );
}
