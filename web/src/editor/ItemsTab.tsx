import { ANIMALS, COLORS, type Drawing, type FactId, type Item, type LocationFile, type Wave } from "@bad-witness/game";
import { SHARED_VALUES } from "../art/Drawn.tsx";
import type { TabProps } from "./Editor.tsx";
import { ChoiceField, MovingField, NumberField, SelectField, SpansField, TextField } from "./fields.tsx";
import { SvgField } from "./PartsTab.tsx";

/** The item at a path such as "4.0", the list it is in and its place there. */
export function find(file: LocationFile, path: string): [item: Item | undefined, list: Item[], index: number] {
  const steps = path.split(".").map(Number);
  let list = file.items;
  for (const step of steps.slice(0, -1)) list = list[step]?.holding ?? [];
  const index = steps.at(-1)!;
  return [list[index], list, index];
}

const inside = (path: string, index: number) => [...path.split(".").slice(0, -1), index].join(".");
const KINDS = [["svg", "A drawing"], ["part", "One of a set of drawings"], ["animal", "An animal in a coat"], ["group", "Nothing, it only holds other items"]] as const;
const kindOf = (draw: Drawing) => KINDS.find(([kind]) => kind in draw)![0];

const reveal = (el: HTMLElement | null) => el?.scrollIntoView({ block: "nearest" });

function List({ items, path, selected, select }: { items: readonly Item[]; path: string; selected: string | null; select(path: string): void }) {
  return (
    <ol>
      {items.map((item, i) => {
        const own = path ? `${path}.${i}` : `${i}`;
        return (
          <li key={own}>
            <button aria-pressed={selected === own} ref={selected === own ? reveal : null} onClick={() => select(own)}>{item.name || "Without a name"}</button>
            {item.holding && <List items={item.holding} path={own} selected={selected} select={select} />}
          </li>
        );
      })}
    </ol>
  );
}

