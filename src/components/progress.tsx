// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// Progress, in the style of Rubix's apply panel: a thin bar that fills cyan to violet
// while a run works and turns green when it's done, with "12/18 · 67%" beside it, and a
// spinner wherever the app is waiting. Colour is never the only signal: the header names
// the state, and the bar is a labelled progressbar.
import type { Status } from "@c-demone/canvas"
import { toStatus } from "../adapter"

export interface Tally {
  completed: number
  running: number
  pending: number
  failed: number
  cancelled: number
  skipped: number
  total: number
}

const EMPTY: Tally = { completed: 0, running: 0, pending: 0, failed: 0, cancelled: 0, skipped: 0, total: 0 }

function add(t: Tally, s: Status, n: number): Tally {
  return { ...t, [s]: t[s] + n, total: t.total + n }
}

/** Jobs' states (null = not started) to how many are in each status. */
export function tally(states: (string | null | undefined)[]): Tally {
  return states.reduce<Tally>((t, s) => add(t, toStatus(s) ?? "pending", 1), EMPTY)
}

/** A run's counts per Slurm state (GET /runs/{id}) to a tally. */
export function tallyCounts(counts: Record<string, number> | undefined): Tally {
  return Object.entries(counts ?? {}).reduce<Tally>((t, [state, n]) => add(t, toStatus(state) ?? "pending", n), EMPTY)
}

/** GET /runs only says how many jobs there are and how many completed. */
export function tallyDone(completed: number, total: number): Tally {
  return { ...EMPTY, completed, pending: Math.max(0, total - completed), total }
}

/** Jobs that have ended, one way or another. */
export const ended = (t: Tally) => t.completed + t.failed + t.cancelled + t.skipped

export type RunStatus = "RUNNING" | "COMPLETED" | "FAILED" | "CANCELLED" | "UNKNOWN"

export function headline(t: Tally, status: RunStatus): string {
  if (status === "COMPLETED") return "Finished"
  if (status === "FAILED") return t.failed ? `Failed: ${t.failed} job${t.failed === 1 ? "" : "s"}` : "Failed"
  if (status === "CANCELLED") return "Cancelled"
  if (t.running) return `Running ${t.running} of ${t.total} job${t.total === 1 ? "" : "s"}`
  return "Waiting for the cluster"
}

export function Spinner({ size = 14, label = "Working" }: { size?: number; label?: string }) {
  return (
    <svg className="spinner" width={size} height={size} viewBox="0 0 16 16" role="status" aria-label={label}>
      <circle cx="8" cy="8" r="6" className="track" />
      <path d="M8 2a6 6 0 0 1 6 6" className="arc" />
    </svg>
  )
}

/** A button's words, with a spinner while it works. */
export function Busy({ busy, idle, working }: { busy: boolean; idle: string; working: string }) {
  return busy ? <span className="busy"><Spinner size={12} label={working} />{working}…</span> : <>{idle}</>
}

const pct = (n: number, t: Tally) => (t.total ? (100 * n) / t.total : 0)

export function Progress({ t, status, compact = false }: { t: Tally; status: RunStatus; compact?: boolean }) {
  const done = ended(t)
  const percent = t.total ? Math.round((100 * done) / t.total) : 0
  const working = status === "RUNNING" || status === "UNKNOWN"
  const dot = status === "COMPLETED" ? "ok" : status === "FAILED" ? "bad" : status === "CANCELLED" ? "cancelled" : ""
  const bar = (
    <div className={`bar ${compact ? "compact" : ""} ${working ? "working" : ""}`}
      role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}
      aria-label={`${headline(t, status)}: ${done} of ${t.total} jobs ended`}>
      <span className="seg-done" style={{ width: `${pct(t.completed, t)}%` }} />
      <span className="seg-skipped" style={{ width: `${pct(t.skipped, t)}%` }} />
      <span className="seg-cancelled" style={{ width: `${pct(t.cancelled, t)}%` }} />
      <span className="seg-failed" style={{ width: `${pct(t.failed, t)}%` }} />
      <span className="seg-running" style={{ width: `${pct(t.running, t)}%` }} />
    </div>
  )
  if (compact) {
    return (
      <div className="progress compact">
        {bar}
        <span className="figures">{done}/{t.total}</span>
      </div>
    )
  }
  return (
    <div className="progress">
      <div className="progress-head">
        {working ? <Spinner /> : <span className={`dot ${dot}`} aria-hidden="true" />}
        <span>{headline(t, status)}</span>
        <span className="figures">{done}/{t.total} · {percent}%</span>
      </div>
      {bar}
    </div>
  )
}
