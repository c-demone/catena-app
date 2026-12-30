// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// Files inside a project's folder, for the window's file tree and editor. Every path the
// window sends is relative to the project and is checked to stay inside it, symbolic
// links included; nothing here reaches outside the folder the user chose.
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from "node:fs"
import { dirname, join, relative, resolve, sep } from "node:path"
import type { FileEntry } from "../shared/bridge"

/** Folders the tree leaves out: git's own, and caches nobody edits. */
export const HIDDEN = new Set([".git", "node_modules", "__pycache__", ".ipynb_checkpoints", ".DS_Store"])

/** The editor opens text files up to this size. */
export const MAX_TEXT = 2 * 1024 * 1024

const fail = (message: string): never => { throw new Error(`[file] ${message}`) }

/** `rel` inside `root`, as an absolute path; refuses anything that would leave it. */
export function inside(root: string, rel: string): string {
  const base = realpathSync(resolve(root))
  if (typeof rel !== "string" || rel.includes("\0")) fail("That isn't a file name")
  const target = resolve(base, rel)
  if (target !== base && !target.startsWith(base + sep)) fail("That's outside the project's folder")
  // a link inside the folder could point outside it: check where existing parts really are
  let probe = target
  while (!existsSync(probe)) probe = dirname(probe)
  const real = realpathSync(probe)
  if (real !== base && !real.startsWith(base + sep)) fail("That's outside the project's folder")
  return target
}

/** A file or folder name people can type. */
export function validEntryName(name: string): boolean {
  const n = name.trim()
  return n.length > 0 && n.length <= 255 && n !== "." && n !== ".." && !/[\\/:*?"<>|\u0000-\u001f]/.test(n)
}

export function listDir(root: string, rel = ""): FileEntry[] {
  const dir = inside(root, rel)
  const base = realpathSync(resolve(root))
  const out: FileEntry[] = []
  for (const name of readdirSync(dir)) {
    if (HIDDEN.has(name)) continue
    const full = join(dir, name)
    let st
    try { st = statSync(full) } catch { continue }  // a dangling link
    out.push({ name, path: relative(base, full).split(sep).join("/"), kind: st.isDirectory() ? "dir" : "file", size: st.isDirectory() ? undefined : st.size })
  }
  return out.sort((a, b) => a.kind === b.kind ? a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }) : a.kind === "dir" ? -1 : 1)
}

export function readText(root: string, rel: string): string {
  const p = inside(root, rel)
  const st = statSync(p)
  if (st.isDirectory()) fail("That's a folder")
  if (st.size > MAX_TEXT) fail(`${rel} is ${(st.size / 1048576).toFixed(1)} MB; the editor opens files up to 2 MB`)
  const buf = readFileSync(p)
  if (buf.subarray(0, 8000).includes(0)) fail(`${rel} isn't a text file`)
  return buf.toString("utf8")
}

export function writeText(root: string, rel: string, text: string): void {
  const p = inside(root, rel)
  if (existsSync(p) && statSync(p).isDirectory()) fail("That's a folder")
  mkdirSync(dirname(p), { recursive: true })  // e.g. .catena/layout.json in a new project
  writeFileSync(p + ".catena-tmp", text)
  renameSync(p + ".catena-tmp", p)
}

/** A new empty file or folder at `rel`; refuses to overwrite. */
export function create(root: string, rel: string, kind: "file" | "dir"): FileEntry {
  const name = rel.split("/").pop() ?? ""
  if (!validEntryName(name)) fail("Use a name without / \\ : * ? \" < > |")
  const p = inside(root, rel)
  if (existsSync(p)) fail(`${rel} already exists`)
  mkdirSync(kind === "dir" ? p : dirname(p), { recursive: true })
  if (kind === "file") writeFileSync(p, "", { flag: "wx" })
  return { name, path: rel, kind, size: kind === "file" ? 0 : undefined }
}

export function renameEntry(root: string, from: string, to: string): void {
  const name = to.split("/").pop() ?? ""
  if (!validEntryName(name)) fail("Use a name without / \\ : * ? \" < > |")
  const a = inside(root, from)
  const b = inside(root, to)
  if (a === realpathSync(resolve(root))) fail("That's the project's own folder")
  if (!existsSync(a)) fail(`${from} doesn't exist any more`)
  if (existsSync(b) && a.toLowerCase() !== b.toLowerCase()) fail(`${to} already exists`)
  if (lstatSync(a).isDirectory() && (b + sep).startsWith(a + sep)) fail("A folder can't go inside itself")
  mkdirSync(dirname(b), { recursive: true })
  renameSync(a, b)
}

/** The absolute path of an entry to delete; main moves it to the system's bin. */
export function toTrash(root: string, rel: string): string {
  const p = inside(root, rel)
  if (p === realpathSync(resolve(root))) fail("That's the project's own folder")
  if (!existsSync(p)) fail(`${rel} doesn't exist any more`)
  return p
}
