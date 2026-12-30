// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "@xyflow/react/dist/base.css"
import "@c-demone/canvas/styles.css"
import "@c-demone/canvas/themes/catena.css"
import "./theme.css"
import { App } from "./App"

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>)
