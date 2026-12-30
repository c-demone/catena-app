#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// The version rules CI enforces:
// - the catena catena-app bundles is inside the range it says it supports;
// - the vendored client is that catena's (sync-client.mjs --check compares contents);
// - on a release tag, the tag is catena-app's version.
import { readFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import semver from "semver"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"))
const { version: catena, supports } = pkg.catena
const errors = []

if (!semver.valid(catena)) errors.push(`catena.version ${catena} isn't a version`)
if (!semver.validRange(supports)) errors.push(`catena.supports ${supports} isn't a range`)
else if (!semver.satisfies(catena, supports)) errors.push(`bundled catena ${catena} is outside catena.supports ${supports}`)

const vendored = (await readFile(join(root, "vendor/catena-client/VERSION"), "utf8").catch(() => "")).trim()
if (vendored !== catena) errors.push(`vendor/catena-client is ${vendored || "missing"}, the pin is ${catena}`)

const tag = process.env.GITHUB_REF_TYPE === "tag" ? process.env.GITHUB_REF_NAME : null
if (tag && tag !== `v${pkg.version}`) errors.push(`tag ${tag} isn't catena-app's version v${pkg.version}`)

if (errors.length) {
  for (const e of errors) console.error(`✗ ${e}`)
  process.exit(1)
}
console.log(`✓ catena-app ${pkg.version} bundles catena ${catena}, supports ${supports}`)
