import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { renderSVG } from "uqr";
import {
  COLORS, differences, factsAt, JURY, MAX_PLAYERS, MIN_PLAYERS,
  type ClientMessage, type JuryRule, type JuryStatus, type Me, type Question, type Replay, type Scene, type View,
} from "@bad-witness/game";
import { Crime, CRIME_MS, FRAME_MS } from "./art/Crime.tsx";
import { paper } from "./art/palette.ts";
import { storedSeat, useRoom, useTicking, type RoomLink } from "./connection.ts";
import { LOGIN_PROBLEMS, logIn, loginResult } from "./login.ts";

type Send = (message: ClientMessage) => void;
const isColor = (value: string) => (COLORS as readonly string[]).includes(value);
export const nameIn = (view: View, id: string) =>
  id === JURY ? "The jury" : view.players.find((p) => p.id === id)?.name ?? "Someone who left";

export function RoomPage({ code, kind }: { code: string; kind: "play" | "stage" }) {
  const link = useRoom(code, kind);
  const { view, status } = link;
  if (status === "missing") {
    return (
      <main className="page center">
        <h1>No room called {code}</h1>
        <p>Rooms are cleared a week after they were last used.</p>
        <a className="button" href="/">Back to the start</a>
      </main>
    );
  }
  if (!view) return <main className="page center"><p>Opening room {code}…</p></main>;
  return (
    <div className={kind}>
      {status === "lost" && <p className="banner" role="status">Connection lost. Getting you back in…</p>}
      {link.notice && <p className="banner" role="alert">{link.notice}</p>}
      <Phase code={code} link={link} view={view} stage={kind === "stage"} />
      {kind === "stage" && view.juryCode && view.phase !== "lobby" && <p className="jury-link">Join the jury: <b>{juryUrl(view.juryCode).replace(/^https?:\/\//, "")}</b></p>}
    </div>
  );
}

function Phase({ code, link, view, stage }: { code: string; link: RoomLink; view: View; stage: boolean }) {
  const { send, serverNow } = link;
  const me = view.me;
  const inRound = me !== null && view.roundPlayers.includes(me.id);

  if (!stage && !me) return <Join code={code} view={view} send={send} />;
  if (view.phase === "lobby") return <Lobby code={code} view={view} connected={link.connected} jury={link.jury} send={send} stage={stage} />;
  if (view.phase === "replay" && view.replay) {
    return (
      <ReplayScreen view={view} replay={view.replay}>
        {!stage && <>
          <div className="row">
            <button className="big" disabled={view.players.length < MIN_PLAYERS} onClick={() => send({ t: "start" })}>Another crime</button>
            <button className="quiet" onClick={() => send({ t: "leave" })}>Leave</button>
          </div>
          <Streaming code={code} view={view} jury={link.jury} send={send} />
        </>}
      </ReplayScreen>
    );
  }
  if (!stage && !inRound) {
    return <main className="page center"><h1>A round is running</h1><p>You are in the next one.</p></main>;
  }
  const clock = view.deadline === null ? null : <Timer deadline={view.deadline} serverNow={serverNow} />;
  switch (view.phase) {
    case "role":
      return (
        <main className="page center">
          {clock}
          <h1>A crime is about to happen</h1>
          <p>It plays once. Watch everything, because you will not be told what matters.</p>
          <p className="turn-phone">Turn your phone sideways.</p>
          {me && <Secret me={me} view={view} />}
        </main>
      );
    case "watch":
      if (stage || !me?.scene || view.startedAt === null) {
        return <main className="page center curtain">{clock}<h1>The witnesses are watching</h1><p>You will see the crime when the round ends.</p></main>;
      }
      return <Watch scene={me.scene} startedAt={view.startedAt} serverNow={serverNow} />;
    case "report":
      return (
        <main className="page report">
          <header className="bar"><h1>Police report</h1>{clock}</header>
          <p className="hint">Agree on what happened. The most popular answer is filed, and a tie counts as wrong.</p>
          <div className="questions">
            {view.questions.map((q, i) => (
              <QuestionCard
                key={q.fact} number={i + 1} question={q} mine={me ? view.picks[me.id]?.[q.fact] : undefined}
                backers={(option) => [
                  ...view.roundPlayers.filter((id) => view.picks[id]?.[q.fact] === option),
                  ...(link.jury?.leaning[q.fact] === option ? [JURY] : []),
                ].map((id) => <span key={id} className={id === JURY ? "jury" : ""}>{nameIn(view, id)}</span>)}
                onPick={me ? (option) => send({ t: "pick", fact: q.fact, option }) : null}
              />
            ))}
          </div>
          {me && <Secret me={me} view={view} docked />}
        </main>
      );
    case "jury":
      return (
        <main className="page center">
          {clock}
          <h1>The jury is deciding</h1>
          <p>{viewers(link.jury?.watching ?? 0)} on the jury. Together they count as one vote.</p>
        </main>
      );
    default:
      return (
        <main className="page accuse">
          <header className="bar"><h1>Who is the accomplice?</h1>{clock}</header>
          <p className="hint">{view.voted.length} of {view.roundPlayers.length} have voted. {view.juryVotes ? "The jury goes last" : "The round ends"} when everyone has.</p>
          <Suspects
            view={view} accused={me?.accused ?? null} self={me?.id}
            note={(id) => (view.voted.includes(id) ? "Has voted" : "Thinking")}
            onAccuse={me ? (target) => send({ t: "accuse", target }) : null}
          />
        </main>
      );
  }
}

export const viewers = (count: number) => (count === 1 ? "1 viewer is" : `${count} viewers are`);

type SuspectsProps = { view: View; accused: string | null; self?: string | undefined; note?: (id: string) => string; onAccuse: ((id: string) => void) | null };
export function Suspects({ view, accused, self, note, onAccuse }: SuspectsProps) {
  return (
    <div className="suspects">
      {view.roundPlayers.map((id) => {
        const content = <><span className="suspect-name">{nameIn(view, id)}</span>{note && <span className="small">{note(id)}</span>}</>;
        return onAccuse
          ? <button key={id} className="suspect" disabled={id === self} aria-pressed={accused === id} onClick={() => onAccuse(id)}>{content}</button>
          : <div key={id} className="suspect">{content}</div>;
      })}
    </div>
  );
}

function Join({ code, view, send }: { code: string; view: View; send: Send }) {
  const [name, setName] = useState("");
  const running = view.phase !== "lobby" && view.phase !== "replay";
  const full = view.players.length >= MAX_PLAYERS;
  const submit = (event: FormEvent) => { event.preventDefault(); send({ t: "join", name }); };
  return (
    <main className="page center">
      <p className="small">Room {code}</p>
      <h1>Who are you?</h1>
      <form className="row" onSubmit={submit}>
        <input aria-label="Your name" value={name} maxLength={20} autoFocus autoComplete="nickname" onChange={(e) => setName(e.target.value)} />
        <button disabled={!name.trim() || running || full}>Join</button>
      </form>
      {running && <p>A round is running. You can join when it ends.</p>}
      {full && <p>This room is full.</p>}
      {view.players.length > 0 && <p className="small">Already here: {view.players.map((p) => p.name).join(", ")}</p>}
    </main>
  );
}

type LobbyProps = { code: string; view: View; connected: string[]; jury: JuryStatus | null; send: Send; stage: boolean };
function Lobby({ code, view, connected, jury, send, stage }: LobbyProps) {
  // Viewers see the stage. With a jury open they get its link, not a seat in the game.
  const forViewers = stage && view.juryCode !== null;
  const shownCode = forViewers ? view.juryCode! : code;
  const url = forViewers ? juryUrl(shownCode) : `${location.origin}/r/${code}`;
  const qr = useMemo(() => renderSVG(url, { border: 2 }), [url]);
  const missing = MIN_PLAYERS - view.players.length;
  return (
    <main className="page lobby">
      <section className="invite">
        <div className="qr" role="img" aria-label={`QR code for ${url}`} dangerouslySetInnerHTML={{ __html: qr }} />
        <div>
          <p className="small">{forViewers ? "Join the jury" : "Join"} at {location.host}</p>
          <h1 className="code">{shownCode}</h1>
          {!stage && <CopyButton text={url} label="Copy invite link" />}
          {forViewers && view.juryRule && <p>{juryOf(view.juryRule)}</p>}
          {forViewers && <p>{viewers(jury?.watching ?? 0)} on the jury.</p>}
        </div>
      </section>
      <section>
        <h2>Witnesses ({view.players.length} of {MAX_PLAYERS})</h2>
        <ul className="players">
          {view.players.map((p) => <li key={p.id} className={connected.includes(p.id) ? "" : "away"}>{p.name}{p.id === view.me?.id && " (you)"}{!connected.includes(p.id) && " (away)"}</li>)}
        </ul>
        {!stage && (
          <div className="row">
            <button className="big" disabled={missing > 0} onClick={() => send({ t: "start" })}>Start the crime</button>
            <button className="quiet" onClick={() => send({ t: "leave" })}>Leave</button>
          </div>
        )}
        {missing > 0 && <p>{missing} more {missing === 1 ? "player" : "players"} needed.</p>}
      </section>
      <section>
        <h2>How it works</h2>
        <ol className="rules">
          <li>Everyone watches the same crime once.</li>
          <li>Every honest witness remembers one or two things wrong. You will not know which.</li>
          <li>One of you is the accomplice. They saw everything correctly, and they are lying.</li>
          <li>Fill in the police report together, then vote for the accomplice.</li>
          <li>The accomplice wins if at least two answers are wrong and they escape the vote.</li>
        </ol>
      </section>
      {!stage && <Streaming code={code} view={view} jury={jury} send={send} />}
    </main>
  );
}

const juryUrl = (juryCode: string) => `${location.origin}/j/${juryCode}`;

/** Who a jury is for, as a heading. */
export function juryOf({ who, channel }: JuryRule): string {
  return who === "twitch" ? "A jury for anyone on Twitch" : `A jury for ${who === "followers" ? "followers of" : "subscribers to"} ${channel.name}`;
}

function Streaming({ code, view, jury, send }: { code: string; view: View; jury: JuryStatus | null; send: Send }) {
  const [canLogIn, setCanLogIn] = useState(false);
  const [who, setWho] = useState<JuryRule["who"] | "anyone">("anyone");
  const [problem, setProblem] = useState((loginResult && LOGIN_PROBLEMS[loginResult]) || "");
  useEffect(() => {
    fetch("/api/config").then((res) => res.json()).then((config: { twitch: boolean }) => setCanLogIn(config.twitch), () => {});
  }, []);
  const toggle = async () => {
    const token = storedSeat(code);
    if (view.juryCode || who === "anyone" || !token) return send({ t: "jury", open: !view.juryCode });
    setProblem(await logIn({ room: code, token, who }));
  };
  return (
    <section className="streaming">
      <h2>Streaming?</h2>
      <p>Show the OBS page, and play on a screen your viewers cannot see.</p>
      {view.juryCode
        ? <p>{viewers(jury?.watching ?? 0)} on the jury. They see their own version of the crime, and together they count as one more honest witness.{view.juryRule && ` ${juryOf(view.juryRule)}.`}</p>
        : <p>Open a jury to let viewers play too. The OBS page then shows their link instead of your room code.</p>}
      {problem && <p role="alert" className="problem">{problem}</p>}
      {canLogIn && !view.juryCode && (
        <label className="who">Who can vote
          <select value={who} onChange={(e) => setWho(e.target.value as typeof who)}>
            <option value="anyone">Anyone with the link</option>
            <option value="twitch">Anyone on Twitch, one vote per account</option>
            <option value="followers">Followers of my Twitch channel</option>
            <option value="subscribers">Subscribers to my Twitch channel</option>
          </select>
        </label>
      )}
      <div className="row wrap">
        <CopyButton text={`${location.origin}/r/${code}/stage`} label="Copy OBS link" quiet />
        {view.juryCode && <CopyButton text={juryUrl(view.juryCode)} label="Copy jury link" quiet />}
        <button className="quiet" onClick={toggle}>{view.juryCode ? "Close the jury" : who === "anyone" ? "Open a jury" : "Log in with Twitch to open a jury"}</button>
      </div>
    </section>
  );
}

function CopyButton({ text, label, quiet = false }: { text: string; label: string; quiet?: boolean }) {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard.writeText(text).then(
    () => { setCopied(true); setTimeout(() => setCopied(false), 1_500); },
    () => window.prompt("Copy this link:", text),
  );
  return <button className={quiet ? "quiet" : ""} onClick={copy}>{copied ? "Copied" : label}</button>;
}

export function Timer({ deadline, serverNow }: { deadline: number; serverNow: () => number }) {
  const left = useTicking(useCallback(() => Math.max(0, Math.ceil((deadline - serverNow()) / 1_000)), [deadline, serverNow]), 200);
  return <p className={`timer ${left <= 10 ? "late" : ""}`} role="timer">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</p>;
}

export function Watch({ scene, startedAt, serverNow }: { scene: Scene; startedAt: number; serverNow: () => number }) {
  const t = useTicking(useCallback(() => serverNow() - startedAt, [serverNow, startedAt]), FRAME_MS);
  return <main className="watch"><Crime scene={scene} t={Math.min(t, CRIME_MS)} /></main>;
}

/**
 * Everyone has this button and it always looks the same, so using it gives
 * nothing away. It shows only while held, to keep it off streams.
 */
function Secret({ me, view, docked = false }: { me: Me; view: View; docked?: boolean }) {
  const [held, setHeld] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!held) return;
    const release = () => setHeld(false);
    const events = ["pointerup", "pointercancel", "blur", "keyup"] as const;
    events.forEach((name) => window.addEventListener(name, release));
    return () => events.forEach((name) => window.removeEventListener(name, release));
  }, [held]);
  const text = (fact: string) => view.questions.find((q) => q.fact === fact)?.text;
  return (
    <div className={`secret ${docked ? "docked" : ""}`}>
      {held && (
        <div className="secret-card">
          {me.role === "accomplice" ? (
            <>
              <h2>You are the accomplice</h2>
              {me.caseFile ? (
                <dl>{me.caseFile.map(({ fact, truth, falseVersion }) => (
                  <div key={fact}><dt>{text(fact)}</dt><dd>True: <b>{truth}</b>{falseVersion ? <>. Someone saw: <b>{falseVersion}</b></> : ". Everyone saw this."}</dd></div>
                ))}</dl>
              ) : <p>You will see what really happened. Get two answers filed wrong, and do not get caught.</p>}
            </>
          ) : (
            <><h2>You are an honest witness</h2><p>One or two things you saw were not what happened. Get the report right and find the accomplice.</p></>
          )}
        </div>
      )}
      <button ref={button} className="hold" onPointerDown={() => setHeld(true)} onContextMenu={(e) => e.preventDefault()} onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") setHeld(true); }}>
        Hold to see your secret
      </button>
    </div>
  );
}

