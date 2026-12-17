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
npm run player:start       # run the desktop Player from source
npm run player:test:smoke  # real Electron smoke test (Xvfb on Linux)

# Site
npm run build:site         # regenerate the docs/ Pages site (+ Web Player)

# Distribution
npm run package:agent      # build the ≤10 MB Agent Plugin package
npm run verify:sizes       # fail if any distributable exceeds its budget
```

## Playing documents without building anything

There is no packaging step for the Player — documents play directly in the browser via the
**[Web Player](https://matinsizen.github.io/vsc-video-format/player.html)** (deployed from
this repo's `docs/` directory on GitHub Pages), and the desktop Player runs from source
with `npm run player:start`. For agents and CI, `vsc_preview` wraps any document into a
self-contained `.preview.html` that plays in any browser without Chromium or FFmpeg.

## Verifying a release locally

```bash
npm run package:agent
npm run verify:sizes
sha256sum packages/agent/dist/*.zip > SHA256SUMS.txt
```

`scripts/verify-sizes.mjs` enforces the hard budget (Agent Plugin ≤ 10 MB) and prints a
size table.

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
  `preview.mjs` (browser preview builder), `executor.mjs` (browser), `renderer.mjs` (video).
- `packages/player/src/main/` — ESM Electron main; `docserver.mjs` (vscdoc:// protocol +
  CSP), `window.mjs`, `export.mjs`, `ffmpeg.mjs`, `ipc.mjs`.
- `packages/player/src/shell/` — the Player UI (vanilla HTML/CSS/JS).
- `packages/player/src/preload/` — CommonJS bridges (sandboxed renderers require CJS).
