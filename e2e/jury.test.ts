/** A streamed round: four players, the OBS page, and viewers on the jury. */
import { expect, it } from "vitest";
import { expectFitsStage, expectWholeCrimeVisible, takeSeats, useGame } from "./helpers.ts";

const NAMES = ["Ana", "Bo", "Cy", "Dee"];
const game = useGame();

it("lets viewers watch their version and vote as one witness", async () => {
  const { person, shot } = game;
  const ana = await person("Ana", false);
  await ana.goto(game.base);
  await ana.getByRole("button", { name: "Open a room" }).click();
  await ana.waitForURL(/\/r\/[A-Z]{5}$/);
  const room = ana.url();
  const code = room.slice(-5);
  const pages = [ana, ...(await Promise.all(NAMES.slice(1).map((name) => person(name, false))))];
  await takeSeats(pages, NAMES, room);
  const stage = await person("stage", false);
  await stage.goto(`${room}/stage`);
  await stage.getByRole("heading", { name: code }).waitFor();

  // With a jury open the stream must show the jury's code and never the room's.
  await ana.getByRole("button", { name: "Open a jury" }).click();
  await stage.getByText("Join the jury").waitFor();
  const juryCode = (await stage.locator(".code").textContent())!;
  expect(juryCode).toMatch(/^[A-Z]{6}$/);
  expect(await stage.locator("body").innerHTML()).not.toContain(code);

  const [desk, phone] = [await person("desk viewer", false), await person("phone viewer", true)];
  await desk.goto(game.base);
  await desk.getByLabel("Have a code?").fill(juryCode);
  await desk.getByRole("button", { name: "Join" }).click();
  await phone.goto(`${game.base}/j/${juryCode}`);
  for (const viewer of [desk, phone]) await viewer.getByRole("heading", { name: "You are on the jury" }).waitFor();
  await stage.getByText("2 viewers are on the jury").waitFor();
  await expectFitsStage(stage);
  await shot(stage, "j1-lobby-stage");
  await shot(ana, "j1-lobby", true);
  await shot(phone, "j1-waiting-phone");

  await ana.getByRole("button", { name: "Start the crime" }).click();
  await phone.getByRole("heading", { name: "A crime is about to happen" }).waitFor();
  await game.advance(code);
  await phone.getByRole("button", { name: "Watch the crime" }).waitFor();
  await game.advance(code);

  // The stream runs late, so the crime can still be watched once the report has begun.
  await phone.getByRole("button", { name: "Watch the crime" }).click();
  await expectWholeCrimeVisible(phone);
  await phone.waitForTimeout(2_000);
  await phone.reload();
  await phone.locator(".watch svg.crime").waitFor();
  await shot(phone, "j2-watch-phone");
  await phone.getByRole("heading", { name: "What did you see?" }).waitFor({ timeout: 25_000 });
  game.clock.now += 25_000;
  await phone.reload();
  await phone.getByRole("heading", { name: "What did you see?" }).waitFor();
  await desk.getByRole("button", { name: "Vote without watching" }).click();

  for (const viewer of [desk, phone]) await viewer.getByLabel("Question 1", { exact: true }).getByRole("button").nth(1).click();
  await stage.getByLabel("Question 1", { exact: true }).getByText("The jury").waitFor();
  await ana.getByLabel("Question 1", { exact: true }).getByText("The jury").waitFor();
  await stage.getByText(`Join the jury: ${game.base.replace("http://", "")}/j/${juryCode}`).waitFor();
  await expectFitsStage(stage);
  await shot(stage, "j3-report-stage");
  await shot(phone, "j3-report-phone", true);

  await game.advance(code);
  for (const [i, page] of pages.entries()) await page.getByRole("button", { name: NAMES[(i + 1) % 4]! }).click();
  for (const page of [...pages, stage]) await page.getByRole("heading", { name: "The jury is deciding" }).waitFor();
  await shot(stage, "j4-deciding-stage");
  for (const viewer of [desk, phone]) await viewer.getByRole("button", { name: "Cy", exact: true }).click();
  await phone.locator(".suspect[aria-pressed=true]").waitFor();
  await desk.locator(".suspect[aria-pressed=true]").waitFor();
  await shot(phone, "j4-accuse-phone");

  // One vote each for everyone, and the jury's vote on top for Cy.
  await game.advance(code);
  await ana.getByText("The jury accused Cy").waitFor();
  await ana.getByRole("button", { name: "The jury", exact: true }).click();
  await ana.getByText("The jury’s version").waitFor();
  await expectFitsStage(stage);
  await shot(stage, "j5-replay-stage");
  await shot(ana, "j5-replay", true);

  // The stream has not shown the verdict yet, so the page does not give it away.
  await phone.getByText("Watch the stream for the verdict.").waitFor();
  expect(await phone.getByText(/was the accomplice/).count()).toBe(0);
  await phone.getByRole("button", { name: "Show the verdict here" }).click();
  await phone.getByText(/was the accomplice/).waitFor();

  await ana.getByRole("button", { name: "Close the jury" }).click();
  await phone.getByRole("heading", { name: "This jury is closed" }).waitFor();
  expect(game.problems).toEqual([]);
});
