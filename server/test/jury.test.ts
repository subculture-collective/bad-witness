import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";
import { JURY, WHO, type Phase } from "@bad-witness/game";
import { createRoom, freshDatabase, Guest, seat, startServer, type Running } from "./harness.ts";

const NAMES = ["Ana", "Bo", "Cy", "Dee"];
const tokenOf = (name: string) => `${name}-`.padEnd(24, "x");

let database: Awaited<ReturnType<typeof freshDatabase>>;
let server: Running;
let clock: { now: number };

beforeAll(async () => { database = await freshDatabase(); });
afterAll(async () => { await database.drop(); });
beforeEach(async () => { clock = { now: 1_800_000_000_000 }; server = await startServer(database.url, clock); });
afterEach(async () => { await server.stop(); });

async function openJury(): Promise<{ code: string; juryCode: string; guests: Guest[]; stage: Guest }> {
  const code = await createRoom(server);
  const guests = await seat(server, code, NAMES);
  const stage = await new Guest(server, code, "stage").open();
  guests[0]!.send({ t: "jury", open: true });
  await stage.until("the jury to open", (g) => g.view.juryCode !== null);
  return { code, juryCode: stage.view.juryCode!, guests, stage };
}

async function viewer(juryCode: string, name: string): Promise<Guest> {
  const guest = await new Guest(server, juryCode, "jury").open();
  guest.send({ t: "juror", token: tokenOf(name) });
  return guest.until("a ballot", (g) => g.received.some((m) => m.t === "ballot"));
}

async function advance(code: string, watchers: Guest[], to: Phase): Promise<void> {
  while (watchers[0]!.view.phase !== to) {
    const before = watchers[0]!.view.phase;
    clock.now = watchers[0]!.view.deadline!;
    await server.hub.wake(code);
    await Promise.all(watchers.map((g) => g.until(`the phase after ${before}`, () => g.view.phase !== before)));
  }
}

async function startRound() {
  const opened = await openJury();
  const viewers = [await viewer(opened.juryCode, "v1"), await viewer(opened.juryCode, "v2"), await viewer(opened.juryCode, "v3")] as const;
  opened.guests[0]!.send({ t: "start" });
  const all = [...opened.guests, opened.stage, ...viewers];
  await Promise.all(all.map((g) => g.until("the round", () => g.view.phase === "role")));
  return { ...opened, viewers, all };
}