export function ItemsTab({ file, change, t, selected, select }: TabProps) {
  const [item, siblings, index] = selected === null ? [undefined, [], 0] : find(file, selected);
  const colorFacts = Object.keys(file.facts).filter((id) => file.facts[id]!.values === "colors");
  const animalFacts = Object.keys(file.facts).filter((id) => file.facts[id]!.values === "animals");
  const listFacts = Object.keys(file.facts).filter((id) => Array.isArray(file.facts[id]!.values));
  const sets = [...new Set([...Object.keys(file.parts), ...Object.keys(SHARED_VALUES)])].sort();
  const valuesOf = (set: string) => [...new Set([...Object.keys(file.parts[set] ?? {}), ...(SHARED_VALUES[set] ?? [])])];

  const edit = (work: (item: Item) => void) => change((draft) => work(find(draft, selected!)[0]!));
  /** Changes the list the selected item is in, and selects `then`. */
  const arrange = (work: (list: Item[], at: number) => void, then: string | null) => {
    change((draft) => { const [, list, at] = find(draft, selected!); work(list, at); });
    select(then);
  };
  const fresh = (): Item => ({ name: "New item", draw: { svg: '<circle r="60" fill="{color}"/>' }, color: "red", at: { x: 800, y: 450 } });
  const add = () => {
    if (!item) {
      change((draft) => { draft.items.push(fresh()); });
      select(String(file.items.length));
    } else arrange((list, at) => list.splice(at + 1, 0, fresh()), inside(selected!, index + 1));
  };
  const setKind = (kind: string) => edit((it) => {
    const set = Object.keys(file.parts)[0] ?? "loot";
    const animal = animalFacts[0] ? { fact: animalFacts[0] } : ANIMALS[0];
    it.draw = ({
      svg: { svg: '<circle r="60" fill="{color}"/>' }, group: { group: true },
      part: { part: set, value: valuesOf(set)[0] ?? "" }, animal: { animal, coat: "blue" },
    } as Record<string, Drawing>)[kind]!;
  });

  const form = (it: Item) => {
    const { draw, at = {}, waves = [], mirror } = it;
    const always = (set: string) => valuesOf(set);
    const place = (key: "x" | "y" | "scale" | "turn", label: string, rest: number, step?: number) => (
      <MovingField label={label} value={at[key]} rest={rest} t={t} {...(step ? { step } : {})} onChange={(value) => edit((x) => { x.at = { ...x.at, [key]: value }; })} />
    );
    const setWave = (i: number, wave: Wave) => edit((x) => { x.waves![i] = wave; });
    return (
      <div className="form" key={selected}>
        <div className="row">
          <button disabled={index === 0} onClick={() => arrange((list, i) => list.splice(i - 1, 0, ...list.splice(i, 1)), inside(selected!, index - 1))}>Further back</button>
          <button disabled={index === siblings.length - 1} onClick={() => arrange((list, i) => list.splice(i + 1, 0, ...list.splice(i, 1)), inside(selected!, index + 1))}>Further front</button>
          <button onClick={() => arrange((list, i) => list.splice(i + 1, 0, structuredClone(list[i]!)), inside(selected!, index + 1))}>Copy</button>
          <button onClick={() => { edit((x) => { x.holding = [...(x.holding ?? []), { ...fresh(), at: { x: 0, y: 0 } }]; }); select(`${selected}.${it.holding?.length ?? 0}`); }}>Add something it holds</button>
          <button onClick={() => arrange((list, i) => list.splice(i, 1), null)}>Delete</button>
        </div>
        <TextField label="Name" value={it.name} onChange={(name) => edit((x) => { x.name = name; })} />
        <SelectField label="What it is" value={kindOf(draw)} options={KINDS} onChange={setKind} />
        {"svg" in draw && <SvgField value={draw.svg} name={it.name} onChange={(svg) => edit((x) => { x.draw = { svg }; })} />}
        {"part" in draw && <>
          <SelectField label="Set" value={draw.part} options={sets} onChange={(part) => edit((x) => { x.draw = { ...draw, part }; })} />
          <ChoiceField label="Which drawing" value={draw.value} facts={draw.part === "heads" ? animalFacts : listFacts} always={always(draw.part)} onChange={(value) => edit((x) => { x.draw = { ...draw, value }; })} />
        </>}
        {"animal" in draw && <>
          <ChoiceField label="Animal" value={draw.animal} facts={animalFacts} always={ANIMALS} onChange={(animal) => edit((x) => { x.draw = { ...draw, animal }; })} />
          <ChoiceField label="Coat" value={draw.coat} facts={colorFacts} always={COLORS} onChange={(coat) => edit((x) => { x.draw = { ...draw, coat }; })} />
          <SelectField label="Hat" value={draw.hat?.part ?? ""} options={[["", "None"], ...sets]} onChange={(part) => edit((x) => {
            const { hat: _, ...rest } = draw;
            x.draw = part ? { ...rest, hat: { part, value: always(part)[0] ?? "", color: "red" } } : rest;
          })} />
          {draw.hat && <>
            <ChoiceField label="Which hat" value={draw.hat.value} facts={listFacts} always={always(draw.hat.part)} onChange={(value) => edit((x) => { x.draw = { ...draw, hat: { ...draw.hat!, value } }; })} />
            <ChoiceField label="Hat color" value={draw.hat.color} facts={colorFacts} always={COLORS} onChange={(color) => edit((x) => { x.draw = { ...draw, hat: { ...draw.hat!, color } }; })} />
          </>}
          <SpansField title="Walking" empty="It stands still." value={draw.walk} t={t} onChange={(walk) => edit((x) => {
            const { walk: _, ...rest } = draw;
            x.draw = walk ? { ...rest, walk } : rest;
          })} />
        </>}
        {("svg" in draw || "part" in draw) && <ChoiceField label="Color of {color}" value={it.color ?? "red"} facts={colorFacts} always={COLORS} onChange={(color) => edit((x) => { x.color = color; })} />}
        {place("x", "Across", 0)}
        {place("y", "Down", 0)}
        {place("scale", "Size", 1, 0.05)}
        {place("turn", "Turn", 0)}
        <SpansField title="When it can be seen" empty="All the time." value={it.show} t={t} onChange={(show) => edit((x) => { if (show) x.show = show; else delete x.show; })} />
        <fieldset>
          <legend>Swaying</legend>
          {waves.map((wave, i) => (
            <div className="row" key={i}>
              <SelectField label="Direction" value={wave.on} options={[["x", "Across"], ["y", "Up and down"], ["turn", "Turning"]]} onChange={(on) => setWave(i, { ...wave, on: on as Wave["on"] })} />
              <NumberField label="How far" value={wave.size} onChange={(size) => setWave(i, { ...wave, size })} />
              <NumberField label="Seconds" step={0.1} value={wave.every / 1000} onChange={(s) => { if (s > 0) setWave(i, { ...wave, every: Math.round(s * 1000) }); }} />
              <button aria-label="Remove this swaying" onClick={() => edit((x) => { x.waves!.splice(i, 1); if (!x.waves!.length) delete x.waves; })}>✕</button>
            </div>
          ))}
          <button onClick={() => edit((x) => { x.waves = [...(x.waves ?? []), { on: "turn", size: 3, every: 1500 }]; })}>Add swaying</button>
        </fieldset>
        <NumberField label="Shadow (0 is none)" value={it.lift ?? 7} onChange={(lift) => edit((x) => { x.lift = lift; })} />
        <label className="check"><input type="checkbox" checked={it.flip ?? false} onChange={(e) => edit((x) => { if (e.target.checked) x.flip = true; else delete x.flip; })} />Faces the other way</label>
        <SelectField label="Mirrored by a fact" value={mirror?.fact ?? ""} options={[["", "Never"], ...listFacts]} onChange={(fact: FactId) => edit((x) => {
          if (fact) x.mirror = { fact, is: file.facts[fact]!.values[0]!, about: 800 }; else delete x.mirror;
        })} />
        {mirror && <>
          <SelectField label="When the answer is" value={mirror.is} options={(file.facts[mirror.fact]?.values as string[] | undefined) ?? []} onChange={(is) => edit((x) => { x.mirror = { ...mirror, is }; })} />
          <NumberField label="Around the line at" value={mirror.about} onChange={(about) => edit((x) => { x.mirror = { ...mirror, about }; })} />
        </>}
      </div>
    );
  };

  return (
    <>
      <div className="row"><button onClick={add}>Add an item</button><span>From back to front. Click something in the picture to select it, then drag it.</span></div>
      <div className="list"><List items={file.items} path="" selected={selected} select={select} /></div>
      {item && form(item)}
    </>
  );
}
