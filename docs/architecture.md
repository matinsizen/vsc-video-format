# VSC Architecture

The ecosystem is a small npm monorepo with strict boundaries. One shared core, three
consumers, zero duplicated format logic.

![VSC architecture](../branding/diagrams/architecture.svg)

```
vsc/
├── packages/
│   ├── core/        @vsc/core        — the format: parse / validate / scaffold / edit / asset codec
│   │   └── src/runtime/runtime-shim.js   — browser-side runtime embedded in every document
│   ├── agent/       @vsc/agent-mcp   — MCP server + CLI + headless executor + renderer
│   └── player/      @vsc/player      — Electron (Chromium) desktop runtime
├── examples/        seven self-contained demo documents
├── docs/            spec, guides, SEO pages, docs/site (static website)
├── branding/        SVG sources → generated PNG/ICO assets
├── scripts/         build / package / verify tooling
├── tests/           cross-package integration tests
└── .github/         CI, release pipeline, issue templates
```

## Layer boundaries

| Layer | May depend on | Must never |
| --- | --- | --- |
| `@vsc/core` | Node stdlib only | depend on Electron/puppeteer/FFmpeg |
| `@vsc/agent-mcp` | `@vsc/core`, `puppeteer-core` (optional), FFmpeg (external process) | depend on Electron |
| `@vsc/player` | `@vsc/core`, Electron | depend on `puppeteer-core` (it *is* Chromium) |
| documents | their own embedded everything | reach network / OS (Player enforces CSP) |

## Document flow

```
            ┌────────────────────┐
author ────▶│   @vsc/core        │  scaffold / edit / validate
or agent    └─────────┬──────────┘
                      │ .vsc (single file)
        ┌─────────────┼──────────────┐
        ▼             ▼              ▼
   vscdoc://      file:// copy    vsc_asset_extract
   (Player)       (agent executor)     (tooling)
        │             │
        ▼             ▼
  sandboxed view   headless Chromium
   preview          __step() loop
        │             │
        └──────┬──────┘
               ▼
      deterministic frame capture ──▶ FFmpeg ──▶ MP4 / WebM
```

## The deterministic clock (the key design)

All rendering paths share one contract — `vsc.__step(tMs)`:

1. The host injects `window.__VSC_RENDER_MODE__` **before** scripts run
   (Player: `vscdoc://` protocol handler; agent: `page.evaluateOnNewDocument`).
2. The shim replaces `window.requestAnimationFrame` with a queue flushed by `__step`, so
   even documents written with raw rAF become deterministic.
3. The host steps frames at exact intervals (`f · 1000 / fps`), captures each frame, and
   pipes it to FFmpeg. Wall-clock time never touches the output.
4. Audio is rendered by the *document itself* through `OfflineAudioContext`
   (`vsc.audio.defineOffline`) — lossless and sample-accurate, then muxed.

The same shim, the same contract, both consumers. That symmetry is why the Player's export
and the Agent Plugin's render behave identically, and why the format needs no proprietary
"render language".

## Isolation model (Player)

- Documents load from the `vscdoc://` privileged scheme with a CSP that allows only
  `'self' data: blob:` — external network requests are impossible, not merely linted.
- The document view runs with `sandbox: true`, `contextIsolation: true`, no Node access;
  its only bridge is a tiny preload that forwards console/error events.
- Exports happen in a separate hidden window; the original file is opened read-only and a
  failed export deletes partial output.

## Packaging constraints

| Artifact | Budget | Strategy |
| --- | --- | --- |
| Agent Plugin package | ≤ 10 MB | zero-dep MCP server + core; browser/FFmpeg discovered at runtime |
| VSC documents | none | single-file requirement *is* the format |
| Video output | none | size follows resolution/duration/quality |

There is no Player installer: documents play in the browser-based **Web Player** (deployed
from `docs/` on GitHub Pages — no distribution artifact at all), and the desktop Player
runs from source.

`scripts/verify-sizes.mjs` fails the release if the Agent Plugin exceeds its budget
(wired into CI and the release workflow).

## Build & test

See [build.md](build.md) for the full command reference and [CI workflows](../.github/workflows/ci.yml).
