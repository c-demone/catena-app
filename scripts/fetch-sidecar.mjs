#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// Downloads the frozen catena that package.json pins ("catena": {"version"}) for
// one platform, checks it against the release's SHA256SUMS.txt and unpacks it
// into sidecar/catena, which electron-builder packs as resources/catena.
//
//   node scripts/fetch-sidecar.mjs                     this machine's platform
//   node scripts/fetch-sidecar.mjs --target win-x64    another one
//   node scripts/fetch-sidecar.mjs --from <archive>    a local build (still unpacked the same way)
import { createHash } from "node:crypto"
import { execFileSync } from "node:child_process"
import { mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { basename, dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const REPO = "c-demone/catena-py"
const TARGETS = { "linux-x64": "tar.gz", "darwin-arm64": "tar.gz", "darwin-x64": "tar.gz", "win-x64": "zip" }

const args = process.argv.slice(2)
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null }

const host = `${process.platform === "win32" ? "win" : process.platform}-${process.arch}`
const target = opt("--target") ?? host
if (!TARGETS[target]) {
  console.error(`No frozen catena for ${target}; there are: ${Object.keys(TARGETS).join(", ")}`)
  process.exit(1)
}
const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"))
const version = pkg.catena.version
const name = `catena-sidecar-${version}-${target}.${TARGETS[target]}`
const out = join(root, "sidecar")
await rm(out, { recursive: true, force: true })
await mkdir(out, { recursive: true })

let archive = opt("--from")
if (!archive) {
  const base = `https://github.com/${REPO}/releases/download/v${version}`
  const get = async (file) => {
    const res = await fetch(`${base}/${file}`)
    if (!res.ok) throw new Error(`${base}/${file}: ${res.status} ${res.statusText}`)
    return Buffer.from(await res.arrayBuffer())
  }
  const [sums, data] = await Promise.all([get("SHA256SUMS.txt"), get(name)])
  const line = sums.toString().split("\n").find((l) => l.trim().endsWith(name))
  if (!line) throw new Error(`${name} isn't listed in catena ${version}'s SHA256SUMS.txt`)
  const want = line.trim().split(/\s+/)[0]
  const got = createHash("sha256").update(data).digest("hex")
  if (got !== want) throw new Error(`${name}: checksum ${got} doesn't match the release's ${want}`)
  console.log(`${name}: checksum matches`)
  archive = join(out, name)
  await writeFile(archive, data)
}

// bsdtar (Windows 10+, macOS) and GNU tar both unpack .tar.gz; bsdtar also unpacks .zip
execFileSync("tar", ["-xf", archive, "-C", out], { stdio: "inherit" })
if (!opt("--from")) await rm(archive)
await writeFile(join(out, "VERSION"), `${version} ${target}\n`)
console.log(`sidecar/catena: catena ${version} for ${target}${opt("--from") ? ` (from ${basename(archive)})` : ""}`)
