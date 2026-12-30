// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
import { useApp } from "../store"
import { Helix } from "./Loading"

/** What's wrong with the open connection, and the one thing to do about it. */
export function Problem() {
  const { error, opened, opening, active, open, go, status } = useApp()
  if (opening) return <div className="connecting" role="status"><Helix size={120} label={status} /><span>{status}…</span></div>
  if (opened && !opened.compat.ok) {
    return <div className="scroll"><div className="banner bad narrow"><span className="s-failed">×</span><div>{opened.compat.message}</div></div></div>
  }
  if (!error) return null
  const action = error.code === "sign_in" || error.code === "token"
    ? <button className="btn primary" onClick={() => go({ name: "connections" })}>{error.code === "token" ? "Enter its token" : "Sign in"}</button>
    : <button className="btn" onClick={() => void open(active)}>Try again</button>
  return (
    <div className="scroll">
      <div className="banner bad narrow">
        <span className="s-failed">×</span>
        <div style={{ flex: 1 }}>
          <div style={{ whiteSpace: "pre-wrap" }}>{error.message}</div>
          <div style={{ marginTop: 10 }}>{action}</div>
        </div>
      </div>
    </div>
  )
}
