import { chromium, type Browser } from "playwright";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LOCATIONS } from "../packages/game/src/index.ts";
import type { Unseen } from "../web/src/art/visible.tsx";

let vite: ViteDevServer;
let browser: Browser;

beforeAll(async () => {
  // React's development build takes three times as long to draw the thousands of pictures this needs.
  process.env.NODE_ENV = "production";
  vite = await createServer({
    configFile: "web/vite.config.ts", mode: "production", logLevel: "error", cacheDir: "node_modules/.vite-visible",
    server: { port: 0, strictPort: false },
  });
  await vite.listen();
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
  await vite?.close();
});

describe("what can be seen", () => {
  it.concurrent.each(LOCATIONS)("everything people can be asked about at the %s", async (location: string) => {
    const page = await browser.newPage();
    await page.goto(new URL("/art.html", vite.resolvedUrls!.local[0]).href);
    // As text, because Vitest would rewrite an import inside a function.
    const unseen = await page.evaluate<Unseen[]>(`import("/src/art/visible.tsx").then((m) => m.unseenAt("${location}", "visible"))`);
    expect(unseen).toEqual([]);
  });
});
