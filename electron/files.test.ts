// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { create, inside, listDir, readText, renameEntry, toTrash, writeText } from "./files"

const project = () => {
  const root = mkdtempSync(join(tmpdir(), "catena-files-"))
  mkdirSync(join(root, "scripts"))
  writeFileSync(join(root, "catena.yml"), "jobs: []\n")
  writeFileSync(join(root, "scripts", "b.py"), "print(2)\n")
  writeFileSync(join(root, "scripts", "a10.R"), "1\n")
  writeFileSync(join(root, "scripts", "a2.R"), "1\n")
  mkdirSync(join(root, ".git"))
  return root
}

describe("staying inside the project", () => {
  it("refuses paths that leave the folder", () => {
    const root = project()
    expect(() => inside(root, "../x")).toThrow(/outside/)
    expect(() => inside(root, "/etc/passwd")).toThrow(/outside/)
    expect(inside(root, "scripts/new.py")).toMatch(/scripts[\\/]new\.py$/)
  })
  it("refuses a link that points outside", () => {
    const root = project()
    const elsewhere = mkdtempSync(join(tmpdir(), "catena-out-"))
    writeFileSync(join(elsewhere, "secret.txt"), "x")
    symlinkSync(elsewhere, join(root, "link"))
    expect(() => readText(root, "link/secret.txt")).toThrow(/outside/)
    expect(() => create(root, "link/new.txt", "file")).toThrow(/outside/)
  })
})

describe("the tree", () => {
  it("lists folders first, natural order, without .git", () => {
    const root = project()
    expect(listDir(root).map((e) => e.name)).toEqual(["scripts", "catena.yml"])
    expect(listDir(root, "scripts").map((e) => e.path)).toEqual(["scripts/a2.R", "scripts/a10.R", "scripts/b.py"])
  })
})

describe("editing", () => {
  it("reads and writes text", () => {
    const root = project()
    writeText(root, "scripts/b.py", "print(3)\n")
    expect(readText(root, "scripts/b.py")).toBe("print(3)\n")
  })
  it("makes the folders a new file needs", () => {
    const root = project()
    writeText(root, ".catena/layout.json", "{}")
    expect(readText(root, ".catena/layout.json")).toBe("{}")
  })
  it("won't open binary files", () => {
    const root = project()
    writeFileSync(join(root, "data.bin"), Buffer.from([1, 0, 2]))
    expect(() => readText(root, "data.bin")).toThrow(/isn't a text file/)
  })
  it("creates files and folders, never over one that exists", () => {
    const root = project()
    create(root, "notebooks/explore.py", "file")
    expect(readFileSync(join(root, "notebooks", "explore.py"), "utf8")).toBe("")
    create(root, "data", "dir")
    expect(() => create(root, "data", "dir")).toThrow(/already exists/)
    expect(() => create(root, "bad:name", "file")).toThrow(/name/)
  })
  it("renames, but not into itself or over another file", () => {
    const root = project()
    renameEntry(root, "scripts/b.py", "scripts/clean.py")
    expect(readText(root, "scripts/clean.py")).toBe("print(2)\n")
    expect(() => renameEntry(root, "scripts/clean.py", "catena.yml")).toThrow(/already exists/)
    expect(() => renameEntry(root, "scripts", "scripts/inner")).toThrow(/inside itself/)
  })
  it("won't delete the project's own folder", () => {
    const root = project()
    expect(() => toTrash(root, "")).toThrow(/own folder/)
    expect(toTrash(root, "catena.yml")).toMatch(/catena\.yml$/)
  })
})
