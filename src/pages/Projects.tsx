// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// Projects: folders on this computer with a catena.yml. Start one in seconds; git is
// optional until you want history or to share it, and then the app sets it up.
import { lazy, Suspense, useEffect, useState } from "react"
import { errorCode, type Project } from "../../shared/bridge"
import { CatenaError } from "../../vendor/catena-client"
import { bridge } from "../bridge"
import { Boundary } from "../components/Boundary"
import { Busy, Spinner } from "../components/progress"
import { when } from "../components/ui"
import { partitionField, rememberedPartition, supportsPartition } from "../partitions"
import { useApp } from "../store"
import { Jobs, RunMark, type Listed } from "./Runs"

// the editor (Monaco) loads when a project opens, not when the app starts
const Workspace = lazy(() => import("./Workspace").then((m) => ({ default: m.Workspace })))

type Problem = { code: string | null; message: string } | null

const problem = (e: unknown): Problem => e instanceof CatenaError ? { code: null, message: e.message } : errorCode(e)

const fileName = (p: string) => p.split(/[\\/]/).pop() ?? p

/**
 * The runs of each project's manifest, newest first. Runs record the manifest's absolute
 * path, so this works with the catena on this computer; a team server's runs come from
 * its own folders.
 */
function useProjectRuns(): Map<string, Listed[]> {
  const { client, opened } = useApp()
  const [runs, setRuns] = useState<Listed[]>([])
  const local = opened?.connection.kind === "local"
  useEffect(() => {
    if (!client || !local) { setRuns([]); return }
    let alive = true
    const load = () => client.runs(200).then((r: Listed[]) => alive && setRuns(r)).catch(() => {})
    void load()
    const t = setInterval(load, 5000)
    return () => { alive = false; clearInterval(t) }
  }, [client, local])
  const by = new Map<string, Listed[]>()
  for (const r of [...runs].sort((a, b) => b.submitted - a.submitted)) {
    if (!r.manifest) continue
    by.set(r.manifest, [...(by.get(r.manifest) ?? []), r])
  }
  return by
}

function LastRun({ r }: { r: Listed | undefined }) {
  if (!r) return <div className="muted" style={{ fontSize: 13, marginTop: 10 }}>No runs yet</div>
  return (
    <div className="row" style={{ marginTop: 10, fontSize: 13 }}>
      <RunMark r={r} />
      <span className="muted" style={{ whiteSpace: "nowrap" }}>{when(r.submitted)}</span>
      <span style={{ flex: 1, minWidth: 0 }}><Jobs r={r} /></span>
    </div>
  )
}

function gitLine(p: Project): string {
  const g = p.git
  if (!g.available) return "git isn't installed"
  if (!g.repo) return "not a git repository"
  const parts = [g.branch ?? "no branch", g.changes ? `${g.changes} changed` : "no changes"]
  if (g.remote) parts.push(g.ahead ? `${g.ahead} to push` : "pushed")
  else parts.push("not pushed anywhere")
  return parts.join(" · ")
}

