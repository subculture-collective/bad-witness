/** Opening a jury for one Twitch channel, and joining it, in real browsers against a fake Twitch. */
import { expect, it } from "vitest";
import { expectFitsStage, useGame } from "./helpers.ts";

const game = useGame({
  "100": { login: "nightstreamer" },
  "200": { login: "fan", follows: ["100"] },
  "400": { login: "stranger" },
});

it("lets only followers on the jury, and brings everyone back where they were", async () => {
  const { person, shot } = game;
  const ana = await person("Ana", false);
  await ana.goto(game.base);
  await ana.getByRole("button", { name: "Open a room" }).click();
  await ana.getByLabel("Your name").fill("Ana");
  await ana.getByRole("button", { name: "Join" }).click();
  await ana.getByText("Ana (you)").waitFor();
  const room = ana.url();
  const stage = await person("stage", false);
  await stage.goto(`${room}/stage`);

  await ana.getByLabel("Who can vote").selectOption("subscribers");
  game.onTwitchAs("100");
  await ana.getByRole("button", { name: "Log in with Twitch to open a jury" }).click();
  await ana.getByText("cannot have subscribers yet").waitFor();
  await ana.getByLabel("Who can vote").selectOption("followers");
  await shot(ana, "t1-host", true);
  await ana.getByRole("button", { name: "Log in with Twitch to open a jury" }).click();
  await ana.getByText("A jury for followers of nightstreamer.").waitFor();
  await ana.getByText("Ana (you)").waitFor();
  expect(ana.url()).toBe(room);
  await stage.getByText("A jury for followers of nightstreamer").waitFor();
  await expectFitsStage(stage);
  await shot(stage, "t2-stage");

  const phone = await person("viewer", true);
  const jury = `${game.base}/j/${await stage.locator(".code").textContent()}`;
  await phone.goto(jury);
  await phone.getByRole("heading", { name: "A jury for followers of nightstreamer" }).waitFor();
  await stage.getByText("0 viewers are on the jury").waitFor();
  game.onTwitchAs("400");
  await phone.getByRole("button", { name: "Log in with Twitch" }).click();
  await phone.getByText("Your Twitch account does not follow nightstreamer.").waitFor();
  await shot(phone, "t3-refused-phone");
  game.onTwitchAs("200");
  await phone.getByRole("button", { name: "Log in with Twitch" }).click();
  await phone.getByRole("heading", { name: "You are on the jury" }).waitFor();
  // The pass must not stay in the address, where it could be copied into chat.
  expect(phone.url()).toBe(jury);
  await phone.reload();
  await phone.getByRole("heading", { name: "You are on the jury" }).waitFor();
  await stage.getByText("1 viewer is on the jury").waitFor();
  expect(game.problems).toEqual([]);
});
