#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// Moves the catena pin to a newer catena release: package.json's catena.version (and
// catena.supports, when the new catena is outside it), the vendored TypeScript client
// and a changelog line.
//
//   node scripts/bump-catena.mjs                  the newest release with every frozen build
//   node scripts/bump-catena.mjs --to 0.7.2       a given release
//   node scripts/bump-catena.mjs --from ../catena-py   take the client from a local checkout
//   node scripts/bump-catena.mjs --releases r.json     the release list from a file (as the
//                                                      GitHub API returns it), for testing
//
// Does nothing when the pin is already there. In GitHub Actions it writes `changed`,
// `version`, `previous` and `supports` to $GITHUB_OUTPUT. Set GH_TOKEN to raise the API
// rate limit.
import { appendFile, readFile, writeFile } from "node:fs/promises"
import { spawnSync } from "node:child_process"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import semver from "semver"
import { SIDECAR_TARGETS, addChangelogLine, newestBundlable, nextSupports, setPin } from "./pin.mjs"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const REPO = "c-demone/catena-py"
const args = process.argv.slice(2)
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null)

async function releases() {
  const file = opt("--releases")
  if (file) return JSON.parse(await readFile(file, "utf8"))
  const headers = { Accept: "application/vnd.github+json" }
  if (process.env.GH_TOKEN) headers.Authorization = `Bearer ${process.env.GH_TOKEN}`
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=50`, { headers })
  if (!res.ok) throw new Error(`GitHub releases: ${res.status} ${res.statusText}`)
  return res.json()
}

async function output(values) {
  if (!process.env.GITHUB_OUTPUT) return
  const lines = Object.entries(values).map(([k, v]) => `${k}=${v}`).join("\n")
  await appendFile(process.env.GITHUB_OUTPUT, lines + "\n")
}

const pkgPath = join(root, "package.json")
const pkgText = await readFile(pkgPath, "utf8")
const { version: previous, supports: previousSupports } = JSON.parse(pkgText).catena

let target = opt("--to")
const all = await releases()
if (target) {
  target = semver.clean(target)
  if (newestBundlable(all.filter((r) => semver.clean(r.tag_name ?? "") === target)) !== target) {
    console.error(`catena ${target} has no published release with a frozen build for every target`)
    console.error(`(${SIDECAR_TARGETS.map((t) => `catena-sidecar-${target}-${t}`).join(", ")})`)
    process.exit(1)
  }
} else {
  target = newestBundlable(all)
  if (!target) throw new Error("no catena release has a frozen build for every target")
}

if (!semver.gt(target, previous)) {
  console.log(`catena ${previous} is pinned; the newest bundlable release is ${target}. Nothing to do.`)
  await output({ changed: false, version: previous, previous, supports: previousSupports })
  process.exit(0)
}

const supports = nextSupports(previousSupports, target)
await writeFile(pkgPath, setPin(pkgText, target, supports))

const from = opt("--from")
const sync = spawnSync(process.execPath, [join(root, "scripts/sync-client.mjs"), ...(from ? ["--from", from] : [])], {
  stdio: "inherit",
})
if (sync.status !== 0) process.exit(sync.status ?? 1)

const changelogPath = join(root, "CHANGELOG.md")
const range = supports === previousSupports ? "" : `; works with servers running catena ${supports}`
const line = `Bundles catena ${target} (was ${previous})${range}`
await writeFile(changelogPath, addChangelogLine(await readFile(changelogPath, "utf8"), line))

console.log(`catena ${previous} → ${target}${range ? `, supports ${supports}` : ""}`)
await output({ changed: true, version: target, previous, supports })
