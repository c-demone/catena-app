// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// Start a pipeline from the editor: pick the cluster, press Run, watch it in the run monitor.
// The manifest is saved first, so what runs is what's on screen. With a job selected on the
// canvas, "Run from <job>" reruns that job and everything after it, reusing the rest from
// the latest run of this manifest.
//
// On a Slurm cluster, the partition chips (C-146) pick where the run's jobs go: Default
// leaves it to each job and the cluster, a partition sends `partition` with Run and Run
// from, so every job that doesn't name its own partition goes there. The pick is kept per
// project and per cluster (src/partitions.ts), and the Run button on the project's card
// uses it too.
import { useState } from "react"
import { CatenaError } from "../../vendor/catena-client"
import { Busy } from "../components/progress"
import { PartitionPicker } from "../components/PartitionPicker"
import { partitionField, rememberPartition, rememberedPartition, supportsPartition } from "../partitions"
import { manifestCluster } from "../pipeline/manifest"
import { useApp } from "../store"


const key = (project: string) => `catena.runOn.${project}`

export function RunControl({ project, rel, text, selectedJob, save }: {
  project: string
  rel: string
  /** The manifest as it is now (unsaved edits included). */
  text: () => string
  selectedJob: string | null
  /** Saves the manifest; resolves once it's on disk. */
  save: () => Promise<void>
}) {
  const { client, clusters, opened, go } = useApp()
  const own = manifestCluster(text())
  const [pick, setPick] = useState<string>(() => localStorage.getItem(key(project)) ?? "")
  const [busy, setBusy] = useState<"all" | "from" | null>(null)
  const [error, setError] = useState<string | null>(null)
  const team = opened?.connection.kind === "server"
  // the picked cluster if it still exists, else the manifest's own
  const cluster = clusters.some((c) => c.name === pick) ? pick : ""
  const target = cluster || own || ""
  const known = !target || clusters.some((c) => c.name === target) || target === "local"

  // Partitions only mean something on Slurm, and only a catena 0.8.0 or newer reads them
  // (an older team server would drop the field and run on the default without a word).
  const slurm = clusters.find((c) => c.name === target)?.backend === "slurm"
  const withPartitions = slurm && supportsPartition(opened?.version)
  // This session's picks by cluster, over what's remembered, so the chips follow Run on:
  // switching cluster shows (and sends) the pick made for that cluster.
  const [partitions, setPartitions] = useState<Record<string, string>>({})
  const partition = target ? partitions[target] ?? rememberedPartition(project, target) : ""

  const choose = (v: string) => { setPick(v); localStorage.setItem(key(project), v) }
  const choosePartition = (p: string) => {
    setPartitions((m) => ({ ...m, [target]: p }))
    rememberPartition(project, target, p)
  }

  const start = async (from: string | null) => {
    if (!client) return
    setBusy(from ? "from" : "all"); setError(null)
    try {
      await save()
      // on this computer catena reads the file, so the run is tied to the project's manifest;
      // a team server gets the text (its scripts must be reachable from the cluster)
      const manifest = team ? { yaml: text() } : { path: `${project.replace(/[\\/]+$/, "")}/${rel}` }
      const run = await client.submit({
        ...manifest,
        ...(cluster ? { cluster } : {}),
        // nothing for Default, a non-Slurm cluster or a catena older than 0.8.0
        ...partitionField(partition, { slurm, version: opened?.version }),
        downstream: !!from,
        ...(from ? { only: [from], from_run: "latest" } : {}),
      })
      go({ name: "run", id: run.run_id })
    } catch (e) {
      setError(e instanceof CatenaError ? e.message : String((e as Error).message ?? e))
    }
    setBusy(null)
  }

  // "<cluster> · <partition>" for the buttons' tooltips
  const where = `${target}${withPartitions && partition ? ` · ${partition}` : ""}`

  return (
    <div className="run-control">
      <label className="run-on">
        <span>Run on</span>
        <select value={cluster} onChange={(e) => choose(e.target.value)} aria-label="Cluster to run on">
          <option value="">{own ? `${own} (as in the manifest)` : "the manifest's cluster"}</option>
          {clusters.filter((c) => c.name !== own).map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
        </select>
      </label>
      {withPartitions && client && (
        <PartitionPicker client={client} cluster={target} value={partition} onChange={choosePartition} disabled={!!busy} />
      )}
      {selectedJob && (
        <button className="btn" disabled={!!busy || !client} onClick={() => void start(selectedJob)}
          title={`Run ${selectedJob} and every job after it on ${where}; the jobs before it are reused from the latest run`}>
          <Busy busy={busy === "from"} idle={`Run from ${selectedJob}`} working="Starting" />
        </button>
      )}
      <button className="btn primary" disabled={!!busy || !client || !target} onClick={() => void start(null)}
        title={target ? `Save and run on ${where}` : "Set cluster_profile in the manifest, or pick a cluster"}>
        <Busy busy={busy === "all"} idle="Run" working="Starting" />
      </button>
      {!known && <span className="run-note" role="status">No cluster called {target} here: add it on the Clusters page or pick another.</span>}
      {error && <span className="run-note bad" role="alert" title={error}>{error}</span>}
    </div>
  )
}
