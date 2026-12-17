import { useEffect } from "react"
import { Nav } from "./components/Nav"
import { Problem } from "./components/Problem"
import { TopBar } from "./components/TopBar"
import { Clusters } from "./pages/Clusters"
import { Connections } from "./pages/Connections"
import { RunMonitor } from "./pages/RunMonitor"
import { Runs } from "./pages/Runs"
import { useApp } from "./store"

export function App() {
  const { boot, page, theme, opened, info, error, opening } = useApp()
  useEffect(() => { void boot() }, [boot])
  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])

  // Connections works whatever state the connection is in; the rest needs it open
  const ready = opened && opened.compat.ok && !opening
  const content = page.name === "connections" ? <Connections />
    : !ready || (error && !opened) ? <Problem />
    : page.name === "runs" ? <Runs />
    : page.name === "run" ? <RunMonitor id={page.id} />
    : <Clusters />

  return (
    <div className={`app ${info?.platform === "darwin" ? "mac" : ""}`}>
      <TopBar />
      <div className="body">
        <Nav />
        <main className="main">{content}</main>
      </div>
    </div>
  )
}
