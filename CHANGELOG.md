# Changelog

## Unreleased

### Changed
- Bundles catena 0.7.2 (was 0.7.1)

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
