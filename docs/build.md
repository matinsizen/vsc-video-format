# Building VSC from Source

## Prerequisites

| Tool | Version | Needed for |
| --- | --- | --- |
| Node.js | ≥ 20 | everything |
| npm | ≥ 10 | everything |
| FFmpeg | any recent | rendering tests + runtime export |
| Chromium/Chrome | current | agent execute/screenshot tests |
| Electron | installed by `npm install` | Player dev runs + smoke test |
| Linux CI containers | `Xvfb` (usually preinstalled with xvfb packages) | Player smoke test |

## Setup

```bash
git clone https://github.com/matinsizen/vsc-video-format
cd vsc
npm install          # installs all workspaces incl. Electron
```

> **Sandboxed/locked-down npm setups:** some environments block package install
> scripts, which prevents `app-builder-bin` (used by electron-builder) from
> placing its native helper. If `npm run player:build` reports
> `app-builder ENOENT`, install the helper binary manually at the version
> electron-builder's `builder-util` expects (for electron-builder 25.1.8 that is
> `5.0.0-alpha.10`) and copy it into every `app-builder-bin` copy:
>
> ```bash
> npm i app-builder-bin@5.0.0-alpha.10 --no-save
> find node_modules -type d -name app-builder-bin | while read d; do
>   [ -f "$d/linux/x64/app-builder" ] || cp node_modules/app-builder-bin/linux/x64/app-builder "$d/linux/x64/"
> done
> ```
>
> This is an environment quirk, not a repository requirement — on normal setups
> `npm install` is enough.

## Common commands

```bash
# Tests
npm run test:core          # format library (node:test)
npm run test:agent         # MCP server + tools (browser tests skip gracefully if no Chromium)
npm run test:integration   # cross-package tests
npm test                   # everything

# Examples
npm run validate:examples  # validate all examples/*.vsc
node scripts/build-examples.mjs            # regenerate examples
PLAYWRIGHT_BROWSERS_PATH=… node scripts/generate-previews.mjs --videos  # regenerate previews + sample renders

# Branding
npm run build:icons        # SVG → PNG/ICO (uses sharp)

# Player
npm run player:start       # run the Player from source
npm run player:build       # electron-builder: Windows installer artifacts
npm run player:test:smoke  # real Electron smoke test (Xvfb on Linux)

# Distribution
npm run package:agent      # build the ≤10 MB Agent Plugin package
npm run verify:sizes       # fail if any distributable exceeds its budget
```

## Building the Windows installer

```bash
npm run player:build
# → packages/player/dist/VSC-Player-Setup-<version>.exe  (nsis-web bootstrap)
```

electron-builder builds the NSIS bootstrap installer (small download, fetches the Chromium
runtime during installation). Building on a Windows runner is the supported path
(`.github/workflows/release.yml` does exactly this on every tag); cross-building from
Linux works for most cases but a Windows runner is authoritative.

The installer embeds:
- the `.vsc` file association + document icon (`build/vsc-doc.ico`),
- the application icon (`build/icon.ico`),
- per-machine install with folder choice (NSIS assisted mode),
- an uninstaller that removes the association.

## Verifying a release locally

```bash
npm run package:agent
npm run player:build
npm run verify:sizes
sha256sum packages/agent/dist/*.zip packages/player/dist/*.exe > SHA256SUMS.txt
```

`scripts/verify-sizes.mjs` enforces the hard budgets (Agent Plugin ≤ 10 MB, Player
installer ≤ 10 MB) and prints a size table.

## Regenerating everything from source

All generated artifacts have committed sources:

| Artifact | Source | Command |
| --- | --- | --- |
| `examples/*.vsc` | `scripts/build-examples.mjs` | `node scripts/build-examples.mjs` |
| `docs/preview/*.png`, `release/examples/*.mp4` | `scripts/generate-previews.mjs` | `node scripts/generate-previews.mjs --videos` |
| `branding/png/*`, `branding/ico/*` | `branding/svg/*.svg` | `npm run build:icons` |
| runtime shim | `packages/core/src/runtime/runtime-shim.js` | embedded automatically |

## Code layout notes

- `packages/core/src/` — ESM, zero dependencies, fully covered by `node:test`.
- `packages/agent/src/` — ESM; `mcp.mjs` (protocol), `tools.mjs` (handlers + schemas),
  `executor.mjs` (browser), `renderer.mjs` (video).
- `packages/player/src/main/` — ESM Electron main; `docserver.mjs` (vscdoc:// protocol +
  CSP), `window.mjs`, `export.mjs`, `ffmpeg.mjs`, `ipc.mjs`.
- `packages/player/src/shell/` — the Player UI (vanilla HTML/CSS/JS).
- `packages/player/src/preload/` — CommonJS bridges (sandboxed renderers require CJS).
