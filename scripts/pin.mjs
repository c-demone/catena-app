// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// The rules for moving the catena pin, kept apart from the script so they can be tested.
import semver from "semver"

// The frozen catena builds the app packs, one per installer target.
export const SIDECAR_TARGETS = ["linux-x64.tar.gz", "darwin-arm64.tar.gz", "darwin-x64.tar.gz", "win-x64.zip"]

// The newest catena release the app can bundle: published (not a draft or prerelease),
// with a frozen build for every target. GitHub's "latest release" is the most recently
// published one, not the highest version, so pick by version.
export function newestBundlable(releases) {
  const ok = releases.filter((r) => {
    if (r.draft || r.prerelease) return false
    const v = semver.valid(semver.clean(r.tag_name ?? ""))
    if (!v) return false
    const names = new Set((r.assets ?? []).map((a) => a.name))
    return SIDECAR_TARGETS.every((t) => names.has(`catena-sidecar-${v}-${t}`))
  })
  const versions = ok.map((r) => semver.clean(r.tag_name))
  return versions.length ? semver.rsort(versions)[0] : null
}

// The server range after bundling `version`. The lower bound stays; the upper bound
// moves to the next minor version when the new catena is outside the range, since
// catena only breaks its API in a new minor version.
export function nextSupports(supports, version) {
  if (semver.satisfies(version, supports)) return supports
  const min = semver.minVersion(supports)
  const upper = `${semver.major(version)}.${semver.minor(version) + 1}.0`
  return `>=${min} <${upper}`
}

// package.json with the pin moved, keeping its formatting.
export function setPin(text, version, supports) {
  const out = text
    .replace(/("catena":\s*\{\s*"version":\s*")[^"]+(")/, `$1${version}$2`)
    .replace(/("supports":\s*")[^"]+(")/, `$1${supports}$2`)
  const pkg = JSON.parse(out)
  if (pkg.catena.version !== version || pkg.catena.supports !== supports) {
    throw new Error("couldn't find the catena pin in package.json")
  }
  return out
}

// The changelog with a line for the bump under "Unreleased" (made if missing).
export function addChangelogLine(text, line) {
  const unreleased = "## Unreleased"
  if (text.includes(unreleased)) {
    const at = text.indexOf(unreleased)
    const head = text.indexOf("\n### Changed\n", at)
    const nextRelease = text.indexOf("\n## ", at + unreleased.length)
    if (head !== -1 && (nextRelease === -1 || head < nextRelease)) {
      const insertAt = head + "\n### Changed\n".length
      return text.slice(0, insertAt) + `- ${line}\n` + text.slice(insertAt)
    }
    const insertAt = at + unreleased.length
    return text.slice(0, insertAt) + `\n\n### Changed\n- ${line}` + text.slice(insertAt)
  }
  const first = text.indexOf("\n## ")
  const block = `\n${unreleased}\n\n### Changed\n- ${line}\n`
  return first === -1 ? text + block : text.slice(0, first) + block + text.slice(first)
}
