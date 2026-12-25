import { useMemo, useState, type FormEvent } from "react";
import { dealCase } from "@bad-witness/game";
import { Crime, CRIME_MS, FRAME_MS } from "./art/Crime.tsx";
import { useTicking } from "./connection.ts";
import { LOGIN_PROBLEMS, loginResult } from "./login.ts";

const now = () => performance.now();
const ROOM_CODE_LENGTH = 5;
/** Viewers of a stream have a longer code. */
const JURY_CODE_LENGTH = 6;

export function Home() {
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<string | null>((loginResult && LOGIN_PROBLEMS[loginResult]) || null);
  const [busy, setBusy] = useState(false);

  const create = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetch("/api/rooms", { method: "POST" });
      const body = (await res.json()) as { code?: string; error?: string };
      if (!body.code) throw new Error(body.error);
      location.assign(`/r/${body.code}`);
    } catch (error) {
      setProblem((error instanceof Error && error.message) || "Could not open a room. Try again.");
      setBusy(false);
    }
  };
  const join = async (event: FormEvent) => {
    event.preventDefault();
    setProblem(null);
    if (code.length === JURY_CODE_LENGTH) return location.assign(`/j/${code}`);
    const res = await fetch(`/api/rooms/${code}`).catch(() => null);
    if (res?.ok) location.assign(`/r/${code}`);
    else setProblem(res?.status === 404 ? `There is no room ${code}. Check the letters.` : "Could not reach that room. Try again.");
  };

  return (
    <main className="home">
      <Attract />
      <section className="home-card">
        <h1 className="logo">Bad Witness</h1>
        <p>Watch the crime together. Argue about what you saw. One of you is lying, and the rest of you are wrong about something.</p>
        <button className="big" onClick={create} disabled={busy}>Open a room</button>
        <form onSubmit={join}>
          <label htmlFor="code">Have a code?</label>
          <div className="row">
            <input id="code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, JURY_CODE_LENGTH))} placeholder="ABCDE" autoComplete="off" autoCapitalize="characters" spellCheck={false} />
            <button disabled={code.length < ROOM_CODE_LENGTH}>Join</button>
          </div>
        </form>
        {problem && <p role="alert" className="problem">{problem}</p>}
        <p className="small">4 to 8 players, best with 6. Everyone needs a phone or computer, and a way to talk.</p>
      </section>
    </main>
  );
}

/** A made-up crime playing behind the title. It has nothing to do with any real round. */
function Attract() {
  const still = useMemo(() => matchMedia("(prefers-reduced-motion: reduce)").matches, []);
  const scene = useMemo(() => dealCase(String(Math.random()), ["a", "b", "c", "d"]).truth, []);
  const t = useTicking(now, still ? 1e9 : FRAME_MS);
  return <div className="attract" aria-hidden="true"><Crime scene={scene} t={still ? 7_000 : t % CRIME_MS} /></div>;
}
