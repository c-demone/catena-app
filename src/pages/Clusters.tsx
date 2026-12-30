// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// The clusters the open connection knows: add one, test it step by step, keep its token.
import { useState } from "react"
import { CatenaError, type ClusterInfo, type ClusterProfile, type ClusterTest } from "../../vendor/catena-client"
import { Busy } from "../components/progress"
import { useApp } from "../store"

type Draft = ClusterProfile & { name: string }

const BLANK: Draft = { name: "", api_host: "", api_port: "6820", api_proto: "http", api_version: "", auth: "token", user: "" }

/** Fields left empty are left out, so catena's defaults apply. */
function clean(d: Draft): Draft {
  return Object.fromEntries(Object.entries(d).filter(([, v]) => v !== "" && v != null)) as Draft
}

export function Clusters() {
  const { clusters, loadClusters, client, opened, cluster, setCluster } = useApp()
  const [editing, setEditing] = useState<{ draft: Draft; isNew: boolean } | null>(null)
  const team = opened?.connection.kind === "server"

  return (
    <>
      <div className="pagehead">
        <h1>Clusters</h1>
        <span className="muted" style={{ fontSize: 13 }}>{team ? `on ${opened?.connection.name}` : "on this computer"}</span>
        <span className="spacer" />
        {!editing && <button className="btn primary" onClick={() => setEditing({ draft: { ...BLANK }, isNew: true })}>Add cluster</button>}
      </div>
      <div className="scroll">
        <div className="wide">
          {editing && client && (
            <ClusterForm key={editing.draft.name || "new"} initial={editing.draft} isNew={editing.isNew}
              onDone={async (name) => { setEditing(null); await loadClusters(); if (name) setCluster(name) }} />
          )}
          {clusters.length === 0 && !editing && (
            <div className="empty">
              <h2>No clusters yet</h2>
              <p>Add the Slurm cluster you run on: its slurmrestd address and how to sign in. The connection test tells you what's missing.</p>
            </div>
          )}
          {clusters.length > 0 && (
            <div className="cards top">
              {clusters.map((c) => (
                <ClusterCard key={c.name} c={c} picked={c.name === cluster}
                  onEdit={() => setEditing({ draft: { ...BLANK, ...(c as unknown as Draft) }, isNew: false })} />
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  )
}

function credentialText(c: ClusterInfo): { dot: string; text: string } {
  const cr = c.credential
  if (c.backend !== "slurm") return { dot: "ok", text: "runs on this computer" }
  if (cr.kind === "scontrol") return { dot: "ok", text: "token from scontrol" }
  if (cr.kind === "oidc") return { dot: cr.stored ? "ok" : "warn", text: cr.stored ? "your sign-in" : "needs your sign-in" }
  if (cr.stored === null) return { dot: "", text: cr.kind }
  if (!cr.stored) return { dot: "warn", text: "no token stored" }
  if (cr.expired) return { dot: "bad", text: "token expired" }
  if (cr.expires) return { dot: "ok", text: `token until ${new Date(cr.expires * 1000).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}` }
  return { dot: "ok", text: "token stored" }
}

function ClusterCard({ c, picked, onEdit }: { c: ClusterInfo; picked: boolean; onEdit: () => void }) {
  const { client, loadClusters, opened } = useApp()
  const [test, setTest] = useState<ClusterTest | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const cred = credentialText(c)
  const team = opened?.connection.kind === "server"
  const p = c as ClusterInfo & ClusterProfile
  const canToken = c.backend === "slurm" && !team && p.auth !== "scontrol"

  const act = async (what: string, fn: () => Promise<unknown>) => {
    setBusy(what); setMsg(null)
    try { await fn() } catch (e) { setMsg(e instanceof CatenaError ? e.message : String(e)) }
    setBusy(null)
  }

  return (
    <div className="card">
      <div className="row">
        <span className={`dot ${cred.dot}`} aria-hidden="true" />
        <h2>{c.name}</h2>
        {picked && <span className="chip">picked</span>}
      </div>
      <div className="muted mono" style={{ fontSize: 12, marginTop: 6 }}>
        {p.api_host ? `${p.api_proto ?? "http"}://${p.api_host}:${p.api_port ?? 6820}` : "this computer"}
        {p.api_version ? ` · API ${p.api_version}` : ""}{p.user ? ` · as ${p.user}` : ""}{p.identity ? ` · ${p.identity}` : ""}
      </div>
      <div style={{ fontSize: 13, marginTop: 6 }}>{cred.text}</div>

      {test && <TestResult test={test} />}
      {test?.suggested_version && test.suggested_version !== p.api_version && (
        <button className="btn" style={{ marginTop: 10 }} disabled={!!busy}
          onClick={() => void act("version", async () => {
            const { name: _n, backend: _b, remote: _r, credential: _c, ...profile } = c
            await client!.saveCluster(c.name, { ...(profile as ClusterProfile), api_version: test.suggested_version! })
            await loadClusters()
            setTest(await client!.testCluster(c.name))
          })}>
          Use API {test.suggested_version}
        </button>
      )}

      {token !== null && (
        <div style={{ marginTop: 12 }}>
          <label className="field">
            {p.auth === "oidc" ? "Sign-in token from your identity provider" : "Slurm token: the output of scontrol token on the cluster"}
            <textarea rows={3} value={token} onChange={(e) => setToken(e.target.value)} placeholder="SLURM_JWT=eyJ…" spellCheck={false} autoFocus />
          </label>
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn primary" disabled={!token.trim() || !!busy}
              onClick={() => void act("token", async () => { await client!.storeClusterToken(c.name, token); setToken(null); await loadClusters() })}>
              Keep in the keychain
            </button>
            <button className="btn" onClick={() => setToken(null)}>Cancel</button>
          </div>
        </div>
      )}
      {team && c.backend === "slurm" && <p className="muted" style={{ fontSize: 12, margin: "10px 0 0" }}>On a team server, jobs run as your own Slurm account; your administrator manages this cluster.</p>}

      {msg && <div className="banner bad" style={{ marginTop: 12 }}><span className="s-failed">×</span>{msg}</div>}

      {confirmRemove
        ? <div className="row" style={{ marginTop: 14, flexWrap: "wrap" }}>
            <span style={{ fontSize: 13 }}>Remove {c.name}? Its runs stay in the list.</span>
            <button className="btn danger" onClick={() => void act("remove", async () => { await client!.removeCluster(c.name); await loadClusters() })}>Remove</button>
            <button className="btn" onClick={() => setConfirmRemove(false)}>Keep</button>
          </div>
        : <div className="row" style={{ marginTop: 14, flexWrap: "wrap" }}>
            <button className="btn" disabled={!!busy} onClick={() => void act("test", async () => setTest(await client!.testCluster(c.name)))}>
              <Busy busy={busy === "test"} idle="Test connection" working="Testing" />
            </button>
            <button className="btn" onClick={onEdit}>Edit</button>
            {canToken && token === null && <button className="btn" onClick={() => setToken("")}>{c.credential.stored ? "Replace token" : "Add token"}</button>}
            {canToken && token === null && c.credential.stored && <button className="btn" disabled={!!busy}
              onClick={() => void act("forget", async () => { await client!.forgetClusterToken(c.name); await loadClusters() })}>Forget token</button>}
            <span style={{ flex: 1 }} />
            <button className="link" style={{ fontSize: 12, color: "var(--muted)" }} onClick={() => setConfirmRemove(true)}>Remove</button>
          </div>}
    </div>
  )
}

function TestResult({ test }: { test: ClusterTest }) {
  return (
    <>
      <ul className="steps" aria-label="Connection test">
        {test.steps.map((s) => (
          <li key={s.step}>
            <span className={s.ok === true ? "s-completed" : s.ok === false ? "s-failed" : "s-skipped"} aria-label={s.ok === true ? "passed" : s.ok === false ? "failed" : "not checked"}>
              {s.ok === true ? "✓" : s.ok === false ? "×" : "–"}
            </span>
            <span>{s.step}</span>
            <span className="detail">{s.detail}</span>
          </li>
        ))}
      </ul>
      <p style={{ fontSize: 13, margin: "10px 0 0" }} className={test.ok ? "s-completed" : "s-failed"}>
        {test.ok ? `Ready${test.user ? `: jobs run as ${test.user}` : ""}${test.partitions.length ? ` · partitions ${test.partitions.join(", ")}` : ""}` : "Not ready yet: fix the step marked ×, then test again."}
      </p>
    </>
  )
}

function ClusterForm({ initial, isNew, onDone }: { initial: Draft; isNew: boolean; onDone: (name?: string) => void }) {
  const { client } = useApp()
  const [d, setD] = useState<Draft>(initial)
  const [test, setTest] = useState<ClusterTest | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const set = (k: keyof Draft) => (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value })

  const run = async (what: string, fn: () => Promise<void>) => {
    setBusy(what); setMsg(null)
    try { await fn() } catch (e) { setMsg(e instanceof CatenaError ? e.message : String(e)) }
    setBusy(null)
  }
  const profile = () => {
    const { name: _n, ...rest } = clean(d)
    const { backend: _b, remote: _r, credential: _c, ...p } = rest as Draft & Partial<ClusterInfo>
    return p as ClusterProfile
  }

  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <h2>{isNew ? "Add a cluster" : `Edit ${initial.name}`}</h2>
      <h3>Where</h3>
      <div className="grid2">
        <label className="field">Name<input value={d.name} onChange={set("name")} disabled={!isNew} placeholder="hpc" /></label>
        <label className="field">API version<input value={d.api_version ?? ""} onChange={set("api_version")} placeholder="the test suggests one" /></label>
      </div>
      <div className="grid3" style={{ marginTop: 14 }}>
        <label className="field">slurmrestd host<input value={d.api_host} onChange={set("api_host")} placeholder="slurm.example.org" /></label>
        <label className="field">Port<input value={d.api_port ?? ""} onChange={set("api_port")} /></label>
        <label className="field">Protocol<select value={d.api_proto ?? "http"} onChange={set("api_proto")}><option>http</option><option>https</option></select></label>
      </div>
      <h3>Sign-in</h3>
      <div className="grid2">
        <label className="field">How catena signs in
          <select value={d.auth ?? "token"} onChange={set("auth")}>
            <option value="token">A Slurm token (scontrol token)</option>
            <option value="scontrol">scontrol on this computer</option>
            <option value="oidc">Your organisation's sign-in</option>
          </select>
        </label>
        <label className="field">Slurm user<input value={d.user ?? ""} onChange={set("user")} placeholder="your account on the cluster" /></label>
      </div>
      <h3>Files</h3>
      <div className="grid2">
        <label className="field">Work directory<input value={d.work_dir ?? ""} onChange={set("work_dir")} placeholder="/scratch/you/catena" /></label>
        <label className="field">SSH to the cluster <span className="hint">for logs and outputs; optional</span><input value={d.ssh_files ?? ""} onChange={set("ssh_files")} placeholder="you@login.example.org" /></label>
      </div>

      {test && <TestResult test={test} />}
      {test?.suggested_version && test.suggested_version !== d.api_version && (
        <button className="btn" style={{ marginTop: 10 }} onClick={() => setD({ ...d, api_version: test.suggested_version! })}>Use API {test.suggested_version}</button>
      )}
      {msg && <div className="banner bad" style={{ marginTop: 12 }}><span className="s-failed">×</span>{msg}</div>}

      <div className="row" style={{ marginTop: 16 }}>
        <button className="btn" disabled={!d.api_host || !!busy} onClick={() => void run("test", async () => setTest(await client!.testCluster(profile())))}>
          <Busy busy={busy === "test"} idle="Test connection" working="Testing" />
        </button>
        <span style={{ flex: 1 }} />
        <button className="btn" onClick={() => onDone()}>Cancel</button>
        <button className="btn primary" disabled={!d.name || !d.api_host || !!busy}
          onClick={() => void run("save", async () => {
            if (isNew) await client!.addCluster({ ...profile(), name: d.name })
            else await client!.saveCluster(d.name, profile())
            onDone(d.name)
          })}>
          {isNew ? "Add cluster" : "Save"}
        </button>
      </div>
    </div>
  )
}
