#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// Copies catena's TypeScript client into vendor/catena-client, from the catena
// release that package.json pins ("catena": {"version"}).
//
//   node scripts/sync-client.mjs                 fetch from GitHub at tag v<version>
//   node scripts/sync-client.mjs --from ../catena-py   copy from a local checkout
//   node scripts/sync-client.mjs --check         fail if vendor/ differs from the release
//
// CI runs --check, so the client the app compiles against is always the one of
// the catena it bundles: change the pin and the types change with it.
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { join, dirname } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const FILES = ["index.ts", "schema.d.ts"]
const REPO = "c-demone/catena-py"

const args = process.argv.slice(2)
const check = args.includes("--check")
const fromIdx = args.indexOf("--from")
const from = fromIdx >= 0 ? args[fromIdx + 1] : null

const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"))
const version = pkg.catena.version
const vendor = join(root, "vendor", "catena-client")

async function source(file) {
  if (from) return readFile(join(from, "clients", "typescript", "src", file), "utf8")
  const url = `https://raw.githubusercontent.com/${REPO}/v${version}/clients/typescript/src/${file}`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: ${res.status} ${res.statusText}`)
  return res.text()
}

const header = (file) =>
  `// Vendored from ${REPO} v${version}, clients/typescript/src/${file}.\n` +
  `// Don't edit: run \`npm run sync-client\` after changing the catena pin in package.json.\n`

let stale = []
for (const file of FILES) {
  const want = header(file) + (await source(file))
  const path = join(vendor, file)
  const have = await readFile(path, "utf8").catch(() => null)
  if (have === want) continue
  if (check) stale.push(file)
  else {
    await mkdir(vendor, { recursive: true })
    await writeFile(path, want)
    console.log(`updated vendor/catena-client/${file}`)
  }
}
const versionFile = join(vendor, "VERSION")
const haveVersion = (await readFile(versionFile, "utf8").catch(() => "")).trim()
if (haveVersion !== version) {
  if (check) stale.push("VERSION")
  else await writeFile(versionFile, version + "\n")
}

if (stale.length) {
  console.error(`vendor/catena-client is not catena ${version}'s client (${stale.join(", ")}).`)
  console.error("Run `npm run sync-client` and commit the result.")
  process.exit(1)
}
console.log(`vendor/catena-client is catena ${version}'s client`)
