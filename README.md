<div align="center">

<img src="branding/png/logo-mark-256.png" width="112" alt="VSC logo" align="top">

# VSC — Visual Self-Contained Computing

**One file. Any visual. Every asset inside.**
A universal, self-contained, editable, executable **visual computing & video format** —
plus a Chromium-powered desktop Player and an MCP plugin for AI agents.

[![CI](https://github.com/matinsizen/vsc-video-format/actions/workflows/ci.yml/badge.svg)](https://github.com/matinsizen/vsc-video-format/actions/workflows/ci.yml)
![format](https://img.shields.io/badge/format-vsc%201-blueviolet)
![license](https://img.shields.io/badge/license-MIT-green)
![player](https://img.shields.io/badge/player-runs%20in%20your%20browser-6366f1)
![tests](https://img.shields.io/badge/tests-70%2B%20automated-success)

[Web Player](https://matinsizen.github.io/vsc-video-format/player.html) · [Downloads](#installation) · [Quick start](#quick-start) · [Format spec](docs/spec/VSC-FORMAT-SPEC.md) · [Agent tools](docs/agents.md) · [Examples](examples/README.md)

</div>

---

## What is VSC?

**VSC** turns a plain HTML file into a portable visual medium. A `.vsc` document is a
single UTF-8 file containing readable HTML, CSS and JavaScript **plus every asset it
needs** — images, audio, video, fonts, 3D models, data — embedded with integrity
checksums and optional compression. It plays in any browser, opens in any text editor,
renders to standard **MP4/WebM** with frame-exact timing, and AI agents can author it
end-to-end through MCP tools.

| | Traditional video (MP4) | Web project folder | **VSC document** |
| --- | --- | --- | --- |
| Editable logic | ✗ | ✓ | ✓ |
| Single portable file | ✓ | ✗ | ✓ |
| Computational / interactive | ✗ | ✓ | ✓ |
| Renders to standard video | ✓ (it *is* video) | via screen capture | ✓ deterministic, any resolution |
| Authorable by AI agents | hard | needs glue | ✓ first-class tooling |
| Works offline, inspectable | — | after zipping | ✓ always |

> VSC is **not** a restricted animation-template format. There is no whitelist of visual
> styles: if the web can render it — Canvas, WebGL, WebGPU, WebAudio, WASM, workers,
> interactive DOM — a VSC document can contain it.

## The three components

```
┌─────────────────┐    ┌──────────────────────┐    ┌────────────────────┐
│   VSC Format    │───▶│     VSC Player       │    │  VSC Agent Plugin  │
│  @vsc/core      │    │  browser + desktop,  │    │  13 MCP tools:     │
│  parse·validate │    │  sandboxed preview,  │    │  create·validate·  │
│  edit·assets    │    │  MP4/WebM export     │    │  preview·render    │
└─────────────────┘    └──────────────────────┘    └────────────────────┘
        └──────────────── single .vsc file ────────────────────────┘
```

<p align="center">
  <img src="docs/preview/01-hello-vsc.png" width="45%" alt="Hello VSC — intro animation preview">
&nbsp;
  <img src="docs/preview/04-nebula-webgl.png" width="45%" alt="WebGL raymarched nebula preview">
</p>
<p align="center"><sub>Real frames captured by the deterministic render pipeline —
left: <a href="examples/01-hello-vsc.vsc">01-hello-vsc.vsc</a> ·
right: <a href="examples/04-nebula-webgl.vsc">04-nebula-webgl.vsc</a> (raw WebGL shaders)</sub></p>

- **[VSC Format](docs/spec/VSC-FORMAT-SPEC.md)** — the format: manifest, embedded asset
  registry (`utf8` / `base64` / `gzip+base64`, SHA-256 verified), embedded runtime with a
  deterministic clock, offline audio hook, coded diagnostics. Implemented by the
  zero-dependency `@vsc/core` library.
- **[VSC Player](docs/player.md)** — documents execute in a **sandbox** (strict CSP, no
  network, no Node access): instantly in the browser via the
  **[Web Player](https://matinsizen.github.io/vsc-video-format/player.html)** (drag & drop,
  nothing to install), or as the Electron/Chromium desktop runtime from source, which also
  exports **deterministically** to video at any resolution. It is a player — deliberately
  **not an editor**.
- **[VSC Agent Plugin](docs/agents.md)** — an MCP server + CLI giving AI agents the full
  production workflow: create → validate → execute → screenshot → edit → preview → render.
  Headless, structured errors, ≤ 10 MB package.

## Why deterministic export matters

VSC never screen-records. Export drives the document's **virtual clock** frame-by-frame
in a hidden window at the *target* resolution and pipes frames into FFmpeg:

```
for f in 0…N-1:
    vsc.__step(f · 1000 / fps)     # virtual time, immune to machine speed
    capture frame                   # offscreen, full quality
FFmpeg → MP4 (H.264) / WebM (VP9)  # + lossless offline audio (OfflineAudioContext)
```

60 fps × 10 s is exactly 600 frames — on any machine, at 480p or 4K. The same document
always produces the same output, which makes renders testable and CI-friendly.

## Installation

### Nothing to install — Web Player

Open the **[VSC Web Player](https://matinsizen.github.io/vsc-video-format/player.html)**,
drag any `.vsc` file onto it (or pick one), and it plays in a sandboxed iframe in your
browser — no upload, no network, no install. The seven example documents load with one
click. The desktop Player needs no download either: it runs from source on any OS.

### VSC Agent Plugin

```bash
npm i -g @vsc/agent-mcp
```

MCP client configuration (Claude Desktop, Cline, Continue, any MCP client):

```json
{ "mcpServers": { "vsc": { "command": "vsc-agent-mcp" } } }
```

Requirements: Node ≥ 20 always. **Preview needs nothing else** (`vsc_preview` produces a
self-contained HTML that plays in any browser); a Chromium browser + FFmpeg are only
needed for execute/render (discovery is automatic; `vsc_environment` reports exactly what
is available).

### No install at all

```bash
npx @vsc/agent-mcp validate my-video.vsc
npx @vsc/agent-mcp preview  my-video.vsc     # instant browser preview
npx @vsc/agent-mcp render   my-video.vsc --out out.mp4
```

## Quick start

### 1 · Play an example

Open the **[Web Player](https://matinsizen.github.io/vsc-video-format/player.html)** and
click any example chip — or grab a file from
[`examples/`](examples/README.md) and drop it onto the player. They are single files; open
one in your editor to see how readable they are.

### 2 · Author a minimal document

```bash
npx @vsc/agent-mcp create my-video.vsc --title "My Video" --duration 6
```

…or write it by hand:

```html
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Pulse</title>
<script type="application/vnd.vsc.manifest+json">
{ "vsc": { "format": 1 }, "title": "Pulse", "width": 1280, "height": 720,
  "frameRate": 60, "duration": 4 }
</script>
<script id="vsc-runtime">/*! VSC Runtime — paste from @vsc/core */</script>
<style>html,body{margin:0;height:100%;background:#0b1020;color:#22d3ee;
  display:grid;place-items:center;font:800 64px system-ui}</style>
</head>
<body>
  <div id="t">0.00</div>
  <script id="vsc-main">
    window.vsc.time.onFrame((t) => {
      document.getElementById("t").textContent = t.toFixed(2);
    });
  </script>
</body>
</html>
```

The rule for export-friendly animation: **drive everything from the clock** (`t`), seed
randomness (`vsc.util.seededRandom`), and register audio via
`vsc.audio.defineOffline()`. Full guide: [docs/create-vsc.md](docs/create-vsc.md).

### 3 · Validate, preview, render

```bash
npx @vsc/agent-mcp validate my-video.vsc     # coded diagnostics with hints
npx @vsc/agent-mcp execute  my-video.vsc     # headless smoke run
npx @vsc/agent-mcp preview  my-video.vsc     # instant browser preview — no render needed
npx @vsc/agent-mcp render   my-video.vsc --out my-video.mp4   # frame-exact MP4
```

### 4 · From an AI agent

Ask your MCP-enabled agent to *"create a 10-second particle animation as a .vsc document
and render it to MP4"* — it now has the tools to do the whole job. Tool reference:
[packages/agent/TOOLS.md](packages/agent/TOOLS.md).

## Supported capabilities

Everything the underlying Chromium engine supports — VSC imposes **no artificial
restrictions**:

| Category | Technologies |
| --- | --- |
| Graphics | HTML/CSS, Canvas 2D, SVG, WebGL, WebGPU* |
| Motion | Web Animations API, CSS animations/transitions (re-driven by the virtual clock in render mode) |
| Media | Web Audio (+ lossless offline render), embedded audio/video, WebCodecs* |
| Compute | Web Workers, WebAssembly, typed arrays |
| Interaction | Pointer/keyboard/touch — live documents (`duration: null`) are fully interactive |

\* subject to the runtime's support matrix (the Player ships a current Chromium; the
agent tooling reports the host browser's capabilities via `vsc_environment`).

**Format guarantees:** single physical file · UTF-8 · human-readable logic · embedded
assets with integrity checks · strict-mode self-containment · coded diagnostics ·
versioned spec with a compatibility policy.

## Documentation

| Document | Purpose |
| --- | --- |
| [Format specification v1.0](docs/spec/VSC-FORMAT-SPEC.md) | Normative: anatomy, manifest, assets, time contract, diagnostics |
| [What is VSC?](docs/what-is-vsc.md) | The problem, the idea, a 60-second example |
| [Creating documents](docs/create-vsc.md) | Authoring guide + determinism rules |
| [Rendering to MP4](docs/render-html-to-mp4.md) | The export pipeline, all entry points |
| [AI agents & videos](docs/agents.md) | Agent workflow, tools, installation |
| [MCP integration](docs/mcp-integration.md) | Client configs, handshake, env vars |
| [Player guide](docs/player.md) | Web Player + desktop from source, usage, shortcuts |
| [Architecture](docs/architecture.md) | Boundaries, isolation model, data flow |
| [Build instructions](docs/build.md) | From source, verification |
| [Troubleshooting](docs/troubleshooting.md) | Common issues + fixes |
| [Implementation status](docs/IMPLEMENTATION-STATUS.md) | ✅ completed · 🟡 partial · ⬜ planned — the honest ledger |
| [Docs site](https://matinsizen.github.io/vsc-video-format/) | SEO pages + Web Player (GitHub Pages) |

## Examples

| Example | Demonstrates |
| --- | --- |
| [01-hello-vsc.vsc](examples/01-hello-vsc.vsc) | Minimal intro animation — start reading here |
| [02-particle-flow.vsc](examples/02-particle-flow.vsc) | 6,000-particle canvas flow field, deterministic |
| [03-typography-reel.vsc](examples/03-typography-reel.vsc) | Kinetic typography + embedded SVG asset |
| [04-nebula-webgl.vsc](examples/04-nebula-webgl.vsc) | Raw WebGL raymarched nebula |
| [05-soundwave.vsc](examples/05-soundwave.vsc) | WebAudio soundtrack + synced visuals (offline-rendered audio) |
| [06-interactive-dashboard.vsc](examples/06-interactive-dashboard.vsc) | Live interactive document (hover/keys) |
| [07-agent-showcase.vsc](examples/07-agent-showcase.vsc) | Agent-style product report animation |

Full renders of every example ship as MP4s in each [Release](https://github.com/matinsizen/vsc-video-format/releases).

## Quality & verification

- **70+ automated tests**: format round-trips, corruption detection, integrity scanning,
  runtime clock (simulated browser + real Chromium), MCP stdio handshake e2e, headless
  render e2e with ffprobe assertions, and a **real Electron Player smoke test** (opens a
  document, exports VP9, verifies duration is *exactly* correct).
- **CI**: Node 20/22 matrix, size budgets and examples validation on every push.
- **Size discipline**: Agent package ≤ 10 MB — enforced by `npm run verify:sizes` before
  every release. Documents and videos: no limits, by design.
- Every advertised feature is traceable in
  [docs/IMPLEMENTATION-STATUS.md](docs/IMPLEMENTATION-STATUS.md) — completed, partial,
  or planned, nothing in between.

## Roadmap

1. **Web Player upgrades**: transport controls over the document clock (play/pause/seek),
   an installable offline PWA, and shareable `?src=` links to raw documents.
2. **Format v1.x extensions**: per-asset lazy decryption, multi-channel audio, subtitle tracks.
3. **npm publication** of `@vsc/core` / `@vsc/agent-mcp`.
4. **Player UI captures** for the README (desktop screenshots/GIFs).
5. WebGPU-specific test coverage.

## Contributing

Issues, ideas and PRs welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). The format spec is
normative: format changes must update it in the same PR. Security reports: see
[SECURITY.md](SECURITY.md) (private reporting).

## License

[MIT](LICENSE) © 2026 matinsizen. The brand assets in `branding/` are part of the project
(editable SVG sources included).
