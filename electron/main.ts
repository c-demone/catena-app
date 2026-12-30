// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// catena-app's main process: one window, the bundled catena (the sidecar), and
// the connections to team servers with their sign-ins.
import { app, BrowserWindow, dialog, ipcMain, net, protocol, safeStorage, shell } from "electron"
import { readFileSync } from "node:fs"
import { join, normalize, sep } from "node:path"
import { pathToFileURL } from "node:url"
import { checkCompat } from "../shared/compat"
import type { AppInfo, Connection, Opened, Project } from "../shared/bridge"
import { ConnectionStore, LOCAL_ID, userOf, type Stored } from "./connections"
import { refresh, signIn } from "./oidc"
import { create, listDir, readText, renameEntry, toTrash, writeText } from "./files"
import { ProjectStore, addStarter, createProject, describe, initRepo, makeGit, pushRepo } from "./projects"
import { catenaBinary, Sidecar } from "./sidecar"

const pkg = JSON.parse(readFileSync(join(app.getAppPath(), "package.json"), "utf8"))
const SUPPORTS: string = pkg.catena.supports
const dev = process.env.CATENA_APP_DEV

// The window is served from app://catena, an origin catena servers can allow
// (--cors / CATENA_CORS), rather than file://, whose origin is "null".
const ORIGIN = "app://catena"
protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
])

const sidecar = new Sidecar(
  catenaBinary({ packaged: app.isPackaged, resourcesPath: process.resourcesPath }),
  join(app.getPath("userData"), "logs"),
  ["--cors", ORIGIN, ...(dev ? ["--cors", new URL(dev).origin] : [])],
)

let store: ConnectionStore
let projects: ProjectStore
const git = makeGit()
const codec = {
  encrypt: (s: string) => safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(s) : Buffer.from(s),
  decrypt: (b: Buffer) => safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(b) : b.toString(),
}

/** Errors the window acts on carry a code: it shows a sign-in button for [sign_in], and so on. */
const fail = (code: string, message: string): never => { throw new Error(`[${code}] ${message}`) }

const LOCAL: Connection = { id: LOCAL_ID, name: "This computer", kind: "local", auth: "token", signedIn: true }

async function getJson(url: string, token?: string | null): Promise<any> {
  let res: Response
  try {
    res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(15_000) })
  } catch (e) {
    return fail("unreachable", `Couldn't reach ${new URL(url).origin}: ${(e as Error).message}`)
  }
  if (!res.ok) return fail(res.status === 401 ? "sign_in" : "unreachable", `${url}: ${res.status} ${res.statusText}`)
  return res.json()
}

