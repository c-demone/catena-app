// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// A project's files and editor: a tree on the left (new file or folder, rename, move to the
// bin) and Monaco on the right, with tabs, save on Ctrl/Cmd+S, and catena.yml checked by
// catena as you type. A manifest opens as the pipeline canvas beside its YAML.
// Files are read and written by the main process, inside the project.
import { useCallback, useEffect, useRef, useState } from "react"
import { errorCode, type FileEntry, type Project } from "../../shared/bridge"
import { bridge } from "../bridge"
import { Spinner } from "../components/progress"
import { FileIcon } from "../editor/fileIcons"
import { tidy } from "../editor/messages"
import { modelFor, monaco, openModel } from "../editor/monaco"
import { useApp } from "../store"
import { PipelineView } from "./Pipeline"
import { RunControl } from "./RunControl"

interface Tab { path: string; saved: number }

type View = "canvas" | "both" | "yaml"
const VIEWS: { id: View; label: string }[] = [{ id: "canvas", label: "Canvas" }, { id: "both", label: "Both" }, { id: "yaml", label: "YAML" }]

/** A YAML file with a top-level `jobs:` is a pipeline. */
const looksLikePipeline = (rel: string, text: string) => /\.ya?ml$/i.test(rel) && /^jobs:/m.test(text)

// tabs per project, kept while the app runs (models keep their text and undo too)
const openTabs = new Map<string, { tabs: Tab[]; active: string | null }>()

const parentOf = (rel: string) => rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : ""
const nameOf = (rel: string) => rel.split("/").pop() ?? rel
const join = (dir: string, name: string) => dir ? `${dir}/${name}` : name

