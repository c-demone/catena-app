// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// The partition a run asks for (C-146), and what the picker shows about each one.
//
// catena 0.8.0 added `partition` to POST /runs: Slurm puts every job that doesn't name
// its own partition there. The app remembers the pick per project and per cluster, so a
// project that runs on two clusters keeps one pick for each, and sends it with Run,
// Run from and the Run button on the project's card.
//
// Kept free of React so the rules can be tested on their own (partitions.test.ts).
import semver from "semver"
import type { NodeUsage, Partition } from "../vendor/catena-client"

/** The first catena whose POST /runs reads `partition`. Older servers drop the field
 *  without a word (pydantic ignores fields it doesn't know), so the app hides the picker
 *  there rather than let a pick look like it did something. */
export const PARTITION_SINCE = "0.8.0"

/** Does the catena at this version honour `partition` on POST /runs? */
export function supportsPartition(version: string | null | undefined): boolean {
  // coerce, like shared/compat.ts: 0.8.0.dev1 counts as 0.8.0
  const v = version ? semver.coerce(version, { includePrerelease: true }) : null
  return !!v && semver.gte(v, PARTITION_SINCE)
}

/** One chip in the picker. */
export interface PartitionChoice {
  name: string
  /** Nodes in the partition that are idle now; null when the node list couldn't be read. */
  idle: number | null
  /** Nodes in the partition, from the partition list or else counted from the node list. */
  total: number | null
  /** false when Slurm says the partition is down, drained or inactive: jobs would wait. */
  up: boolean
}

// Slurm's node states that mean "free for a new job now". A node's state comes from
// GET /clusters/{name}/nodes as its base state (catena keeps the first of slurmrestd's
// list), e.g. IDLE, MIXED, ALLOCATED, DOWN. MIXED nodes have some free CPUs, but a job
// asking for whole nodes can't use them, so only IDLE counts, as `sinfo` does.
const IDLE = new Set(["IDLE"])

/** How many idle nodes each partition has, and how many nodes it has, from the node list. */
export function countNodes(nodes: NodeUsage[]): Map<string, { idle: number; total: number }> {
  const out = new Map<string, { idle: number; total: number }>()
  for (const n of nodes) {
    const idle = IDLE.has((n.state ?? "").toUpperCase())
    // a node can sit in several partitions: it counts once in each
    for (const p of n.partitions) {
      const c = out.get(p) ?? { idle: 0, total: 0 }
      c.total += 1
      if (idle) c.idle += 1
      out.set(p, c)
    }
  }
  return out
}

/** Is the partition taking jobs? slurmrestd sends its state as a list (["UP"]) or a word. */
export function partitionUp(state: Partition["state"]): boolean {
  const states = (Array.isArray(state) ? state : state ? [state] : []).map((s) => s.toUpperCase())
  // no state at all: say nothing rather than grey out a partition that may be fine
  return states.length === 0 || states.includes("UP")
}

/**
 * The chips, in the order Slurm lists the partitions. `nodes` is null when the node list
 * couldn't be read (the counts then show as unknown, the picker still works).
 */
export function partitionChoices(partitions: Partition[], nodes: NodeUsage[] | null): PartitionChoice[] {
  const counts = nodes ? countNodes(nodes) : null
  return partitions
    .filter((p) => !!p.name)
    .map((p) => {
      const c = counts?.get(p.name)
      return {
        name: p.name,
        // a partition with no node in the list has no idle node, when the list was read
        idle: counts ? c?.idle ?? 0 : null,
        total: p.total_nodes ?? c?.total ?? null,
        up: partitionUp(p.state),
      }
    })
}

/** A chip's short count, e.g. "3 idle". */
export function idleLabel(c: PartitionChoice): string {
  return c.idle === null ? "" : `${c.idle} idle`
}

/** The chip's tooltip: the counts in words, and why a down partition is greyed. */
export function choiceTitle(c: PartitionChoice): string {
  const counts = c.idle === null
    ? c.total === null ? "Node counts unavailable" : `${c.total} node${c.total === 1 ? "" : "s"}`
    : c.total === null ? `${c.idle} idle now` : `${c.idle} of ${c.total} node${c.total === 1 ? "" : "s"} idle now`
  return c.up ? `Run every job that doesn't name a partition on ${c.name}. ${counts}.`
    : `${c.name} isn't taking jobs right now (Slurm says it's down or drained); jobs sent there would wait. ${counts}.`
}

// ---- remembering the pick ----

// One key per project and cluster. "" (or no key) means the cluster's default partition.
const key = (project: string, cluster: string) => `catena.partition.${project}::${cluster}`

/** The partition last picked for this project on this cluster, or "" for the default. */
export function rememberedPartition(project: string, cluster: string): string {
  if (!cluster) return ""
  try { return localStorage.getItem(key(project, cluster)) ?? "" } catch { return "" }
}

/** Remembers the pick; "" goes back to the cluster's default. */
export function rememberPartition(project: string, cluster: string, partition: string): void {
  if (!cluster) return
  try {
    if (partition) localStorage.setItem(key(project, cluster), partition)
    else localStorage.removeItem(key(project, cluster))
  } catch { /* private mode: the pick lasts until the page closes */ }
}

/**
 * The `partition` field for POST /runs, or nothing: only for a Slurm cluster, on a catena
 * that reads it, and only when something other than the default is picked.
 */
export function partitionField(partition: string, opts: { slurm: boolean; version: string | null | undefined }):
  { partition: string } | Record<string, never> {
  return partition && opts.slurm && supportsPartition(opts.version) ? { partition } : {}
}