export function Projects() {
  const { go, info } = useApp()
  const [list, setList] = useState<Project[] | null>(null)
  const [naming, setNaming] = useState<string | null>(null)
  const [err, setErr] = useState<Problem>(null)
  const desktop = info?.platform !== "browser"
  const runs = useProjectRuns()

  useEffect(() => { void bridge.projects().then(setList, (e) => setErr(problem(e))) }, [])

  const open = (p: Project | null) => { if (p) go({ name: "project", path: p.path }) }
  const attempt = async (fn: () => Promise<Project | null>) => {
    setErr(null)
    try { open(await fn()) } catch (e) { setErr(problem(e)) }
  }

  return (
    <>
      <div className="pagehead">
        <h1>Projects</h1>
        <span className="muted" style={{ fontSize: 13 }}>on this computer</span>
        <span className="spacer" />
        {desktop && naming === null && <>
          <button className="btn" onClick={() => void attempt(() => bridge.openProjectFolder())}>Open folder</button>
          <button className="btn primary" onClick={() => setNaming("")}>New project</button>
        </>}
      </div>
      <div className="scroll">
        <div className="wide">
          {!desktop && <div className="banner">Projects are folders on your computer: open them in the desktop app.</div>}
          {err && <div className="banner bad" role="alert">{err.message}</div>}
          {naming !== null && (
            <form className="card" onSubmit={(e) => { e.preventDefault(); void attempt(() => bridge.newProject(naming)); setNaming(null) }}>
              <h2>New project</h2>
              <p className="muted" style={{ fontSize: 13 }}>
                A folder with a starter <span className="mono">catena.yml</span> and one script. No git needed to start; you can make it a repository later.
              </p>
              <label className="field">
                Name
                <input autoFocus value={naming} onChange={(e) => setNaming(e.target.value)} placeholder="weather-model" />
              </label>
              <div className="row" style={{ marginTop: 12 }}>
                <button className="btn primary" type="submit" disabled={!naming.trim()}>Choose where to put it…</button>
                <button className="btn" type="button" onClick={() => setNaming(null)}>Cancel</button>
              </div>
            </form>
          )}
          {list && list.length === 0 && naming === null && desktop && (
            <div className="empty">
              <h2>No projects yet</h2>
              <p>A project is a folder with a <span className="mono">catena.yml</span>: start a new one, or open a folder you already have.</p>
            </div>
          )}
          <div className="cards">
          {list?.map((p) => (
            // the whole card opens the project; the Run button sits above that
            <div key={p.path} className={`card listitem ${p.missing ? "missing" : ""}`}>
              <button className="card-open" onClick={() => open(p)} disabled={p.missing} aria-label={`Open ${p.name}`} />
              <div className="row">
                <h2>{p.name}</h2>
                {p.missing && <span className="chip">moved or deleted</span>}
                {!p.missing && !p.manifest && <span className="chip">no catena.yml</span>}
                <span style={{ flex: 1 }} />
                {!p.missing && p.manifest && <RunNow project={p} />}
              </div>
              <div className="muted mono" style={{ fontSize: 12, marginTop: 6, overflowWrap: "anywhere" }}>{p.path}</div>
              {!p.missing && <div style={{ fontSize: 13, marginTop: 6 }}>{gitLine(p)}</div>}
              {!p.missing && p.manifest && <LastRun r={runs.get(p.manifest)?.[0]} />}
            </div>
          ))}
          </div>
        </div>
      </div>
    </>
  )
}

export function ProjectView({ path }: { path: string }) {
  const { go } = useApp()
  const [p, setP] = useState<Project | null>(null)
  const [err, setErr] = useState<Problem>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const runs = useProjectRuns()

  const load = async (fresh?: Project) => {
    const proj = fresh ?? await bridge.project(path)
    setP(proj)
  }
  useEffect(() => { setErr(null); load().catch((e) => setErr(problem(e))) }, [path])

  const act = async (what: string, fn: () => Promise<Project | void>) => {
    setBusy(what); setErr(null)
    try { const r = await fn(); if (r) await load(r) } catch (e) { setErr(problem(e)) }
    setBusy(null)
  }

  return (
    <>
      <div className="pagehead">
        <button className="crumb" onClick={() => go({ name: "projects" })}>Projects /</button>
        <h1>{p?.name ?? fileName(path)}</h1>
        <span className="spacer" />
        {p && !p.missing && <button className="btn" onClick={() => void act("reveal", () => bridge.showInFolder(path))}>Show in folder</button>}
      </div>
      <div className="scroll">
        <div className="wide">
          {err && err.code !== "git_identity" && <div className="banner bad" role="alert">{err.message}</div>}
          {p?.missing && (
            <div className="banner">
              This folder was moved or deleted.
              <button className="btn" onClick={() => void act("forget", async () => { await bridge.forgetProject(path); go({ name: "projects" }) })}>Remove from the list</button>
            </div>
          )}
          {p && !p.missing && <div className="split">
            <div className="card ws-card">
              {p.manifest
                ? <Boundary what="editor"><Suspense fallback={<div className="empty"><Spinner label="Loading the editor" /> Loading the editor…</div>}><Workspace p={p} /></Suspense></Boundary>
                : <>
                    <h2>Pipeline</h2>
                    <p className="muted" style={{ fontSize: 13 }}>This folder has no <span className="mono">catena.yml</span> yet.</p>
                    <button className="btn primary" disabled={!!busy} onClick={() => void act("starter", () => bridge.addManifest(path))}>Add a starter catena.yml</button>
                  </>}
            </div>
            <div className="stack">
              <RunsCard runs={p.manifest ? runs.get(p.manifest) ?? [] : []} />
              <AboutCard p={p} />
              <GitCard p={p} busy={busy} identityAsked={err?.code === "git_identity"} act={act} />
            </div>
          </div>}
        </div>
      </div>
    </>
  )
}

