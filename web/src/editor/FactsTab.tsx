import { readFacts, type LocationFile } from "@bad-witness/game";
import type { TabProps } from "./Editor.tsx";
import { SelectField, TextField } from "./fields.tsx";

/** Renames a fact wherever the file mentions it, in the same place in the list. */
function rename(file: LocationFile, from: string, to: string): void {
  file.facts = Object.fromEntries(Object.entries(file.facts).map(([id, fact]) => [id === from ? to : id, fact]));
  file.items = JSON.parse(JSON.stringify(file.items), (key, value) => (key === "fact" && value === from ? to : value));
}

export function FactsTab({ file, change, scene, setScene }: TabProps) {
  const facts = readFacts(file);
  const add = () => change((draft) => {
    let n = 1;
    while (draft.facts[`fact${n}`]) n++;
    draft.facts[`fact${n}`] = { subject: "", question: "", values: [] };
  });
  return (
    <>
      <TextField label="Name of the location" value={file.name} onChange={(name) => change((draft) => { draft.name = name; })} />
      <TextField label="Description for people who cannot see it. It must not give anything away." value={file.description} onChange={(description) => change((draft) => { draft.description = description; })} />
      <p>{Object.keys(file.facts).length} facts. A round asks six, at most two about one subject.</p>
      {Object.entries(file.facts).map(([id, { subject, question, values }], i) => (
        <fieldset key={i}>
          <div className="row">
            <label>ID
              <input defaultValue={id} key={id} onBlur={(e) => {
                const to = e.target.value.trim();
                if (to === id) return;
                if (!to || file.facts[to]) e.target.value = id;
                else change((draft) => rename(draft, id, to));
              }} />
            </label>
            <TextField label="Subject" value={subject} onChange={(next) => change((draft) => { draft.facts[id]!.subject = next; })} />
            <button onClick={() => change((draft) => { delete draft.facts[id]; })}>Delete</button>
          </div>
          <TextField label="Question" value={question} onChange={(next) => change((draft) => { draft.facts[id]!.question = next; })} />
          <div className="row">
            <SelectField label="Answers" value={typeof values === "string" ? values : ""} options={[["colors", "Colors"], ["animals", "Animals"], ["", "My own list"]]}
              onChange={(kind) => change((draft) => { draft.facts[id]!.values = kind === "" ? [] : kind as "colors" | "animals"; })} />
            {facts[id]!.values.length > 0 && <SelectField label="In the picture" value={scene[id] ?? ""} options={facts[id]!.values} onChange={(value) => setScene({ ...scene, [id]: value })} />}
          </div>
          {typeof values !== "string" && (
            <label>Separated by commas
              <input defaultValue={values.join(", ")} key={values.join()} onBlur={(e) => {
                const next = e.target.value.split(",").map((v) => v.trim()).filter(Boolean);
                if (next.join() !== values.join()) change((draft) => { draft.facts[id]!.values = next; });
              }} />
            </label>
          )}
        </fieldset>
      ))}
      <button onClick={add}>Add a fact</button>
    </>
  );
}
