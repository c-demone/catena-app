// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// Keeps one part of a page from taking the window down with it.
import { Component, type ReactNode } from "react"

export class Boundary extends Component<{ what: string; children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="banner bad" role="alert" style={{ margin: 12 }}>
        <span>The {this.props.what} didn't load: {this.state.error.message}</span>
        <button className="btn" onClick={() => location.reload()}>Reload</button>
      </div>
    )
  }
}
