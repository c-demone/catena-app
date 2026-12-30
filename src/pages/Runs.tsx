// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState } from "react"
import type { RunSummary } from "../../vendor/catena-client"
import { Progress, Spinner, tallyCounts, tallyDone } from "../components/progress"
import { duration, StatusMark, when } from "../components/ui"
import { useApp } from "../store"

// GET /runs sends job_count and completed; GET /runs/{id} sends counts per state
export type Listed = RunSummary & { job_count?: number; completed?: number }

export function Jobs({ r }: { r: Listed }) {
  const t = r.counts ? tallyCounts(r.counts) : r.job_count != null ? tallyDone(r.completed ?? 0, r.job_count) : null
  if (!t || !t.total) return <span className="muted">–</span>
  return <Progress t={t} status={r.status} compact />
}

/** A run's state: a spinner while it runs, its glyph after. */
export function RunMark({ r }: { r: RunSummary }) {
  return r.status === "RUNNING" ? <Spinner label="running" /> : <StatusMark state={r.status === "UNKNOWN" ? "PENDING" : r.status} />
}

export function Runs() {
  const { client, cluster, go } = useApp()
  const [runs, setRuns] = useState<RunSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!client) return
    let alive = true
    // GET /runs gives each run's state as last stored; a run's own endpoint asks
    // Slurm, so the runs still marked running are refreshed one by one
    const load = async () => {
      try {
        const list: Listed[] = await client.runs(100)
        const live = list.filter((r) => r.status === "RUNNING").slice(0, 12)
        const fresh = await Promise.all(live.map((r) => client.run(r.run_id).then((d) => d.run).catch(() => r)))
        const byId = new Map(fresh.map((r) => [r.run_id, r]))
        if (alive) { setRuns(list.map((r) => byId.get(r.run_id) ?? r)); setError(null) }
      } catch (e) { if (alive) setError(String((e as Error).message ?? e)) }
    }
    void load()
    const t = setInterval(load, 5000)
    return () => { alive = false; clearInterval(t) }
  }, [client])

  const shown = (runs ?? []).filter((r) => !cluster || (r.cluster_profile ?? r.profile) === cluster)
  const now = Date.now() / 1000

  return (
    <>
      <div className="pagehead">
        <h1>Runs</h1>
        {cluster && <span className="chip">{cluster}</span>}
        <span className="spacer" />
        <span className="muted" style={{ fontSize: 12 }}>Updates every 5 s</span>
      </div>
      <div className="scroll">
        <div className="wide">
        {error && <div className="banner bad"><span className="s-failed">×</span>{error}</div>}
        {runs && shown.length === 0 && (
          <div className="empty">
            <h2>No runs {cluster ? `on ${cluster}` : "yet"}</h2>
            <p>Start one from a terminal with <span className="mono">catena run pipeline.yml</span>; it shows up here and you can follow it live.</p>
          </div>
        )}
        {shown.length > 0 && (
          <table className="list">
            <thead>
              <tr><th></th><th>Run</th><th>Pipeline</th><th className="opt">Cluster</th><th className="opt">Started</th><th>Took</th><th>Jobs</th></tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.run_id} tabIndex={0} onClick={() => go({ name: "run", id: r.run_id })}
                  onKeyDown={(e) => e.key === "Enter" && go({ name: "run", id: r.run_id })}>
                  <td style={{ width: 28 }}><RunMark r={r} /></td>
                  <td className="mono">{r.run_id}</td>
                  <td>{r.manifest?.split(/[\\/]/).pop() ?? "–"}</td>
                  <td className="opt">{r.cluster_profile ?? r.profile}</td>
                  <td className="muted opt">{when(r.submitted, now)}</td>
                  <td className="muted">{duration((r.finished ?? now) - r.submitted)}</td>
                  <td className="jobs"><Jobs r={r} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        </div>
      </div>
    </>
  )
}
