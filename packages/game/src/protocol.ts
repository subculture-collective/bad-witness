import type { JuryBallot } from "./jury.ts";
import type { View } from "./view.ts";

export type ClientMessage =
  | { t: "join"; name: string }
  | { t: "resume"; token: string }
  | { t: "leave" }
  | { t: "start" }
  | { t: "pick"; fact: string; option: string }
  | { t: "accuse"; target: string }
  | { t: "jury"; open: boolean }
  /** From a viewer. The token is random and made by their browser, so a reload keeps their votes. */
  | { t: "juror"; token: string }
  | { t: "vote"; question: string; option: string };

/** What players and the stage may know about the jury while it votes. Whom it accuses is not here. */
export type JuryStatus = { watching: number; leaning: JuryBallot["picks"] };

export type ServerMessage =
  /** `now` is the server clock, so clients can place deadlines on their own. */
  | { t: "view"; view: View; connected: string[]; jury: JuryStatus | null; now: number }
  /** The token is the player's key to their seat. It is sent once, only to them. */
  | { t: "seat"; token: string; playerId: string }
  /** One viewer's own votes in this round, by question. */
  | { t: "ballot"; round: number; votes: Record<string, string> }
  | { t: "error"; code: string; message: string };
