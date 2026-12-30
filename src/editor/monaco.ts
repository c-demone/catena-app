// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// Monaco, set up once: the lean feature set, its one worker, catena's themes, and models
// that outlive the page, so leaving a project and coming back keeps unsaved edits.
import "./features"
import * as monaco from "monaco-editor/editor/editor.api"
import EditorWorker from "monaco-esm/editor/editor.worker?worker"

;(self as unknown as { MonacoEnvironment: monaco.Environment }).MonacoEnvironment = {
  getWorker: () => new EditorWorker(),
}

const rules = (c: { key: string; str: string; num: string; com: string; type: string; fn: string }): monaco.editor.ITokenThemeRule[] => [
  { token: "keyword", foreground: c.key },
  { token: "string", foreground: c.str },
  { token: "number", foreground: c.num },
  { token: "comment", foreground: c.com, fontStyle: "italic" },
  { token: "type", foreground: c.type },
  { token: "type.yaml", foreground: c.key },
  { token: "predefined", foreground: c.fn },
  { token: "variable", foreground: c.fn },
]

// the Catena Design System's tokens (src/theme.css)
monaco.editor.defineTheme("catena-dark", {
  base: "vs-dark", inherit: true,
  rules: rules({ key: "4fd3f5", str: "5ccb8a", num: "f2b84b", com: "8a9aab", type: "8b6cff", fn: "e6eaf0" }),
  colors: {
    "editor.background": "#0a0c10", "editor.foreground": "#e6eaf0", "editorLineNumber.foreground": "#3b4656",
    "editorLineNumber.activeForeground": "#8a9aab", "editor.lineHighlightBackground": "#10141b",
    "editor.selectionBackground": "#213c5e", "editorCursor.foreground": "#18c3ef", "editorWidget.background": "#10141b",
    "editorIndentGuide.background1": "#1e2530",
  },
})
monaco.editor.defineTheme("catena-light", {
  base: "vs", inherit: true,
  rules: rules({ key: "0a7396", str: "1e7a45", num: "8f5d00", com: "4e5d6e", type: "5b3fd6", fn: "0f1622" }),
  colors: {
    "editor.background": "#ffffff", "editor.foreground": "#0f1622", "editorLineNumber.foreground": "#a3afbe",
    "editor.lineHighlightBackground": "#f2f4f7", "editor.selectionBackground": "#cfe3f2", "editorCursor.foreground": "#0a7396",
  },
})

/** The language for a file, by name or extension; plain text if none fits. */
export function languageFor(name: string): string {
  const lower = name.toLowerCase()
  for (const l of monaco.languages.getLanguages()) {
    if (l.filenames?.some((f) => f.toLowerCase() === lower)) return l.id
    if (l.extensions?.some((e) => lower.endsWith(e.toLowerCase()))) return l.id
  }
  return "plaintext"
}

/** One model per file per project; it keeps its text (and undo) while the app runs. */
export function uriFor(project: string, rel: string): monaco.Uri {
  return monaco.Uri.from({ scheme: "catena", authority: "project", path: `/${encodeURIComponent(project)}/${rel}` })
}

export function modelFor(project: string, rel: string): monaco.editor.ITextModel | null {
  return monaco.editor.getModel(uriFor(project, rel))
}

export function openModel(project: string, rel: string, text: string): monaco.editor.ITextModel {
  return modelFor(project, rel) ?? monaco.editor.createModel(text, languageFor(rel.split("/").pop() ?? rel), uriFor(project, rel))
}

export { monaco }
