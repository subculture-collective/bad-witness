import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";
import type { JuryRule } from "@bad-witness/game";
import { startFakeTwitch, type FakeTwitch } from "./fake-twitch.ts";
import { createRoom, freshDatabase, Guest, seat, startServer, type Running } from "./harness.ts";

const HOST = "100";
const people = {
  [HOST]: { login: "nightstreamer", affiliate: true },
  "200": { login: "fan", follows: [HOST], subscribes: [HOST] },
  "300": { login: "follower", follows: [HOST] },
  "400": { login: "stranger" },
};

let database: Awaited<ReturnType<typeof freshDatabase>>;
let twitch: FakeTwitch;
let server: Running;
let clock: { now: number };

beforeAll(async () => { database = await freshDatabase(); });
afterAll(async () => { await database.drop(); });
beforeEach(async () => {
  clock = { now: 1_800_000_000_000 };
  twitch = await startFakeTwitch(people);
  server = await startServer(database.url, clock, { twitch: twitch.options });
});
afterEach(async () => { await server.stop(); await twitch.stop(); });

const api = (path: string, body?: object, headers: Record<string, string> = {}) =>
  fetch(`http://${server.origin}${path}`, { redirect: "manual", headers, ...(body && { method: "POST", body: JSON.stringify(body) }) });

/** Does what a browser does from the button to the page Twitch sends it back to. */
async function logIn(request: object, visitor: string): Promise<URL> {
  const begun = await api("/api/twitch/login", request);
  expect(begun.status).toBe(200);
  const { url } = (await begun.json()) as { url: string };
  twitch.state.visitor = visitor;
  const atTwitch = await fetch(url, { redirect: "manual" });
  const back = new URL(atTwitch.headers.get("location")!);
  const done = await api(back.pathname + back.search, undefined, { Cookie: begun.headers.get("set-cookie")!.split(";")[0]! });
  expect(done.status).toBe(303);
  return new URL(done.headers.get("location")!, `http://${server.origin}`);
}

async function room() {
  const code = await createRoom(server);
  const guests = await seat(server, code, ["Ana", "Bo", "Cy", "Dee"]);
  return { code, guests, ana: guests[0]! };
}

async function openJury(who: JuryRule["who"]) {
  const { code, guests, ana } = await room();
  const back = await logIn({ room: code, token: ana.token, who }, HOST);
  expect(back.pathname + back.hash).toBe(`/r/${code}#login=done`);
  await ana.until("the jury to open", (g) => g.view.juryCode !== null);
  return { code, guests, ana, jury: ana.view.juryCode! };
}

async function passFrom(jury: string, visitor: string): Promise<string> {
  const { hash } = await logIn({ jury }, visitor);
  return new URLSearchParams(hash.slice(1)).get("pass") ?? hash;
}

async function sit(jury: string, pass: string): Promise<Guest> {
  const guest = await new Guest(server, jury, "jury").open();
  guest.send({ t: "juror", token: pass });
  return guest.until("an answer", (g) => g.received.some((m) => m.t === "ballot" || m.t === "error"));
}

describe("who may join", () => {
  it.each([
    ["twitch", { [HOST]: true, "200": true, "300": true, "400": true }, ""],
    ["followers", { [HOST]: true, "200": true, "300": true, "400": false }, "user:read:follows"],
    ["subscribers", { [HOST]: true, "200": true, "300": false, "400": false }, "user:read:subscriptions"],
  ] as const)("a jury for %s", async (who, expected, scope) => {
    const { jury, ana } = await openJury(who);
    expect(ana.view.juryRule).toEqual({ who, channel: { id: HOST, login: "nightstreamer", name: "nightstreamer" } });
    for (const [visitor, welcome] of Object.entries(expected)) {
      const pass = await passFrom(jury, visitor);
      if (welcome) expect((await sit(jury, pass)).errors).toEqual([]);
      else expect(pass).toBe("#login=refused");
    }
    // The host is asked for nothing beyond who they are, and viewers only for what the rule needs.
    expect(twitch.state.scopes).toEqual(["", scope, scope, scope, scope]);
    expect(twitch.state.liveTokens.size).toBe(0);
  });

  it("gives one account one vote, on any number of devices and after a restart", async () => {
    const { code, jury, ana } = await openJury("followers");
    const [first, second] = [await passFrom(jury, "200"), await passFrom(jury, "200")];
    expect(first).toBe(second);
    expect(await passFrom(jury, "300")).not.toBe(first);
    ana.send({ t: "start" });
    await ana.until("the round", (g) => g.view.phase === "role");
    for (let i = 0; i < 2; i++) { clock.now += 20_000; await server.hub.wake(code); }
    await ana.until("the report", (g) => g.view.phase === "report");
    const { fact, options } = ana.view.questions[0]!;
    const [phone, desk] = [await sit(jury, first), await sit(jury, second)];
    phone.send({ t: "vote", question: fact, option: options[0] });
    await phone.until("the vote", (g) => g.votes[fact] === options[0]);
    desk.send({ t: "vote", question: fact, option: options[1] });
    await desk.until("the vote", (g) => g.votes[fact] === options[1]);
    expect(await server.store.countVotes(code, 1)).toEqual([{ question: fact, option: options[1], count: 1 }]);

    await server.stop();
    server = await startServer(database.url, clock, { twitch: twitch.options });
    expect((await sit(jury, first)).votes).toEqual({ [fact]: options[1] });
  });

  it("refuses a viewer without a pass, and a pass that is made up, changed or from another jury", async () => {
    const [here, there] = [await openJury("followers"), await openJury("followers")];
    const pass = await passFrom(there.jury, "200");
    const changed = (pass[0] === "A" ? "B" : "A") + pass.slice(1);
    for (const bad of [pass, "x".repeat(44), "a-browser-token-0123456789"]) {
      const guest = await sit(here.jury, bad);
      expect(guest.errors).toEqual(["LOGIN_NEEDED"]);
      guest.send({ t: "vote", question: "loot", option: "lamp" });
      await guest.until("another refusal", (g) => g.errors.length === 2);
      expect(guest.errors[1]).toBe("NOT_JURY");
    }
    expect((await sit(there.jury, changed)).errors).toEqual(["LOGIN_NEEDED"]);
    expect((await sit(there.jury, pass)).errors).toEqual([]);
  });
});

