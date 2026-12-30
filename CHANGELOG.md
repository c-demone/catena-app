# Changelog

## Unreleased

### Added
- Partition chips beside **Run on** (C-146): **Default**, then each of the cluster's Slurm partitions with how many of its nodes are idle now (refresh with ↻; partitions Slurm reports down are struck through). The pick goes with **Run** and **Run from** as catena's `partition`, so every job that doesn't name its own partition runs there, and it's remembered per project and per cluster. The **Run** button on a project's card uses it too and shows it ("Run on hpc · gpu"). Shown for Slurm clusters on catena 0.8.0 or newer; older team servers would ignore the field, so the chips stay hidden there

### Changed
- Licence: AGPL-3.0-only (was AGPL-3.0-or-later), matching catena's core, and every source file now carries an SPDX licence header. The README no longer says catena is Apache-2.0: its core is AGPL-3.0-only, with the parts that run in your jobs under Apache-2.0

## 0.2.1 – 2026-12-23

A patch so the app works with servers running catena 0.8, which 0.2.0 refuses. Bundles catena 0.8.0; works with servers running catena 0.6.2 up to 0.9.

### Changed
- Bundles catena 0.8.0 (was 0.7.2); works with servers running catena >=0.6.2 <0.9.0

## 0.2.0 – 2026-12-18

Projects, files and the pipeline editor: build a pipeline as boxes and lines beside its YAML, pass data between jobs, and run it from the app. Bundles catena 0.7.2; works with servers running catena 0.6.2 up to 0.8.

### Added
- Projects: a folder on this computer with a `catena.yml`. Start a new one (a starter manifest that runs on this computer, and one script) or open a folder you have; the list keeps the ones you opened
- Git is optional: a project that isn't a repository can become one in a click (a `.gitignore` for catena, a first commit on `main`; asks for a name and email if git has none, kept in the project), then be pushed to an empty GitHub repository. A project's page shows its branch, changes and what's left to push
- Progress in the style of Rubix: a bar under the run monitor's header ("Running 2 of 4 jobs · 1/4 · 25%") that fills cyan to violet while the run works, shows running jobs as moving stripes and turns green when it's done; compact bars in the runs list and on each project's card and Runs list; a spinner for running runs and on buttons while they work. Still when the system asks for reduced motion
- A project's page lists its runs, and its card shows the last one
- Files and editing in a project: a file tree (new file, new folder, rename, move to the bin) and the Monaco editor with tabs, colouring for Python, R, Julia, bash, YAML, SQL and more, find and replace, and save with Ctrl/Cmd+S; unsaved files are marked in the tab and the tree, and kept while the app runs. `catena.yml` opens first and is checked by catena as you type. The editor loads when a project opens, so the app starts as fast as before
- catena's own file and folder icons (the design system's Files group: 46 icons, 16 px) in the tree and on editor tabs: languages by their letters, pictures for the manifest, notebooks, tables, columnar data, Lux objects, logs, containers and more, and folders with a role badge (data, src, scripts, notebooks, tests, docs, outputs, lux, config, git)
- The pipeline editor: a manifest opens as boxes and lines beside its YAML (Canvas, Both or YAML). Add jobs, drag a line from one job to another to make it wait, and pick each job's script, command, dependencies and resources in its panel; lines that would loop are refused with the reason. Canvas edits rewrite the YAML in place, keeping comments and formatting, and are one undo step each; typing in the YAML redraws the canvas. catena lays the graph out, and boxes you move are remembered in the project's `.catena/layout.json` (Tidy up forgets them)

- Data ports in the pipeline editor: each job shows the data it reads as hollow dots on its left edge and the data it writes as filled dots on its right, cyan for tables and violet for files. Drag from an output onto an input, or onto a job to give it a new input; data lines run dot to dot in the data's colour, and a job that reads another's output needs no separate "waits for" line. The job panel lists Data in (with the `$LUX_IN_…` variable the script reads) and Data out (kind and format, add and remove)
- Run a pipeline from the editor: **Run on** picks the cluster (the manifest's own `cluster_profile`, or any cluster you've added; remembered per project), **Run** saves the manifest and starts it, and the run monitor opens. With a job selected on the canvas, **Run from <job>** reruns that job and everything after it, reusing the jobs before it from the latest run
- **Run** on each project's card starts its manifest as saved, on the cluster last picked in its editor (shown on the button) or the one it names, and opens the run monitor. The card still opens the project when clicked anywhere else

### Changed
- Bundles catena 0.7.2 (was 0.7.1)
- Runs, Clusters and Connections fill the window like Projects: clusters and connections as cards side by side, runs as a full-width list. They follow the space left beside an open panel, not the window, and the runs list drops the cluster and start-time columns first when it gets narrow
- A cluster's card keeps its actions (test, edit, token, remove) on one row at the bottom, so long names don't wrap
- The run monitor and pipeline editor fit their graph once it's laid out (canvas 0.2), so small runs are no longer zoomed far out

## 0.1.0 – 2026-12-17

The first release. Bundles catena 0.7.1; works with servers running catena 0.6.2 up to 0.8.

### Added
- Installers for Linux (AppImage, deb), macOS (Apple silicon and Intel) and Windows, each
  with catena inside; the app starts it when you open it
- Connections: the catena inside the app, and team servers, which sign in with the
  organisation's account (authorization code + PKCE in your browser) or a token; sign-ins
  and tokens are kept encrypted with the OS keychain and renewed before they expire
- Clusters page: add, edit and remove clusters, the step-by-step connection test (with the
  API version to use), keep or forget a cluster's token; a cluster picker in the top bar
- Runs: every run with its state, on all clusters or the picked one, updated every 5 s
- Live run monitor: the pipeline as a graph with live states, the selected job's details,
  its stdout and stderr as they're written, the run's events, cancelling the run
- A loading screen while catena starts: the mark's dots pulse in a wave along the strands
- Retry a failed or cancelled run (catena 0.7): completed jobs are reused, and the run links
  back to the one it retries; reused jobs and job arrays (tasks done, each task's state)
  show on the graph and in the job's details
- Light and dark themes from the Catena Design System
- Version rules: the vendored catena client must match the bundled catena; the app checks
  a team server's catena against the range it supports and says what to do when it's
  outside
