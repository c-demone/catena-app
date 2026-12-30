// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// The partition picker's rules (C-146): counts from the node list, which partitions are up,
// and when `partition` goes with a run.
import { describe, expect, it } from "vitest"
import type { NodeUsage, Partition } from "../vendor/catena-client"
import { choiceTitle, countNodes, partitionChoices, partitionField, partitionUp, supportsPartition } from "./partitions"

const node = (name: string, state: string | null, partitions: string[]): NodeUsage => ({
  name, state, partitions, cpus: 8, alloc_cpus: 0, cpu_load: 0, cpu_percent: null,
  memory_mb: 32000, alloc_memory_mb: 0, free_memory_mb: 32000, memory_used_mb: null,
})
const part = (name: string, total: number | null, state: Partition["state"] = ["UP"]): Partition =>
  ({ name, nodes: null, total_nodes: total, state, max_time: null })

describe("idle counts", () => {
  it("counts IDLE nodes per partition, a node once in each of its partitions", () => {
    const counts = countNodes([
      node("a1", "IDLE", ["cpu", "debug"]),
      node("a2", "MIXED", ["cpu"]),
      node("a3", "idle", ["cpu"]),
      node("g1", "ALLOCATED", ["gpu"]),
      node("g2", null, ["gpu"]),
    ])
    expect(counts.get("cpu")).toEqual({ idle: 2, total: 3 })
    expect(counts.get("debug")).toEqual({ idle: 1, total: 1 })
    expect(counts.get("gpu")).toEqual({ idle: 0, total: 2 })
  })

  it("builds chips in Slurm's order, with counts when the node list was read", () => {
    const chips = partitionChoices([part("gpu", 2), part("cpu", null), part("old", 4, ["DOWN"])],
      [node("a1", "IDLE", ["cpu"]), node("g1", "IDLE", ["gpu"])])
    expect(chips).toEqual([
      { name: "gpu", idle: 1, total: 2, up: true },
      { name: "cpu", idle: 1, total: 1, up: true },   // total falls back to the node list
      { name: "old", idle: 0, total: 4, up: false },
    ])
  })

  it("leaves counts unknown when the node list couldn't be read", () => {
    const [c] = partitionChoices([part("cpu", 3)], null)
    expect(c).toEqual({ name: "cpu", idle: null, total: 3, up: true })
    expect(choiceTitle(c)).toContain("3 nodes")
  })
})

describe("partition state", () => {
  it("reads slurmrestd's list or word", () => {
    expect(partitionUp(["UP"])).toBe(true)
    expect(partitionUp("up")).toBe(true)
    expect(partitionUp(["DOWN"])).toBe(false)
    expect(partitionUp(["DRAIN"])).toBe(false)
    expect(partitionUp(null)).toBe(true)   // no state: don't grey it out
  })
})

describe("sending the pick", () => {
  it("needs catena 0.8.0 or newer", () => {
    expect(supportsPartition("0.8.0")).toBe(true)
    expect(supportsPartition("0.8.1.dev2")).toBe(true)
    expect(supportsPartition("0.7.2")).toBe(false)
    expect(supportsPartition(undefined)).toBe(false)
  })

  it("goes with the run only on Slurm, on a new enough catena, and not for Default", () => {
    expect(partitionField("gpu", { slurm: true, version: "0.8.0" })).toEqual({ partition: "gpu" })
    expect(partitionField("", { slurm: true, version: "0.8.0" })).toEqual({})
    expect(partitionField("gpu", { slurm: false, version: "0.8.0" })).toEqual({})
    expect(partitionField("gpu", { slurm: true, version: "0.7.2" })).toEqual({})
  })
})
