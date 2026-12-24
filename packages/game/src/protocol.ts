import type { View } from "./view.ts";

export type ClientMessage =
  | { t: "join"; name: string }
  | { t: "resume"; token: string }
  | { t: "leave" }
  | { t: "start" }
  | { t: "pick"; fact: string; option: string }
  | { t: "accuse"; target: string };

export type ServerMessage =
  /** `now` is the server clock, so clients can place deadlines on their own. */
  | { t: "view"; view: View; connected: string[]; now: number }
  /** The token is the player's key to their seat. It is sent once, only to them. */
  | { t: "seat"; token: string; playerId: string }
  | { t: "error"; code: string; message: string };
