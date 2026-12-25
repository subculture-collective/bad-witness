import { useCallback, useEffect, useRef, useState } from "react";
import type { ClientMessage, JuryStatus, ServerMessage, View } from "@bad-witness/game";
import { storedPass } from "./login.ts";

export type Status = "connecting" | "open" | "lost" | "missing" | "full";
export type Ballot = { round: number; votes: Record<string, string> };
export type RoomLink = {
  status: Status;
  view: View | null;
  connected: string[];
  jury: JuryStatus | null;
  /** A viewer's own votes. Null until they are on the jury. */
  ballot: Ballot | null;
  /** This jury wants a Twitch login first. */
  needsLogin: boolean;
  notice: string | null;
  /** The server's clock, as a time this page can compare with deadlines. */
  serverNow(): number;
  send(message: ClientMessage): void;
};

const NO_SUCH_ROOM = 4404;
const JURY_FULL = 4409;
const JUROR_KEY = "bad-witness:juror";
const seatKey = (code: string) => `bad-witness:seat:${code}`;

export function storedSeat(code: string): string | null {
  try { return localStorage.getItem(seatKey(code)); } catch { return null; }
}
function storeSeat(code: string, token: string | null): void {
  try {
    if (token) localStorage.setItem(seatKey(code), token);
    else localStorage.removeItem(seatKey(code));
  } catch { /* Private browsing: the seat lasts as long as the page. */ }
}

/** This browser's vote on any jury. Kept, so a reload does not vote twice. */
function jurorToken(): string {
  try {
    const known = localStorage.getItem(JUROR_KEY);
    if (known) return known;
  } catch { /* Private browsing: the token lasts as long as the page. */ }
  const token = Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => b.toString(16).padStart(2, "0")).join("");
  try { localStorage.setItem(JUROR_KEY, token); } catch { /* As above. */ }
  return token;
}

/** `code` is the room's code, or the jury's code for a viewer. */
export function useRoom(code: string, kind: "play" | "stage" | "jury"): RoomLink {
  const [status, setStatus] = useState<Status>("connecting");
  const [state, setState] = useState<{ view: View; connected: string[]; jury: JuryStatus | null } | null>(null);
  const [ballot, setBallot] = useState<Ballot | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const socket = useRef<WebSocket | null>(null);
  const offset = useRef(0);
  const token = useRef<string | null>(null);

  useEffect(() => {
    let stopped = false;
    let attempts = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let clearNotice: ReturnType<typeof setTimeout> | undefined;
    token.current = kind === "play" ? storedSeat(code) : kind === "jury" ? storedPass(code) ?? jurorToken() : null;

    const open = () => {
      const scheme = location.protocol === "https:" ? "wss" : "ws";
      const ws = new WebSocket(`${scheme}://${location.host}/api/${kind === "jury" ? `jury/${code}` : `rooms/${code}/${kind}`}`);
      socket.current = ws;
      ws.onopen = () => {
        attempts = 0;
        setStatus("open");
        if (token.current) ws.send(JSON.stringify({ t: kind === "jury" ? "juror" : "resume", token: token.current } satisfies ClientMessage));
      };
      ws.onmessage = (event: MessageEvent<string>) => {
        const message = JSON.parse(event.data) as ServerMessage;
        if (message.t === "view") {
          offset.current = message.now - Date.now();
          setState({ view: message.view, connected: message.connected, jury: message.jury });
        } else if (message.t === "ballot") {
          setBallot(message);
        } else if (message.t === "seat") {
          token.current = message.token;
          storeSeat(code, message.token);
        } else {
          if (message.code === "SEAT_GONE") { token.current = null; storeSeat(code, null); return; }
          if (message.code === "LOGIN_NEEDED") return setNeedsLogin(true);
          setNotice(message.message);
          clearTimeout(clearNotice);
          clearNotice = setTimeout(() => setNotice(null), 4_000);
        }
      };
      ws.onclose = (event) => {
        if (stopped || socket.current !== ws) return;
        if (event.code === NO_SUCH_ROOM) return setStatus("missing");
        if (event.code === JURY_FULL) return setStatus("full");
        setStatus("lost");
        retry = setTimeout(open, Math.min(5_000, 300 * 2 ** attempts++));
      };
    };
    open();
    // A phone waking up should not sit through the retry delay.
    const wake = () => {
      if (document.visibilityState !== "visible" || socket.current?.readyState !== WebSocket.CLOSED) return;
      clearTimeout(retry);
      open();
    };
    document.addEventListener("visibilitychange", wake);
    return () => {
      stopped = true;
      clearTimeout(retry);
      clearTimeout(clearNotice);
      document.removeEventListener("visibilitychange", wake);
      socket.current?.close();
    };
  }, [code, kind]);

  const send = useCallback((message: ClientMessage) => {
    if (message.t === "leave") { token.current = null; storeSeat(code, null); }
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(message));
  }, [code]);
  const serverNow = useCallback(() => Date.now() + offset.current, []);
  return { status, view: state?.view ?? null, connected: state?.connected ?? [], jury: state?.jury ?? null, ballot, needsLogin, notice, serverNow, send };
}

/** Re-renders every `ms` and returns the current value of `read`. */
export function useTicking(read: () => number, ms: number): number {
  const [value, setValue] = useState(read);
  useEffect(() => {
    let last = -Infinity;
    let frame = requestAnimationFrame(function tick(now) {
      if (now - last >= ms - 4) { last = now; setValue(read()); }
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [read, ms]);
  return value;
}