/** Will the server answer the window? It has to allow app://catena (CATENA_CORS). */
async function checkCors(base: string) {
  const origin = dev ? new URL(dev).origin : ORIGIN
  try {
    const res = await fetch(`${base}/api/v1/health`, {
      method: "OPTIONS", signal: AbortSignal.timeout(15_000),
      headers: { Origin: origin, "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "authorization" },
    })
    const allowed = res.headers.get("access-control-allow-origin")
    if (allowed === origin || allowed === "*") return
  } catch { /* reported below */ }
  fail("unreachable", `${base} doesn't accept catena-app yet: its admin adds ${origin} to CATENA_CORS`)
}

function server(id: string): Stored {
  return store.get(id) ?? fail("unreachable", "That connection no longer exists")
}

/** A token for a server, refreshing a sign-in that is about to expire. */
async function tokenFor(s: Stored): Promise<{ token: string | null; expires: number | null }> {
  if (s.auth === "none") return { token: null, expires: null }
  const sec = store.secret(s.id)
  if (s.auth === "token") return sec?.token ? { token: sec.token, expires: null } : fail("token", "This server needs its token")
  const now = Date.now() / 1000
  if (sec?.access_token && (sec.expires_at ?? 0) > now + 60) return { token: sec.access_token, expires: sec.expires_at! }
  if (sec?.refresh_token && s.oidc) {
    try {
      const t = await refresh(s.oidc, sec.refresh_token)
      store.setSecret(s.id, t)
      return { token: t.access_token, expires: t.expires_at }
    } catch { /* fall through to signing in again */ }
  }
  return fail("sign_in", `Sign in to ${s.name} again`)
}

function api(): void {
  const h = <A extends unknown[], R>(ch: string, fn: (...a: A) => Promise<R> | R) =>
    ipcMain.handle(ch, (_e, ...a) => fn(...(a as A)))

  h("info", (): AppInfo => ({ version: app.getVersion(), catena: pkg.catena, platform: process.platform }))

  h("list", (): Connection[] => [LOCAL, ...store.servers().map((s) => store.describe(s))])

  h("add", async (name: string, url: string) => {
    const base = url.trim().replace(/\/+$/, "").replace(/\/api\/v1$/, "")
    if (!/^https?:\/\//.test(base)) fail("unreachable", "The address starts with https://")
    const health = await getJson(`${base}/api/v1/health`)
    const compat = checkCompat(health.version, SUPPORTS)
    if (!compat.ok) fail("incompatible", compat.message)
    await checkCors(base)
    const auth = await getJson(`${base}/api/v1/auth`)
    const kind = auth.kind === "oidc" ? "oidc" : auth.kind === "none" ? "none" : "token"
    const s = store.save({
      name: name.trim() || new URL(base).host, url: base, auth: kind,
      oidc: kind === "oidc" ? { issuer: auth.issuer, client_id: auth.client_id, scopes: auth.scopes } : undefined,
    })
    return store.describe(s)
  })

  h("remove", (id: string) => store.remove(id))

  h("open", async (id: string): Promise<Opened> => {
    if (id === LOCAL_ID) {
      let r
      try { r = await sidecar.start() } catch (e) { return fail("unreachable", (e as Error).message) }
      return { connection: LOCAL, url: r.url, token: r.token, expires: null, version: r.version, compat: checkCompat(r.version, SUPPORTS) }
    }
    const s = server(id)
    const { token, expires } = await tokenFor(s)
    const health = await getJson(`${s.url}/api/v1/health`, token)
    return { connection: store.describe(s), url: s.url, token, expires, version: health.version, compat: checkCompat(health.version, SUPPORTS) }
  })

  h("signIn", async (id: string) => {
    const s = server(id)
    if (!s.oidc) return fail("token", "This server signs in with a token")
    const t = await signIn(s.oidc, (url) => shell.openExternal(url))
    store.setSecret(id, t)
    return store.describe(store.save({ ...s, user: userOf(t.id_token ?? t.access_token) }))
  })

  h("setToken", async (id: string, token: string) => {
    const s = server(id)
    const t = token.trim()
    await getJson(`${s.url}/api/v1/me`, t)  // refuses a wrong token before keeping it
    store.setSecret(id, { token: t })
    return store.describe(s)
  })

  h("signOut", (id: string) => {
    const s = server(id)
    store.setSecret(id, null)
    return store.describe(store.save({ ...s, user: undefined }))
  })

  h("openExternal", (url: string) => {
    if (/^https?:\/\//.test(url)) return shell.openExternal(url)
  })

  // ---- projects: folders on this computer ----
  /** The window names a project by path; only ones the user chose through the app are touched. */
  const known = (path: string): string => projects.known(path) ? path : fail("project", "Open that folder through the app first")
  const opened = async (path: string): Promise<Project> => { projects.touch(path); return describe(path, git) }

  h("projects", () => Promise.all(projects.list().map((r) => describe(r.path, git))))

  ipcMain.handle("openProjectFolder", async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const r = await dialog.showOpenDialog(win!, { title: "Open a folder as a project", properties: ["openDirectory", "createDirectory"] })
    return r.canceled || !r.filePaths[0] ? null : opened(r.filePaths[0])
  })

  ipcMain.handle("newProject", async (e, name: string) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const r = await dialog.showOpenDialog(win!, {
      title: `Where should "${name}" go?`, buttonLabel: "Create here",
      defaultPath: app.getPath("documents"), properties: ["openDirectory", "createDirectory"],
    })
    return r.canceled || !r.filePaths[0] ? null : opened(createProject(r.filePaths[0], name))
  })

  h("project", (path: string) => opened(known(path)))
  h("forgetProject", (path: string) => projects.forget(path))
  h("addManifest", (path: string) => { addStarter(known(path)); return describe(path, git) })
  h("readManifest", async (path: string) => {
    const p = await describe(known(path), git)
    return p.manifest ? readFileSync(p.manifest, "utf8") : null
  })
  h("initRepo", async (path: string, identity?: { name: string; email: string }) => {
    await initRepo(known(path), git, identity?.name && identity?.email ? identity : undefined)
    return describe(path, git)
  })
  h("pushProject", async (path: string, remote: string) => {
    await pushRepo(known(path), remote, git)
    return describe(path, git)
  })
  h("showInFolder", (path: string) => shell.showItemInFolder(known(path)))

  // files inside a known project; files.ts keeps every path inside its folder
  h("listDir", (path: string, rel: string) => listDir(known(path), rel))
  h("readFile", (path: string, rel: string) => readText(known(path), rel))
  h("writeFile", (path: string, rel: string, text: string) => writeText(known(path), rel, text))
  h("createEntry", (path: string, rel: string, kind: "file" | "dir") => create(known(path), rel, kind === "dir" ? "dir" : "file"))
  h("renameEntry", (path: string, from: string, to: string) => renameEntry(known(path), from, to))
  h("trashEntry", (path: string, rel: string) => shell.trashItem(toTrash(known(path), rel)))
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 960, minHeight: 600,
    backgroundColor: "#0a0c10",
    show: false,
    title: "catena",
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    webPreferences: { preload: join(__dirname, "preload.js"), contextIsolation: true, sandbox: true },
  })
  // shown once the first paint (the loading screen) is ready, so there's no blank flash
  win.once("ready-to-show", () => win.show())
  // Links open in the browser, never inside the app
  win.webContents.setWindowOpenHandler(({ url }) => { void shell.openExternal(url); return { action: "deny" } })
  void win.loadURL(dev ?? `${ORIGIN}/index.html`)
}

app.whenReady().then(() => {
  const dist = join(app.getAppPath(), "dist")
  protocol.handle("app", (req) => {
    const path = normalize(join(dist, decodeURIComponent(new URL(req.url).pathname)))
    if (!path.startsWith(dist + sep)) return new Response("not found", { status: 404 })
    return net.fetch(pathToFileURL(path).toString())
  })
  store = new ConnectionStore(app.getPath("userData"), codec)
  projects = new ProjectStore(app.getPath("userData"))
  api()
  createWindow()
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
})
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit() })
app.on("before-quit", () => sidecar.stop())
