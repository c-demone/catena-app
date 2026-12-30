// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { beforeEach, describe, expect, it } from "vitest"
import {
  GITIGNORE, ProjectStore, addStarter, createProject, describe as describeProject, explainPush, findManifest,
  gitState, initRepo, makeGit, pushRepo, validName, validRemote, type Git,
} from "./projects"

// git with no global or system config, so the tests see a fresh computer
let home: string
let git: Git
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "catena-home-"))
  git = makeGit({ HOME: home, XDG_CONFIG_HOME: join(home, ".config"), GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(home, ".gitconfig") })
})
const tmp = () => mkdtempSync(join(tmpdir(), "catena-proj-"))
const me = { name: "Test User", email: "test@example.org" }

describe("creating a project", () => {
  it("makes the folder with a starter manifest and script", async () => {
    const path = createProject(tmp(), "weather model")
    expect(findManifest(path)).toBe(join(path, "catena.yml"))
    const yml = readFileSync(join(path, "catena.yml"), "utf8")
    expect(yml).toContain("# weather model: a catena pipeline")
    // runs on the local executor until a cluster is picked; scripts are relative to the manifest
    expect(yml).toMatch(/^cluster_profile: local\b/m)
    expect(yml).toContain("job_script: scripts/hello.py")
    expect(existsSync(join(path, "scripts", "hello.py"))).toBe(true)
    const p = await describeProject(path, git)
    expect(p).toMatchObject({ name: "weather model", manifest: join(path, "catena.yml"), git: { available: true, repo: false } })
  })

  it("refuses a folder that isn't empty, and bad names", () => {
    const parent = tmp()
    mkdirSync(join(parent, "taken"))
    writeFileSync(join(parent, "taken", "x.txt"), "x")
    expect(() => createProject(parent, "taken")).toThrow(/\[project\].*isn't empty/)
    expect(() => createProject(parent, "a/b")).toThrow(/\[project\]/)
    expect(validName(".hidden")).toBe(false)
    expect(validName("ok name")).toBe(true)
  })

  it("adds starter files to an existing folder without overwriting", () => {
    const path = tmp()
    writeFileSync(join(path, "catena.yaml"), "jobs: []\n")
    addStarter(path)
    expect(readFileSync(join(path, "catena.yaml"), "utf8")).toBe("jobs: []\n")
    expect(existsSync(join(path, "catena.yml"))).toBe(false)
    expect(existsSync(join(path, "scripts", "hello.py"))).toBe(true)
  })

  it("reports a folder that's gone", async () => {
    expect((await describeProject(join(tmp(), "nope"), git)).missing).toBe(true)
  })
})

describe("git", () => {
  it("asks for an identity when git has none", async () => {
    const path = createProject(tmp(), "p")
    await expect(initRepo(path, git)).rejects.toThrow(/\[git_identity\]/)
    expect(existsSync(join(path, ".git"))).toBe(false)
  })

  it("makes a repository with a .gitignore and a first commit on main", async () => {
    const path = createProject(tmp(), "p")
    await initRepo(path, git, me)
    expect(readFileSync(join(path, ".gitignore"), "utf8")).toBe(GITIGNORE)
    const s = await gitState(path, git)
    expect(s).toMatchObject({ repo: true, branch: "main", changes: 0 })
    const log = await git(path, ["log", "--format=%an <%ae> %s"])
    expect(log.out).toBe("Test User <test@example.org> Start p with catena")
    await expect(initRepo(path, git, me)).rejects.toThrow(/\[git_repo\]/)
  })

  it("keeps an existing .gitignore", async () => {
    const path = createProject(tmp(), "p")
    writeFileSync(join(path, ".gitignore"), "data/\n")
    await initRepo(path, git, me)
    expect(readFileSync(join(path, ".gitignore"), "utf8")).toBe("data/\n")
  })

  it("pushes to a remote and tracks it", async () => {
    const path = createProject(tmp(), "p")
    await initRepo(path, git, me)
    const bare = tmp()
    execFileSync("git", ["init", "--bare", "-q", bare])
    const url = `file://${bare}`
    await pushRepo(path, url, git)
    expect(await gitState(path, git)).toMatchObject({ remote: url, ahead: 0 })
    writeFileSync(join(path, "notes.md"), "x")
    expect((await gitState(path, git)).changes).toBe(1)
  })

  it("refuses addresses that aren't git remotes", async () => {
    expect(validRemote("https://github.com/c-demone/x")).toBe(true)
    expect(validRemote("git@github.com:c-demone/x.git")).toBe(true)
    expect(validRemote("github.com/c-demone/x")).toBe(false)
    const path = createProject(tmp(), "p")
    await expect(pushRepo(path, "nonsense", git)).rejects.toThrow(/\[git_remote\]/)
  })

  it("explains what a failed push needs", () => {
    expect(explainPush("fatal: could not read Username for 'https://github.com': terminal prompts disabled")).toMatch(/^\[git_auth\]/)
    expect(explainPush("remote: Repository not found.")).toMatch(/^\[git_remote\]/)
    expect(explainPush("! [rejected] main -> main (fetch first)")).toMatch(/^\[git_remote\].*already has commits/)
  })

  it("says when git isn't installed", async () => {
    const noGit: Git = async () => ({ ok: false, out: "", err: "spawn git ENOENT", missing: true })
    expect(await gitState(tmp(), noGit)).toEqual({ available: false, repo: false })
  })
})

describe("the recent list", () => {
  it("keeps the newest first, once each, and forgets", () => {
    const s = new ProjectStore(tmp())
    s.touch("/a", 1); s.touch("/b", 2); s.touch("/a", 3)
    expect(s.list().map((r) => r.path)).toEqual(["/a", "/b"])
    expect(s.known("/b")).toBe(true)
    s.forget("/b")
    expect(s.known("/b")).toBe(false)
  })
})
