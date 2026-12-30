// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// Signing in to a team server with its identity provider: authorization code +
// PKCE in the system browser, with the answer coming back to a one-time
// listener on 127.0.0.1 (RFC 8252). Works with any OIDC provider that allows a
// loopback redirect for a public client: Entra ID, Okta, Keycloak, Auth0…
import { createHash, randomBytes } from "node:crypto"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"

export interface OidcConfig { issuer: string; client_id: string; scopes?: string }
export interface Tokens { access_token: string; refresh_token?: string; id_token?: string; expires_at: number }

const b64url = (b: Buffer) => b.toString("base64url")

async function discover(issuer: string) {
  const res = await fetch(issuer.replace(/\/$/, "") + "/.well-known/openid-configuration")
  if (!res.ok) throw new Error(`Couldn't reach the identity provider (${issuer}): ${res.status}`)
  return (await res.json()) as { authorization_endpoint: string; token_endpoint: string; end_session_endpoint?: string }
}

function scopesOf(cfg: OidcConfig) {
  const s = new Set((cfg.scopes || "openid profile email").split(/\s+/).filter(Boolean))
  s.add("openid")
  s.add("offline_access")  // a refresh token, so the app can stay signed in
  return [...s].join(" ")
}

async function tokenRequest(endpoint: string, body: Record<string, string>): Promise<Tokens> {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  })
  const json = (await res.json().catch(() => ({}))) as Record<string, any>
  if (!res.ok) throw new Error(json.error_description || json.error || `sign-in failed (${res.status})`)
  return {
    access_token: json.access_token,
    refresh_token: json.refresh_token,
    id_token: json.id_token,
    expires_at: Date.now() / 1000 + Number(json.expires_in ?? 300),
  }
}

/** Opens the provider's sign-in page with `open` and resolves once the browser comes back. */
export async function signIn(cfg: OidcConfig, open: (url: string) => Promise<void>, timeoutMs = 300_000): Promise<Tokens> {
  const meta = await discover(cfg.issuer)
  const verifier = b64url(randomBytes(32))
  const challenge = b64url(createHash("sha256").update(verifier).digest())
  const state = b64url(randomBytes(16))

  let redirect = ""
  const code = await new Promise<string>((resolve, reject) => {
    const server = createServer((req, res) => {
      const u = new URL(req.url ?? "/", "http://127.0.0.1")
      if (u.pathname !== "/callback") { res.writeHead(404).end(); return }
      const err = u.searchParams.get("error")
      const ok = !err && u.searchParams.get("state") === state && u.searchParams.get("code")
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
      res.end(page(ok ? "You're signed in" : "Sign-in didn't complete",
        ok ? "You can close this tab and go back to catena." : (u.searchParams.get("error_description") || err || "Try again from catena.")))
      done()
      if (ok) resolve(u.searchParams.get("code")!)
      else reject(new Error(u.searchParams.get("error_description") || err || "sign-in failed"))
    })
    const timer = setTimeout(() => { done(); reject(new Error("Sign-in timed out")) }, timeoutMs)
    const done = () => { clearTimeout(timer); server.close() }
    server.listen(0, "127.0.0.1", () => {
      redirect = `http://127.0.0.1:${(server.address() as AddressInfo).port}/callback`
      const q = new URLSearchParams({
        response_type: "code", client_id: cfg.client_id, redirect_uri: redirect, scope: scopesOf(cfg),
        state, code_challenge: challenge, code_challenge_method: "S256",
      })
      open(`${meta.authorization_endpoint}?${q}`).catch((e) => { done(); reject(e) })
    })
  })
  return tokenRequest(meta.token_endpoint, {
    grant_type: "authorization_code", client_id: cfg.client_id, code, redirect_uri: redirect, code_verifier: verifier,
  })
}

export async function refresh(cfg: OidcConfig, refreshToken: string): Promise<Tokens> {
  const meta = await discover(cfg.issuer)
  const t = await tokenRequest(meta.token_endpoint, {
    grant_type: "refresh_token", client_id: cfg.client_id, refresh_token: refreshToken, scope: scopesOf(cfg),
  })
  return { ...t, refresh_token: t.refresh_token ?? refreshToken }
}

function page(title: string, text: string) {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!)
  return `<!doctype html><meta charset="utf-8"><title>catena</title>
<body style="font:15px Inter,system-ui,sans-serif;background:#0a0c10;color:#e6eaf0;display:grid;place-items:center;height:100vh;margin:0">
<div style="background:#10141b;border:1px solid #1e2530;border-radius:12px;padding:32px 40px;text-align:center">
<h1 style="font-size:20px;margin:0 0 8px">${esc(title)}</h1><p style="color:#8a9aab;margin:0">${esc(text)}</p></div>`
}
