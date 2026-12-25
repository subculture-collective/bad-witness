import { useCallback, useEffect, useState } from "react";
import { WHO, type JuryRule, type Scene, type View } from "@bad-witness/game";
import { CRIME_MS } from "./art/Crime.tsx";
import { useRoom, useTicking, type RoomLink } from "./connection.ts";
import { LOGIN_PROBLEMS, logIn, loginResult } from "./login.ts";
import { juryOf, QuestionCard, ReplayScreen, Suspects, Timer, Watch } from "./RoomPage.tsx";

/** For viewers of a stream. Nothing here may give away what the stream has not shown yet. */
export function JuryPage({ code }: { code: string }) {
  const link = useRoom(code, "jury");
  const { view, status } = link;
  if (status === "missing" || status === "full") {
    return (
      <main className="page center">
        <h1>{status === "full" ? "This jury is full" : "This jury is closed"}</h1>
        <p>{status === "full" ? "Try again after the round." : "Check the stream for a new link."}</p>
        <a className="button" href="/">Go to Bad Witness</a>
      </main>
    );
  }
  if (view?.juryRule && link.needsLogin) return <LogIn code={code} rule={view.juryRule} />;
  if (!view || (view.juryRule && !link.ballot)) return <main className="page center"><p>Finding you a seat…</p></main>;
  return (
    <>
      {status === "lost" && <p className="banner" role="status">Connection lost. Getting you back in…</p>}
      {link.notice && <p className="banner" role="alert">{link.notice}</p>}
      {/* A new round starts with nothing watched. */}
      <Round key={view.round} code={code} link={link} view={view} />
    </>
  );
}

function LogIn({ code, rule }: { code: string; rule: JuryRule }) {
  const { who, channel } = rule;
  const [problem, setProblem] = useState(
    loginResult === "refused"
      ? `Your Twitch account ${who === "followers" ? "does not follow" : "is not subscribed to"} ${channel.name}.`
      : (loginResult && LOGIN_PROBLEMS[loginResult]) || "",
  );
  return (
    <main className="page center">
      <h1>{juryOf(rule)}</h1>
      <p>Log in so that everyone gets one vote.</p>
      {problem && <p role="alert" className="problem">{problem}</p>}
      <button className="big" onClick={async () => setProblem(await logIn({ jury: code }))}>Log in with Twitch</button>
      {who !== "twitch" && <a href={`https://www.twitch.tv/${channel.login}`}>{channel.name} on Twitch</a>}
      <p className="small jury-rules">We ask Twitch {who === "twitch" ? "who you are" : who === "followers" ? "whether you follow this channel" : "whether you subscribe to this channel"}, once, and then give up our access. Your name is not stored, and your votes are deleted a week after the room was last used.</p>
    </main>
  );
}

function Round({ code, link, view }: { code: string; link: RoomLink; view: View }) {
  const { phase } = view;
  const crime = useCrime(`bad-witness:watched:${code}:${view.round}`, view.me?.scene ?? null, link.serverNow);
  const [showResult, setShowResult] = useState(false);

  if (phase === "lobby" || !view.juryVotes) {
    return (
      <main className="page center">
        <h1>You are on the jury</h1>
        <p>Keep this page open next to the stream. The next crime will show up here.</p>
        <p className="jury-rules">You will see your own version of it, and one or two things in it are wrong. All viewers see the same version and vote together as one honest witness.</p>
      </main>
    );
  }
  if (phase === "replay") {
    if (showResult && view.replay) return <ReplayScreen view={view} replay={view.replay} />;
    return (
      <main className="page center">
        <h1>The jury has voted</h1>
        <p>Watch the stream for the verdict.</p>
        <button className="quiet" onClick={() => setShowResult(true)}>Show the verdict here</button>
      </main>
    );
  }
  if (phase === "role") {
    return <main className="page center"><h1>A crime is about to happen</h1><p>It plays once, here on this page. Remember everything.</p><p className="turn-phone">Turn your phone sideways.</p></main>;
  }
  if (crime.playing) return <Watch scene={crime.playing.scene} startedAt={crime.playing.startedAt} serverNow={link.serverNow} />;
  if (!crime.done && view.me?.scene) {
    return (
      <main className="page center">
        <h1>The crime is ready</h1>
        <p>It takes 20 seconds and plays once.</p>
        <p className="turn-phone">Turn your phone sideways.</p>
        <button className="big" onClick={crime.play}>Watch the crime</button>
        {phase === "report" && <button className="quiet" onClick={crime.skip}>Vote without watching</button>}
      </main>
    );
  }
  if (phase === "watch") return <main className="page center"><h1>That was the crime</h1><p>The questions come up in a moment.</p></main>;

  const votes = link.ballot?.round === view.round ? link.ballot.votes : {};
  const vote = (question: string) => (option: string) => link.send({ t: "vote", question, option });
  const naming = phase === "accuse" || phase === "jury";
  return (
    <main className="page report">
      <header className="bar"><h1>{naming ? "Who is the accomplice?" : "What did you see?"}</h1>{phase === "jury" && view.deadline !== null && <Timer deadline={view.deadline} serverNow={link.serverNow} />}</header>
      {naming && <Suspects view={view} accused={votes[WHO] ?? null} onAccuse={vote(WHO)} />}
      <p className="hint">{naming ? "You can still change your answers." : "Listen to the players and vote. You can change your answers until the jury is done."}</p>
      <div className="questions">
        {view.questions.map((q, i) => <QuestionCard key={q.fact} number={i + 1} question={q} mine={votes[q.fact]} onPick={vote(q.fact)} />)}
      </div>
    </main>
  );
}

/**
 * Plays the crime once, from when the viewer presses play. The start time is
 * stored, so a reload carries on instead of starting again.
 */
function useCrime(key: string, scene: Scene | null, serverNow: () => number) {
  const [startedAt, setStartedAt] = useState<number | null>(() => {
    try { return Number(localStorage.getItem(key)) || null; } catch { return null; }
  });
  // The server stops sending the crime when the report ends. Someone still watching sees the rest.
  const [kept, setKept] = useState(scene);
  useEffect(() => { if (scene) setKept(scene); }, [scene]);
  const done = useTicking(useCallback(() => Number(startedAt !== null && serverNow() - startedAt >= CRIME_MS), [startedAt, serverNow]), 200) === 1;
  const start = (at: number) => {
    setStartedAt(at);
    try { localStorage.setItem(key, String(at)); } catch { /* Private browsing: a reload plays it again. */ }
  };
  return {
    playing: startedAt !== null && !done && kept ? { scene: kept, startedAt } : null,
    done,
    play: () => start(serverNow()),
    skip: () => start(serverNow() - CRIME_MS),
  };
}
