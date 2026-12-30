// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from "vitest"
import { ended, headline, tally, tallyCounts, tallyDone } from "./components/progress"

describe("tallies", () => {
  it("counts live job states, null as not started", () => {
    const t = tally(["COMPLETED", "REUSED", "RUNNING", null, "OUT_OF_MEMORY", "CANCELLED by 1000"])
    expect(t).toMatchObject({ completed: 2, running: 1, pending: 1, failed: 1, cancelled: 1, total: 6 })
    expect(ended(t)).toBe(4)
  })
  it("reads a run's counts", () => {
    expect(tallyCounts({ COMPLETED: 3, PENDING: 2, TIMEOUT: 1 })).toMatchObject({ completed: 3, pending: 2, failed: 1, total: 6 })
  })
  it("fills in from a list's job count", () => {
    expect(tallyDone(12, 18)).toMatchObject({ completed: 12, pending: 6, total: 18 })
  })
})

describe("headline", () => {
  it("names the state in words", () => {
    expect(headline(tally(["RUNNING", null]), "RUNNING")).toBe("Running 1 of 2 jobs")
    expect(headline(tally([null]), "RUNNING")).toBe("Waiting for the cluster")
    expect(headline(tally(["FAILED", "COMPLETED"]), "FAILED")).toBe("Failed: 1 job")
    expect(headline(tally(["COMPLETED"]), "COMPLETED")).toBe("Finished")
  })
})

import { tidy } from "./editor/messages"
describe("manifest check messages", () => {
  it("name the manifest, not catena's temporary file", () => {
    expect(tidy('mapping values are not allowed here in "/tmp/demo/.catena-api-x1y2.yml", line 19', "catena.yml"))
      .toBe("mapping values are not allowed here in catena.yml, line 19")
  })
})
