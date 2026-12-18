// Fits the canvas to its graph once the boxes are measured, and again when the graph's
// shape changes. The canvas's own fitView runs on its first render, before automatic
// layout has placed anything, which left small graphs zoomed far out.
import { useNodesInitialized, useReactFlow } from "@xyflow/react"
import { useEffect } from "react"

/** `minZoom` keeps box labels readable in a small pane; the graph can then be panned. */
export function FitView({ shape, minZoom }: { shape: string; minZoom?: number }) {
  const flow = useReactFlow()
  const measured = useNodesInitialized()
  useEffect(() => {
    if (!measured) return
    const t = setTimeout(() => void flow.fitView({ padding: 0.12, maxZoom: 1.1, minZoom, duration: 150 }), 30)
    return () => clearTimeout(t)
  }, [measured, shape])
  return null
}
