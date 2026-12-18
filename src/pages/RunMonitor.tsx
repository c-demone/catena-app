// One run, live: the pipeline as a graph with each job's state, the selected
// job's details, and its logs and the run's events in the dock.
import { Canvas, CanvasShell, createCanvasStore } from "@c-demone/canvas"
import { useEffect, useMemo, useRef, useState } from "react"
import type { JobInfo, RunDetail, RunEvent, RunSummary } from "../../vendor/catena-client"
import { fromRun, registry, toStatus } from "../adapter"
import { FitView } from "../components/FitView"
import { Progress, tally } from "../components/progress"
import { duration, StatusMark, when } from "../components/ui"
import { useApp } from "../store"

const FINISHED = new Set(["COMPLETED", "FAILED", "CANCELLED"])

export function RunMonitor({ id }: { id: string }) {
  const { client, go, theme } = useApp()
  const [detail, setDetail] = useState<RunDetail | null>(null)
  const [run, setRun] = useState<RunSummary | null>(null)
  const [events, setEvents] = useState<RunEvent[]>([])
  const [states, setStates] = useState<Record<string, string | null>>({})
  const [selected, setSelected] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [warning, setWarning] = useState<string | null>(null)
  const store = useMemo(() => createCanvasStore(), [id])

  useEffect(() => {
    if (!client) return
    let stop = () => {}
    let alive = true
    setDetail(null); setEvents([]); setSelected([]); setError(null)
    client.run(id).then((d) => {
      if (!alive) return
      setDetail(d)
      setRun(d.run)
      setStates(Object.fromEntries(d.dag.nodes.map((n) => [n.id, n.data.state])))
      client.events(id).then((ev) => alive && setEvents(ev)).catch(() => {})
      if (FINISHED.has(d.run.status)) return
      stop = client.watch(id, {
        state: ({ job, state }) => {
          store.applyStatus({ id: job, status: toStatus(state) ?? "pending" })
          setStates((s) => ({ ...s, [job]: state }))
        },
        event: (e) => setEvents((ev) => ev.some((x) => x.id === e.id) ? ev : [...ev, e]),
        run: (r) => setRun(r),
        warning: (w) => setWarning(w.message),
        end: () => client.run(id, false).then((d) => alive && setRun(d.run)).catch(() => {}),
      })
    }).catch((e) => alive && setError(String(e.message ?? e)))
    return () => { alive = false; stop() }
  }, [client, id, store])

  // the graph's structure only; live states go through the canvas store
  const graph = useMemo(() => (detail ? fromRun(detail.dag) : null), [detail])
  const job = selected[0]
  const dockJob = job ?? pickJob(states)

  if (error) return <><Head id={id} run={null} /><div className="scroll"><div className="banner bad"><span className="s-failed">×</span>{error}</div></div></>
  if (!graph || !run) return <><Head id={id} run={null} /><div className="empty">Loading the run…</div></>

  const running = Object.values(states).filter((s) => !s || !["COMPLETED", "FAILED", "CANCELLED", "SKIPPED", "TIMEOUT", "OUT_OF_MEMORY", "NODE_FAIL"].includes(s.split(" ")[0])).length

  return (
    <>
      <Head id={id} run={run} onBack={() => go({ name: "runs" })} active={FINISHED.has(run.status) ? 0 : running} />
      <div className="runbar"><Progress t={tally(Object.values(states))} status={run.status} /></div>
      {warning && <div className="banner warn" style={{ margin: "8px 20px 0" }}><span className="s-pending">!</span>{warning}</div>}
      <div className="monitor">
        <CanvasShell theme="catena" colorScheme={theme}
          panels={job ? [{ id: "job", title: `Job · ${job}`, content: <JobPanel run={id} job={job} state={states[job] ?? null} /> }] : []}
          onPanelClose={() => setSelected([])}
          dock={{ title: "Run log", content: <Dock run={id} job={dockJob} events={events} state={dockJob ? states[dockJob] : null} /> }}>
          <Canvas nodes={graph.nodes} edges={graph.edges} registry={registry} store={store}
            theme="catena" colorScheme={theme} mode="view" layout="auto"
            selected={selected} onSelectionChange={setSelected} onOpen={(n) => setSelected([n])}>
            <FitView shape={graph.nodes.map((n) => n.id).join(",")} />
          </Canvas>
        </CanvasShell>
      </div>
    </>
  )
}

/** With nothing selected, the dock follows the job most worth watching. */
function pickJob(states: Record<string, string | null>): string | undefined {
  const by = (s: string) => Object.keys(states).find((j) => states[j]?.startsWith(s))
  return by("RUNNING") ?? by("FAILED") ?? by("COMPLETED") ?? Object.keys(states)[0]
}

