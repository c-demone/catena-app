// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState } from "react"
import { Splash } from "./components/Loading"
import { Nav } from "./components/Nav"
import { Problem } from "./components/Problem"
import { ProjectView, Projects } from "./pages/Projects"
import { TopBar } from "./components/TopBar"
import { Clusters } from "./pages/Clusters"
import { Connections } from "./pages/Connections"
import { RunMonitor } from "./pages/RunMonitor"
import { Runs } from "./pages/Runs"
import { useApp } from "./store"

export function App() {
  const { boot, page, theme, opened, info, error, opening, booted, status } = useApp()
  const [slow, setSlow] = useState(false)
  useEffect(() => { void boot() }, [boot])
  // the first start of the bundled catena unpacks it, which takes a few seconds more
  useEffect(() => { const t = setTimeout(() => setSlow(true), 8000); return () => clearTimeout(t) }, [])
  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])

  // the rest needs the connection open
  const ready = opened && opened.compat.ok && !opening
  // Connections and projects (folders on this computer) work whatever state the connection is in
  const content = page.name === "connections" ? <Connections />
    : page.name === "projects" ? <Projects />
    : page.name === "project" ? <ProjectView path={page.path} />
    : !ready || (error && !opened) ? <Problem />
    : page.name === "runs" ? <Runs />
    : page.name === "run" ? <RunMonitor id={page.id} />
    : <Clusters />

  return (
    <div className={`app ${info?.platform === "darwin" ? "mac" : ""}`}>
      {!booted && <Splash status={status} hint={slow ? "The first start takes a little longer." : null} />}
      <TopBar />
      <div className="body">
        <Nav />
        <main className="main">{content}</main>
      </div>
    </div>
  )
}