export function Workspace({ p }: { p: Project }) {
  const project = p.path
  const manifestRel = p.manifest ? nameOf(p.manifest) : null
  const remembered = openTabs.get(project)
  const [tabs, setTabs] = useState<Tab[]>(remembered?.tabs ?? [])
  const [active, setActive] = useState<string | null>(remembered?.active ?? null)
  const [dirty, setDirty] = useState<Set<string>>(new Set())
  const [err, setErr] = useState<string | null>(null)
  const [tree, setTree] = useState<Record<string, FileEntry[]>>({})
  const [open, setOpen] = useState<Set<string>>(new Set([""]))
  const [selected, setSelected] = useState<string>("")
  const [editing, setEditing] = useState<{ kind: "file" | "dir" | "rename"; dir: string; path?: string; value: string } | null>(null)

  const [view, setViewState] = useState<View>(() => (localStorage.getItem("catena.pipelineView") as View) || "both")
  const setView = (v: View) => { setViewState(v); localStorage.setItem("catena.pipelineView", v) }
  // the job selected on the pipeline canvas, for "Run from <job>"
  const [pipeJob, setPipeJob] = useState<string | null>(null)

  useEffect(() => { openTabs.set(project, { tabs, active }) }, [project, tabs, active])

  const fail = (e: unknown) => setErr(errorCode(e).message)

  const load = useCallback(async (dir: string) => {
    try {
      const entries = await bridge.listDir(project, dir)
      setTree((t) => ({ ...t, [dir]: entries }))
    } catch (e) { fail(e) }
  }, [project])

  const reload = useCallback(async () => {
    await Promise.all([...open].map((d) => load(d)))
  }, [open, load])

  useEffect(() => { void load("") }, [load])

  const isDirty = (t: Tab) => {
    const m = modelFor(project, t.path)
    return !!m && m.getAlternativeVersionId() !== t.saved
  }
  const refreshDirty = (ts: Tab[] = tabs) => setDirty(new Set(ts.filter(isDirty).map((t) => t.path)))

  const openFile = async (rel: string) => {
    setErr(null)
    try {
      let m = modelFor(project, rel)
      if (!m) m = openModel(project, rel, await bridge.readFile(project, rel))
      const saved = m.getAlternativeVersionId()
      setTabs((ts) => ts.some((t) => t.path === rel) ? ts : [...ts, { path: rel, saved }])
      setActive(rel)
    } catch (e) { fail(e) }
  }

  // the manifest is open from the start
  useEffect(() => {
    if (!remembered && manifestRel) void openFile(manifestRel)
  }, [project])

  const save = async (rel: string) => {
    const m = modelFor(project, rel)
    if (!m) return
    try {
      await bridge.writeFile(project, rel, m.getValue())
      const v = m.getAlternativeVersionId()
      setTabs((ts) => { const next = ts.map((t) => t.path === rel ? { ...t, saved: v } : t); refreshDirty(next); return next })
    } catch (e) { fail(e) }
  }

  const close = (rel: string) => {
    const t = tabs.find((x) => x.path === rel)
    if (t && isDirty(t) && !window.confirm(`${nameOf(rel)} has changes that aren't saved. Close it and lose them?`)) return
    modelFor(project, rel)?.dispose()
    const next = tabs.filter((x) => x.path !== rel)
    setTabs(next)
    refreshDirty(next)
    if (active === rel) setActive(next.at(-1)?.path ?? null)
  }

  const submitEdit = async () => {
    if (!editing) return
    const name = editing.value.trim()
    if (!name) { setEditing(null); return }
    setErr(null)
    try {
      if (editing.kind === "rename" && editing.path) {
        const from = editing.path
        const to = join(parentOf(from), name)
        if (to !== from) {
          await bridge.renameEntry(project, from, to)
          // tabs of the renamed file (or of files inside a renamed folder) follow it
          const moved = (x: string) => x === from ? to : x.startsWith(from + "/") ? to + x.slice(from.length) : null
          for (const t of tabs) {
            const n = moved(t.path)
            if (n) { const old = modelFor(project, t.path); const text = old?.getValue() ?? ""; old?.dispose(); openModel(project, n, text) }
          }
          setTabs((ts) => ts.map((t) => ({ ...t, path: moved(t.path) ?? t.path })))
          setActive((a) => a ? moved(a) ?? a : a)
        }
      } else {
        const rel = join(editing.dir, name)
        await bridge.createEntry(project, rel, editing.kind === "dir" ? "dir" : "file")
        setOpen((o) => new Set([...o, editing.dir]))
        if (editing.kind === "file") await openFile(rel)
      }
      setEditing(null)
      await load(editing.dir)
      if (editing.kind === "rename") await reload()
    } catch (e) { fail(e) }
  }

  const trash = async (e: FileEntry) => {
    if (!window.confirm(`Move ${e.path} to the bin?`)) return
    try {
      await bridge.trashEntry(project, e.path)
      for (const t of tabs) if (t.path === e.path || t.path.startsWith(e.path + "/")) { modelFor(project, t.path)?.dispose() }
      const next = tabs.filter((t) => !(t.path === e.path || t.path.startsWith(e.path + "/")))
      setTabs(next)
      if (active && !next.some((t) => t.path === active)) setActive(next.at(-1)?.path ?? null)
      await load(parentOf(e.path))
    } catch (x) { fail(x) }
  }

  // where "New file" goes: the selected folder, or the selected file's folder
  const targetDir = () => {
    const entry = Object.values(tree).flat().find((e) => e.path === selected)
    return entry ? (entry.kind === "dir" ? entry.path : parentOf(entry.path)) : ""
  }

  const toggle = (dir: string) => {
    setOpen((o) => { const n = new Set(o); if (n.has(dir)) n.delete(dir); else { n.add(dir); void load(dir) } return n })
  }

  const row = (e: FileEntry, depth: number) => {
    const isOpen = open.has(e.path)
    const renaming = editing?.kind === "rename" && editing.path === e.path
    return (
      <div key={e.path}>
        <div className={`tree-row ${selected === e.path ? "selected" : ""}`} style={{ paddingLeft: 8 + depth * 14 }}>
          {renaming
            ? <NameInput value={editing!.value} onChange={(v) => setEditing({ ...editing!, value: v })} onDone={submitEdit} onCancel={() => setEditing(null)} />
            : <button className="tree-name" title={e.path}
                onClick={() => { setSelected(e.path); if (e.kind === "dir") toggle(e.path); else void openFile(e.path) }}>
                <span className="tree-chev" aria-hidden="true">{e.kind === "dir" ? (isOpen ? "▾" : "▸") : ""}</span>
                <FileIcon name={e.name} kind={e.kind} open={isOpen} />
                <span className="tree-label">{e.name}</span>
                {dirty.has(e.path) && <span className="tab-dot" aria-label="unsaved" />}
              </button>}
          {!renaming && <span className="tree-actions">
            <button title={`Rename ${e.name}`} aria-label={`Rename ${e.name}`} onClick={() => setEditing({ kind: "rename", dir: parentOf(e.path), path: e.path, value: e.name })}>✎</button>
            <button title={`Move ${e.name} to the bin`} aria-label={`Move ${e.name} to the bin`} onClick={() => void trash(e)}>🗑</button>
          </span>}
        </div>
        {e.kind === "dir" && isOpen && children(e.path, depth + 1)}
      </div>
    )
  }

  const children = (dir: string, depth: number) => (
    <>
      {editing && editing.kind !== "rename" && editing.dir === dir && (
        <div className="tree-row" style={{ paddingLeft: 8 + depth * 14 }}>
          <span className="tree-chev" />
          <NameInput value={editing.value} placeholder={editing.kind === "dir" ? "folder name" : "file name"}
            onChange={(v) => setEditing({ ...editing, value: v })} onDone={submitEdit} onCancel={() => setEditing(null)} />
        </div>
      )}
      {(tree[dir] ?? []).map((e) => row(e, depth))}
    </>
  )

  const activeModel = active ? modelFor(project, active) : null
  const isPipeline = !!active && !!activeModel && (active === manifestRel || looksLikePipeline(active, activeModel.getValue()))

  return (
    <div className="workspace" onKeyDown={(e) => {
      // save works from the canvas too, not only from the YAML editor
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s" && active) { e.preventDefault(); void save(active) }
    }}>
      <div className="ws-tree">
        <div className="ws-toolbar">
          <span className="muted" style={{ fontSize: 11, letterSpacing: ".06em", textTransform: "uppercase" }}>Files</span>
          <span style={{ flex: 1 }} />
          <button title="New file" aria-label="New file" onClick={() => setEditing({ kind: "file", dir: targetDir(), value: "" })}>＋</button>
          <button title="New folder" aria-label="New folder" onClick={() => setEditing({ kind: "dir", dir: targetDir(), value: "" })}>▣</button>
          <button title="Refresh" aria-label="Refresh" onClick={() => void reload()}>↻</button>
        </div>
        <div className="ws-tree-list" onClick={(ev) => { if (ev.target === ev.currentTarget) setSelected("") }}>
          {children("", 0)}
        </div>
      </div>
      <div className="ws-editor">
        <div className="ws-tabs" role="tablist">
          {tabs.map((t) => (
            <div key={t.path} className={`ws-tab ${t.path === active ? "active" : ""}`} role="tab" aria-selected={t.path === active}>
              <button className="ws-tab-name" title={t.path} onClick={() => setActive(t.path)}><FileIcon name={nameOf(t.path)} kind="file" />{nameOf(t.path)}</button>
              {dirty.has(t.path)
                ? <button className="ws-tab-close" title="Unsaved: close" aria-label={`Close ${nameOf(t.path)} (unsaved)`} onClick={() => close(t.path)}><span className="tab-dot" /></button>
                : <button className="ws-tab-close" aria-label={`Close ${nameOf(t.path)}`} onClick={() => close(t.path)}>×</button>}
            </div>
          ))}
          <span style={{ flex: 1 }} />
          {isPipeline && active && (
            <RunControl project={project} rel={active} text={() => modelFor(project, active)?.getValue() ?? ""}
              selectedJob={view !== "yaml" ? pipeJob : null}
              save={async () => { if (dirty.has(active)) await save(active) }} />
          )}
          {isPipeline && (
            <div className="seg-toggle" role="group" aria-label="Show the pipeline as">
              {VIEWS.map((v) => <button key={v.id} aria-pressed={view === v.id} onClick={() => setView(v.id)}>{v.label}</button>)}
            </div>
          )}
        </div>
        {err && <div className="banner bad" role="alert" style={{ margin: 8 }}>{err}</div>}
        {active && activeModel && isPipeline && view !== "yaml"
          ? <div className={`ws-split ${view}`}>
              <PipelineView key={`${project}:${active}`} project={project} rel={active} model={activeModel} onEdited={() => refreshDirty()} onSelect={setPipeJob} />
              {view === "both" && <Editor key={project} project={project} rel={active} onChange={() => refreshDirty()} onSave={() => void save(active)} />}
            </div>
          : active
            ? <Editor key={project} project={project} rel={active} onChange={() => refreshDirty()} onSave={() => void save(active)} />
            : <div className="empty" style={{ padding: 40 }}><p>Open a file from the tree, or make a new one with ＋.</p></div>}
        {active && (
          <StatusBar project={project} rel={active} isManifest={active === manifestRel} dirty={dirty.has(active)} onSave={() => void save(active)} />
        )}
      </div>
    </div>
  )
}