/**
 * Run a project's manifest from its card, as it is on disk, on the cluster last picked in
 * its editor (else the manifest's own), then open the run monitor. On this computer only:
 * a team server can't read the project's folder. The partition picked in the editor for
 * that cluster (C-146) goes with it, so the card runs where the editor would.
 */
function RunNow({ project }: { project: Project }) {
  const { client, opened, clusters, go } = useApp()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  if (opened?.connection.kind !== "local" || !project.manifest) return null
  const picked = localStorage.getItem(`catena.runOn.${project.path}`) ?? ""
  const cluster = clusters.some((c) => c.name === picked) ? picked : ""
  // shown on the button only when the cluster is known without reading the manifest
  const shownPartition = cluster && clusters.find((c) => c.name === cluster)?.backend === "slurm"
    && supportsPartition(opened?.version) ? rememberedPartition(project.path, cluster) : ""
  const start = async () => {
    if (!client) return
    setBusy(true); setErr(null)
    try {
      // With no cluster picked, the run goes to the manifest's own; read it to find that
      // cluster's partition pick. The manifest module is loaded only now, as the editor
      // is, so the projects page stays light.
      let target = cluster
      if (!target) {
        const [text, { manifestCluster }] = await Promise.all([bridge.readManifest(project.path), import("../pipeline/manifest")])
        target = manifestCluster(text ?? "") ?? ""
      }
      const slurm = clusters.find((c) => c.name === target)?.backend === "slurm"
      const run = await client.submit({
        path: project.manifest!, downstream: false, ...(cluster ? { cluster } : {}),
        ...partitionField(rememberedPartition(project.path, target), { slurm, version: opened?.version }),
      })
      go({ name: "run", id: run.run_id })
    } catch (e) {
      setErr(e instanceof CatenaError ? e.message : String((e as Error).message ?? e))
      setBusy(false)
    }
  }
  const where = cluster ? `${cluster}${shownPartition ? ` · ${shownPartition}` : ""}` : ""
  return (
    <span className="card-action">
      <button className="btn" disabled={busy || !client} onClick={() => void start()}
        title={`Run ${fileName(project.manifest)} as saved${where ? ` on ${where}` : " on the cluster it names"}`}>
        <Busy busy={busy} idle={where ? `Run on ${where}` : "Run"} working="Starting" />
      </button>
      {err && <span className="run-note bad" role="alert">{err}</span>}
    </span>
  )
}

function RunsCard({ runs }: { runs: Listed[] }) {
  const { go, opened } = useApp()
  return (
    <div className="card">
      <h2>Runs</h2>
      {opened?.connection.kind !== "local"
        ? <p className="muted" style={{ fontSize: 13 }}>Runs of this folder show when you're connected to this computer.</p>
        : runs.length === 0
          ? <p className="muted" style={{ fontSize: 13 }}>No runs yet. Press <b>Run</b> above the editor, or from a terminal in this folder: <span className="mono">catena run catena.yml</span></p>
          : <div className="runrows">
              {runs.slice(0, 6).map((r) => (
                <button key={r.run_id} className="runrow" onClick={() => go({ name: "run", id: r.run_id })}>
                  <RunMark r={r} />
                  <span className="muted" style={{ whiteSpace: "nowrap" }}>{when(r.submitted)}</span>
                  <span style={{ flex: 1, minWidth: 0 }}><Jobs r={r} /></span>
                </button>
              ))}
            </div>}
    </div>
  )
}

