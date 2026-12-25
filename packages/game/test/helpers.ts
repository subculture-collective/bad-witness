import { decide, emptyRoom, evolve, type Command, type Room } from "../src/index.ts";

export const apply = (room: Room, command: Command, now: number): Room =>
  decide(room, command, now).reduce(evolve, room);

export function lobby(count: number): Room {
  let room = emptyRoom();
  for (let i = 1; i <= count; i++) room = apply(room, { type: "join", playerId: `p${i}`, name: `Player ${i}` }, 0);
  return room;
}

export function started(count: number, seed = "seed", jury = false): Room {
  let room = lobby(count);
  if (jury) room = apply(room, { type: "openJury", playerId: "p1", code: "VIEWER" }, 0);
  return apply(room, { type: "start", playerId: "p1", seed }, 0);
}

/** Runs the clock to the end of the current phase. */
export const endPhase = (room: Room): Room => apply(room, { type: "tick" }, room.deadline as number);