function Head({ id, run, onBack, active = 0 }: { id: string; run: RunSummary | null; onBack?: () => void; active?: number }) {
  const { client } = useApp()
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const retry = async () => {
    if (!client) return
    setBusy(true)
    try {
      const r = await client.retry(id)
      useApp.getState().go({ name: "run", id: r.run_id })
    } catch (e) { setMsg(String((e as Error).message)) }
    setBusy(false)
  }
  const cancel = async () => {
    if (!client) return
    setBusy(true)
    try {
      const r = await client.cancel(id)
      setMsg(r.cancelled.length ? `Cancelled ${r.cancelled.length} job${r.cancelled.length === 1 ? "" : "s"}` : "Nothing left to cancel")
    } catch (e) { setMsg(String((e as Error).message)) }
    setBusy(false); setConfirm(false)
  }
  return (
    <div className="pagehead">
      <button className="crumb" onClick={onBack ?? (() => useApp.getState().go({ name: "runs" }))}>Runs /</button>
      <span className="mono" style={{ fontWeight: 500 }}>{id}</span>
      {run?.manifest && <span className="muted" style={{ fontSize: 13 }}>{run.manifest.split(/[\\/]/).pop()}</span>}
      {run && <span className="chip">{run.cluster_profile ?? run.profile}</span>}
      <span className="spacer" />
      {run && <span className="muted" style={{ fontSize: 13 }}>{duration((run.finished ?? Date.now() / 1000) - run.submitted)}</span>}
      {msg && <span className="muted" style={{ fontSize: 13 }}>{msg}</span>}
      {run && (run.status === "FAILED" || run.status === "CANCELLED") && (
        <button className="btn" disabled={busy} title="A new run of what didn't complete and everything after it; completed jobs are reused"
          onClick={() => void retry()}>Retry</button>
      )}
      {run?.parent_run && <button className="crumb" style={{ fontSize: 13 }} onClick={() => useApp.getState().go({ name: "run", id: run.parent_run! })}>retry of {run.parent_run}</button>}
      {run && run.status === "RUNNING" && active > 0 && (confirm
        ? <span className="row">
            <span style={{ fontSize: 13 }}>Cancel every job that hasn't finished?</span>
            <button className="btn danger" disabled={busy} onClick={() => void cancel()}>Cancel run</button>
            <button className="btn" onClick={() => setConfirm(false)}>Keep running</button>
          </span>
        : <button className="btn" onClick={() => setConfirm(true)}>Cancel run</button>)}
    </div>
  )
}

function JobPanel({ run, job, state }: { run: string; job: string; state: string | null }) {
  const { client } = useApp()
  const [info, setInfo] = useState<JobInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!client) return
    let alive = true
    client.job(run, job).then((i) => alive && (setInfo(i), setError(null))).catch((e) => alive && setError(String(e.message ?? e)))
    return () => { alive = false }
  }, [client, run, job, state])

  const d = info?.details
  const deps = Object.entries(info?.depends_on ?? {}).flatMap(([kind, jobs]) => jobs.map((j) => `${j} (${kind})`))
  return (
    <div className="detail-pane">
      <h2><StatusMark state={state} /> {job}</h2>
      {error && <div className="banner bad">{error}</div>}
      {info && (
        <dl className="kv">
          <dt>State</dt><dd>{state ?? "not submitted"}{d?.reason && d.reason !== "None" ? ` · ${d.reason}` : ""}</dd>
          <dt>Slurm job</dt><dd className="mono">{info.jobid ?? "–"}</dd>
          {d?.partition && <><dt>Partition</dt><dd>{d.partition}</dd></>}
          {d?.nodes && <><dt>Nodes</dt><dd className="mono">{d.nodes}</dd></>}
          {d?.user && <><dt>Runs as</dt><dd className="mono">{d.user}{d.account ? ` · ${d.account}` : ""}</dd></>}
          {d && <><dt>Resources</dt><dd>{[d.cpus && `${d.cpus} CPUs`, d.memory_mb && `${Math.round(d.memory_mb / 1024 * 10) / 10} GB`, d.time_limit_minutes && `${d.time_limit_minutes} min limit`].filter(Boolean).join(" · ") || "–"}</dd></>}
          {d?.start_time && <><dt>Started</dt><dd>{when(d.start_time)}</dd></>}
          {d?.start_time && <><dt>Ran for</dt><dd>{duration((d.end_time ?? Date.now() / 1000) - d.start_time)}</dd></>}
          {d?.exit_code != null && <><dt>Exit code</dt><dd className={d.exit_code ? "s-failed" : undefined}>{d.exit_code}{d.signal ? ` (${d.signal})` : ""}</dd></>}
          {d?.usage?.peak_memory_mb != null && <><dt>Peak memory</dt><dd>{Math.round(d.usage.peak_memory_mb)} MB</dd></>}
          <dt>Depends on</dt><dd>{deps.length ? deps.join(", ") : "–"}</dd>
          {d?.array_tasks && d.array_tasks.length > 0 && <><dt>Tasks</dt><dd>
            {d.array_tasks.map((t) => <span key={t.index} title={`task ${t.index}: ${t.state ?? "not started"}`} style={{ marginRight: 4 }}><StatusMark state={t.state} /></span>)}
          </dd></>}
          {Object.keys(info.inputs).length > 0 && <><dt>Reads</dt><dd className="mono">{Object.entries(info.inputs).map(([k, v]) => `${k} ← ${v}`).join("\n")}</dd></>}
          {info.outputs.length > 0 && <><dt>Writes</dt><dd className="mono">{info.outputs.join(", ")}</dd></>}
          {d?.working_directory && <><dt>Directory</dt><dd className="mono">{d.working_directory}</dd></>}
          {info.log_paths.out && <><dt>Log</dt><dd className="mono">{info.log_paths.out}</dd></>}
        </dl>
      )}
    </div>
  )
}

