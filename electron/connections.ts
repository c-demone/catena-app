// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// Connections live in <userData>/connections.json; their tokens in
// <userData>/secrets.json, encrypted with the OS keychain (Electron safeStorage).
import { randomUUID } from "node:crypto"
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import type { AuthKind, Connection } from "../shared/bridge"
import type { Tokens } from "./oidc"

export interface Stored {
  id: string
  name: string
  url: string
  auth: AuthKind
  oidc?: { issuer: string; client_id: string; scopes?: string }
  user?: string
}

export interface Secret extends Partial<Tokens> {
  /** a pasted catena token (auth: token) */
  token?: string
}

export interface Codec { encrypt(s: string): Buffer; decrypt(b: Buffer): string }

export const LOCAL_ID = "local"

export class ConnectionStore {
  constructor(private dir: string, private codec: Codec) {}

  private read<T>(file: string, fallback: T): T {
    try { return JSON.parse(readFileSync(join(this.dir, file), "utf8")) as T } catch { return fallback }
  }

  private write(file: string, data: unknown) {
    const path = join(this.dir, file)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path + ".tmp", JSON.stringify(data, null, 2), { mode: 0o600 })
    renameSync(path + ".tmp", path)
  }

  servers(): Stored[] { return this.read<Stored[]>("connections.json", []) }

  get(id: string): Stored | undefined { return this.servers().find((s) => s.id === id) }

  save(s: Omit<Stored, "id"> & { id?: string }): Stored {
    const all = this.servers()
    const stored = { ...s, id: s.id ?? randomUUID() } as Stored
    const i = all.findIndex((x) => x.id === stored.id)
    if (i >= 0) all[i] = stored
    else all.push(stored)
    this.write("connections.json", all)
    return stored
  }

  remove(id: string) {
    this.write("connections.json", this.servers().filter((s) => s.id !== id))
    this.setSecret(id, null)
  }

  secret(id: string): Secret | null {
    const all = this.read<Record<string, string>>("secrets.json", {})
    if (!all[id]) return null
    try { return JSON.parse(this.codec.decrypt(Buffer.from(all[id], "base64"))) as Secret } catch { return null }
  }

  setSecret(id: string, s: Secret | null) {
    const all = this.read<Record<string, string>>("secrets.json", {})
    if (s) all[id] = this.codec.encrypt(JSON.stringify(s)).toString("base64")
    else delete all[id]
    this.write("secrets.json", all)
  }

  /** What the window sees: never a token. */
  describe(s: Stored, now = Date.now() / 1000): Connection {
    const sec = this.secret(s.id)
    const signedIn = s.auth === "none" || !!sec?.token ||
      !!(sec?.access_token && ((sec.expires_at ?? 0) > now + 30 || sec.refresh_token))
    return { id: s.id, name: s.name, kind: "server", url: s.url, auth: s.auth, signedIn, user: s.user }
  }
}

/** The preferred_username (or name) of an ID or access token, for showing who's signed in. */
export function userOf(jwt: string | undefined): string | undefined {
  if (!jwt) return undefined
  try {
    const claims = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString())
    return claims.preferred_username ?? claims.upn ?? claims.email ?? claims.name ?? claims.sub
  } catch { return undefined }
}
