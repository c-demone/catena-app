// The pipeline editor: a manifest as boxes and lines, edited on the canvas or in the YAML
// beside it. The YAML text (the Monaco model) is the truth: canvas edits rewrite it
// through ../pipeline/manifest, keeping comments and formatting, and typing in the YAML
// redraws the canvas. Positions of boxes the person moved live in .catena/layout.json.
import { Canvas, CanvasShell, layoutGraph, visibleGraph, type CanvasEdge, type CanvasNode, type LayoutChange, type XY } from "@c-demone/canvas"
import { useEffect, useMemo, useRef, useState } from "react"
import type { FileEntry } from "../../shared/bridge"
import { registry } from "../adapter"
import { FitView } from "../components/FitView"
import { bridge } from "../bridge"
import { monaco } from "../editor/monaco"
import {
  addJob, connect, DEPENDENCY_KINDS, disconnect, freeName, parse, removeJob, renameJob, setEdgeKind, setField, wouldCycle,
  type DependencyKind, type JobInfo, type Pipeline, type PipelineEdge,
} from "../pipeline/manifest"
import { loadPositions, prune, savePositions } from "../pipeline/layout"
import { useApp } from "../store"

const SCRIPT = /\.(py|r|jl|sh|bash|zsh|m|js|ts|pl|rb|go|sbatch|ipynb)$/i

