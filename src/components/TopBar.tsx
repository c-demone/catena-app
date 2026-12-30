// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
import { useApp } from "../store"
import icon from "../../build/icon.svg"

/** Connection switcher, cluster picker, who is signed in. */
export function TopBar() {
  const { connections, active, opened, opening, error, clusters, cluster, open, setCluster, info } = useApp()
  const conn = connections.find((c) => c.id === active)
  const state = opening ? "warn" : error || (opened && !opened.compat.ok) ? "bad" : opened ? "ok" : ""
  const where = conn?.kind === "local" ? `catena ${opened?.version ?? info?.catena.version ?? ""}` : conn?.url?.replace(/^https?:\/\//, "")

  return (
    <header className="topbar">
      <span className="brand"><img src={icon} alt="" />catena</span>
      <label className="chip" title={where}>
        <span className={`dot ${state}`} aria-hidden="true" />
        <select aria-label="Connection" value={active} onChange={(e) => void open(e.target.value)}>
          {connections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <span style={{ color: "#8a9aab" }}>{where}</span>
      </label>
      {clusters.length > 0 && (
        <label className="chip">
          <span style={{ color: "#8a9aab" }}>Cluster</span>
          <select aria-label="Cluster" value={cluster} onChange={(e) => setCluster(e.target.value)}>
            <option value="">All clusters</option>
            {clusters.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
        </label>
      )}
      <span className="spacer" />
      {conn?.kind === "server" && conn.user && <span className="who">Signed in as <b>{conn.user}</b></span>}
    </header>
  )
}
