// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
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

/** Git as it stands in a project's folder. */
export interface GitState {
  /** Git is installed on this computer. */
  available: boolean
  repo: boolean
  /** The repository's top folder (the project's, or one it sits in). */
  root?: string
  branch?: string
  /** Files changed or new since the last commit. */
  changes?: number
  remote?: string
  /** Commits not pushed yet. */
  ahead?: number
}

/** A file or folder in a project's tree; `path` is relative to the project, with "/". */
export interface FileEntry {
  name: string
  path: string
  kind: "file" | "dir"
  size?: number
}

/** A folder on this computer with a catena.yml (or about to get one). */
export interface Project {
  path: string
  name: string
  /** The manifest's full path, or null if the folder has none yet. */
  manifest: string | null
  git: GitState
  /** The folder was moved or deleted since it was opened. */
  missing?: boolean
}

export type ErrorCode = "sign_in" | "token" | "unreachable" | "incompatible"
  | "project" | "file" | "git" | "git_missing" | "git_repo" | "git_identity" | "git_auth" | "git_remote"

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

  /** Projects opened before, newest first. */
  projects(): Promise<Project[]>
  /** Asks for a folder and opens it as a project; null if the user cancels. */
  openProjectFolder(): Promise<Project | null>
  /** Asks where to put it, then makes the folder with a starter catena.yml. */
  newProject(name: string): Promise<Project | null>
  /** The project as it is now (git state, manifest). */
  project(path: string): Promise<Project>
  forgetProject(path: string): Promise<void>
  /** A starter catena.yml (and script) for a folder that has none. */
  addManifest(path: string): Promise<Project>
  readManifest(path: string): Promise<string | null>
  /** git init, a .gitignore, a first commit; the identity is kept in the repository only. */
  initRepo(path: string, identity?: { name: string; email: string }): Promise<Project>
  /** Points origin at the address and pushes. */
  pushProject(path: string, remote: string): Promise<Project>
  showInFolder(path: string): Promise<void>

  // files inside a project: `rel` is relative to the project's folder
  listDir(project: string, rel: string): Promise<FileEntry[]>
  readFile(project: string, rel: string): Promise<string>
  writeFile(project: string, rel: string, text: string): Promise<void>
  createEntry(project: string, rel: string, kind: "file" | "dir"): Promise<FileEntry>
  renameEntry(project: string, from: string, to: string): Promise<void>
  /** Moves it to the system's bin, so it can be put back. */
  trashEntry(project: string, rel: string): Promise<void>
}

/** Errors from the main process carry a code in their message: "[sign_in] …". */
export function errorCode(e: unknown): { code: ErrorCode | null; message: string } {
  const msg = e instanceof Error ? e.message : String(e)
  const m = /\[(sign_in|token|unreachable|incompatible|project|file|git|git_missing|git_repo|git_identity|git_auth|git_remote)\]\s*(.*)$/s.exec(msg)
  return m ? { code: m[1] as ErrorCode, message: m[2] } : { code: null, message: msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") }
}
