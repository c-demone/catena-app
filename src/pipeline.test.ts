import { describe, expect, it } from "vitest"
import { addJob, connect, disconnect, freeName, parse, removeJob, renameJob, setEdgeKind, setField, STARTER, wouldCycle } from "./pipeline/manifest"

const DEMO = `---
# demo: four steps
version: 1.0
cluster_profile: local
jobs:
  - prep:
      job_script: scripts/prep.sh   # make the inputs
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
})
