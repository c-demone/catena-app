// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// Projects: a folder on this computer with a catena.yml. Git is optional: a new project
// is a plain folder, and the app can make it a repository and push it when the user is
// ready. Everything here runs in the main process; the window only names a project by
// its path, and only projects the user chose (or created) through the app are touched.
import { execFile } from "node:child_process"
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs"
import { basename, dirname, join, resolve } from "node:path"
import type { GitState, Project } from "../shared/bridge"

/** File names catena-app looks for, in order. */
export const MANIFESTS = ["catena.yml", "catena.yaml"]

export const STARTER_SCRIPT = `# A first step: replace it with your own code, in any language catena runs.
import platform

print(f"Hello from catena on {platform.node()}")
`

export function starterManifest(name: string): string {
  return `---
# ${name}: a catena pipeline. Add steps in catena-app's editor, or here.
# Each job runs a script; \`inputs:\` and \`outputs:\` pass data between them through Lux.
version: 1.0
cluster_profile: local   # runs on this computer; pick a cluster when you run it

jobs:
  - hello:
      job_script: scripts/hello.py
      job:
        cpus_per_task: 1
        tasks: 1
        memory_per_node: 1024
`
}

/** What a catena project usually shouldn't commit. */
export const GITIGNORE = `# catena
.catena/
lux/
*.out
*.err

# languages and editors
__pycache__/
*.pyc
.ipynb_checkpoints/
.Rhistory
.RData
.DS_Store
`

const fail = (code: string, message: string): never => { throw new Error(`[${code}] ${message}`) }

// ---- git ----

export interface GitResult { ok: boolean; out: string; err: string; missing?: boolean }
export type Git = (cwd: string, args: string[]) => Promise<GitResult>

/** git on this computer. Never prompts: a push that needs a sign-in fails instead of hanging. */
export function makeGit(extraEnv: Record<string, string> = {}): Git {
  return (cwd, args) => new Promise((done) => {
    execFile("git", args, {
      cwd, timeout: 120_000, maxBuffer: 4 << 20,
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", ...extraEnv },
    }, (e, out, err) => {
      const missing = (e as NodeJS.ErrnoException | null)?.code === "ENOENT"
      done({ ok: !e, out: String(out ?? "").trim(), err: String(err || (e ? e.message : "")).trim(), missing })
    })
  })
}

export async function gitState(path: string, git: Git): Promise<GitState> {
  const top = await git(path, ["rev-parse", "--show-toplevel"])
  if (top.missing) return { available: false, repo: false }
  if (!top.ok) return { available: true, repo: false }
  const [branch, status, remote, ahead] = await Promise.all([
    git(path, ["symbolic-ref", "--quiet", "--short", "HEAD"]),
    git(path, ["status", "--porcelain"]),
    git(path, ["remote", "get-url", "origin"]),
    git(path, ["rev-list", "--count", "@{upstream}..HEAD"]),
  ])
  return {
    available: true,
    repo: true,
    root: resolve(top.out),
    branch: branch.ok ? branch.out : undefined,
    changes: status.ok ? status.out.split("\n").filter(Boolean).length : undefined,
    remote: remote.ok ? remote.out : undefined,
    ahead: ahead.ok ? Number(ahead.out) : undefined,
  }
}

/** git init, a .gitignore (if there's none), a first commit. */
export async function initRepo(path: string, git: Git, identity?: { name: string; email: string }): Promise<void> {
  const state = await gitState(path, git)
  if (!state.available) fail("git_missing", "Git isn't installed on this computer")
  if (state.repo) fail("git_repo", "This folder is already in a git repository")
  if (!identity) {
    const email = await git(path, ["config", "user.email"])
    if (!email.ok || !email.out) fail("git_identity", "Git needs your name and email for the first commit")
  }
  if (!existsSync(join(path, ".gitignore"))) writeFileSync(join(path, ".gitignore"), GITIGNORE)
  const steps: string[][] = [
    ["init"],
    ["symbolic-ref", "HEAD", "refs/heads/main"],
    ...(identity ? [["config", "user.name", identity.name], ["config", "user.email", identity.email]] : []),
    ["add", "-A"],
    ["commit", "-m", `Start ${basename(path)} with catena`],
  ]
  for (const args of steps) {
    const r = await git(path, args)
    if (!r.ok) fail("git", `git ${args[0]}: ${r.err}`)
  }
}

/** A git remote address: https, ssh (git@host:owner/repo) or a file:// path. */
export function validRemote(url: string): boolean {
  const u = url.trim()
  return /^https:\/\/[^\s/]+\/\S+$/.test(u) || /^[\w.-]+@[\w.-]+:\S+$/.test(u) || /^ssh:\/\/\S+$/.test(u) || /^file:\/\/\S+$/.test(u)
}

