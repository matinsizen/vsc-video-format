# Changelog

All notable changes to the VSC ecosystem are documented here.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), semver per package.

## [Unreleased]

### Changed

- **Removed** — Windows installer packaging: electron-builder/NSIS config, the
  `player:build` script, the release-workflow installer job, and the
  `VSC-Player-Setup-*.exe` / `*.nsis.7z` release assets. The desktop Player still runs
  from source on every OS (`npm run player:start`); watching a document needs no install
  at all anymore — see the Web Player below.
- **Added** — **VSC Web Player** (`player.html` on GitHub Pages): drop or pick a `.vsc`
  file and it plays in a sandboxed iframe (no network, no storage) right in the browser;
  the seven example documents are one click away. Nothing to install, nothing to download.
- **Added** — **`vsc_preview` MCP tool** (the plugin's 13th tool): wraps any document into
  a self-contained `<name>.preview.html` that plays in ANY browser — no Chromium, no
  FFmpeg, no render pipeline. `vsc_environment` now always reports `canPreview: true`.
- **Changed** — docs site now builds to the `/docs` Pages root
  (`https://matinsizen.github.io/vsc-video-format/`) with corrected canonical URLs,
  sitemap and a `.nojekyll`.

[Unreleased]: https://github.com/matinsizen/vsc-video-format/compare/v1.0.0...HEAD

## [1.0.0] — 2026-12-17

First public release of the complete ecosystem.

### VSC Format (@vsc/core 1.0.0)

- **Added** — `.vsc` format version 1: UTF-8 HTML document + manifest block
  (`application/vnd.vsc.manifest+json`), optional asset registry
  (`application/vnd.vsc.assets+json`), embedded runtime shim.
- **Added** — asset encodings `utf8`, `base64`, `gzip+base64` with SHA-256 integrity.
- **Added** — deterministic time contract (`window.__VSC_RENDER_MODE__` + `vsc.__step`).
- **Added** — parse / validate (coded diagnostics `VSCnnn`) / scaffold / targeted edit /
  integrity scanning / registry codec. Zero dependencies.
- **Added** — runtime shim API: `vsc.time`, `vsc.assets`, `vsc.audio` (offline render hook),
  `vsc.util` (deterministic helpers), error capture.
- **Added** — 47 core test cases including a simulated-browser shim harness.

### VSC Player (@vsc/player 1.0.0)

- **Added** — sandboxed document execution (`vscdoc://` protocol with strict CSP,
  render-mode injection, no Node access).
- **Added** — Player UI: welcome screen, auto-hiding playback chrome, transport controls,
  timeline scrubbing, presentation mode, diagnostics panel, keyboard shortcuts.
- **Added** — deterministic export pipeline: offscreen window at target resolution,
  per-frame `__step` capture, FFmpeg encode to MP4 (H.264) / WebM (VP9), offline audio
  muxing, per-frame progress, cancellation with partial-output cleanup.
- **Added** — Windows packaging: NSIS bootstrap installer (≤ 10 MB), `.vsc` file
  association + document icon, uninstall support; CI includes a silent-install +
  association test on a Windows runner.
- **Added** — end-to-end smoke test (real Electron under Xvfb → export → ffprobe).

### VSC Agent Plugin (@vsc/agent-mcp 1.0.0)

- **Added** — MCP stdio server (`2024-11-05`), dependency-free JSON-RPC implementation.
- **Added** — 12 tools: create / read / inspect / validate / edit / asset add+extract /
  execute / screenshot / render / fix / environment.
- **Added** — headless browser executor (Chrome/Chromium/Edge/Playwright discovery,
  `VSC_BROWSER` override) and deterministic renderer (frame-exact video + offline audio).
- **Added** — CLI (`vsc-agent`) mirroring all tools.
- **Added** — 18 test cases incl. real stdio MCP handshake and full render e2e.
- **Added** — distribution package ≤ 10 MB (verified automatically).

### Ecosystem

- **Added** — 7 example documents (canvas, WebGL raymarching, audio synthesis, interactive
  live document, typography with embedded assets) with generated previews and sample MP4s.
- **Added** — branding: original SVG logo family + generated PNG/ICO + social preview.
- **Added** — documentation: format spec, guides, troubleshooting, architecture, build docs,
  SEO docs site with sitemap/robots/JSON-LD.
- **Added** — CI (test matrix + size budgets + Windows association test) and release
  workflow producing downloadable installers/packages/renders with checksums.

[1.0.0]: https://github.com/matinsizen/vsc-video-format/releases/tag/v1.0.0