function Answer({ value }: { value: string }) {
  return <>{isColor(value) && <span className="swatch" style={{ background: paper(value) }} />}{value}</>;
}

type QuestionProps = { number: number; question: Question; mine: string | undefined; backers?: (option: string) => ReactNode; onPick: ((option: string) => void) | null };
export function QuestionCard({ number, question, mine, backers, onPick }: QuestionProps) {
  const { text, options } = question;
  return (
    <section className="question" aria-label={`Question ${number}`}>
      <h2>{text}</h2>
      <div className="options">
        {options.map((option) => {
          const content = <><span className="answer"><Answer value={option} /></span>{backers && <span className="backers">{backers(option)}</span>}</>;
          return onPick
            ? <button key={option} className="option" aria-pressed={mine === option} onClick={() => onPick(option)}>{content}</button>
            : <div key={option} className="option">{content}</div>;
        })}
      </div>
    </section>
  );
}

const REPLAY_LOOP_MS = CRIME_MS + 1_500;
const pageNow = () => performance.now();

export function ReplayScreen({ view, replay, children }: { view: View; replay: Replay; children?: ReactNode }) {
  const { result, accomplice, truth, scenes, accusations } = replay;
  const witnesses = [...view.roundPlayers.filter((id) => id !== accomplice), ...(scenes[JURY] ? [JURY] : [])];
  const votes = [...Object.entries(accusations), ...(result.jury?.accused ? [[JURY, result.jury.accused] as const] : [])];
  const [chosen, setChosen] = useState<string | null>(null);
  const [start] = useState(pageNow);
  const t = useTicking(pageNow, FRAME_MS) - start;
  // Without a choice, show each witness's version in turn.
  const shown = chosen ?? witnesses[Math.floor(t / REPLAY_LOOP_MS) % witnesses.length]!;
  const time = Math.min(CRIME_MS, Math.max(0, t) % REPLAY_LOOP_MS);
  const scene = scenes[shown] ?? truth;
  const wrongFacts = differences(scene, truth);
  const facts = factsAt(truth.location);
  const caught = result.mostAccused === accomplice;

  return (
    <main className="page replay">
      <header>
        <h1>{result.winner === "accomplice" ? "The accomplice got away with it" : "The witnesses win"}</h1>
        <p>
          <b>{nameIn(view, accomplice)}</b> was the accomplice, and {caught ? "you caught them" : result.mostAccused ? <>you accused <b>{nameIn(view, result.mostAccused)}</b></> : "you could not agree on who to accuse"}. {result.wrong === 0 ? "Every answer was right." : `${result.wrong} of ${view.questions.length} answers were wrong.`}
        </p>
      </header>
      <div className="versions">
        <figure><Crime scene={truth} t={time} /><figcaption>What really happened</figcaption></figure>
        <figure><Crime scene={scene} t={time} /><figcaption>{nameIn(view, shown)}’s version</figcaption></figure>
      </div>
      <div className="row wrap" role="group" aria-label="Whose version to show">
        {witnesses.map((id) => <button key={id} className="quiet" aria-pressed={shown === id} onClick={() => setChosen(id)}>{nameIn(view, id)}</button>)}
      </div>
      <ul className="mistakes">
        {wrongFacts.map((fact) => <li key={fact}>{facts[fact]!.question} {nameIn(view, shown)} saw <b><Answer value={scene[fact]!} /></b>. It was <b><Answer value={truth[fact]!} /></b>.</li>)}
      </ul>
      <ul className="filed" aria-label="The report you filed">
        {view.questions.map(({ fact, text }) => {
          const filed = result.filed[fact];
          const right = filed === truth[fact];
          return (
            <li key={fact} className={right ? "right" : "wrong"}>
              <span className="small">{text}</span>
              <span>{right ? "✓ " : "✗ "}<b>{filed ? <Answer value={filed} /> : "No agreement"}</b>{!right && <>, but it was <b><Answer value={truth[fact]!} /></b></>}</span>
            </li>
          );
        })}
      </ul>
      <p className="small votes">{votes.map(([from, to]) => `${nameIn(view, from)} accused ${nameIn(view, to)}`).join(". ")}</p>
      {children}
    </main>
  );
}
