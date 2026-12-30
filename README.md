<p align="center">
  <img src="build/icon.svg" width="96" alt="">
</p>

<p align="center">
<a href="https://github.com/c-demone/catena-app/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/c-demone/catena-app/actions/workflows/ci.yml/badge.svg?branch=main"></a>
<a href="https://github.com/c-demone/catena-app/releases"><img alt="Latest release" src="https://img.shields.io/github/v/release/c-demone/catena-app?sort=semver"></a>
<a href="https://github.com/c-demone/catena-py"><img alt="Bundled catena" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fc-demone%2Fcatena-app%2Fmain%2Fpackage.json&query=%24.catena.version&label=bundles%20catena&prefix=v&color=18c3ef"></a>
<img alt="Platforms" src="https://img.shields.io/badge/platforms-macOS%20%7C%20Windows%20%7C%20Linux-213c5e">
<a href="https://c-demone.github.io/catena-py/app/"><img alt="Docs" src="https://img.shields.io/badge/docs-catena--app-3b6496"></a>
<a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-AGPL--3.0-c0392b"></a>
</p>

# catena-app

catena's desktop app: pick a cluster, run pipelines and watch them live. It carries
[catena](https://github.com/c-demone/catena-py) inside, so there is nothing else to install.

- **Clusters.** Add a Slurm cluster, test the connection step by step, keep its token in
  your keychain, and pick the cluster you're working on.
- **Runs.** Every run with its state, on all clusters or the one you picked.
- **Live run monitor.** The pipeline as a graph with each job's state, its details, logs
  and events, and cancelling a run.
- **Team servers.** Connect to a catena server your organisation runs and sign in with
  your organisation's account (Entra ID, Okta, Keycloak…); your jobs run as your own
  Slurm account.

Documentation: <https://c-demone.github.io/catena-py/app/>

## Versions

Each catena-app release bundles one catena release and works with servers in a range of
catena versions. Both are in `package.json`:

```json
"catena": { "version": "0.7.1", "supports": ">=0.6.2 <0.8.0" }
```

CI keeps them together: the TypeScript client in `vendor/catena-client` must be that
catena's (`npm run sync-client` copies it from the tag), the pin must be inside the range,
and the catena release must have a frozen build for every OS. When the app opens a team
server, it checks the server's version against the range and says what to do if it's
outside.

## Develop

```sh
npm install
pip install "catena[serve] @ git+https://github.com/c-demone/catena-py@v0.7.1"
npm run dev          # Vite + Electron; uses `catena` from PATH (or CATENA_BIN)
npm run check        # types, tests, the vendored client, the version rules
```

To work on the screens in a browser instead, start catena yourself and point Vite at it:

```sh
catena serve --cors http://localhost:5173
VITE_CATENA_URL=http://127.0.0.1:8765 VITE_CATENA_TOKEN=<token from ~/.catena/serve.json> npx vite
```

To build an installer for this machine:

```sh
npm run sidecar      # the pinned catena for this OS, checked against its release
npm run dist         # → release/
```

## Releasing

1. Raise `version` in `package.json` and add its section to `CHANGELOG.md`; to move to a
   new catena, change `catena.version` (and `catena.supports` if needed) and run
   `npm run sync-client`. Merge.
2. Tag: `git tag -a v0.1.0 -m "catena-app 0.1.0" && git push origin refs/tags/v0.1.0`.
3. The release workflow builds the installers for Linux, macOS (Apple silicon and Intel)
   and Windows, each with catena inside, and publishes them with checksums.

The installers aren't code-signed yet, so macOS and Windows ask for confirmation the first
time they open.

## Licence

AGPL-3.0-only, the same licence as catena's core. A commercial licence is available for
organisations that can't use the AGPL; see catena's
[Licensing](https://c-demone.github.io/catena-py/license/) page. The vendored TypeScript
client in `vendor/catena-client/` is Apache-2.0. Each source file names its licence in its
first lines (`SPDX-License-Identifier`).
