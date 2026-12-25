import { fileURLToPath } from "node:url";
import { chromium, devices, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, expect } from "vitest";
import { startFakeTwitch, type FakeTwitch } from "../server/test/fake-twitch.ts";
import { freshDatabase, startServer, type Running } from "../server/test/harness.ts";

const webDir = fileURLToPath(new URL("../web/dist", import.meta.url));

/** A server with its own database and clock, and a browser to visit it with. Set SHOTS=<folder> to keep pictures. */
export function useGame(people?: Parameters<typeof startFakeTwitch>[0]) {
  const clock = { now: Date.now() };
  const problems: string[] = [];
  let database: Awaited<ReturnType<typeof freshDatabase>>;
  let server: Running;
  let browser: Browser;
  let twitch: FakeTwitch | undefined;

  beforeAll(async () => {
    database = await freshDatabase();
    if (people) twitch = await startFakeTwitch(people);
    server = await startServer(database.url, clock, { webDir, twitch: twitch?.options });
    browser = await chromium.launch();
  });
  afterAll(async () => {
    await browser?.close();
    await server?.stop();
    await twitch?.stop();
    await database?.drop();
  });

  return {
    /** Errors thrown in any page. */
    problems,
    /** Chooses who is logged in to the fake Twitch. */
    onTwitchAs(id: string) { twitch!.state.visitor = id; },
    get base() { return `http://${server.origin}`; },
    async person(name: string, phone: boolean): Promise<Page> {
      const context = await browser.newContext(phone ? devices["iPhone 13"] : { viewport: { width: 1280, height: 720 } });
      const page = await context.newPage();
      page.setDefaultTimeout(10_000);
      page.on("pageerror", (error) => problems.push(`${name}: ${error.message}`));
      return page;
    },
    /** The server's clock. It stands still unless a test moves it. */
    clock,
    /** Skips to the end of the current phase. */
    async advance(code: string): Promise<void> {
      clock.now = (await server.store.load(code))!.room.deadline!;
      await server.hub.wake(code);
    },
    async restart(whileDown: () => Promise<void>): Promise<void> {
      const port = Number(server.origin.split(":")[1]);
      await server.stop();
      await whileDown();
      server = await startServer(database.url, clock, { webDir, port, twitch: twitch?.options });
    },
    async shot(page: Page, name: string, fullPage = false): Promise<void> {
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage });
    },
  };
}

export async function takeSeats(pages: Page[], names: string[], room: string): Promise<void> {
  for (const [i, page] of pages.entries()) {
    if (page.url() !== room) await page.goto(room);
    await page.getByLabel("Your name").fill(names[i]!);
    await page.getByRole("button", { name: "Join" }).click();
    await page.getByText(`${names[i]} (you)`).waitFor();
  }
}

/** Every witness has to see the whole scene, whichever way they hold their phone. */
export async function expectWholeCrimeVisible(page: Page): Promise<void> {
  const box = (await page.locator(".watch svg.crime").boundingBox())!;
  const { width, height } = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(-1);
  expect(box.y).toBeGreaterThanOrEqual(-1);
  expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(height + 1);
  expect(Math.max(box.width / width, box.height / height)).toBeGreaterThan(0.97);
}

/** An OBS source shows one screen and cannot scroll. */
export async function expectFitsStage(stage: Page): Promise<void> {
  for (const viewport of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
    await stage.setViewportSize(viewport);
    const lowest = await stage.evaluate(() => Math.max(...[...document.querySelectorAll(".page > *")].map((el) => el.getBoundingClientRect().bottom)));
    expect(lowest).toBeLessThanOrEqual(viewport.height);
  }
}