export function PipelineView({ project, rel, model, onEdited }: {
  project: string
  rel: string
  model: monaco.editor.ITextModel
  onEdited: () => void
}) {
  const { theme } = useApp()
  const [pipeline, setPipeline] = useState<Pipeline>(() => { const r = parse(model.getValue()); return r.ok ? r.pipeline : { jobs: [], edges: [] } })
  const [yamlError, setYamlError] = useState<string | null>(null)
  const [saved, setSaved] = useState<Record<string, XY> | null>(null)
  const [auto, setAuto] = useState<Record<string, XY>>({})
  const [selected, setSelected] = useState<string[]>([])
  const [msg, setMsg] = useState<string | null>(null)
  const [scripts, setScripts] = useState<string[]>([])

  // the YAML redraws the canvas, a moment after typing stops
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const read = () => {
      const r = parse(model.getValue())
      if (r.ok) { setPipeline(r.pipeline); setYamlError(null) } else setYamlError(r.error)
    }
    read()
    const sub = model.onDidChangeContent(() => { clearTimeout(timer); timer = setTimeout(read, 250) })
    return () => { clearTimeout(timer); sub.dispose() }
  }, [model])

  useEffect(() => { void loadPositions(project, rel).then(setSaved) }, [project, rel])
  useEffect(() => { void listScripts(project).then(setScripts) }, [project])

  const names = pipeline.jobs.map((j) => j.name)
  const shape = JSON.stringify([names, pipeline.edges.map((e) => e.id)])

  const nodes: CanvasNode[] = useMemo(() => pipeline.jobs.map((j) => ({
    id: j.name, kind: "job", label: j.name,
    subtitle: j.script ?? (j.command ? `$ ${j.command}` : "no script yet"),
  })), [pipeline])

  const edges: CanvasEdge[] = useMemo(() => pipeline.edges
    .filter((e) => names.includes(e.source) && names.includes(e.target))
    .map((e) => ({
      id: e.id, source: e.source, target: e.target, kind: e.kind,
      label: e.kind === "data" ? e.output : e.kind !== "afterok" ? e.kind : undefined,
      title: e.kind === "data" ? `${e.target} reads ${e.output} from ${e.source}` : `${e.target} runs ${e.kind} ${e.source}`,
    })), [shape])

  // catena's own layout for every box; boxes the person moved keep their place
  useEffect(() => {
    let alive = true
    void layoutGraph(visibleGraph(nodes, edges, registry, {})).then((boxes) => {
      if (alive) setAuto(Object.fromEntries([...boxes].map(([id, b]) => [id, { x: b.x, y: b.y }])))
    })
    return () => { alive = false }
  }, [shape])

  // with no boxes moved, the canvas lays out and fits the graph itself (the same ELK layout
  // as `auto`, which is kept so the first drag can pin every box where it already is)
  const manual = !!saved && Object.keys(saved).length > 0
  const placed: CanvasNode[] = useMemo(() => manual ? nodes.map((n) => ({ ...n, position: saved![n.id] ?? auto[n.id] ?? { x: 0, y: 0 } })) : nodes, [nodes, manual, saved, auto])
  const ready = !manual || names.every((n) => saved?.[n] || auto[n])

  /** Writes new YAML into the model as one undoable edit. */
  const apply = (change: (text: string) => string) => {
    setMsg(null)
    try {
      const next = change(model.getValue())
      if (next === model.getValue()) return
      model.pushEditOperations([], [{ range: model.getFullModelRange(), text: next }], () => null)
      const r = parse(next)
      if (r.ok) { setPipeline(r.pipeline); setYamlError(null) }
      onEdited()
    } catch (e) { setMsg((e as Error).message) }
  }

  const moved = (changes: LayoutChange[]) => {
    const withPos = changes.filter((c) => c.position)
    if (!withPos.length) return
    const next = { ...auto, ...(saved ?? {}) }
    for (const c of withPos) next[c.id] = c.position!
    const kept = prune(next, names)
    setSaved(kept)
    void savePositions(project, rel, kept)
  }

  const tidy = () => { setSaved(null); void savePositions(project, rel, null) }

  const add = () => {
    const name = freeName(names)
    apply((t) => addJob(t, name, {}))
    // a new box goes to the right of the others when boxes were placed by hand
    if (saved) {
      const xs = Object.values({ ...auto, ...saved })
      const x = xs.length ? Math.max(...xs.map((p) => p.x)) + 260 : 0
      const next = { ...saved, [name]: { x, y: 0 } }
      setSaved(next); void savePositions(project, rel, next)
    }
    setSelected([name])
  }

  const job = selected.length === 1 ? pipeline.jobs.find((j) => j.name === selected[0]) : undefined

  return (
    <div className="pipeline">
      <div className="pl-toolbar">
        <button className="btn" onClick={add} disabled={!!yamlError}>Add job</button>
        <button className="btn" onClick={tidy} disabled={!saved} title="Forget the places you moved boxes to">Tidy up</button>
        <span style={{ flex: 1 }} />
        <span className="muted" style={{ fontSize: 12 }}>
          {pipeline.jobs.length} job{pipeline.jobs.length === 1 ? "" : "s"} · drag from one box to another to make it wait
        </span>
      </div>
      {yamlError && <div className="banner warn pl-banner" role="status">The YAML doesn't read right now ({yamlError}); the canvas shows it as it last was.</div>}
      {msg && <div className="banner bad pl-banner" role="alert"><span className="s-failed">×</span>{msg}</div>}
      <div className="pl-canvas">
        {pipeline.jobs.length === 0 && !yamlError
          ? <div className="empty" style={{ paddingTop: 60 }}>
              <h2>No jobs yet</h2>
              <p>Add a job, pick the script it runs, then drag a line from one job to the next.</p>
              <button className="btn primary" onClick={add}>Add job</button>
            </div>
          : ready && (
            <CanvasShell theme="catena" colorScheme={theme}
              panels={job ? [{ id: "job", title: `Job · ${job.name}`, content: (
                <JobPanel key={job.name} job={job} pipeline={pipeline} scripts={scripts} disabled={!!yamlError}
                  apply={apply} onRenamed={(to) => {
                    setSelected([to])
                    if (saved?.[job.name]) { const next = { ...saved, [to]: saved[job.name] }; delete next[job.name]; setSaved(next); void savePositions(project, rel, next) }
                  }}
                  onRemoved={() => setSelected([])} />
              ) }] : []}
              onPanelClose={() => setSelected([])}>
              <Canvas nodes={placed} edges={edges} registry={registry}
                theme="catena" colorScheme={theme} mode="edit" layout={saved && Object.keys(saved).length ? "manual" : "auto"}
                selected={selected} onSelectionChange={setSelected} onOpen={(n) => setSelected([n])}
                canConnect={(s, t) => {
                  if (yamlError) return { ok: false, reason: "Fix the YAML first" }
                  if (s === t) return { ok: false, reason: "A job can't wait for itself" }
                  if (pipeline.edges.some((e) => e.source === s && e.target === t && e.kind !== "data")) return { ok: false, reason: `${t} already waits for ${s}` }
                  if (wouldCycle(pipeline.edges, s, t)) return { ok: false, reason: `${s} already waits for ${t}, so this would loop` }
                  return { ok: true }
                }}
                onConnect={(s, t) => apply((x) => connect(x, s, t))}
                onLayoutChange={moved}>
                <FitView shape={shape} minZoom={0.8} />
              </Canvas>
            </CanvasShell>
          )}
      </div>
    </div>
  )
}

