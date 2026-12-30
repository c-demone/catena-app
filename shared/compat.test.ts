// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from "vitest"
import { checkCompat } from "./compat"

const range = ">=0.6.2 <0.7.0"

describe("checkCompat", () => {
  it("accepts patch releases inside the range", () => {
    expect(checkCompat("0.6.2", range).ok).toBe(true)
    expect(checkCompat("0.6.9", range).ok).toBe(true)
  })
  it("judges development builds by the release they lead to", () => {
    expect(checkCompat("0.6.3.dev1", range).ok).toBe(true)
  })
  it("asks an older server to upgrade", () => {
    const v = checkCompat("0.5.1", range)
    expect(v).toMatchObject({ ok: false, why: "older" })
    expect(!v.ok && v.message).toContain("needs 0.6.2 or newer")
  })
  it("asks for a newer app when the server is ahead", () => {
    expect(checkCompat("0.7.0", range)).toMatchObject({ ok: false, why: "newer" })
  })
  it("says so when the server doesn't report a version", () => {
    expect(checkCompat(undefined, range)).toMatchObject({ ok: false, why: "unknown" })
  })
})
