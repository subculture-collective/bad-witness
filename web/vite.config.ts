import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { editorFiles } from "./editor-files.ts";

export default defineConfig({
  root: import.meta.dirname,
  plugins: [react(), editorFiles()],
  server: {
    host: "127.0.0.1",
    port: 5195,
    strictPort: true,
    allowedHosts: [".mooneye-mintaka.ts.net"],
    proxy: { "/api": { target: "http://127.0.0.1:3095", ws: true } },
  },
});
