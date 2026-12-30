// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { ConnectionStore, userOf } from "./connections"

const codec = { encrypt: (s: string) => Buffer.from(s).reverse(), decrypt: (b: Buffer) => Buffer.from(b).reverse().toString() }
const store = () => new ConnectionStore(mkdtempSync(join(tmpdir(), "conn-")), codec)

describe("ConnectionStore", () => {
  it("keeps servers and their tokens apart, tokens encrypted", () => {
    const s = store()
    const c = s.save({ name: "Team", url: "https://catena.example.org", auth: "token" })
    s.setSecret(c.id, { token: "abc" })
    expect(s.servers()).toEqual([c])
    expect(s.secret(c.id)).toEqual({ token: "abc" })
    expect(s.describe(c)).toMatchObject({ signedIn: true, kind: "server" })
    expect(JSON.stringify(s.describe(c))).not.toContain("abc")
  })
  it("counts an expired sign-in as signed in only while it can refresh", () => {
    const s = store()
    const c = s.save({ name: "SSO", url: "https://x", auth: "oidc" })
    s.setSecret(c.id, { access_token: "t", expires_at: 100 })
    expect(s.describe(c, 1000).signedIn).toBe(false)
    s.setSecret(c.id, { access_token: "t", expires_at: 100, refresh_token: "r" })
    expect(s.describe(c, 1000).signedIn).toBe(true)
  })
  it("forgets the token with the server", () => {
    const s = store()
    const c = s.save({ name: "Team", url: "https://x", auth: "token" })
    s.setSecret(c.id, { token: "abc" })
    s.remove(c.id)
    expect(s.servers()).toEqual([])
    expect(s.secret(c.id)).toBeNull()
  })
  it("reads who signed in from the token", () => {
    const jwt = `x.${Buffer.from(JSON.stringify({ preferred_username: "alice@example.org" })).toString("base64url")}.y`
    expect(userOf(jwt)).toBe("alice@example.org")
    expect(userOf("nonsense")).toBeUndefined()
  })
})
