// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// catena's run graph (GET /runs/{id} → dag) to the canvas's nodes and edges.
import { createRegistry, type CanvasEdge, type CanvasNode, type Status } from "@c-demone/canvas"
import type { DagNodeData, GraphEdge, GraphNode } from "../vendor/catena-client"

/** Slurm's job states to the six canvas statuses, as in catena's terminal monitor. */
const STATE: Record<string, Status> = {
  PENDING: "pending", CONFIGURING: "pending", REQUEUED: "pending", SUSPENDED: "pending",
  RUNNING: "running", COMPLETING: "running",
  COMPLETED: "completed", REUSED: "completed",
  FAILED: "failed", TIMEOUT: "failed", OUT_OF_MEMORY: "failed", NODE_FAIL: "failed",
  BOOT_FAIL: "failed", DEADLINE: "failed", PREEMPTED: "failed",
  CANCELLED: "cancelled",
  SKIPPED: "skipped",
}

export function toStatus(state: string | null | undefined): Status | undefined {
  if (!state) return undefined
  return STATE[state.toUpperCase().split(" ")[0]] ?? "pending"
}

export function fromRun(dag: { nodes: GraphNode<Partial<DagNodeData>>[]; edges: GraphEdge[] }): { nodes: CanvasNode[]; edges: CanvasEdge[] } {
  return {
    nodes: dag.nodes.map((n) => ({
      id: n.id,
      kind: "job",
      label: n.id,
      subtitle: subtitleOf(n.data),
      status: toStatus(n.data?.state) ?? "pending",
      data: n.data as Record<string, unknown>,
    })),
    edges: dag.edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      kind: e.kind ?? "afterok",
      label: e.kind === "data" ? e.sourceHandle : e.kind && e.kind !== "afterok" ? e.kind : undefined,
      title: e.kind === "data"
        ? `${e.target} reads ${e.sourceHandle} from ${e.source}`
        : `${e.target} runs ${e.kind ?? "afterok"} ${e.source}`,
    })),
  }
}

/** "#81204", "reused from 20261216-…", "3 of 8 tasks done" */
function subtitleOf(d: Partial<DagNodeData> | undefined): string | undefined {
  if (!d) return undefined
  if (d.state === "REUSED") return d.reused_from ? `reused from ${d.reused_from}` : "reused"
  if (d.array) {
    const done = Object.entries(d.array.tasks ?? {}).filter(([s]) => toStatus(s) === "completed").reduce((n, [, c]) => n + c, 0)
    return `${done} of ${d.array.count} tasks done`
  }
  return d.jobid ? `#${d.jobid}` : d.reason ?? undefined
}

/** afterok and data are solid; the conditional kinds dashed, singleton dotted. */
export const registry = createRegistry()
  .node("job", { width: 200, height: 56 })
  .edge("afterok", { stroke: "solid" })
  .edge("data", { stroke: "solid" })
  .edge("afterany", { stroke: "dashed" })
  .edge("afternotok", { stroke: "dashed" })
  .edge("after", { stroke: "dashed" })
  .edge("aftercorr", { stroke: "dashed" })
  .edge("singleton", { stroke: "dotted" })

export const GLYPH: Record<Status, string> = {
  pending: "○", running: "◐", completed: "✓", failed: "×", cancelled: "⊘", skipped: "–",
}

/** Counts per status, for the run header: "✓ 2 completed · ◐ 1 running". */
export function countStates(counts: Record<string, number> | undefined): [Status, number][] {
  const out = new Map<Status, number>()
  for (const [state, n] of Object.entries(counts ?? {})) {
    const s = toStatus(state) ?? "pending"
    out.set(s, (out.get(s) ?? 0) + n)
  }
  const order: Status[] = ["completed", "running", "pending", "failed", "cancelled", "skipped"]
  return order.filter((s) => out.get(s)).map((s) => [s, out.get(s)!])
}
