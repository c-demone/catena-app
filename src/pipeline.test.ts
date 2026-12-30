// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from "vitest"
import { addJob, connect, disconnect, envName, freeName, parse, removeJob, removeOutput, renameJob, setEdgeKind, setField, setInput, setOutput, STARTER, wouldCycle } from "./pipeline/manifest"

const DEMO = `---
# demo: four steps
version: 1.0
cluster_profile: local
jobs:
  - prep:
      job_script: scripts/prep.sh   # make the inputs
      outputs: {rates: {kind: table}, raw: {kind: blob}}
  - train:
      job_script: scripts/train.sh
      dependencies: {afterok: [prep]}
  - evaluate:
      job_script: scripts/evaluate.sh
      dependencies: {afterok: [prep]}
      inputs: {rates: prep.rates}
  - report:
      job_script: scripts/report.sh
      dependencies: {afterok: [train, evaluate]}
`

const ok = (text: string) => { const r = parse(text); if (!r.ok) throw new Error(r.error); return r.pipeline }

describe("pipeline manifest", () => {
  it("reads jobs, dependency lines and data lines", () => {
    const p = ok(DEMO)
    expect(p.jobs.map((j) => j.name)).toEqual(["prep", "train", "evaluate", "report"])
    expect(p.jobs[0].script).toBe("scripts/prep.sh")
    expect(p.edges.filter((e) => e.kind === "afterok").map((e) => `${e.source}>${e.target}`))
      .toEqual(["prep>train", "prep>evaluate", "train>report", "evaluate>report"])
    expect(p.edges.find((e) => e.kind === "data")).toMatchObject({ source: "prep", target: "evaluate", output: "rates", input: "rates" })
  })

  it("says why broken YAML can't be read", () => {
    const r = parse("jobs: [\n")
    expect(r.ok).toBe(false)
  })

  it("adds a job and keeps comments", () => {
    const out = addJob(DEMO, "publish", { job_script: "scripts/publish.sh" })
    expect(out).toContain("# demo: four steps")
    expect(out).toContain("# make the inputs")
    // lines it didn't touch come back exactly as written
    expect(out).toContain("      dependencies: {afterok: [train, evaluate]}")
    expect(ok(out).jobs.at(-1)).toMatchObject({ name: "publish", script: "scripts/publish.sh" })
  })

  it("adds the first job to an empty manifest in block style", () => {
    const out = addJob(STARTER, "hello", { job_script: "scripts/hello.py" })
    expect(out).toContain("jobs:\n  - hello:\n      job_script: scripts/hello.py")
  })

  it("refuses a taken or bad name", () => {
    expect(() => addJob(DEMO, "prep")).toThrow(/already/)
    expect(() => addJob(DEMO, "two words")).toThrow(/can't be a job name/)
  })

  it("connects in the file's flow style, without duplicates", () => {
    let out = connect(DEMO, "evaluate", "train")
    expect(out).toContain("dependencies: {afterok: [prep, evaluate]}")
    out = connect(out, "evaluate", "train")
    expect(ok(out).edges.filter((e) => e.target === "train").length).toBe(2)
    out = connect(DEMO, "train", "prep", "afterany")
    expect(ok(out).edges.find((e) => e.target === "prep")).toMatchObject({ source: "train", kind: "afterany" })
  })

  it("disconnects, and drops empty dependency maps", () => {
    const out = disconnect(DEMO, { source: "prep", target: "train", kind: "afterok" })
    expect(ok(out).edges.some((e) => e.target === "train")).toBe(false)
    expect(out).not.toMatch(/train:\n\s+job_script: scripts\/train.sh\n\s+dependencies/)
    const noData = disconnect(DEMO, { source: "prep", target: "evaluate", kind: "data", input: "rates" })
    expect(ok(noData).edges.some((e) => e.kind === "data")).toBe(false)
  })

  it("changes a line's kind", () => {
    const out = setEdgeKind(DEMO, { source: "prep", target: "train", kind: "afterok" }, "afterany")
    expect(ok(out).edges.find((e) => e.target === "train")!.kind).toBe("afterany")
  })

  it("renames a job and every reference to it", () => {
    const out = renameJob(DEMO, "prep", "prepare")
    const p = ok(out)
    expect(p.jobs[0].name).toBe("prepare")
    expect(p.edges.filter((e) => e.source === "prepare").length).toBe(3)
    expect(out).toContain("rates: prepare.rates")
  })

  it("removes a job and the lines to it", () => {
    const out = removeJob(DEMO, "prep")
    const p = ok(out)
    expect(p.jobs.map((j) => j.name)).toEqual(["train", "evaluate", "report"])
    expect(p.edges.some((e) => e.source === "prep")).toBe(false)
    expect(out).not.toContain("inputs")
  })

  it("sets and clears fields", () => {
    let out = setField(DEMO, "train", "partition", "gpu")
    expect(ok(out).jobs[1].fields.partition).toBe("gpu")
    out = setField(out, "train", "partition", "")
    expect(ok(out).jobs[1].fields.partition).toBeUndefined()
  })

  it("finds cycles and free names", () => {
    const { edges } = ok(DEMO)
    expect(wouldCycle(edges, "report", "prep")).toBe(true)
    expect(wouldCycle(edges, "prep", "report")).toBe(false)
    expect(wouldCycle(edges, "prep", "prep")).toBe(true)
    expect(freeName(["job", "job-2"])).toBe("job-3")
  })

  it("reads outputs with their kinds and inputs with their source", () => {
    const p = ok(DEMO)
    expect(p.jobs[0].outputs).toEqual([{ name: "rates", kind: "table", format: undefined }, { name: "raw", kind: "blob", format: undefined }])
    expect(p.jobs[2].inputs).toEqual([{ name: "rates", from: "prep", output: "rates" }])
  })

  it("adds an input in flow style, and repoints one", () => {
    let out = setInput(DEMO, "report", "raw", "prep", "raw")
    expect(out).toContain("inputs: {raw: prep.raw}")
    expect(ok(out).edges.some((e) => e.kind === "data" && e.target === "report" && e.output === "raw")).toBe(true)
    out = setInput(DEMO, "evaluate", "rates", "train", "rates")
    expect(out).toContain("inputs: {rates: train.rates}")
    expect(() => setInput(DEMO, "report", "two words", "prep", "raw")).toThrow(/input name/)
  })

  it("adds, changes and removes outputs; removing one drops the inputs that read it", () => {
    let out = setOutput(DEMO, "train", "model", "blob")
    expect(out).toContain("outputs: {model: {kind: blob}}")
    out = setOutput(out, "prep", "rates", "table", "arrow")
    expect(ok(out).jobs[0].outputs[0]).toEqual({ name: "rates", kind: "table", format: "arrow" })
    out = removeOutput(out, "prep", "rates")
    expect(ok(out).jobs[0].outputs.map((o) => o.name)).toEqual(["raw"])
    expect(ok(out).jobs[2].inputs).toEqual([])
    expect(out).not.toContain("inputs:")
  })

  it("names the environment variables", () => {
    expect(envName("IN", "rates")).toBe("LUX_IN_RATES")
  })
})

import { manifestCluster } from "./pipeline/manifest"
describe("run control", () => {
  it("reads the manifest's own cluster", () => {
    expect(manifestCluster("version: 1.0\ncluster_profile: hpc  # site\njobs: []")).toBe("hpc")
    expect(manifestCluster("cluster_profile: 'local'\n")).toBe("local")
    expect(manifestCluster("jobs: []")).toBeNull()
  })
})
