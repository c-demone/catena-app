// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
import { defineConfig } from "vitest/config"
import react from "@vitejs/plugin-react"
import { fileURLToPath } from "node:url"

// Monaco's modules by file, for the editor's lean entry (src/editor/features.ts)
const MONACO_ESM = fileURLToPath(new URL("./node_modules/monaco-editor/esm/vs/", import.meta.url))

// The renderer. Electron loads dist/index.html from disk, so paths stay relative.
// The installed app gets a strict Content-Security-Policy; the dev server needs inline scripts.
const CSP = "default-src 'self'; connect-src *; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:"

export default defineConfig(({ command }) => ({
  base: "./",
  plugins: [react(), {
    name: "csp",
    transformIndexHtml: (html) => command === "build"
      ? html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`) : html,
  }],
  // Monaco is used as plain ES modules (one copy, whichever way it's imported), so the dev
  // server doesn't pre-bundle it, which would reload the page when the editor first loads.
  resolve: { alias: [
    { find: /^monaco-esm\//, replacement: MONACO_ESM },
    { find: /^monaco-editor\/editor\/editor\.api$/, replacement: `${MONACO_ESM}editor/editor.api.js` },
  ] },
  optimizeDeps: { exclude: ["monaco-editor"], entries: ["index.html", "src/pages/Workspace.tsx"] },
  build: { outDir: "dist", emptyOutDir: true },
  test: { include: ["src/**/*.test.ts", "shared/**/*.test.ts", "electron/**/*.test.ts", "scripts/**/*.test.mjs"] },
}))
