/** Six people play a whole round in real browsers. Set SHOTS=<folder> to keep pictures. */
import { fileURLToPath } from "node:url";
import { chromium, devices, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, expect, it } from "vitest";
import { freshDatabase, startServer, type Running } from "../server/test/harness.ts";

const webDir = fileURLToPath(new URL("../web/dist", import.meta.url));
const NAMES = ["Ana", "Bo", "Cy", "Dee", "Eli", "Fay"];
const clock = { now: Date.now() };
let database: Awaited<ReturnType<typeof freshDatabase>>;
let server: Running;
let browser: Browser;
const problems: string[] = [];

beforeAll(async () => {
  database = await freshDatabase();
  server = await startServer(database.url, clock, { webDir });
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
  await server?.stop();
  await database?.drop();
});

async function person(name: string, phone: boolean): Promise<Page> {
  const context = await browser.newContext(phone ? devices["iPhone 13"] : { viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  page.on("pageerror", (error) => problems.push(`${name}: ${error.message}`));
  return page;
}

/** Every witness has to see the whole scene, whichever way they hold their phone. */
async function expectWholeCrimeVisible(page: Page): Promise<void> {
  const box = (await page.locator(".watch svg.crime").boundingBox())!;
  const { width, height } = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(-1);
  expect(box.y).toBeGreaterThanOrEqual(-1);
  expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(height + 1);
  expect(Math.max(box.width / width, box.height / height)).toBeGreaterThan(0.97);
}

/** An OBS source shows one screen and cannot scroll. */
async function expectFitsStage(stage: Page): Promise<void> {
  for (const viewport of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
    await stage.setViewportSize(viewport);
    const lowest = await stage.evaluate(() => Math.max(...[...document.querySelectorAll(".page > *")].map((el) => el.getBoundingClientRect().bottom)));
    expect(lowest).toBeLessThanOrEqual(viewport.height);
  }
}

it("plays a round from an empty room to the replay", async () => {
  const shot = async (page: Page, name: string) => {
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
  };
  const base = `http://${server.origin}`;
  const port = Number(server.origin.split(":")[1]);

  const ana = await person("Ana", false);
  await ana.goto(base);
  await shot(ana, "1-home");
  await ana.getByRole("button", { name: "Open a room" }).click();
  await ana.waitForURL(/\/r\/[A-Z]{5}$/);
  const room = ana.url();
  const code = room.slice(-5);
  const others = await Promise.all(NAMES.slice(1).map((name, i) => person(name, i < 2)));
  const pages = [ana, ...others];
  for (const [i, page] of pages.entries()) {
    if (i > 0) await page.goto(room);
    await page.getByLabel("Your name").fill(NAMES[i]!);
    await page.getByRole("button", { name: "Join" }).click();
    await page.getByText(`${NAMES[i]} (you)`).waitFor();
  }
  const phone = pages[1]!;
  const stage = await person("stage", false);
  await stage.goto(`${room}/stage`);
  await stage.getByText("Witnesses (6 of 8)").waitFor();
  await expectFitsStage(stage);
  await shot(ana, "2-lobby");
  await shot(phone, "2-lobby-phone");

  const advance = async () => {
    const { rows } = { rows: await server.store.load(code) };
    clock.now = rows!.room.deadline!;
    await server.hub.wake(code);
  };

  await ana.getByRole("button", { name: "Start the crime" }).click();
  let accomplice = -1;
  for (const [i, page] of pages.entries()) {
    const hold = page.getByRole("button", { name: "Hold to see your secret" });
    await hold.waitFor();
    expect(await page.getByText(/You are (the accomplice|an honest witness)/).count()).toBe(0);
    await hold.dispatchEvent("pointerdown");
    const role = await page.getByRole("heading", { name: /You are/ }).textContent();
    if (role === "You are the accomplice") { expect(accomplice).toBe(-1); accomplice = i; }
    if (page === phone) await shot(phone, "3-role-phone");
    await page.evaluate(() => window.dispatchEvent(new PointerEvent("pointerup")));
    await page.getByRole("heading", { name: /You are/ }).waitFor({ state: "detached" });
  }
  expect(accomplice).toBeGreaterThanOrEqual(0);
  const innocent = accomplice === 5 ? 4 : 5;

  await advance();
  await Promise.all(pages.map((page) => page.locator(".watch svg.crime").waitFor()));
  await stage.getByText("The witnesses are watching").waitFor();
  expect(await stage.locator("svg.crime").count()).toBe(0);
  await pages[innocent]!.reload();
  await pages[innocent]!.locator(".watch svg.crime").waitFor();
  for (const page of pages) await expectWholeCrimeVisible(page);
  const upright = phone.viewportSize()!;
  await phone.setViewportSize({ width: 844, height: 340 });
  await expectWholeCrimeVisible(phone);
  await phone.setViewportSize(upright);
  await phone.waitForTimeout(2_500);
  await shot(phone, "4-watch-phone");
  await shot(ana, "4-watch");

  await advance();
  await Promise.all(pages.map((page) => page.getByRole("heading", { name: "Police report" }).waitFor()));
  for (const [i, page] of pages.entries()) {
    for (let q = 1; q <= 6; q++) await page.getByLabel(`Question ${q}`, { exact: true }).getByRole("button").nth(i % 2).click();
  }
  await expect.poll(() => stage.locator(".backers span").count()).toBe(36);

  await expectFitsStage(stage);
  await server.stop();
  await ana.getByText("Connection lost").waitFor();
  server = await startServer(database.url, clock, { webDir, port });
  await Promise.all(pages.map((page) => page.getByText("Connection lost").waitFor({ state: "detached" })));
  for (const page of pages) await expect.poll(() => page.locator(".option[aria-pressed=true]").count()).toBe(6);

  const liar = pages[accomplice]!;
  await liar.getByRole("button", { name: "Hold to see your secret" }).dispatchEvent("pointerdown");
  await liar.getByText("Someone saw:").first().waitFor();
  expect(await liar.getByText("Someone saw:").count()).toBe(4);
  await shot(liar, "5-report-accomplice");
  await liar.evaluate(() => window.dispatchEvent(new PointerEvent("pointerup")));
  await shot(phone, "5-report-phone");
  await shot(stage, "5-report-stage");

  await advance();
  for (const [i, page] of pages.entries()) {
    const target = i === accomplice ? innocent : accomplice;
    await page.getByRole("button", { name: NAMES[target]! }).click();
    if (i === 2) await shot(ana, "6-accuse");
  }
  for (const page of [...pages, stage]) {
    await page.getByRole("heading", { name: "The witnesses win" }).waitFor();
    await page.getByText(`${NAMES[accomplice]} was the accomplice, and you caught them`).waitFor();
    expect(await page.locator("svg.crime").count()).toBe(2);
  }
  await expectFitsStage(stage);
  await stage.waitForTimeout(5_000);
  await shot(stage, "7-replay-stage");
  if (process.env.SHOTS) await phone.screenshot({ path: `${process.env.SHOTS}/7-replay-phone.png`, fullPage: true });

  await pages[3]!.getByRole("button", { name: "Another crime" }).click();
  await Promise.all(pages.map((page) => page.getByRole("heading", { name: "A crime is about to happen" }).waitFor()));
  expect(problems).toEqual([]);
});