/** What git said, as something the user can act on. */
export function explainPush(err: string): string {
  if (/terminal prompts disabled|could not read Username|Authentication failed|Permission denied \(publickey\)|403/i.test(err)) {
    return "[git_auth] GitHub asked for a sign-in. Set up the GitHub CLI (gh auth login) or Git Credential Manager on this computer, then push again"
  }
  if (/Repository not found|does not appear to be a git repository|not found/i.test(err)) {
    return "[git_remote] There's no repository at that address, or you can't reach it. Create an empty repository on GitHub first"
  }
  if (/rejected|non-fast-forward|fetch first/i.test(err)) {
    return "[git_remote] The repository already has commits this project doesn't. Use an empty repository, or pull first"
  }
  return `[git] git push: ${err}`
}

/** Points origin at `remote` and pushes the current branch, tracking it. */
export async function pushRepo(path: string, remote: string, git: Git): Promise<void> {
  const url = remote.trim()
  if (!validRemote(url)) fail("git_remote", "That isn't a git address: use https://github.com/owner/repo")
  const state = await gitState(path, git)
  if (!state.repo) fail("git_repo", "Make the folder a git repository first")
  const set = state.remote
    ? (state.remote === url ? null : await git(path, ["remote", "set-url", "origin", url]))
    : await git(path, ["remote", "add", "origin", url])
  if (set && !set.ok) fail("git", `git remote: ${set.err}`)
  const r = await git(path, ["push", "-u", "origin", "HEAD"])
  if (!r.ok) throw new Error(explainPush(r.err))
}

// ---- folders ----

export function findManifest(path: string): string | null {
  for (const m of MANIFESTS) if (existsSync(join(path, m))) return join(path, m)
  return null
}

export async function describe(path: string, git: Git): Promise<Project> {
  const p = resolve(path)
  const missing = !existsSync(p) || !statSync(p).isDirectory()
  if (missing) return { path: p, name: basename(p), manifest: null, git: { available: true, repo: false }, missing: true }
  return { path: p, name: basename(p), manifest: findManifest(p), git: await gitState(p, git) }
}

/** A folder name people can type: no path separators, not hidden, not reserved. */
export function validName(name: string): boolean {
  const n = name.trim()
  return n.length > 0 && n.length <= 100 && !/[\\/:*?"<>|\u0000-\u001f]/.test(n) && !n.startsWith(".") && n !== ".."
}

/** Writes the starter files into `path`, leaving any that exist. */
export function addStarter(path: string, name = basename(path)): void {
  const manifest = join(path, MANIFESTS[0])
  if (!findManifest(path)) writeFileSync(manifest, starterManifest(name))
  const script = join(path, "scripts", "hello.py")
  if (!existsSync(script)) {
    mkdirSync(dirname(script), { recursive: true })
    writeFileSync(script, STARTER_SCRIPT)
  }
}

/** A new project: `parent/name` with a starter manifest and script. */
export function createProject(parent: string, name: string): string {
  if (!validName(name)) fail("project", "Use a folder name without / \\ : * ? \" < > |")
  const path = join(resolve(parent), name.trim())
  if (existsSync(path) && readdirSync(path).length > 0) fail("project", `${path} already exists and isn't empty: open it instead`)
  mkdirSync(path, { recursive: true })
  addStarter(path, name.trim())
  return path
}

// ---- the recent list ----

export interface Recent { path: string; opened: number }

/** Projects the user opened through the app, newest first, in <userData>/projects.json. */
export class ProjectStore {
  constructor(private dir: string, private max = 30) {}

  private file() { return join(this.dir, "projects.json") }

  list(): Recent[] {
    try { return JSON.parse(readFileSync(this.file(), "utf8")) as Recent[] } catch { return [] }
  }

  private write(all: Recent[]) {
    mkdirSync(this.dir, { recursive: true })
    writeFileSync(this.file() + ".tmp", JSON.stringify(all, null, 2))
    renameSync(this.file() + ".tmp", this.file())
  }

  touch(path: string, now = Date.now() / 1000): void {
    const p = resolve(path)
    this.write([{ path: p, opened: now }, ...this.list().filter((r) => r.path !== p)].slice(0, this.max))
  }

  forget(path: string): void {
    const p = resolve(path)
    this.write(this.list().filter((r) => r.path !== p))
  }

  /** The window may only act on projects the user chose. */
  known(path: string): boolean {
    const p = resolve(path)
    return this.list().some((r) => r.path === p)
  }
}
