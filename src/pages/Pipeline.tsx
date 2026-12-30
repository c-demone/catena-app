// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// The pipeline editor: a manifest as boxes and lines, edited on the canvas or in the YAML
// beside it. The YAML text (the Monaco model) is the truth: canvas edits rewrite it
// through ../pipeline/manifest, keeping comments and formatting, and typing in the YAML
// redraws the canvas. Positions of boxes the person moved live in .catena/layout.json.
import { Canvas, CanvasShell, createRegistry, layoutGraph, visibleGraph, type CanvasEdge, type CanvasNode, type LayoutChange, type XY } from "@c-demone/canvas"
import { useEffect, useMemo, useRef, useState } from "react"
import type { FileEntry } from "../../shared/bridge"
import { bridge } from "../bridge"
import { monaco } from "../editor/monaco"
import {
  addJob, connect, DEPENDENCY_KINDS, disconnect, envName, freeName, parse, removeJob, removeOutput, renameJob, setEdgeKind, setField,
  setInput, setOutput, wouldCycle, type DependencyKind, type JobInfo, type Output, type Pipeline, type PipelineEdge,
} from "../pipeline/manifest"
import { loadPositions, prune, savePositions } from "../pipeline/layout"
import { useApp } from "../store"

const SCRIPT = /\.(py|r|jl|sh|bash|zsh|m|js|ts|pl|rb|go|sbatch|ipynb)$/i

/** Data lines have no arrowhead: the dots say which way data goes. Waits-for lines as in the run monitor. */
const registry = createRegistry()
  .node("job", { width: 190, height: 50 })
  .edge("afterok", { stroke: "solid" })
  .edge("data", { stroke: "solid", arrow: false })
  .edge("afterany", { stroke: "dashed" })
  .edge("afternotok", { stroke: "dashed" })
  .edge("after", { stroke: "dashed" })
  .edge("aftercorr", { stroke: "dashed" })
  .edge("singleton", { stroke: "dotted" })

/** A port's colour: tables and files ("blob" in the manifest). */
const outputKind = (o: Output | undefined) => o?.kind === "blob" ? "files" : "table"
const KIND_LABEL = { table: "table", files: "files" } as const

