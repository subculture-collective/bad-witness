/** Six people play a whole round in real browsers. */
import { expect, it } from "vitest";
import { expectFitsStage, expectWholeCrimeVisible, takeSeats, useGame } from "./helpers.ts";

const NAMES = ["Ana", "Bo", "Cy", "Dee", "Eli", "Fay"];
const game = useGame();

it("plays a round from an empty room to the replay", async () => {
  const { shot, person } = game;
  const ana = await person("Ana", false);
  await ana.goto(game.base);
  await shot(ana, "1-home");
  await ana.getByRole("button", { name: "Open a room" }).click();
  await ana.waitForURL(/\/r\/[A-Z]{5}$/);
  const room = ana.url();
  const code = room.slice(-5);
  const others = await Promise.all(NAMES.slice(1).map((name, i) => person(name, i < 2)));
  const pages = [ana, ...others];
  await takeSeats(pages, NAMES, room);
  const phone = pages[1]!;
  const stage = await person("stage", false);
  await stage.goto(`${room}/stage`);
  await stage.getByText("Witnesses (6 of 8)").waitFor();
  await expectFitsStage(stage);
  await shot(ana, "2-lobby");
  await shot(phone, "2-lobby-phone");

  const advance = () => game.advance(code);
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
  await game.restart(() => ana.getByText("Connection lost").waitFor());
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
    await page.locator(".suspect", { hasText: NAMES[target]! }).click();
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
  await shot(phone, "7-replay-phone", true);

  await pages[3]!.getByRole("button", { name: "Another crime" }).click();
  await Promise.all(pages.map((page) => page.getByRole("heading", { name: "A crime is about to happen" }).waitFor()));
  expect(game.problems).toEqual([]);
});
