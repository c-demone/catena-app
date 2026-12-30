// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// Where catena runs: the catena inside the app, and team servers with their sign-in.
import { useState } from "react"
import { errorCode, type Connection } from "../../shared/bridge"
import { bridge } from "../bridge"
import { useApp } from "../store"

export function Connections() {
  const { connections, active, opened, info, refreshConnections, open } = useApp()
  const [adding, setAdding] = useState(false)

  return (
    <>
      <div className="pagehead">
        <h1>Connections</h1>
        <span className="spacer" />
        {!adding && info?.platform !== "browser" && <button className="btn primary" onClick={() => setAdding(true)}>Add team server</button>}
      </div>
      <div className="scroll">
        <div className="wide">
          {adding && <AddServer onDone={async (id) => { setAdding(false); await refreshConnections(); if (id) await open(id) }} />}
          <div className="cards top">
            {connections.map((c) => <ConnectionCard key={c.id} c={c} active={c.id === active} version={c.id === active ? opened?.version : undefined} />)}
          </div>
          {info && (
            <p className="muted" style={{ fontSize: 12, marginTop: 20 }}>
              catena-app {info.version} · bundles catena {info.catena.version} · works with servers running catena {info.catena.supports}
            </p>
          )}
        </div>
      </div>
    </>
  )
}

function ConnectionCard({ c, active, version }: { c: Connection; active: boolean; version?: string }) {
  const { open, refreshConnections, error, opened } = useApp()
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)

  const act = async (what: string, fn: () => Promise<unknown>, reopen = true) => {
    setBusy(what); setMsg(null)
    try {
      await fn()
      await refreshConnections()
      if (reopen) await open(c.id)
    } catch (e) { setMsg(errorCode(e).message) }
    setBusy(null)
  }

  const problem = active && error ? error.message : active && opened && !opened.compat.ok ? opened.compat.message : null
  const dot = active ? (problem ? "bad" : opened ? "ok" : "warn") : c.signedIn ? "" : "warn"

  return (
    <div className="card">
      <div className="row">
        <span className={`dot ${dot}`} aria-hidden="true" />
        <h2>{c.name}</h2>
        {active && <span className="chip">open</span>}
        <span style={{ flex: 1 }} />
        {!active && <button className="btn" onClick={() => void open(c.id)}>Open</button>}
      </div>
      <div className="muted" style={{ fontSize: 13, marginTop: 6 }}>
        {c.kind === "local"
          ? `The catena inside the app${version ? ` (${version})` : ""}: runs on clusters you add, as you.`
          : <><span className="mono">{c.url}</span>{version ? ` · catena ${version}` : ""}</>}
      </div>
      {c.kind === "server" && (
        <div style={{ fontSize: 13, marginTop: 6 }}>
          {c.auth === "oidc" && (c.signedIn ? <>Signed in{c.user ? <> as <b>{c.user}</b></> : ""} with your organisation's account</> : "Not signed in")}
          {c.auth === "token" && (c.signedIn ? "Token stored in the keychain" : "Needs the server's token")}
          {c.auth === "none" && "No sign-in needed"}
        </div>
      )}
      {problem && <div className="banner bad" style={{ marginTop: 12 }}><span className="s-failed">×</span><div style={{ whiteSpace: "pre-wrap" }}>{problem}</div></div>}
      {msg && <div className="banner bad" style={{ marginTop: 12 }}><span className="s-failed">×</span>{msg}</div>}

      {c.kind === "server" && (
        <div className="row" style={{ marginTop: 12, flexWrap: "wrap" }}>
          {c.auth === "oidc" && !c.signedIn && (
            <button className="btn primary" disabled={!!busy} onClick={() => void act("signin", () => bridge.signIn(c.id))}>
              {busy === "signin" ? "Finish in your browser…" : "Sign in"}
            </button>
          )}
          {c.auth === "token" && token === null && (
            <button className={`btn ${c.signedIn ? "" : "primary"}`} onClick={() => setToken("")}>{c.signedIn ? "Replace token" : "Enter token"}</button>
          )}
          {c.signedIn && c.auth !== "none" && (
            <button className="btn" disabled={!!busy} onClick={() => void act("signout", () => bridge.signOut(c.id), active)}>
              {c.auth === "oidc" ? "Sign out" : "Forget token"}
            </button>
          )}
          <span style={{ flex: 1 }} />
          {confirm
            ? <><span style={{ fontSize: 13 }}>Remove {c.name} from the app?</span>
                <button className="btn danger" onClick={() => void act("remove", async () => { await bridge.remove(c.id); if (active) await open("local") }, false)}>Remove</button>
                <button className="btn" onClick={() => setConfirm(false)}>Keep</button></>
            : <button className="link" style={{ fontSize: 12, color: "var(--muted)" }} onClick={() => setConfirm(true)}>Remove</button>}
        </div>
      )}
      {token !== null && (
        <div style={{ marginTop: 12 }}>
          <label className="field">The server's token, from whoever runs it
            <input type="password" value={token} onChange={(e) => setToken(e.target.value)} autoFocus />
          </label>
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn primary" disabled={!token.trim() || !!busy}
              onClick={() => void act("token", async () => { await bridge.setToken(c.id, token); setToken(null) })}>Save</button>
            <button className="btn" onClick={() => setToken(null)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  )
}

function AddServer({ onDone }: { onDone: (id?: string) => void }) {
  const [name, setName] = useState("")
  const [url, setUrl] = useState("https://")
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const add = async () => {
    setBusy(true); setMsg(null)
    try {
      const c = await bridge.add(name, url)
      onDone(c.id)
    } catch (e) { setMsg(errorCode(e).message) }
    setBusy(false)
  }
  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <h2>Add a team server</h2>
      <p className="muted" style={{ fontSize: 13, margin: "6px 0 14px" }}>A catena server your organisation runs. The app checks its version and how to sign in before adding it.</p>
      <div className="grid2">
        <label className="field">Address<input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://catena.example.org" autoFocus /></label>
        <label className="field">Name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Team server" /></label>
      </div>
      {msg && <div className="banner bad" style={{ marginTop: 12 }}><span className="s-failed">×</span><div style={{ whiteSpace: "pre-wrap" }}>{msg}</div></div>}
      <div className="row" style={{ marginTop: 16, justifyContent: "flex-end" }}>
        <button className="btn" onClick={() => onDone()}>Cancel</button>
        <button className="btn primary" disabled={busy || !/^https?:\/\/.+/.test(url)} onClick={() => void add()}>{busy ? "Checking…" : "Add"}</button>
      </div>
    </div>
  )
}