export function PipelineView({ project, rel, model, onEdited, onSelect }: {
  project: string
  rel: string
  model: monaco.editor.ITextModel
  onEdited: () => void
  /** The one job selected, or null: the Run button offers "Run from" it. */
  onSelect?: (job: string | null) => void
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
  useEffect(() => { onSelect?.(selected.length === 1 ? selected[0] : null) }, [selected])
  useEffect(() => () => onSelect?.(null), [])
  useEffect(() => { void listScripts(project).then(setScripts) }, [project])

  const names = pipeline.jobs.map((j) => j.name)
  const shape = JSON.stringify([names, pipeline.edges.map((e) => e.id), pipeline.jobs.map((j) => [j.inputs.length, j.outputs.length])])

  const byName = useMemo(() => new Map(pipeline.jobs.map((j) => [j.name, j])), [pipeline])
  const nodes: CanvasNode[] = useMemo(() => pipeline.jobs.map((j) => ({
    id: j.name, kind: "job", label: j.name,
    subtitle: j.script ?? (j.command ? `$ ${j.command}` : "no script yet"),
    ports: {
      // an input takes the colour of the output it reads
      in: j.inputs.map((i) => ({ id: i.name, kind: outputKind(byName.get(i.from)?.outputs.find((o) => o.name === i.output)) })),
      out: j.outputs.map((o) => ({ id: o.name, kind: outputKind(o) })),
    },
  })), [pipeline, byName])

  const edges: CanvasEdge[] = useMemo(() => {
    const dataPairs = new Set(pipeline.edges.filter((e) => e.kind === "data").map((e) => `${e.source}>${e.target}`))
    return pipeline.edges
      .filter((e) => names.includes(e.source) && names.includes(e.target))
      // a data line already means "after it succeeds": no second line for it
      .filter((e) => !(e.kind === "afterok" && dataPairs.has(`${e.source}>${e.target}`)))
      .map((e) => e.kind === "data"
        ? {
            id: e.id, source: e.source, target: e.target, kind: "data", sourcePort: e.output, targetPort: e.input,
            title: `${e.target} reads ${e.output} from ${e.source}${e.input !== e.output ? ` as ${e.input}` : ""}`,
          }
        : {
            id: e.id, source: e.source, target: e.target, kind: e.kind,
            label: e.kind !== "afterok" ? e.kind : undefined,
            title: `${e.target} runs ${e.kind} ${e.source}`,
          })
  }, [shape, pipeline])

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
                canConnectPorts={(s, port, t, into) => {
                  if (yamlError) return { ok: false, reason: "Fix the YAML first" }
                  if (s === t) return { ok: false, reason: "A job can't read its own output" }
                  if (wouldCycle(pipeline.edges, s, t)) return { ok: false, reason: `${s} already waits for ${t}, so this would loop` }
                  const target = byName.get(t)
                  const existing = target?.inputs.find((i) => i.name === (into ?? port))
                  if (existing && existing.from === s && existing.output === port) return { ok: false, reason: `${t} already reads ${port} from ${s}` }
                  return { ok: true }
                }}
                onConnectPorts={(s, port, t, into) => {
                  // dropped on the box: a new input named after the output (made unique)
                  const taken = byName.get(t)?.inputs.map((i) => i.name) ?? []
                  const name = into ?? freeInput(taken, port)
                  apply((x) => setInput(x, t, name, s, port))
                }}
                onLayoutChange={moved} fitOptions={{ padding: 0.12, minZoom: 0.8, maxZoom: 1.1 }} />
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

      <h3>Data in</h3>
      {job.inputs.length === 0 && <p className="muted" style={{ fontSize: 12, margin: 0 }}>None. Drag a line from another job's output onto this one.</p>}
      <ul className="pl-data">
        {job.inputs.map((i) => {
          const kind = outputKind(pipeline.jobs.find((j) => j.name === i.from)?.outputs.find((o) => o.name === i.output))
          return (
            <li key={i.name}>
              <span className={`pl-dot in ${kind}`} aria-hidden="true" />
              <span className="mono">{i.name}</span>
              <span className="muted">← {i.from}.{i.output}</span>
              <span style={{ flex: 1 }} />
              <span className={`pl-kind ${kind}`}>{KIND_LABEL[kind]}</span>
              <button className="pl-x" disabled={disabled} aria-label={`Stop reading ${i.name}`}
                onClick={() => apply((t) => disconnect(t, { source: i.from, target: job.name, kind: "data", input: i.name }))}>×</button>
              <span className="pl-env mono">${envName("IN", i.name)}</span>
            </li>
          )
        })}
      </ul>

      <h3>Data out</h3>
      <ul className="pl-data">
        {job.outputs.map((o) => (
          <li key={o.name}>
            <span className={`pl-dot out ${outputKind(o)}`} aria-hidden="true" />
            <span className="mono">{o.name}</span>
            <span style={{ flex: 1 }} />
            <select value={o.kind === "blob" ? "blob" : `table:${o.format ?? "parquet"}`} disabled={disabled} aria-label={`Kind of ${o.name}`}
              onChange={(ev) => { const [k, f] = ev.target.value.split(":"); apply((t) => setOutput(t, job.name, o.name, k as Output["kind"], f === "arrow" ? "arrow" : undefined)) }}>
              <option value="table:parquet">table · parquet</option>
              <option value="table:arrow">table · arrow</option>
              <option value="blob">files</option>
            </select>
            <button className="pl-x" disabled={disabled} aria-label={`Remove output ${o.name}`}
              onClick={() => apply((t) => removeOutput(t, job.name, o.name))}>×</button>
            <span className="pl-env mono">${envName("OUT", o.name)}</span>
          </li>
        ))}
      </ul>
      <AddOutput disabled={disabled} taken={job.outputs.map((o) => o.name)} onAdd={(n, k) => apply((t) => setOutput(t, job.name, n, k))} />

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
      <p className="muted" style={{ fontSize: 11, margin: "8px 0 0" }}>Anything else (arrays, containers) goes in the YAML.</p>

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
        <span className="muted">because it reads <span className="mono">{e.input}</span></span>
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

/** An input name not taken yet: rates, rates_2… */
function freeInput(taken: string[], base: string): string {
  if (!taken.includes(base)) return base
  for (let i = 2; ; i++) if (!taken.includes(`${base}_${i}`)) return `${base}_${i}`
}

function AddOutput({ disabled, taken, onAdd }: { disabled: boolean; taken: string[]; onAdd: (name: string, kind: Output["kind"]) => void }) {
  const [name, setName] = useState<string | null>(null)
  const [kind, setKind] = useState<Output["kind"]>("table")
  if (name === null) return <button className="btn pl-addout" disabled={disabled} onClick={() => setName("")}>+ Add an output</button>
  const clash = taken.includes(name.trim())
  const add = () => { const n = name.trim(); if (n && !clash) { onAdd(n, kind); setName(null) } }
  return (
    <div className="pl-newout">
      <input autoFocus value={name} placeholder="output name" className="mono" spellCheck={false} aria-label="New output's name"
        onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); if (e.key === "Escape") setName(null) }} />
      <select value={kind} onChange={(e) => setKind(e.target.value as Output["kind"])} aria-label="New output's kind">
        <option value="table">table</option>
        <option value="blob">files</option>
      </select>
      <button className="btn" disabled={!name.trim() || clash} onClick={add}>Add</button>
      {clash && <span className="muted" style={{ fontSize: 11 }}>taken</span>}
    </div>
  )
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
