// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
import { useApp, type Page } from "../store"
import { Icon } from "./ui"

const ITEMS: { page: Page["name"]; label: string; icon: string }[] = [
  { page: "projects", label: "Projects", icon: "projects" },
  { page: "runs", label: "Runs", icon: "runs" },
  { page: "clusters", label: "Clusters", icon: "clusters" },
  { page: "connections", label: "Connections", icon: "connections" },
]

export function Nav() {
  const { page, go, theme, setTheme } = useApp()
  const current = page.name === "run" ? "runs" : page.name === "project" ? "projects" : page.name
  return (
    <nav className="nav" aria-label="Main">
      {ITEMS.map((i) => (
        <button key={i.page} title={i.label} aria-label={i.label} aria-current={current === i.page ? "page" : undefined}
          onClick={() => go({ name: i.page } as Page)}>
          <Icon name={i.icon} />
        </button>
      ))}
      <button className="bottom" title={theme === "dark" ? "Light theme" : "Dark theme"} aria-label="Switch theme"
        onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
        <Icon name={theme === "dark" ? "sun" : "moon"} size={20} />
      </button>
    </nav>
  )
}