function Dock({ run, job, events, state }: { run: string; job?: string; events: RunEvent[]; state: string | null | undefined }) {
  const [tab, setTab] = useState<"logs" | "events">("logs")
  const [stream, setStream] = useState<"out" | "err">("out")
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", padding: "0 16px 8px" }}>
      <div className="dock-tabs">
        <button aria-pressed={tab === "logs"} onClick={() => setTab("logs")}>Logs{job ? ` · ${job}` : ""}</button>
        <button aria-pressed={tab === "events"} onClick={() => setTab("events")}>Events · {events.length}</button>
        <span className="spacer" />
        {tab === "logs" && (
          <>
            <button aria-pressed={stream === "out"} onClick={() => setStream("out")}>stdout</button>
            <button aria-pressed={stream === "err"} onClick={() => setStream("err")}>stderr</button>
          </>
        )}
      </div>
      <div style={{ flex: 1, overflow: "auto", minHeight: 0 }}>
        {tab === "logs"
          ? job ? <Logs key={`${job}.${stream}`} run={run} job={job} stream={stream} state={state} /> : <p className="muted">No jobs.</p>
          : <Events events={events} />}
      </div>
    </div>
  )
}

const MAX_LOG = 400_000

/**
 * Follows a job's log over server-sent events. The client's followLogs passes on
 * the text only; the app also shows the server's warnings (a log that is on the
 * cluster with no ssh_files to read it, say).
 */
function followLog(url: string, token: string | null, run: string, job: string, stream: "out" | "err",
  on: { text: (t: string) => void; warning: (m: string) => void }) {
  const q = new URLSearchParams({ stream })
  if (token) q.set("token", token)
  const src = new EventSource(`${url}/api/v1/runs/${encodeURIComponent(run)}/jobs/${encodeURIComponent(job)}/logs/stream?${q}`)
  src.addEventListener("log", (e) => on.text(JSON.parse((e as MessageEvent).data).text))
  src.addEventListener("warning", (e) => on.warning(JSON.parse((e as MessageEvent).data).message))
  src.addEventListener("end", () => src.close())
  return () => src.close()
}

function Logs({ run, job, stream, state }: { run: string; job: string; stream: "out" | "err"; state: string | null | undefined }) {
  const { opened } = useApp()
  const [text, setText] = useState("")
  const [error, setError] = useState<string | null>(null)
  const end = useRef<HTMLDivElement>(null)
  const follow = useRef(true)

  useEffect(() => {
    if (!opened) return
    setText(""); setError(null)
    // the stream starts with what's already there, then follows
    return followLog(opened.url, opened.token, run, job, stream, {
      text: (t) => setText((s) => (s + t).slice(-MAX_LOG)),
      warning: (m) => setError(m),
    })
  }, [opened?.url, opened?.token, run, job, stream])

  useEffect(() => { if (follow.current) end.current?.scrollIntoView({ block: "end" }) }, [text])

  if (error && !text) return <p className="muted" style={{ margin: 0, fontSize: 13 }}><span className="s-pending">!</span> {error}</p>
  if (!text) return <p className="muted" style={{ margin: 0, fontSize: 13 }}>{state ? `No ${stream === "out" ? "output" : "errors"} yet.` : "This job hasn't started."}</p>
  return (
    <div onScroll={(e) => {
      const el = e.currentTarget.parentElement!
      follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
    }}>
      <pre className="logtext">{text}</pre>
      <div ref={end} />
    </div>
  )
}

function Events({ events }: { events: RunEvent[] }) {
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => end.current?.scrollIntoView({ block: "end" }), [events.length])
  if (!events.length) return <p className="muted" style={{ margin: 0, fontSize: 13 }}>No events yet.</p>
  return (
    <div className="events">
      {events.map((e) => (
        <div key={e.id}>
          <span className="muted">{new Date(e.ts * 1000).toLocaleTimeString([], { hour12: false })}</span>
          <span>{e.job ?? "run"}</span>
          <span className={eventClass(e)}>{e.kind.replace(/_/g, " ")}</span>
          <span className="muted">{summary(e)}</span>
        </div>
      ))}
      <div ref={end} />
    </div>
  )
}

function eventClass(e: RunEvent) {
  const s = toStatus(String(e.data.state ?? e.data.to ?? ""))
  return s ? `s-${s}` : undefined
}

function summary(e: RunEvent): string {
  const d = e.data
  if (d.from !== undefined || d.to !== undefined) return d.from ? `${d.from} → ${d.to ?? "–"}` : `→ ${d.to ?? "–"}`
  return Object.entries(d).filter(([, v]) => v != null && typeof v !== "object").map(([k, v]) => `${k}=${v}`).join("  ")
}
