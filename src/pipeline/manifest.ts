// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// A catena manifest as the pipeline editor sees it: jobs and the lines between them.
// The YAML text stays the truth. Every canvas edit parses the text, changes the YAML
// document and writes it back, so comments, anchors and formatting the person wrote
// survive. Mirrors catena's own graph.py (dependencies → edges, inputs → data edges).
import { isMap, isScalar, isSeq, parseDocument, YAMLMap, YAMLSeq, type Document, type Pair } from "yaml"

export const DEPENDENCY_KINDS = ["afterok", "afterany", "afternotok", "after", "aftercorr", "singleton"] as const
export type DependencyKind = (typeof DEPENDENCY_KINDS)[number]
export type EdgeKind = DependencyKind | "data"

/** Data a job writes through Lux: a table (Parquet or Arrow) or files ("blob"). */
export interface Output { name: string; kind: "table" | "blob"; format?: "parquet" | "arrow" }
/** Data a job reads: `name` in the job, from `job.output`. */
export interface Input { name: string; from: string; output: string }

export interface JobInfo {
  name: string
  script?: string
  command?: string
  outputs: Output[]
  inputs: Input[]
  /** The fields the job panel edits, as written in the file. */
  fields: Record<string, unknown>
}

export interface PipelineEdge {
  id: string
  source: string
  target: string
  kind: EdgeKind
  /** data edges: the source's output and the target's input name */
  output?: string
  input?: string
}

export interface Pipeline {
  jobs: JobInfo[]
  edges: PipelineEdge[]
}

export type Parsed = { ok: true; pipeline: Pipeline } | { ok: false; error: string }

const NAME = /^[A-Za-z_][\w.-]*$/

/** The YAML as a pipeline, or why it can't be read as one. */
export function parse(text: string): Parsed {
  const doc = parseDocument(text)
  if (doc.errors.length) return { ok: false, error: doc.errors[0].message.split("\n")[0] }
  const jobs: JobInfo[] = []
  const edges: PipelineEdge[] = []
  for (const { name, def } of jobEntries(doc)) {
    const data = (def?.toJSON() ?? {}) as Record<string, unknown>
    const outs = data.outputs && typeof data.outputs === "object" ? data.outputs as Record<string, unknown> : {}
    const ins = data.inputs && typeof data.inputs === "object" ? data.inputs as Record<string, unknown> : {}
    jobs.push({
      name,
      script: typeof data.job_script === "string" ? data.job_script : undefined,
      command: typeof data.command === "string" ? data.command : undefined,
      outputs: Object.entries(outs).map(([n, spec]) => {
        const o = (spec ?? {}) as { kind?: string; format?: string }
        return { name: n, kind: o.kind === "blob" ? "blob" : "table", format: o.format === "arrow" ? "arrow" : o.format === "parquet" ? "parquet" : undefined }
      }),
      inputs: Object.entries(ins).map(([n, ref]) => {
        const [from, ...rest] = String(ref).split(".")
        return { name: n, from, output: rest.join(".") }
      }),
      fields: data,
    })
    const deps = (data.dependencies ?? {}) as Record<string, unknown>
    for (const [kind, parents] of Object.entries(deps)) {
      for (const parent of asList(parents)) {
        edges.push({ id: `${parent}->${name}:${kind}`, source: parent, target: name, kind: kind as DependencyKind })
      }
    }
    for (const [local, ref] of Object.entries((data.inputs ?? {}) as Record<string, unknown>)) {
      const [parent, ...rest] = String(ref).split(".")
      edges.push({ id: `${parent}.${rest.join(".")}->${name}.${local}`, source: parent, target: name, kind: "data", output: rest.join("."), input: local })
    }
  }
  return { ok: true, pipeline: { jobs, edges } }
}

const asList = (v: unknown): string[] => v == null ? [] : Array.isArray(v) ? v.map(String) : [String(v)]

/** jobs: is a list of one-key maps: `- prep: {job_script: …}`. */
function jobEntries(doc: Document): { name: string; item: YAMLMap; pair: Pair; def: YAMLMap | null }[] {
  const jobs = doc.get("jobs", true)
  if (!isSeq(jobs)) return []
  const out: { name: string; item: YAMLMap; pair: Pair; def: YAMLMap | null }[] = []
  for (const item of jobs.items) {
    if (!isMap(item)) continue
    for (const pair of item.items) {
      const name = isScalar(pair.key) ? String(pair.key.value) : String(pair.key)
      out.push({ name, item, pair, def: isMap(pair.value) ? pair.value : null })
    }
  }
  return out
}

function edit(text: string, change: (doc: Document) => void): string {
  const doc = parseDocument(text)
  if (doc.errors.length) throw new Error("Fix the YAML first: " + doc.errors[0].message.split("\n")[0])
  change(doc)
  // flowCollectionPadding: false keeps `{afterok: [prep]}` as people write it
  return doc.toString({ lineWidth: 0, flowCollectionPadding: false })
}

