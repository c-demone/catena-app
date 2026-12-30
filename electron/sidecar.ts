// SPDX-FileCopyrightText: 2026 Chris Demone
// SPDX-License-Identifier: AGPL-3.0-only
// The catena inside the app: started on demand with `catena serve --port 0
// --ready-json`, which picks a free port and prints one JSON line once it's
// listening. Its output goes to <userData>/logs/catena.log.
import { spawn, type ChildProcess } from "node:child_process"
import { createWriteStream, existsSync, mkdirSync } from "node:fs"
import { join } from "node:path"
import { createInterface } from "node:readline"

export interface Ready {
  event: "ready"
  url: string
  api: string
  token: string | null
  version: string
  plugins: string[]
}

/** Where the bundled catena is: resources/catena in an installed app; CATENA_BIN or PATH in development. */
export function catenaBinary(opts: { packaged: boolean; resourcesPath: string }): string {
  const exe = process.platform === "win32" ? "catena.exe" : "catena"
  if (process.env.CATENA_BIN) return process.env.CATENA_BIN
  const bundled = join(opts.resourcesPath, "catena", exe)
  if (opts.packaged || existsSync(bundled)) return bundled
  return exe
}

export class Sidecar {
  private proc: ChildProcess | null = null
  private ready: Promise<Ready> | null = null

  constructor(private bin: string, private logDir: string, private extraArgs: string[] = [], private timeoutMs = 90_000) {}

  /** Start catena (once) and resolve with its ready line. */
  start(): Promise<Ready> {
    if (!this.ready) this.ready = this.spawn().catch((e) => { this.ready = null; throw e })
    return this.ready
  }

  private spawn(): Promise<Ready> {
    mkdirSync(this.logDir, { recursive: true })
    const log = createWriteStream(join(this.logDir, "catena.log"), { flags: "a" })
    const args = ["serve", "--port", "0", "--ready-json", ...this.extraArgs]
    log.write(`\n--- ${new Date().toISOString()} ${this.bin} ${args.join(" ")}\n`)
    const proc = spawn(this.bin, args, {
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, PYTHONUNBUFFERED: "1" },
      windowsHide: true,
    })
    this.proc = proc
    const tail: string[] = []
    proc.stderr!.on("data", (b: Buffer) => {
      log.write(b)
      tail.push(...b.toString().split("\n").filter(Boolean))
      tail.splice(0, Math.max(0, tail.length - 20))
    })
    return new Promise<Ready>((resolve, reject) => {
      const timer = setTimeout(() => fail(`catena didn't start within ${this.timeoutMs / 1000}s`), this.timeoutMs)
      const fail = (why: string) => {
        clearTimeout(timer)
        reject(new Error([why, ...tail.slice(-8)].join("\n")))
        this.stop()
      }
      proc.on("error", (e) => fail(`couldn't start catena (${this.bin}): ${e.message}`))
      proc.on("exit", (code, signal) => {
        log.write(`--- exited ${code ?? signal}\n`)
        this.proc = null
        this.ready = null
        fail(`catena stopped (${code ?? signal})`)
      })
      createInterface({ input: proc.stdout! }).on("line", (line) => {
        log.write(line.replace(/"token":\s*"[^"]*"/, '"token": "…"') + "\n")  // never the token
        if (!line.startsWith("{")) return
        try {
          const msg = JSON.parse(line)
          if (msg.event === "ready") { clearTimeout(timer); resolve(msg as Ready) }
        } catch { /* not the ready line */ }
      })
    })
  }

  stop() {
    if (this.proc && this.proc.exitCode === null) this.proc.kill()
    this.proc = null
  }
}
