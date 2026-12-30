// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// The app's state: which connection is open, its client, the page, the chosen cluster.
import { create } from "zustand"
import { errorCode, type AppInfo, type Connection, type ErrorCode, type Opened } from "../shared/bridge"
import { Catena, type ClusterInfo } from "../vendor/catena-client"
import { bridge } from "./bridge"

export type Page = { name: "projects" } | { name: "project"; path: string } | { name: "runs" } | { name: "run"; id: string }
  | { name: "clusters" } | { name: "connections" }

interface State {
  info: AppInfo | null
  connections: Connection[]
  active: string
  opened: Opened | null
  client: Catena | null
  opening: boolean
  /** What the app is doing while it connects, for the loading screen. */
  status: string
  /** The first connection attempt has finished (the loading screen goes away). */
  booted: boolean
  error: { code: ErrorCode | null; message: string } | null
  clusters: ClusterInfo[]
  /** The cluster picked in the top bar; "" = all clusters. */
  cluster: string
  page: Page
  theme: "dark" | "light"

  boot(): Promise<void>
  refreshConnections(): Promise<void>
  open(id: string): Promise<void>
  loadClusters(): Promise<void>
  setCluster(name: string): void
  go(page: Page): void
  setTheme(t: "dark" | "light"): void
}

const saved = (k: string, d: string) => { try { return localStorage.getItem(`catena.${k}`) ?? d } catch { return d } }
const save = (k: string, v: string) => { try { localStorage.setItem(`catena.${k}`, v) } catch { /* private mode */ } }

let renewTimer: ReturnType<typeof setTimeout> | undefined

export const useApp = create<State>((set, get) => ({
  info: null,
  connections: [],
  active: saved("connection", "local"),
  opened: null,
  client: null,
  opening: false,
  status: "Starting",
  booted: false,
  error: null,
  clusters: [],
  cluster: "",
  page: { name: "runs" },
  theme: saved("theme", "dark") as "dark" | "light",

  async boot() {
    const [info, connections] = await Promise.all([bridge.info(), bridge.list()])
    const active = connections.some((c) => c.id === get().active) ? get().active : "local"
    set({ info, connections })
    await get().open(active)
    set({ booted: true })
  },

  async refreshConnections() {
    set({ connections: await bridge.list() })
  },

  async open(id) {
    clearTimeout(renewTimer)
    save("connection", id)
    const conn = get().connections.find((c) => c.id === id)
    const status = conn?.kind === "server" ? `Connecting to ${conn.name}` : "Starting catena"
    set({ active: id, opening: true, status, error: null, opened: null, client: null, clusters: [], cluster: saved(`cluster.${id}`, "") })
    try {
      const opened = await bridge.open(id)
      if (get().active !== id) return
      const client = new Catena({ url: opened.url, token: opened.token ?? undefined })
      set({ opened, client, opening: false })
      // a sign-in expires: get a fresh token a minute before, without disturbing the window
      if (opened.expires) {
        const renew = async () => {
          try {
            const o = await bridge.open(id)
            if (get().active !== id) return
            get().client?.setToken(o.token ?? undefined)
            set({ opened: o })
            if (o.expires) renewTimer = setTimeout(renew, Math.max(30, o.expires - Date.now() / 1000 - 60) * 1000)
          } catch (e) { set({ error: errorCode(e) }) }
        }
        renewTimer = setTimeout(renew, Math.max(30, opened.expires - Date.now() / 1000 - 60) * 1000)
      }
      if (opened.compat.ok) await get().loadClusters()
    } catch (e) {
      if (get().active === id) set({ opening: false, error: errorCode(e) })
    }
  },

  async loadClusters() {
    const client = get().client
    if (!client) return
    try {
      const clusters = await client.clusters()
      const cluster = clusters.some((c) => c.name === get().cluster) ? get().cluster : ""
      set({ clusters, cluster })
    } catch (e) { set({ error: errorCode(e) }) }
  },

  setCluster(name) {
    save(`cluster.${get().active}`, name)
    set({ cluster: name })
  },

  go(page) { set({ page }) },

  setTheme(theme) {
    save("theme", theme)
    set({ theme })
  },
}))
