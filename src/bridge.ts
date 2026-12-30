// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// window.catenaApp in the desktop app. In a plain browser (`npx vite`, for
// working on the UI), a stand-in talks to a catena you started yourself:
//   catena serve --cors http://localhost:5173
//   VITE_CATENA_URL=http://127.0.0.1:8765 VITE_CATENA_TOKEN=… npx vite
import type { CatenaApp, Connection } from "../shared/bridge"
import { checkCompat } from "../shared/compat"
import pkg from "../package.json"

declare global {
  interface Window { catenaApp?: CatenaApp }
}

function browserBridge(): CatenaApp {
  const url = import.meta.env.VITE_CATENA_URL ?? "http://127.0.0.1:8765"
  const token = import.meta.env.VITE_CATENA_TOKEN ?? null
  const local: Connection = { id: "local", name: "This computer", kind: "local", auth: "token", signedIn: true }
  const unsupported = () => Promise.reject(new Error("Only in the desktop app"))
  return {
    info: async () => ({ version: pkg.version, catena: pkg.catena, platform: "browser" }),
    list: async () => [local],
    open: async () => {
      const h = await (await fetch(`${url}/api/v1/health`)).json()
      return { connection: local, url, token, expires: null, version: h.version, compat: checkCompat(h.version, pkg.catena.supports) }
    },
    add: unsupported, remove: unsupported, signIn: unsupported, setToken: unsupported, signOut: unsupported,
    openExternal: async (u) => { window.open(u, "_blank", "noopener") },
    // projects are folders on this computer: only the desktop app reaches them
    projects: async () => [],
    openProjectFolder: unsupported, newProject: unsupported, project: unsupported, forgetProject: unsupported,
    addManifest: unsupported, readManifest: unsupported, initRepo: unsupported, pushProject: unsupported,
    showInFolder: unsupported, listDir: unsupported, readFile: unsupported, writeFile: unsupported,
    createEntry: unsupported, renameEntry: unsupported, trashEntry: unsupported,
  }
}

export const bridge: CatenaApp = window.catenaApp ?? browserBridge()