const RESOURCES: { key: string; label: string; placeholder: string; number?: boolean }[] = [
  { key: "partition", label: "Partition", placeholder: "the cluster's default" },
  { key: "cpus_per_task", label: "CPUs per task", placeholder: "1", number: true },
  { key: "memory_per_node", label: "Memory", placeholder: "e.g. 4GB" },
  { key: "time_limit", label: "Time limit", placeholder: "minutes, or 1:30:00" },
  { key: "gpus", label: "GPUs", placeholder: "none" },
]

function JobPanel({ job, pipeline, scripts, disabled, apply, onRenamed, onRemoved }: {
  job: JobInfo
  pipeline: Pipeline
  scripts: string[]
  disabled: boolean
  apply: (change: (text: string) => string) => void
  onRenamed: (to: string) => void
  onRemoved: () => void
}) {
  const [name, setName] = useState(job.name)
  const [confirm, setConfirm] = useState(false)
  const waits = pipeline.edges.filter((e) => e.target === job.name)
  const others = pipeline.jobs.map((j) => j.name).filter((n) => n !== job.name && !waits.some((e) => e.source === n && e.kind !== "data") && !wouldCycle(pipeline.edges, n, job.name))

  const rename = () => {
    const to = name.trim()
    if (!to || to === job.name) { setName(job.name); return }
    let ok = true
    apply((t) => { try { return renameJob(t, job.name, to) } catch (e) { ok = false; setName(job.name); throw e } })
    if (ok) onRenamed(to)
  }

  return (
    <div className="pl-panel">
      <label className="field">Name
        <input value={name} disabled={disabled} onChange={(e) => setName(e.target.value)} onBlur={rename}
          onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setName(job.name) }} spellCheck={false} />
      </label>

      <h3>Runs</h3>
      <FieldInput label="Script" hint="a file in the project" value={job.script ?? ""} list="pl-scripts" disabled={disabled}
        placeholder="scripts/step.py" onCommit={(v) => apply((t) => setField(t, job.name, "job_script", v))} />
      <datalist id="pl-scripts">{scripts.map((s) => <option key={s} value={s} />)}</datalist>
      <FieldInput label="Or a command" value={job.command ?? ""} disabled={disabled} mono
        placeholder="python -m mypkg.step" onCommit={(v) => apply((t) => setField(t, job.name, "command", v))} />

      <h3>Waits for</h3>
      {waits.length === 0 && <p className="muted" style={{ fontSize: 12, margin: 0 }}>Nothing: it starts first.</p>}
      <ul className="pl-waits">
        {waits.map((e) => <WaitRow key={e.id} e={e} disabled={disabled} apply={apply} />)}
      </ul>
      {others.length > 0 && (
        <select className="pl-add" value="" disabled={disabled} aria-label="Add a job to wait for"
          onChange={(ev) => { const s = ev.target.value; if (s) apply((t) => connect(t, s, job.name)) }}>
          <option value="">Wait for another job…</option>
          {others.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      )}

      <h3>Resources</h3>
      <div className="grid2">
        {RESOURCES.map((r) => (
          <FieldInput key={r.key} label={r.label} placeholder={r.placeholder} disabled={disabled}
            value={job.fields[r.key] == null ? "" : String(job.fields[r.key])}
            onCommit={(v) => apply((t) => setField(t, job.name, r.key, r.number && v !== "" && /^\d+$/.test(v) ? Number(v) : v))} />
        ))}
      </div>
      <p className="muted" style={{ fontSize: 11, margin: "8px 0 0" }}>Anything else (arrays, containers, outputs) goes in the YAML.</p>

      <div style={{ marginTop: 18 }}>
        {confirm
          ? <div className="row" style={{ flexWrap: "wrap" }}>
              <span style={{ fontSize: 13 }}>Remove {job.name} and its lines?</span>
              <button className="btn danger" onClick={() => { apply((t) => removeJob(t, job.name)); onRemoved() }}>Remove</button>
              <button className="btn" onClick={() => setConfirm(false)}>Keep</button>
            </div>
          : <button className="link" style={{ fontSize: 12, color: "var(--muted)" }} disabled={disabled} onClick={() => setConfirm(true)}>Remove job</button>}
      </div>
    </div>
  )
}