describe("a round with a jury", () => {
  it("gives viewers one shared version, counts them as one voter and shows it on the stage", async () => {
    const { code, stage, viewers, all } = await startRound();
    await advance(code, all, "watch");
    expect(viewers[0].view.me!.scene).toEqual(viewers[2].view.me!.scene);
    await advance(code, all, "report");
    const { fact, options } = viewers[0].view.questions[0]!;
    viewers[0].send({ t: "vote", question: fact, option: options[0] });
    viewers[1].send({ t: "vote", question: fact, option: options[1] });
    viewers[2].send({ t: "vote", question: fact, option: options[1] });
    await stage.until("the jury's answer", (g) => g.jury?.leaning[fact] === options[1]);
    expect(stage.jury!.watching).toBe(3);

    await advance(code, all, "jury");
    const [first, second] = viewers[0].view.roundPlayers as [string, string];
    viewers[0].send({ t: "vote", question: WHO, option: first });
    viewers[1].send({ t: "vote", question: WHO, option: first });
    viewers[2].send({ t: "vote", question: WHO, option: second });
    await Promise.all(viewers.map((v) => v.until("the vote", (g) => WHO in g.votes)));
    await advance(code, all, "replay");
    const replay = stage.view.replay!;
    expect(replay.result.jury).toEqual({ picks: { [fact]: options[1] }, accused: first });
    expect(replay.result.mostAccused).toBe(first);
    expect(Object.keys(replay.scenes)).toContain(JURY);
  });

  it("sends viewers no secret, no picks and no other viewer's vote before the replay", async () => {
    const { code, guests, stage, viewers, all } = await startRound();
    await advance(code, all, "report");
    const { fact, options } = viewers[0].view.questions[0]!;
    guests[0]!.send({ t: "pick", fact, option: options[0] });
    viewers[0].send({ t: "vote", question: fact, option: options[0] });
    await stage.until("both", (g) => g.jury?.leaning[fact] === options[0] && Object.keys(g.view.picks).length === 1);
    await advance(code, all, "jury");
    viewers[0].send({ t: "vote", question: WHO, option: guests[1]!.id });
    await viewers[0].until("the vote", (g) => WHO in g.votes);
    viewers[1].leaveTab();
    await stage.until("a new count", (g) => g.jury?.watching === 2);

    expect(JSON.stringify(viewers[2].received)).not.toMatch(/accomplice|truth|falseVersion|altered|dealt/);
    expect(viewers[2].view.picks).toEqual({});
    expect(viewers[2].votes).toEqual({});
    // Whom the jury accuses stays out of what players hear.
    expect(Object.keys(stage.jury!.leaning)).toEqual([fact]);
    for (const guest of guests) expect(JSON.stringify(guest.received.filter((m) => m.t === "view").map((m) => m.jury))).not.toContain(guests[1]!.id);
  });

  it("keeps the votes through a restart and lets the jury finish without anyone connected", async () => {
    const { code, juryCode, viewers, all, guests } = await startRound();
    await advance(code, all, "report");
    const { fact, options } = viewers[0].view.questions[0]!;
    viewers[0].send({ t: "vote", question: fact, option: options[0] });
    viewers[0].send({ t: "vote", question: fact, option: options[1] });
    await viewers[0].until("the second vote", (g) => g.votes[fact] === options[1]);
    await advance(code, all, "jury");
    await server.stop();
    server = await startServer(database.url, clock);
    const back = await viewer(juryCode, "v1");
    expect(back.votes).toEqual({ [fact]: options[1] });
    expect(back.view.phase).toBe("jury");
    back.leaveTab();
    clock.now += 60_000;
    await server.hub.wake(code);
    const { room } = (await server.store.load(code))!;
    expect(room.phase).toBe("replay");
    expect(room.result!.jury).toEqual({ picks: { [fact]: options[1] }, accused: null });
    expect(guests).toHaveLength(4);
  });

  it("records that a jury took part, without anything about the viewers", async () => {
    const { code, all } = await startRound();
    await advance(code, all, "replay");
    const db = new pg.Client({ connectionString: database.url });
    await db.connect();
    const { rows } = await db.query("select * from round_results order by id desc limit 1");
    const votes = await db.query("select * from jury_votes where room_code = $1", [code]);
    await db.end();
    expect(rows[0]).toMatchObject({ players: 4, jury: true });
    expect(votes.rows).toEqual([]);
  });
});

describe("the jury's door", () => {
  it("closes on everyone, and a new jury gets a new code", async () => {
    const { juryCode, guests, stage } = await openJury();
    const inside = await viewer(juryCode, "v1");
    guests[1]!.send({ t: "jury", open: false });
    await inside.until("a close", (g) => g.closed !== null);
    expect(inside.closed).toBe(4404);
    const late = await new Guest(server, juryCode, "jury").until("a refusal", (g) => g.closed !== null);
    expect(late.closed).toBe(4404);
    guests[1]!.send({ t: "jury", open: true });
    await stage.until("a new code", (g) => g.view.juryCode !== null);
    expect(stage.view.juryCode).not.toBe(juryCode);
  });

  it("does not let viewers play, or players vote as viewers", async () => {
    const { guests, juryCode, stage } = await openJury();
    const guest = await viewer(juryCode, "v1");
    guest.send({ t: "join", name: "Sneak" });
    guest.send({ t: "start" });
    guest.send({ t: "vote", question: "loot", option: "lamp" });
    await guest.until("three refusals", (g) => g.errors.length === 3);
    expect(guest.errors).toEqual(["NOT_JURY", "NOT_JURY", "NO_JURY"]);
    guests[0]!.send({ t: "juror", token: tokenOf("player") });
    await guests[0]!.until("a refusal", (g) => g.errors.includes("NOT_JURY"));
    expect(stage.view.players).toHaveLength(4);
    expect(stage.view.phase).toBe("lobby");
  });

  it("stops one address from casting many votes, but not from reconnecting", async () => {
    const { juryCode } = await openJury();
    for (let i = 0; i < 30; i++) (await viewer(juryCode, `v${i}`)).leaveTab();
    (await viewer(juryCode, "v3")).leaveTab();
    const extra = await new Guest(server, juryCode, "jury").open();
    extra.send({ t: "juror", token: tokenOf("one-more") });
    await extra.until("a refusal", (g) => g.errors.length > 0);
    expect(extra.errors).toEqual(["TOO_MANY_VOTERS"]);
  });
});
