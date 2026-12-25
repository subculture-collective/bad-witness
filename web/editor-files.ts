import { readdir, readFile, writeFile } from "node:fs/promises";
import type { IncomingMessage } from "node:http";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { format } from "../packages/game/src/locations/format.ts";

/** Tests use a copy. */
const FOLDER = process.env.LOCATIONS_FOLDER ?? fileURLToPath(new URL("../packages/game/src/locations/", import.meta.url));
const INDEX = `${FOLDER}index.ts`;
const ID = /^[a-z][a-z-]*$/;
const variable = (id: string) => id.replace(/-+(.?)/g, (_, letter: string) => letter.toUpperCase());

/** The list of locations that are ready to play. */
export const indexOf = (ids: readonly string[]): string => `// Written by the scene editor: the files in this folder that are ready to play.
${ids.map((id) => `import ${variable(id)} from "./${id}.json" with { type: "json" };\n`).join("")}
export default [${ids.map(variable).join(", ")}];
`;
export const idsIn = (index: string): string[] => [...index.matchAll(/"\.\/([a-z-]+)\.json"/g)].map((match) => match[1]!);

async function body(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString();
}

/** Lets the scene editor read and write location files. Only the development server has it. */
export function editorFiles(): Plugin {
  return {
    name: "editor-files",
    apply: "serve",
    configureServer({ middlewares }) {
      middlewares.use("/editor/locations", async (req, res, next) => {
        try {
          if (req.method === "GET") {
            const names = (await readdir(FOLDER)).filter((name) => name.endsWith(".json")).sort();
            res.setHeader("content-type", "application/json");
            return void res.end(`[${(await Promise.all(names.map((name) => readFile(FOLDER + name, "utf8")))).join(",")}]`);
          }
          // Other websites cannot send this type here without asking first.
          if (req.method !== "POST" || req.headers["content-type"] !== "application/json") return next();
          const { file, ready } = JSON.parse(await body(req)) as { file: { id: string }; ready: boolean };
          if (!ID.test(file.id)) throw new Error("That ID cannot be a file name.");
          await writeFile(`${FOLDER}${file.id}.json`, `${format(file)}\n`);
          const listed = idsIn(await readFile(INDEX, "utf8"));
          if (listed.includes(file.id) !== ready) {
            await writeFile(INDEX, indexOf(ready ? [...listed, file.id] : listed.filter((id) => id !== file.id)));
          }
          res.statusCode = 204;
          res.end();
        } catch (error) {
          res.statusCode = 400;
          res.end((error as Error).message);
        }
      });
    },
    // Saving must not reload the editor and lose what can be undone.
    handleHotUpdate: ({ file }) => (file.startsWith(FOLDER) ? [] : undefined),
  };
}
