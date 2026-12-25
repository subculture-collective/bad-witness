import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";
import { WebSocket } from "ws";
import type { Phase } from "@bad-witness/game";
import { createRoom, freshDatabase, Guest, seat, startServer, type Running } from "./harness.ts";

const NAMES = ["Ana", "Bo", "Cy", "Dee", "Eli", "Fay"];
const PHASES: Phase[] = ["role", "watch", "report", "accuse", "replay"];

let database: Awaited<ReturnType<typeof freshDatabase>>;
let server: Running;
let clock: { now: number };

beforeAll(async () => { database = await freshDatabase(); });
afterAll(async () => { await database.drop(); });
beforeEach(async () => { clock = { now: 1_800_000_000_000 }; server = await startServer(database.url, clock); });
afterEach(async () => { await server.stop(); });

async function advance(code: string, guests: Guest[], to: Phase): Promise<void> {
  while (guests[0]!.view.phase !== to) {
    const before = guests[0]!.view.phase;
    clock.now = guests[0]!.view.deadline!;
    await server.hub.wake(code);
    await Promise.all(guests.map((g) => g.until(`the phase after ${before}`, () => g.view.phase !== before)));
  }
}

async function startRound(): Promise<{ code: string; guests: Guest[]; stage: Guest }> {
  const code = await createRoom(server);
  const guests = await seat(server, code, NAMES);
  const stage = await new Guest(server, code, "stage").open();
  guests[0]!.send({ t: "start" });
  await Promise.all([...guests, stage].map((g) => g.until("the round", () => g.view.phase === "role")));
  return { code, guests, stage };
}

describe("a full round over the network", () => {
  it("runs from lobby to replay and stores a result without names", async () => {
    const { code, guests, stage } = await startRound();
    const all = [...guests, stage];
    await advance(code, all, "report");
    for (const guest of guests) {
      for (const { fact, options } of guest.view.questions) guest.send({ t: "pick", fact, option: options[0] });
    }
    await stage.until("all 36 picks", (g) => Object.values(g.view.picks).flatMap((p) => Object.keys(p)).length === 36);
    await advance(code, all, "accuse");
    guests.forEach((guest, i) => guest.send({ t: "accuse", target: guests[(i + 1) % 6]!.id }));
    await stage.until("the replay", (g) => g.view.phase === "replay");

    const { replay } = stage.view;
    expect(Object.keys(replay!.scenes)).toHaveLength(6);
    expect(replay!.result.mostAccused).toBeNull();

    const db = new pg.Client({ connectionString: database.url });
    await db.connect();
    const { rows } = await db.query("select * from round_results order by id desc limit 1");
    await db.end();
    expect(rows[0]).toMatchObject({ players: 6, wrong: replay!.result.wrong, caught: false, winner: replay!.result.winner });
    expect(rows[0].questions).toHaveLength(6);
    expect(rows[0].location).toBe(replay!.truth.location);
    for (const name of [...NAMES, ...guests.map((g) => g.id)]) expect(JSON.stringify(rows[0])).not.toContain(`"${name}"`);
  });

  it("sends no secret to an innocent player or the stage before the replay", async () => {
    const { code, guests, stage } = await startRound();
    await advance(code, [...guests, stage], "accuse");
    const accomplices = guests.filter((g) => g.view.me!.role === "accomplice");
    expect(accomplices).toHaveLength(1);
    for (const guest of [...guests.filter((g) => g !== accomplices[0]), stage]) {
      const wire = JSON.stringify(guest.received);
      expect(wire).not.toMatch(/accomplice|truth|falseVersion|altered|dealt/);
    }
    expect(JSON.stringify(stage.received)).not.toContain("thiefCoat\":\"");
  });
});

describe("restarting the server", () => {
  it.each(PHASES)("keeps the round during %s", async (phase) => {
    const { code, guests } = await startRound();
    await advance(code, guests, phase === "replay" ? "accuse" : phase);
    if (phase === "replay") await advance(code, guests, "replay");
    if (phase === "report") {
      const { fact, options } = guests[0]!.view.questions[0]!;
      guests[0]!.send({ t: "pick", fact, option: options[1] });
      await guests[1]!.until("the pick", (g) => Object.keys(g.view.picks).length === 1);
    }
    const before = guests.map((g) => (g.id === guests[1]!.id ? guests[1]!.view : g.view));
    const reference = before[1]!;
    await server.stop();
    server = await startServer(database.url, clock);

    for (const [index, old] of guests.entries()) {
      const back = await new Guest(server, code).open();
      back.send({ t: "resume", token: old.token });
      await back.until("the old seat", (g) => g.view.me?.id === old.id);
      expect(back.view).toEqual({ ...reference, me: before[index]!.me });
    }
  });

  it("moves on by itself when a deadline passed while it was down", async () => {
    const { code, guests } = await startRound();
    await server.stop();
    clock.now += 600_000;
    server = await startServer(database.url, clock);
    const back = await new Guest(server, code).open();
    back.send({ t: "resume", token: guests[0]!.token });
    await back.until("the crime", (g) => g.view.phase === "watch" && g.view.me?.scene != null);
    expect(back.view.deadline).toBe(clock.now + 20_000);
  });
});

it("finishes a round nobody is watching and then lets go of the room", async () => {
  const { code, guests, stage } = await startRound();
  [...guests, stage].forEach((g) => g.leaveTab());
  for (let i = 0; i < 4; i++) {
    clock.now += 200_000;
    await server.hub.wake(code);
  }
  expect((await server.store.load(code))!.room.phase).toBe("replay");
  await expect.poll(() => server.hub.holds(code)).toBe(false);
});

