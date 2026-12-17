// What the app's main process offers its window (window.catenaApp, see electron/preload.ts).
import type { CompatVerdict } from "./compat"

export type AuthKind = "token" | "oidc" | "none"

/** A place catena runs: the catena inside the app, or a team server. */
export interface Connection {
  id: string
  name: string
  kind: "local" | "server"
  url?: string
  auth: AuthKind
  /** Has a token (pasted, or from signing in) that hasn't expired. */
  signedIn: boolean
  user?: string
}

/** What a window needs to talk to a connection. */
export interface Opened {
  connection: Connection
  url: string
  token: string | null
  /** Unix seconds; the window asks for a fresh token before then. */
  expires: number | null
  version: string
  compat: CompatVerdict
}

export interface AppInfo {
  version: string
  catena: { version: string; supports: string }
  platform: string
}

export type ErrorCode = "sign_in" | "token" | "unreachable" | "incompatible"

export interface CatenaApp {
  info(): Promise<AppInfo>
  list(): Promise<Connection[]>
  /** Checks the server (health, how to sign in) before saving it. */
  add(name: string, url: string): Promise<Connection>
  remove(id: string): Promise<void>
  /** Starts the bundled catena if needed; for a server, a token valid for a while. */
  open(id: string): Promise<Opened>
  signIn(id: string): Promise<Connection>
  setToken(id: string, token: string): Promise<Connection>
  signOut(id: string): Promise<Connection>
  openExternal(url: string): Promise<void>
}

/** Errors from the main process carry a code in their message: "[sign_in] …". */
export function errorCode(e: unknown): { code: ErrorCode | null; message: string } {
  const msg = e instanceof Error ? e.message : String(e)
  const m = /\[(sign_in|token|unreachable|incompatible)\]\s*(.*)$/s.exec(msg)
  return m ? { code: m[1] as ErrorCode, message: m[2] } : { code: null, message: msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") }
}
