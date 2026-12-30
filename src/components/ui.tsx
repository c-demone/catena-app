// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
import type { Status } from "@c-demone/canvas"
import { GLYPH, toStatus } from "../adapter"

/** A status: its glyph in its colour, and optionally its name. Never colour alone. */
export function StatusMark({ status, state, label }: { status?: Status; state?: string | null; label?: boolean | string }) {
  const s = status ?? toStatus(state) ?? "pending"
  return (
    <span className={`s-${s}`} title={state ?? s}>
      <span aria-hidden="true">{GLYPH[s]}</span>
      {label ? <span style={{ marginLeft: 6 }}>{label === true ? s : label}</span> : <span className="sr-only">{s}</span>}
    </span>
  )
}

/** "3m 12s", "1h 04m" */
export function duration(seconds: number | null | undefined): string {
  if (seconds == null || seconds < 0) return "–"
  const s = Math.round(seconds)
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, "0")}s`
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`
}

/** "just now", "5 min ago", "yesterday 14:02", "Dec 3 09:15" */
export function when(epoch: number | null | undefined, now = Date.now() / 1000): string {
  if (!epoch) return "–"
  const d = now - epoch
  if (d < 45) return "just now"
  if (d < 3600) return `${Math.round(d / 60)} min ago`
  const date = new Date(epoch * 1000)
  const time = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  if (d < 86400 && new Date(now * 1000).getDate() === date.getDate()) return `today ${time}`
  if (d < 2 * 86400) return `yesterday ${time}`
  return `${date.toLocaleDateString([], { month: "short", day: "numeric" })} ${time}`
}

const paths: Record<string, string> = {
  projects: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18",
  runs: "M4 6h16M4 12h10M4 18h6",
  clusters: "M6 4h12a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM6 14h12a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2a2 2 0 0 1 2-2zM8 7h.01M8 17h.01",
  connections: "M7 7a4 4 0 0 1 4-4h2M17 17a4 4 0 0 1-4 4h-2M9 12h6M5 10l-2 2 2 2M19 10l2 2-2 2",
  sun: "M12 4V2M12 22v-2M4 12H2M22 12h-2M5.6 5.6 4.2 4.2M19.8 19.8l-1.4-1.4M5.6 18.4l-1.4 1.4M19.8 4.2l-1.4 1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
  moon: "M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z",
}

export function Icon({ name, size = 22 }: { name: keyof typeof paths | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
      {name === "runs" && <circle cx="19" cy="17" r="2" />}
    </svg>
  )
}