describe("seats", () => {
  it("shows who is connected and gives a closed tab its seat back", async () => {
    const code = await createRoom(server);
    const [ana, bo] = (await seat(server, code, ["Ana", "Bo"])) as [Guest, Guest];
    ana.leaveTab();
    await bo.until("Ana to drop", (g) => g.connected.length === 1);
    expect(bo.view.players).toHaveLength(2);
    const back = await new Guest(server, code).open();
    back.send({ t: "resume", token: ana.token });
    await bo.until("Ana to return", (g) => g.connected.length === 2);
  });
  it("refuses a made-up token and a token from another room", async () => {
    const [code, other] = [await createRoom(server), await createRoom(server)];
    const [ana] = (await seat(server, code, ["Ana"])) as [Guest];
    const guest = await new Guest(server, other).open();
    guest.send({ t: "resume", token: ana.token });
    guest.send({ t: "resume", token: "nope" });
    await guest.until("two refusals", (g) => g.errors.length === 2);
    expect(guest.errors).toEqual(["SEAT_GONE", "SEAT_GONE"]);
  });
  it("ends the seat when a player leaves", async () => {
    const code = await createRoom(server);
    const [ana, bo] = (await seat(server, code, ["Ana", "Bo"])) as [Guest, Guest];
    ana.send({ t: "leave" });
    await bo.until("Ana to go", (g) => g.view.players.length === 1);
    ana.send({ t: "resume", token: ana.token });
    await ana.until("a refusal", (g) => g.errors.includes("SEAT_GONE"));
  });
  it("keeps everyone together when people connect as the last one leaves", async () => {
    const code = await createRoom(server);
    for (let i = 0; i < 25; i++) {
      const leaving = await new Guest(server, code).open();
      const arriving = [new Guest(server, code), new Guest(server, code)] as const;
      leaving.leaveTab();
      await Promise.all(arriving.map((g) => g.open()));
      arriving[0].send({ t: "join", name: `Guest ${i}` });
      await arriving[1].until("the other guest", (g) => g.view.players.some((p) => p.name === `Guest ${i}`));
      arriving[0].send({ t: "leave" });
      await arriving[1].until("the other guest to go", (g) => g.view.players.length === 0);
      arriving.forEach((g) => g.leaveTab());
    }
  });
});

describe("refusals", () => {
  it("ignores commands from the stage", async () => {
    const { code, stage } = await startRound();
    stage.send({ t: "join", name: "Sneak" });
    stage.send({ t: "start" });
    const check = await new Guest(server, code).open();
    expect(check.view.players).toHaveLength(6);
    expect(stage.view.me).toBeNull();
  });
  it("rejects nonsense, unknown fields and unseated commands", async () => {
    const guest = await new Guest(server, await createRoom(server)).open();
    guest.sendRaw("{not json");
    guest.send({ t: "join", name: "Ana", role: "accomplice" });
    guest.send({ t: "start" });
    await guest.until("three errors", (g) => g.errors.length === 3);
    expect(guest.errors).toEqual(["BAD_MESSAGE", "BAD_MESSAGE", "NOT_SEATED"]);
  });
  it("closes a socket for a room that does not exist, or that sends too much", async () => {
    const lost = await new Guest(server, "ZZZZZ").until("a close", (g) => g.closed !== null);
    expect(lost.closed).toBe(4404);
    const noisy = await new Guest(server, await createRoom(server)).open();
    for (let i = 0; i < 50; i++) noisy.send({ t: "start" });
    await noisy.until("a close", (g) => g.closed !== null);
    expect(noisy.closed).toBe(1008);
  });
  it("refuses another site's page", async () => {
    const code = await createRoom(server);
    const headers = { Origin: "https://evil.example" };
    expect((await fetch(`http://${server.origin}/api/rooms`, { method: "POST", headers })).status).toBe(403);
    const socket = new WebSocket(`ws://${server.origin}/api/rooms/${code}/play`, { headers });
    const status = await new Promise((done) => {
      socket.on("unexpected-response", (_req, res) => done(res.statusCode));
      socket.on("open", () => done("opened"));
      socket.on("error", () => {});
    });
    expect(status).toBe(403);
  });
  it("changes nothing when the database refuses the write", async () => {
    const code = await createRoom(server);
    const guests = await seat(server, code, NAMES.slice(0, 4));
    server.store.failing = true;
    guests[0]!.send({ t: "start" });
    await guests[0]!.until("an error", (g) => g.errors.includes("SERVER"));
    expect(guests[0]!.view.phase).toBe("lobby");
    server.store.failing = false;
    guests[0]!.send({ t: "start" });
    await guests[3]!.until("the round", (g) => g.view.phase === "role");
  });
});

it("deletes old rooms with their names but keeps results", async () => {
  const code = await createRoom(server);
  await seat(server, code, ["Ana"]);
  const db = new pg.Client({ connectionString: database.url });
  await db.connect();
  await db.query("update rooms set touched_at = now() - interval '8 days' where code = $1", [code]);
  const results = async () => (await db.query("select count(*)::int as n from round_results")).rows[0].n;
  const before = await results();
  expect(await server.store.deleteStaleRooms(7)).toEqual([code]);
  expect((await db.query("select * from room_events where room_code = $1", [code])).rows).toEqual([]);
  expect((await db.query("select * from seats where room_code = $1", [code])).rows).toEqual([]);
  expect(await results()).toBe(before);
  await db.end();
});