function WaitRow({ e, disabled, apply }: { e: PipelineEdge; disabled: boolean; apply: (change: (text: string) => string) => void }) {
  if (e.kind === "data") {
    return (
      <li>
        <span className="mono">{e.source}</span>
        <span className="muted">reads <span className="mono">{e.output}</span> as <span className="mono">{e.input}</span></span>
        <span style={{ flex: 1 }} />
        <button className="pl-x" disabled={disabled} aria-label={`Stop reading ${e.output} from ${e.source}`} onClick={() => apply((t) => disconnect(t, e))}>×</button>
      </li>
    )
  }
  return (
    <li>
      <span className="mono">{e.source}</span>
      <select value={e.kind} disabled={disabled} aria-label={`How it waits for ${e.source}`}
        onChange={(ev) => apply((t) => setEdgeKind(t, e, ev.target.value as DependencyKind))}>
        {DEPENDENCY_KINDS.map((k) => <option key={k} value={k}>{KIND_TEXT[k]}</option>)}
      </select>
      <span style={{ flex: 1 }} />
      <button className="pl-x" disabled={disabled} aria-label={`Stop waiting for ${e.source}`} onClick={() => apply((t) => disconnect(t, e))}>×</button>
    </li>
  )
}

const KIND_TEXT: Record<DependencyKind, string> = {
  afterok: "after it succeeds",
  afterany: "after it ends, however",
  afternotok: "only if it fails",
  after: "after it starts",
  aftercorr: "task by task (arrays)",
  singleton: "one at a time (singleton)",
}

/** An input that writes to the YAML when you leave it or press Enter, not on every key. */
function FieldInput({ label, hint, value, placeholder, list, mono, disabled, onCommit }: {
  label: string; hint?: string; value: string; placeholder?: string; list?: string; mono?: boolean; disabled?: boolean
  onCommit: (v: string) => void
}) {
  const [v, setV] = useState(value)
  const last = useRef(value)
  useEffect(() => { setV(value); last.current = value }, [value])
  const commit = () => { const t = v.trim(); if (t !== last.current) { last.current = t; onCommit(t) } }
  return (
    <label className="field">{label}{hint && <span className="hint">{hint}</span>}
      <input value={v} list={list} placeholder={placeholder} disabled={disabled} className={mono ? "mono" : undefined} spellCheck={false}
        onChange={(e) => setV(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setV(last.current) }} />
    </label>
  )
}

/** Script files in the project, for the Script field's suggestions (a few folders deep). */
async function listScripts(project: string, dir = "", depth = 0, out: string[] = []): Promise<string[]> {
  if (depth > 3 || out.length > 300) return out
  let entries: FileEntry[] = []
  try { entries = await bridge.listDir(project, dir) } catch { return out }
  for (const e of entries) {
    if (e.kind === "file" && SCRIPT.test(e.name)) out.push(e.path)
    else if (e.kind === "dir" && !e.name.startsWith(".") && !["lux", "outputs", "data"].includes(e.name)) await listScripts(project, e.path, depth + 1, out)
  }
  return out
}
