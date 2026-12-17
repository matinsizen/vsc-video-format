# Implementation Status — honest ledger

Last updated: **2026-12-17** (post-v1.0.0: Windows packaging retired, Web Player +
`vsc_preview` shipped). This file separates what is **implemented and
verified**, what is **partial**, and what is **planned**. Everything the README or docs
advertise traces back to a line in the *verified* section or an explicit entry here.

Legend: ✅ implemented + verified · 🟡 partial (works, with documented limits) ·
⬜ planned (not in this release)

## 1. VSC Format (@vsc/core)

| Feature | Status | Verification |
| --- | --- | --- |
| `.vsc` = UTF-8 HTML + manifest + asset registry + embedded runtime | ✅ | 47 core tests; all 7 examples |
| Asset encodings `utf8` / `base64` / `gzip+base64` + SHA-256 integrity | ✅ | `assets.test.js` round-trips + corruption detection |
| Self-containment scanning (attributes, CSS, fetch/import/WS/Worker) | ✅ | `integrity.test.js` — 10+ hit kinds |
| Coded diagnostics (`VSCnnn`) with hints | ✅ | `validate.test.js` |
| Targeted editing (manifest/style/script/body/assets) with byte-stable spans | ✅ | `edit.test.js` |
| Deterministic time contract + rAF re-driving in render mode | ✅ | simulated-browser harness `runtime-shim.test.js` + headless Chromium e2e |
| Offline audio hook (`vsc.audio.defineOffline` → WAV) | ✅ | WebM-with-audio render e2e (opus stream probed) |
| Deterministic seeded utils | ✅ | `runtime-shim.test.js` |
| Large embedded assets (multi-MB) | ✅ | 1 MiB random-bytes round-trip test |
| Version migration tooling (format ≥ 2) | ⬜ planned | policy defined in spec §9; nothing to migrate yet |
| WebGPU-specific tests | ⬜ planned | capability passes through Chromium; passthrough verified only |

## 2. VSC Player (@vsc/player)

| Feature | Status | Verification |
| --- | --- | --- |
| Open `.vsc` files (dialog, drag&drop, CLI arg) | ✅ | smoke e2e opens via CLI; dialog UI manual |
| Sandboxed execution (`vscdoc://` + strict CSP + `sandbox:true` + no Node) | ✅ | CSP enforced per response; documents cannot reach network |
| Preview + playback controls (play/pause/restart/seek/timeline) | ✅ | exercised in smoke; UI interactions manual |
| Presentation mode, diagnostics panel, status (fps/size), keyboard shortcuts | ✅ | implemented; manual QA |
| Deterministic render pipeline (offscreen window, `__step`, FFmpeg, progress, cancel) | ✅ | smoke e2e: VP9 480×360, 60 frames, **exactly 2.000 s** duration |
| Offline audio muxing | ✅ | same pipeline as agent renderer (probed audio stream) |
| Error reporting (document console, page errors, renderer-gone) | ✅ | bridge tested in smoke |
| **Web Player** (browser playback: drag & drop, file picker, example gallery, sandboxed iframe) | ✅ | served from `/docs` on GitHub Pages; client-side only, no network |
| Packaged installers (Windows NSIS, macOS, Linux) | ⬜ removed | retired after v1.0.0 — packaging needed Windows CI and produced unsigned SmartScreen-flagged binaries; the Web Player covers zero-install playback and the desktop Player runs from source on every OS |
| `.vsc` file association + document icon | ⬜ removed | came with the installer; replaced by the Web Player's drop-a-file workflow |

## 3. VSC Agent Plugin (@vsc/agent-mcp)

| Feature | Status | Verification |
| --- | --- | --- |
| MCP stdio server (`2024-11-05`), dependency-free | ✅ | real subprocess handshake test (initialize/tools/list/tools/call) |
| 13 tools with schemas + structured output + error/hint | ✅ | tools tests + integration invariant |
| `vsc_preview` — instant browser preview without render | ✅ | `tools-preview.test.mjs` — self-contained sandboxed output, diagnostics surfaced, `outPath` honored |
| Headless execution + diagnostics (console/page/shim errors, capabilities) | ✅ | browser e2e incl. intentional-failure reporting |
| Deterministic screenshots (byte-identical at same t) | ✅ | e2e determinism assertion |
| Deterministic MP4 (H.264) + WebM (VP9) export | ✅ | ffprobe-verified dimensions/codec/duration |
| Offline audio muxing (opus/aac) | ✅ | WebM e2e with audio stream |
| Browser discovery (Chrome/Chromium/Edge/Playwright cache/`VSC_BROWSER`) | ✅ | discovery test in CI matrix |
| FFmpeg discovery (PATH + locations + Playwright bundle) | ✅ | unit tests |
| `vsc-agent` CLI (all tools) | ✅ | used by CI smoke flows |
| Distribution package ≤ 10 MB (vendored core, no bundled browser) | ✅ | `package:agent` + `verify:sizes` |
| MCP resources/prompts primitives | ⬜ planned | tools cover the workflow |
| HTTP/SSE MCP transport | ⬜ planned | stdio first; `callTool()` is transport-agnostic |

## 4. Ecosystem

| Feature | Status | Verification |
| --- | --- | --- |
| 7 example documents across canvas/WebGL/audio/interactive/embedded assets | ✅ | strict-validated; rendered to MP4 end-to-end |
| Generated preview PNGs + sample MP4 renders | ✅ | produced by committed scripts, regenerated in CI |
| Branding (logo family, icons, ICO, social preview) | ✅ | SVG sources + build script + visual check |
| Documentation (spec, guides, troubleshooting, architecture, build) | ✅ | — |
| Docs site (SEO pages, meta/OG/JSON-LD, sitemap, robots) + Web Player | ✅ | static pages in `/docs`, branch-deployed on GitHub Pages |
| CI: test matrix (Node 20/22) + size budgets + examples validation | ✅ | workflows committed |
| Release workflow: attaches Agent package + checksums to the GitHub Release | ✅ | workflow committed; runs on tag push |
| GitHub repository publication | ✅ | github.com/matinsizen/vsc-video-format — public, CI badge live |
| npm publication of `@vsc/core` / `@vsc/agent-mcp` | ⬜ planned | after repo publication; `npm publish --access public` from packages |
| Compatibility matrix across MCP clients (Claude Desktop, Cline, …) | 🟡 | protocol subset implemented + tested; client-by-client verification is planned and the docs distinguish verified vs expected |
| Screenshots/GIFs of the Player UI in README | 🟡 | document previews included; Player UI screenshots need a desktop capture (planned) |

## 5. Verification evidence index

| Claim | Evidence |
| --- | --- |
| Format correctness | `packages/core/test/*.test.js` — 47 passing |
| Agent pipeline | `packages/agent/test/*.test.mjs` — 23 passing (browser + MCP stdio + preview) |
| Player pipeline | `packages/player/test/unit.test.mjs` + `test/smoke.mjs` (ffprobe: VP9, exact duration) |
| Examples | `tests/integration.test.mjs` + `npm run validate:examples` |
| Size budgets | `scripts/verify-sizes.mjs` in CI |
| Determinism | byte-identical screenshot test; `format.duration = 2.000000` probe |
