// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from "vitest"
import { addChangelogLine, newestBundlable, nextSupports, setPin } from "./pin.mjs"

const release = (tag, { draft = false, prerelease = false, targets } = {}) => {
  const v = tag.replace(/^v/, "")
  const all = ["linux-x64.tar.gz", "darwin-arm64.tar.gz", "darwin-x64.tar.gz", "win-x64.zip"]
  return {
    tag_name: tag,
    draft,
    prerelease,
    assets: (targets ?? all).map((t) => ({ name: `catena-sidecar-${v}-${t}` })),
  }
}

describe("newestBundlable", () => {
  it("picks the highest version, not the most recently published", () => {
    expect(newestBundlable([release("v0.6.1"), release("v0.7.1"), release("v0.7.0")])).toBe("0.7.1")
  })
  it("skips releases missing a frozen build, drafts and prereleases", () => {
    const rs = [
      release("v0.7.1"),
      release("v0.7.2", { targets: ["linux-x64.tar.gz", "darwin-x64.tar.gz", "win-x64.zip"] }),
      release("v0.8.0", { draft: true }),
      release("v0.8.0-rc.1", { prerelease: true }),
    ]
    expect(newestBundlable(rs)).toBe("0.7.1")
  })
  it("returns null when nothing qualifies", () => {
    expect(newestBundlable([release("v0.6.1", { targets: [] })])).toBeNull()
  })
})

describe("nextSupports", () => {
  it("keeps the range when the new catena is inside it", () => {
    expect(nextSupports(">=0.6.2 <0.8.0", "0.7.2")).toBe(">=0.6.2 <0.8.0")
  })
  it("moves the upper bound to the next minor version", () => {
    expect(nextSupports(">=0.6.2 <0.8.0", "0.8.0")).toBe(">=0.6.2 <0.9.0")
    expect(nextSupports(">=0.6.2 <0.8.0", "0.10.1")).toBe(">=0.6.2 <0.11.0")
  })
})

describe("setPin", () => {
  const pkg = `{\n  "name": "catena-app",\n  "catena": {\n    "version": "0.7.1",\n    "supports": ">=0.6.2 <0.8.0"\n  },\n  "x": 1\n}\n`
  it("changes only the pin", () => {
    const out = setPin(pkg, "0.8.0", ">=0.6.2 <0.9.0")
    expect(out).toBe(pkg.replace("0.7.1", "0.8.0").replace("<0.8.0", "<0.9.0"))
  })
})

describe("addChangelogLine", () => {
  const log = "# Changelog\n\n## 0.1.0 – 2026-12-17\n\nThe first release.\n"
  it("adds an Unreleased section above the newest release", () => {
    expect(addChangelogLine(log, "Bundles catena 0.7.2 (was 0.7.1)")).toBe(
      "# Changelog\n\n## Unreleased\n\n### Changed\n- Bundles catena 0.7.2 (was 0.7.1)\n\n## 0.1.0 – 2026-12-17\n\nThe first release.\n",
    )
  })
  it("adds to an existing Changed list", () => {
    const withUnreleased = "# Changelog\n\n## Unreleased\n\n### Changed\n- Something\n\n## 0.1.0 – 2026-12-17\n"
    expect(addChangelogLine(withUnreleased, "Bundles catena 0.8.0 (was 0.7.2)")).toBe(
      "# Changelog\n\n## Unreleased\n\n### Changed\n- Bundles catena 0.8.0 (was 0.7.2)\n- Something\n\n## 0.1.0 – 2026-12-17\n",
    )
  })
  it("adds a Changed list to an Unreleased section without one", () => {
    const withAdded = "# Changelog\n\n## Unreleased\n\n### Added\n- A thing\n\n## 0.1.0 – 2026-12-17\n"
    expect(addChangelogLine(withAdded, "Bundles catena 0.8.0 (was 0.7.2)")).toBe(
      "# Changelog\n\n## Unreleased\n\n### Changed\n- Bundles catena 0.8.0 (was 0.7.2)\n\n### Added\n- A thing\n\n## 0.1.0 – 2026-12-17\n",
    )
  })
})
