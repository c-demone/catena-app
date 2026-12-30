// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// Where boxes sit on the pipeline canvas. catena lays the graph out by itself; boxes the
// person drags are remembered in the project's .catena/layout.json, per manifest, so
// catena.yml stays as they wrote it.
import { bridge } from "../bridge"
import type { XY } from "@c-demone/canvas"

export const LAYOUT_FILE = ".catena/layout.json"

interface LayoutFile { version: 1; manifests: Record<string, { positions: Record<string, XY> }> }

const empty = (): LayoutFile => ({ version: 1, manifests: {} })

export function readLayout(text: string | null): LayoutFile {
  if (!text) return empty()
  try {
    const f = JSON.parse(text)
    return f && f.version === 1 && typeof f.manifests === "object" ? f : empty()
  } catch { return empty() }
}

export async function loadPositions(project: string, manifest: string): Promise<Record<string, XY>> {
  let text: string | null = null
  try { text = await bridge.readFile(project, LAYOUT_FILE) } catch { /* none yet */ }
  return readLayout(text).manifests[manifest]?.positions ?? {}
}

/** Saves the positions for one manifest; `null` forgets them (back to automatic layout). */
export async function savePositions(project: string, manifest: string, positions: Record<string, XY> | null): Promise<void> {
  let text: string | null = null
  try { text = await bridge.readFile(project, LAYOUT_FILE) } catch { /* none yet */ }
  const f = readLayout(text)
  if (positions) f.manifests[manifest] = { positions }
  else delete f.manifests[manifest]
  await bridge.writeFile(project, LAYOUT_FILE, JSON.stringify(f, null, 2) + "\n")
}

/** Renamed and removed jobs: keep positions only for the jobs that still exist. */
export function prune(positions: Record<string, XY>, names: string[]): Record<string, XY> {
  return Object.fromEntries(Object.entries(positions).filter(([k]) => names.includes(k)))
}