function AboutCard({ p }: { p: Project }) {
  return (
    <div className="card">
      <h2>Folder</h2>
      <div className="muted mono" style={{ fontSize: 12, marginTop: 8, overflowWrap: "anywhere" }}>{p.path}</div>
    </div>
  )
}

function GitCard({ p, busy, identityAsked, act }: {
  p: Project; busy: string | null; identityAsked: boolean
  act: (what: string, fn: () => Promise<Project | void>) => Promise<void>
}) {
  const [who, setWho] = useState({ name: "", email: "" })
  const [remote, setRemote] = useState("")
  const g = p.git

  return (
    <div className="card">
      <div className="row">
        <h2>Git</h2>
        <span className="muted" style={{ fontSize: 13 }}>{gitLine(p)}</span>
      </div>

      {!g.available && (
        <p className="muted" style={{ fontSize: 13 }}>
          Git isn't installed. Projects work without it; install it from git-scm.com to keep history and share the project.
        </p>
      )}

      {g.available && !g.repo && <>
        <p className="muted" style={{ fontSize: 13 }}>
          That's fine for trying things out. Make it a repository when you want history, or to share it on GitHub.
        </p>
        {identityAsked && <>
          <p style={{ fontSize: 13 }}>Git needs a name and email for commits. They're kept in this project only.</p>
          <div className="row">
            <label className="field" style={{ flex: 1 }}>Name<input value={who.name} onChange={(e) => setWho({ ...who, name: e.target.value })} /></label>
            <label className="field" style={{ flex: 1 }}>Email<input type="email" value={who.email} onChange={(e) => setWho({ ...who, email: e.target.value })} /></label>
          </div>
        </>}
        <button className="btn primary" style={{ marginTop: 12 }}
          disabled={!!busy || (identityAsked && !(who.name.trim() && who.email.trim()))}
          onClick={() => void act("init", () => bridge.initRepo(p.path, identityAsked ? who : undefined))}>
          <Busy busy={busy === "init"} idle="Make it a git repository" working="Setting up" />
        </button>
      </>}

      {g.repo && <>
        {g.root && g.root !== p.path && (
          <p className="muted" style={{ fontSize: 13 }}>Part of the repository at <span className="mono">{g.root}</span>.</p>
        )}
        {g.remote
          ? <div className="row" style={{ marginTop: 12 }}>
              <span className="mono" style={{ fontSize: 12, overflowWrap: "anywhere" }}>{g.remote}</span>
              <span className="spacer" style={{ flex: 1 }} />
              <button className="btn" disabled={!!busy} onClick={() => void act("push", () => bridge.pushProject(p.path, g.remote!))}>
                <Busy busy={busy === "push"} idle="Push" working="Pushing" />
              </button>
            </div>
          : <form onSubmit={(e) => { e.preventDefault(); void act("push", () => bridge.pushProject(p.path, remote)) }}>
              <p className="muted" style={{ fontSize: 13 }}>
                To share it: create an empty repository on GitHub (no README), then paste its address.
              </p>
              <label className="field">
                Repository address
                <input value={remote} onChange={(e) => setRemote(e.target.value)} placeholder="https://github.com/you/project" spellCheck={false} />
              </label>
              <button className="btn primary" type="submit" style={{ marginTop: 12 }} disabled={!!busy || !remote.trim()}>
                <Busy busy={busy === "push"} idle="Push to GitHub" working="Pushing" />
              </button>
            </form>}
      </>}
    </div>
  )
}