function NameInput({ value, placeholder, onChange, onDone, onCancel }: {
  value: string; placeholder?: string; onChange: (v: string) => void; onDone: () => void; onCancel: () => void
}) {
  return (
    <input className="tree-input" autoFocus value={value} placeholder={placeholder} spellCheck={false}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => { if (e.key === "Enter") onDone(); if (e.key === "Escape") onCancel() }}
      onBlur={() => value.trim() ? onDone() : onCancel()} />
  )
}

function Editor({ project, rel, onChange, onSave }: { project: string; rel: string; onChange: () => void; onSave: () => void }) {
  const { theme } = useApp()
  const host = useRef<HTMLDivElement>(null)
  const ed = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  const saveRef = useRef(onSave)
  const changeRef = useRef(onChange)
  saveRef.current = onSave
  changeRef.current = onChange

  useEffect(() => {
    const e = monaco.editor.create(host.current!, {
      automaticLayout: true, minimap: { enabled: false }, fontFamily: "JetBrains Mono, ui-monospace, monospace", fontSize: 13,
      scrollBeyondLastLine: false, tabSize: 2, renderLineHighlight: "line", padding: { top: 10 },
    })
    e.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => saveRef.current())
    const sub = e.onDidChangeModelContent(() => changeRef.current())
    ed.current = e
    return () => { sub.dispose(); e.dispose() }
  }, [])

  useEffect(() => { monaco.editor.setTheme(theme === "dark" ? "catena-dark" : "catena-light") }, [theme])

  useEffect(() => {
    const m = modelFor(project, rel)
    if (m && ed.current) { ed.current.setModel(m); ed.current.focus() }
  }, [project, rel])

  return <div ref={host} className="ws-monaco" />
}

