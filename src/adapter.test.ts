// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from "vitest"
import run from "./__fixtures__/run.json"
import { countStates, fromRun, toStatus } from "./adapter"

describe("adapter", () => {
  it("maps a run's graph with live states", () => {
    const g = fromRun(run as any)
    expect(g.nodes).toHaveLength(11)
    expect(g.nodes.find((n) => n.id === "features")).toMatchObject({ status: "running", subtitle: "#81204" })
    expect(g.nodes.find((n) => n.id === "archive")!.status).toBe("skipped")
    expect(g.edges.find((e) => e.id === "clean.rates->features.rates")).toMatchObject({ kind: "data", label: "rates" })
  })
  it("maps every Slurm failure to failed and states with reasons", () => {
    for (const s of ["TIMEOUT", "OUT_OF_MEMORY", "NODE_FAIL", "PREEMPTED"]) expect(toStatus(s)).toBe("failed")
    expect(toStatus("CANCELLED by 1000")).toBe("cancelled")
    expect(toStatus(null)).toBeUndefined()
  })
  it("shows reused jobs and job arrays", () => {
    const dag = { nodes: [
      { id: "a", data: { state: "REUSED", reused_from: "20261216-0900-aa", jobid: null, array: null, outputs: [], exit_code: 0, reason: null } },
      { id: "b", data: { state: "RUNNING", jobid: "7", reused_from: null, array: { count: 8, tasks: { COMPLETED: 3, RUNNING: 2, PENDING: 3 } }, outputs: [], exit_code: null, reason: null } },
    ], edges: [] }
    const g = fromRun(dag as any)
    expect(g.nodes[0]).toMatchObject({ status: "completed", subtitle: "reused from 20261216-0900-aa" })
    expect(g.nodes[1]).toMatchObject({ status: "running", subtitle: "3 of 8 tasks done" })
  })
  it("counts per status in a fixed order", () => {
    expect(countStates({ RUNNING: 1, COMPLETED: 2, TIMEOUT: 1, FAILED: 1 })).toEqual([["completed", 2], ["running", 1], ["failed", 2]])
  })
})
