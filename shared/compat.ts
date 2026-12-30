// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// Does a catena server's version fit the range this app supports?
// The bundled catena always does (CI checks the pin); this is for team servers,
// which their admins upgrade on their own schedule.
import semver from "semver"

export type CompatVerdict =
  | { ok: true; version: string }
  | { ok: false; version: string; why: "older" | "newer" | "unknown"; message: string }

export function checkCompat(version: string | undefined | null, supports: string): CompatVerdict {
  const v = version ? semver.coerce(version, { includePrerelease: true }) : null
  if (!version || !v) {
    return { ok: false, version: version ?? "?", why: "unknown",
      message: "This server didn't say which catena it runs, so the app can't tell whether it works with it." }
  }
  // 0.6.3.dev1 counts as 0.6.3: development builds are judged by the release they lead to
  if (semver.satisfies(v, supports)) return { ok: true, version }
  const min = semver.minVersion(supports)
  if (min && semver.lt(v, min)) {
    return { ok: false, version, why: "older",
      message: `This server runs catena ${version}; this app needs ${min} or newer. Ask whoever runs the server to upgrade it.` }
  }
  return { ok: false, version, why: "newer",
    message: `This server runs catena ${version}, newer than this app supports (${supports}). Update catena-app.` }
}
