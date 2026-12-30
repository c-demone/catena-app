// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// The partition chips next to "Run on" (C-146): the cluster's default, then one chip per
// Slurm partition with how many of its nodes are idle now. The pick is the parent's to
// keep (RunControl remembers it per project and cluster); this only shows and changes it.
import { useCallback, useEffect, useState } from "react"
import { CatenaError, type Catena } from "../../vendor/catena-client"
import { choiceTitle, idleLabel, partitionChoices, type PartitionChoice } from "../partitions"
import { Spinner } from "./progress"

export function PartitionPicker({ client, cluster, value, onChange, disabled }: {
  client: Catena
  /** A Slurm cluster's name (the parent doesn't show the picker for other kinds). */
  cluster: string
  /** The picked partition, or "" for the cluster's default. */
  value: string
  onChange: (partition: string) => void
  disabled?: boolean
}) {
  const [choices, setChoices] = useState<PartitionChoice[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Partitions and nodes come from slurmrestd through catena, in parallel. Without the
  // partition list there are no chips; without the node list the chips just lack counts.
  const load = useCallback(async () => {
    setLoading(true); setError(null)
    const [parts, nodes] = await Promise.allSettled([client.partitions(cluster), client.nodes(cluster)])
    if (parts.status === "fulfilled") {
      setChoices(partitionChoices(parts.value, nodes.status === "fulfilled" ? nodes.value : null))
    } else {
      const e = parts.reason
      setChoices(null)
      setError(e instanceof CatenaError ? e.message : String((e as Error)?.message ?? e))
    }
    setLoading(false)
  }, [client, cluster])

  // a new cluster: drop the old chips first, so they never show under the wrong name
  useEffect(() => { setChoices(null); void load() }, [load])

  // The remembered pick has no chip of its own: either it isn't a partition here any more
  // (renamed or removed in Slurm) or the list couldn't be read. Show it anyway, so what Run
  // sends is always on screen; Slurm refuses a partition it doesn't know, with the reason.
  const orphan = !!value && (choices ? !choices.some((c) => c.name === value) : !!error)
  const gone = orphan && !!choices

  return (
    <div className="part-row" role="radiogroup" aria-label={`Partition on ${cluster}`}>
      <button type="button" role="radio" aria-checked={value === ""} disabled={disabled}
        className={`chip part-chip ${value === "" ? "on" : ""}`} onClick={() => onChange("")}
        title={`Use the partition each job names, else ${cluster}'s default`}>
        Default
      </button>
      {choices?.map((c) => (
        <button key={c.name} type="button" role="radio" aria-checked={value === c.name} disabled={disabled}
          className={`chip part-chip ${value === c.name ? "on" : ""} ${c.up ? "" : "down"}`}
          onClick={() => onChange(c.name)} title={choiceTitle(c)}>
          <span className="mono">{c.name}</span>
          {c.idle !== null && <span className={`part-idle ${c.idle > 0 && c.up ? "free" : ""}`}>{idleLabel(c)}</span>}
        </button>
      ))}
      {orphan && (
        <button type="button" role="radio" aria-checked disabled={disabled} className={`chip part-chip on ${gone ? "down" : ""}`}
          onClick={() => onChange("")}
          title={gone ? `${value} isn't listed on ${cluster} now. Press to go back to the default.`
            : `${value}, picked before; its idle count can't be read now. Press to go back to the default.`}>
          <span className="mono">{value}</span>{gone && <span className="part-idle">not found</span>}
        </button>
      )}
      {loading
        ? <Spinner size={12} label="Reading partitions" />
        : <button type="button" className="part-refresh" onClick={() => void load()} disabled={disabled}
            title={error ? `Couldn't read ${cluster}'s partitions: ${error}. Press to try again.` : "Read the idle counts again"}
            aria-label={error ? "Couldn't read partitions: try again" : "Refresh idle counts"}>
            {error ? "!" : "↻"}
          </button>}
    </div>
  )
}