describe("a login", () => {
  it("finishes only in the browser that began it, unchanged and in time", async () => {
    const { jury } = await openJury("twitch");
    const begun = await api("/api/twitch/login", { jury });
    const cookie = begun.headers.get("set-cookie")!;
    expect(cookie).toMatch(/HttpOnly; SameSite=Lax/);
    const state = new URL(((await begun.json()) as { url: string }).url).searchParams.get("state")!;
    const finish = async (withState: string, withCookie: string) =>
      (await api(`/api/twitch/callback?code=code-200&state=${encodeURIComponent(withState)}`, undefined, { Cookie: withCookie })).headers.get("location");
    const mine = cookie.split(";")[0]!;
    const [body, signature] = state.split(".") as [string, string];
    const forged = Buffer.from(Buffer.from(body, "base64url").toString().replace(jury, "BBBBBB")).toString("base64url");
    expect(await finish(state, "")).toBe("/#login=expired");
    expect(await finish(state, "bw_login=someone-elses")).toBe("/#login=expired");
    expect(await finish(`${forged}.${signature}`, mine)).toBe("/#login=expired");
    expect(await finish("", mine)).toBe("/#login=expired");
    expect(await finish(state, mine)).toMatch(new RegExp(`^/j/${jury}#pass=`));
    clock.now += 11 * 60_000;
    expect(await finish(state, mine)).toBe("/#login=expired");
  });

  it("says so when it is cancelled, when Twitch is down and when a channel cannot have subscribers", async () => {
    const { code, ana } = await room();
    const request = { room: code, token: ana.token, who: "subscribers" };
    expect((await logIn(request, "")).hash).toBe("#login=cancelled");
    expect((await logIn(request, "400")).hash).toBe("#login=no-subscribers");
    twitch.state.down = true;
    expect((await logIn(request, HOST)).hash).toBe("#login=failed");
    expect(ana.view.juryCode).toBeNull();
  });

  it("needs a seat to open a jury, and an open jury that asks for it", async () => {
    const { code, ana } = await room();
    expect((await api("/api/twitch/login", { room: code, token: "nope", who: "twitch" })).status).toBe(403);
    expect((await api("/api/twitch/login", { room: code, token: ana.token, who: "everyone" })).status).toBe(400);
    expect((await api("/api/twitch/login", { jury: "ZZZZZZ" })).status).toBe(404);
    ana.send({ t: "jury", open: true });
    await ana.until("an open jury", (g) => g.view.juryCode !== null);
    expect(ana.view.juryRule).toBeNull();
    expect((await api("/api/twitch/login", { jury: ana.view.juryCode })).status).toBe(404);
    expect((await api("/api/twitch/login", { jury: ana.view.juryCode }, { Origin: "https://evil.example" })).status).toBe(403);
  });

  it("leaves no viewer's Twitch account in the database", async () => {
    const { jury } = await openJury("followers");
    await sit(jury, await passFrom(jury, "200"));
    const db = new pg.Client({ connectionString: database.url });
    await db.connect();
    const dump = await db.query("select (select jsonb_agg(e) from room_events e) as events, (select jsonb_agg(v) from jury_votes v) as votes, (select jsonb_agg(s) from seats s) as seats");
    await db.end();
    expect(JSON.stringify(dump.rows)).not.toMatch(/"fan"|"200"|token-|test-secret/);
  });
});

it("is off without Twitch settings, and juries stay open to anyone", async () => {
  expect(await (await api("/api/config")).json()).toEqual({ twitch: true });
  await server.stop();
  server = await startServer(database.url, clock);
  expect(await (await api("/api/config")).json()).toEqual({ twitch: false });
  expect((await api("/api/twitch/login", { jury: "ZZZZZZ" })).status).toBe(404);
  expect((await api("/api/twitch/callback?code=x&state=y")).status).toBe(404);
});
