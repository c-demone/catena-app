import { defineConfig } from "vitest/config"
import react from "@vitejs/plugin-react"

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
  build: { outDir: "dist", emptyOutDir: true },
  test: { include: ["src/**/*.test.ts", "shared/**/*.test.ts", "electron/**/*.test.ts", "scripts/**/*.test.mjs"] },
}))