function defOf(doc: Document, job: string): YAMLMap {
  const e = jobEntries(doc).find((x) => x.name === job)
  if (!e) throw new Error(`No job called ${job}`)
  if (!e.def) { e.pair.value = new YAMLMap(); return e.pair.value as YAMLMap }
  return e.def
}

/** A name not taken yet: job, job-2, job-3… */
export function freeName(taken: string[], base = "job"): string {
  if (!taken.includes(base)) return base
  for (let i = 2; ; i++) if (!taken.includes(`${base}-${i}`)) return `${base}-${i}`
}

export function addJob(text: string, name: string, fields: Record<string, unknown> = {}): string {
  if (!NAME.test(name)) throw new Error(`"${name}" can't be a job name: use letters, digits, - _ or .`)
  return edit(text, (doc) => {
    if (jobEntries(doc).some((e) => e.name === name)) throw new Error(`There's already a job called ${name}`)
    let jobs = doc.get("jobs", true)
    if (!isSeq(jobs)) { jobs = new YAMLSeq(); doc.set("jobs", jobs) }
    ;(jobs as YAMLSeq).flow = false
    const item = new YAMLMap()
    item.set(name, doc.createNode(fields))
    ;(jobs as YAMLSeq).items.push(item)
  })
}

/** Removes the job and every line to or from it. */
export function removeJob(text: string, name: string): string {
  return edit(text, (doc) => {
    const jobs = doc.get("jobs", true) as YAMLSeq
    const entry = jobEntries(doc).find((e) => e.name === name)
    if (!entry) return
    entry.item.items = entry.item.items.filter((p) => p !== entry.pair)
    if (!entry.item.items.length) jobs.items = jobs.items.filter((i) => i !== entry.item)
    for (const e of jobEntries(doc)) if (e.def) dropRefs(e.def, name)
  })
}

/** Renames the job and the dependencies and inputs that name it. */
export function renameJob(text: string, from: string, to: string): string {
  if (from === to) return text
  if (!NAME.test(to)) throw new Error(`"${to}" can't be a job name: use letters, digits, - _ or .`)
  return edit(text, (doc) => {
    const entries = jobEntries(doc)
    if (entries.some((e) => e.name === to)) throw new Error(`There's already a job called ${to}`)
    const entry = entries.find((e) => e.name === from)
    if (!entry) throw new Error(`No job called ${from}`)
    if (isScalar(entry.pair.key)) entry.pair.key.value = to
    else entry.pair.key = doc.createNode(to)
    for (const e of entries) if (e.def) renameRefs(e.def, from, to)
  })
}

function dropRefs(def: YAMLMap, name: string) {
  const deps = def.get("dependencies", true)
  if (isMap(deps)) {
    for (const pair of [...deps.items]) {
      if (isSeq(pair.value)) {
        pair.value.items = pair.value.items.filter((x) => !(isScalar(x) && String(x.value) === name))
        if (!pair.value.items.length) deps.delete(pair.key)
      } else if (isScalar(pair.value) && String(pair.value.value) === name) deps.delete(pair.key)
    }
    if (!deps.items.length) def.delete("dependencies")
  }
  const inputs = def.get("inputs", true)
  if (isMap(inputs)) {
    for (const pair of [...inputs.items]) {
      if (isScalar(pair.value) && String(pair.value.value).split(".")[0] === name) inputs.delete(pair.key)
    }
    if (!inputs.items.length) def.delete("inputs")
  }
}

function renameRefs(def: YAMLMap, from: string, to: string) {
  const deps = def.get("dependencies", true)
  if (isMap(deps)) {
    for (const pair of deps.items) {
      const scalars = isSeq(pair.value) ? pair.value.items : [pair.value]
      for (const s of scalars) if (isScalar(s) && String(s.value) === from) s.value = to
    }
  }
  const inputs = def.get("inputs", true)
  if (isMap(inputs)) {
    for (const pair of inputs.items) {
      if (isScalar(pair.value)) {
        const [job, ...rest] = String(pair.value.value).split(".")
        if (job === from) pair.value.value = [to, ...rest].join(".")
      }
    }
  }
}

/** `target` waits for `source`: adds source under target's dependencies.<kind>. */
export function connect(text: string, source: string, target: string, kind: DependencyKind = "afterok"): string {
  return edit(text, (doc) => {
    const def = defOf(doc, target)
    const found: unknown = def.get("dependencies", true)
    let map: YAMLMap
    if (isMap(found)) map = found
    else {
      map = new YAMLMap()
      map.flow = true
      def.set("dependencies", map)
    }
    const cur = map.get(kind, true)
    if (isSeq(cur)) {
      if (!cur.items.some((x) => isScalar(x) && String(x.value) === source)) cur.items.push(doc.createNode(source))
    } else if (isScalar(cur)) {
      if (String(cur.value) !== source) {
        const seq = doc.createNode([String(cur.value), source]) as YAMLSeq
        seq.flow = true
        map.set(kind, seq)
      }
    } else {
      const seq = doc.createNode([source]) as YAMLSeq
      seq.flow = true
      map.set(kind, seq)
    }
  })
}