/** Under the editor: the file, whether it's saved, and for catena.yml, catena's verdict as you type. */
function StatusBar({ project, rel, isManifest, dirty, onSave }: { project: string; rel: string; isManifest: boolean; dirty: boolean; onSave: () => void }) {
  const { client, opened } = useApp()
  const [check, setCheck] = useState<{ state: "checking" | "ok" | "bad"; text: string } | null>(null)
  const lang = modelFor(project, rel)?.getLanguageId() ?? "plaintext"

  useEffect(() => {
    setCheck(null)
    const m = modelFor(project, rel)
    if (!isManifest || !client || !m) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let seq = 0
    const run = () => {
      const mine = ++seq
      setCheck({ state: "checking", text: "Checking" })
      // scripts resolve next to the manifest on this computer; a team server only sees the text
      const local = opened?.connection.kind === "local"
      client.validate(local ? { yaml: m.getValue(), base_dir: project } : { yaml: m.getValue() })
        .then((r) => { if (mine === seq) setCheck(r.ok ? { state: "ok", text: `Valid: ${r.jobs} job${r.jobs === 1 ? "" : "s"}` } : { state: "bad", text: tidy(r.error ?? "Not valid", rel) }) })
        .catch((e) => { if (mine === seq) setCheck({ state: "bad", text: String((e as Error).message ?? e) }) })
    }
    run()
    const sub = m.onDidChangeContent(() => { clearTimeout(timer); timer = setTimeout(run, 700) })
    return () => { clearTimeout(timer); sub.dispose(); seq++ }
  }, [project, rel, isManifest, client, opened])

  return (
    <div className="ws-status">
      <span className="mono">{rel}</span>
      <span className="muted">{lang}</span>
      {dirty ? <button className="crumb" onClick={onSave}>unsaved · save (⌘/Ctrl S)</button> : <span className="muted">saved</span>}
      <span style={{ flex: 1 }} />
      {check && (
        <span className={`ws-check ${check.state}`} title={check.text}>
          {check.state === "checking" ? <Spinner size={12} label="Checking" /> : <span aria-hidden="true">{check.state === "ok" ? "✓" : "×"}</span>}
          <span className="ws-check-text">{check.text}</span>
        </span>
      )}
    </div>
  )
}
