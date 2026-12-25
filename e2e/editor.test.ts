import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { LocationFile } from "../packages/game/src/index.ts";

let folder: string;
let vite: ViteDevServer;
let browser: Browser;
let page: Page;
const problems: string[] = [];

beforeAll(async () => {
  folder = `${await mkdtemp(join(tmpdir(), "locations-"))}/`;
  await cp("packages/game/src/locations", folder, { recursive: true });
  process.env.LOCATIONS_FOLDER = folder;
  vite = await createServer({ configFile: "web/vite.config.ts", logLevel: "error", cacheDir: "node_modules/.vite-editor", server: { port: 0, strictPort: false } });
  await vite.listen();
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
  page.setDefaultTimeout(10_000);
  page.on("pageerror", (error) => problems.push(error.message));
  await page.goto(new URL("/editor.html", vite.resolvedUrls!.local[0]).href);
});
afterAll(async () => {
  delete process.env.LOCATIONS_FOLDER;
  await browser?.close();
  await vite?.close();
  await rm(folder, { recursive: true, force: true });
});

const read = async (id: string) => JSON.parse(await readFile(`${folder}${id}.json`, "utf8")) as LocationFile;
const button = (name: string) => page.getByRole("button", { name, exact: true });
const save = async () => { await button("Save").click(); await page.getByText(/^Saved\./).waitFor(); };

describe("the scene editor", () => {
  it("moves what is dragged by the distance it was dragged, and can undo it", async () => {
    await page.getByLabel("Location", { exact: true }).selectOption("platform");
    const before = await read("platform");
    const machine = (file: LocationFile) => file.items.find(({ name }) => name === "Snack machine")!;
    const preview = (await page.locator(".preview").boundingBox())!;
    const unit = 1600 / preview.width;
    const sign = page.locator(`[data-path="${before.items.indexOf(machine(before))}"]`).getByText("SNACKS").last();
    const from = (await sign.boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y - 4);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2 + 30, from.y + 10, { steps: 5 });
    await page.mouse.move(from.x + from.width / 2 + 60, from.y - 4, { steps: 5 });
    await page.mouse.up();
    expect(await button("Snack machine").getAttribute("aria-pressed")).toBe("true");
    await save();
    const x = (file: LocationFile) => (machine(file).at?.x ?? 0) as number;
    const y = (file: LocationFile) => (machine(file).at?.y ?? 0) as number;
    const after = await read("platform");
    expect(x(after) - x(before)).toBeCloseTo(60 * unit, -0.5);
    expect(Math.abs(y(after) - y(before))).toBeLessThan(2);

    await button("Undo").click();
    await save();
    expect(await read("platform")).toEqual(before);
  });

  it("saves an unfinished location without letting rounds happen there", async () => {
    page.on("dialog", (dialog) => void dialog.accept(({
      "What is the new location called?": "Jungle Gym", "What is the new set called?": "toys", 'Which answer is the new drawing in "toys" for?': "kite",
    } as Record<string, string>)[dialog.message()] ?? ""));
    await button("New location").click();
    await page.getByText("There are 2 facts. A location needs at least 20.").waitFor();

    await button("Drawings").click();
    await button("Add a set").click();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="x" viewBox="0 0 50 100"><script>alert(1)</script><inkscape:thing/>
      <linearGradient id="a"/><path inkscape:label="x" onclick="alert(1)" fill="url(#a)" d="M0 0h50v100z"/></svg>`;
    await page.locator("input[type=file]").setInputFiles({ name: "kite.svg", mimeType: "image/svg+xml", buffer: Buffer.from(svg) });
    await page.locator("textarea").filter({ hasText: "kite-a" }).waitFor();
    await save();
    await page.getByText("Rounds cannot happen here until the problems below are gone.").waitFor();

    const file = await read("jungle-gym");
    expect(file.parts.toys!.kite).toBe('<g transform="translate(-50 -200) scale(2)"><linearGradient id="kite-a"/><path fill="url(#kite-a)" d="M0 0h50v100z"/></g>');
    expect(await readFile(`${folder}index.ts`, "utf8")).toBe(await readFile("packages/game/src/locations/index.ts", "utf8"));
    expect(problems).toEqual([]);
  });
});