/** Removes one line: a dependency, or for data, the input that reads it. */
export function disconnect(text: string, e: Pick<PipelineEdge, "source" | "target" | "kind" | "input">): string {
  return edit(text, (doc) => {
    const def = defOf(doc, e.target)
    if (e.kind === "data") {
      const inputs = def.get("inputs", true)
      if (isMap(inputs) && e.input) { inputs.delete(e.input); if (!inputs.items.length) def.delete("inputs") }
      return
    }
    const deps = def.get("dependencies", true)
    if (!isMap(deps)) return
    const cur = deps.get(e.kind, true)
    if (isSeq(cur)) {
      cur.items = cur.items.filter((x) => !(isScalar(x) && String(x.value) === e.source))
      if (!cur.items.length) deps.delete(e.kind)
    } else if (isScalar(cur) && String(cur.value) === e.source) deps.delete(e.kind)
    if (!deps.items.length) def.delete("dependencies")
  })
}

/** Changes the kind of a dependency line (afterok → afterany, …). */
export function setEdgeKind(text: string, e: Pick<PipelineEdge, "source" | "target" | "kind">, kind: DependencyKind): string {
  if (e.kind === "data" || e.kind === kind) return text
  return connect(disconnect(text, e), e.source, e.target, kind)
}

/** A Lux name: letters, digits and _ (it becomes LUX_IN_<NAME> / LUX_OUT_<NAME>). */
const DATA_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/
export const envName = (kind: "IN" | "OUT", name: string) => `LUX_${kind}_${name.toUpperCase()}`

function mapAt(doc: Document, def: YAMLMap, key: string): YAMLMap {
  const found: unknown = def.get(key, true)
  if (isMap(found)) return found
  const m = new YAMLMap()
  m.flow = true
  def.set(key, m)
  return m
}

/** `job` reads `from.output` as `name` (adds or repoints the input). */
export function setInput(text: string, job: string, name: string, from: string, output: string): string {
  if (!DATA_NAME.test(name)) throw new Error(`"${name}" can't be an input name: use letters, digits and _`)
  return edit(text, (doc) => {
    if (!jobEntries(doc).some((e) => e.name === from)) throw new Error(`No job called ${from}`)
    mapAt(doc, defOf(doc, job), "inputs").set(name, `${from}.${output}`)
  })
}

/** Adds or changes an output; `blob` is files. */
export function setOutput(text: string, job: string, name: string, kind: Output["kind"], format?: Output["format"]): string {
  if (!DATA_NAME.test(name)) throw new Error(`"${name}" can't be an output name: use letters, digits and _`)
  return edit(text, (doc) => {
    const outs = mapAt(doc, defOf(doc, job), "outputs")
    const spec: Record<string, string> = { kind }
    if (kind === "table" && format) spec.format = format
    const node = doc.createNode(spec) as YAMLMap
    node.flow = true
    outs.set(name, node)
  })
}

/** Removes an output, and the inputs of other jobs that read it. */
export function removeOutput(text: string, job: string, name: string): string {
  return edit(text, (doc) => {
    const def = defOf(doc, job)
    const outs = def.get("outputs", true)
    if (isMap(outs)) { outs.delete(name); if (!outs.items.length) def.delete("outputs") }
    for (const e of jobEntries(doc)) {
      const inputs = e.def?.get("inputs", true)
      if (!e.def || !isMap(inputs)) continue
      for (const pair of [...inputs.items]) if (isScalar(pair.value) && String(pair.value.value) === `${job}.${name}`) inputs.delete(pair.key)
      if (!inputs.items.length) e.def.delete("inputs")
    }
  })
}

/** Sets one field of a job; empty or undefined removes it. */
export function setField(text: string, job: string, key: string, value: unknown): string {
  return edit(text, (doc) => {
    const def = defOf(doc, job)
    if (value === undefined || value === null || value === "") def.delete(key)
    else def.set(key, doc.createNode(value))
  })
}

/** Whether a line source → target would make the pipeline wait on itself. */
export function wouldCycle(edges: Pick<PipelineEdge, "source" | "target">[], source: string, target: string): boolean {
  if (source === target) return true
  const next = new Map<string, string[]>()
  for (const e of edges) next.set(e.source, [...(next.get(e.source) ?? []), e.target])
  const seen = new Set<string>()
  const stack = [target]
  while (stack.length) {
    const n = stack.pop()!
    if (n === source) return true
    if (seen.has(n)) continue
    seen.add(n)
    stack.push(...(next.get(n) ?? []))
  }
  return false
}

/** The manifest's own cluster_profile, read from its text. */
export const manifestCluster = (text: string): string | null => /^cluster_profile:\s*["']?([^"'\s#]+)/m.exec(text)?.[1] ?? null

/** A new, empty manifest for a project. */
export const STARTER = `version: 1.0
cluster_profile: local
jobs: []
`
