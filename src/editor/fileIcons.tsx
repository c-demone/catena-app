// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// catena's file and folder icons (the Catena Design System's Files group), chosen the way
// a VS Code file icon theme chooses: exact file name, then the longest matching extension,
// then the default; folders by name, then the plain folder (open or closed).
import map from "../assets/file-icons/file-icons.json"

export interface IconMap {
  file: string
  folder: string
  folderOpen: string
  fileExtensions: Record<string, string>
  fileNames: Record<string, string>
  folderNames: Record<string, string>
}

/** The icon's file name in assets/file-icons for an entry in the tree. */
export function iconName(name: string, kind: "file" | "dir", open = false, m: IconMap = map): string {
  if (kind === "dir") return m.folderNames[name] ?? m.folderNames[name.toLowerCase()] ?? (open ? m.folderOpen : m.folder)
  const exact = m.fileNames[name] ?? m.fileNames[name.toLowerCase()]
  if (exact) return exact
  // "data.tar.gz" tries "tar.gz", then "gz"
  const parts = name.toLowerCase().split(".")
  for (let i = 1; i < parts.length; i++) {
    const hit = m.fileExtensions[parts.slice(i).join(".")]
    if (hit) return hit
  }
  return m.file
}

// the drawings themselves, as URLs Vite serves (small ones inline as data: URLs)
const urls = import.meta.glob("../assets/file-icons/*.svg", { eager: true, query: "?url", import: "default" }) as Record<string, string>

export function iconUrl(name: string, kind: "file" | "dir", open = false): string {
  return urls[`../assets/file-icons/${iconName(name, kind, open)}`] ?? urls[`../assets/file-icons/${map.file}`]
}

/** A 16 px icon; decorative, since the name sits beside it. */
export function FileIcon({ name, kind, open = false }: { name: string; kind: "file" | "dir"; open?: boolean }) {
  return <img className="file-icon" src={iconUrl(name, kind, open)} width={16} height={16} alt="" aria-hidden="true" draggable={false} />
}
