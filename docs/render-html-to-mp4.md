# How to Render HTML & JavaScript Animations to MP4 (with VSC)

Rendering a web animation to video usually means screen-recording a browser window: fragile
timing, whatever size the window happens to be, dropped frames. VSC's pipeline is different:
it **drives the animation clock itself**, renders offscreen at the exact target resolution,
and encodes every frame. The result is deterministic — the same document always produces
the same frames.

## The pipeline

```
document (.vsc)
   │  loaded into a hidden Chromium window at W×H (not the preview size)
   │  window.__VSC_RENDER_MODE__ injected before scripts run
   ▼
for each frame f:
   vsc.__step(f · 1000 / fps)      ← deterministic virtual clock, not wall time
   capture frame                     (offscreen render, full quality)
   ▼
FFmpeg image2pipe ──► H.264 MP4 / VP9 WebM      (+ offline-rendered audio mux)
```

Key properties:

- **Frame-exact timing** — 60 fps × 10 s = exactly 600 captured frames; nothing depends on
  how fast the machine is.
- **Target resolution** — export 1080p, 4K, or the document's canonical size regardless of
  the preview window.
- **Synchronized audio** — documents that implement `vsc.audio.defineOffline()` get their
  soundtrack rendered losslessly through `OfflineAudioContext` and muxed in.
- **Safety** — the original document is never touched; failed exports delete partial output.

## Option A — VSC Player (desktop)

1. Open the `.vsc` file (double-click, drag into the window, or `Ctrl+O`).
2. Press **Export…** (or `Ctrl+E`).
3. Choose format (MP4/WebM), resolution, frame rate, duration, quality, audio.
4. **Render.** Progress is per-frame; cancel anytime.

Requires [FFmpeg](https://ffmpeg.org) on PATH (the Player shows a clear hint if missing).
The Player's renderer never records the screen — see [architecture](architecture.md).

## Option B — Agent Plugin CLI (headless, scriptable)

```bash
# one file
npx @vsc/agent-mcp render my-video.vsc --out out.mp4 --quality good

# explicit overrides for a live (interactive) document
npx @vsc/agent-mcp render dashboard.vsc --out clip.mp4 --duration 5 --width 1920

# WebM with audio, draft speed
npx @vsc/agent-mcp render my-video.vsc --out clip.webm --quality draft
```

Quality presets: `draft` (CRF 28/40), `good` (CRF 23/34), `high` (CRF 18/28).

## Option C — MCP tools from an AI agent

The same capability as a tool call (see [MCP integration](mcp-integration.md)):

```json
{ "name": "vsc_render",
  "arguments": { "path": "my-video.vsc", "outPath": "out.mp4",
                 "quality": "good", "withAudio": true } }
```

The agent can check readiness first with `vsc_environment` (browser + FFmpeg discovery).

## What your document must provide

| Requirement | How |
| --- | --- |
| Deterministic visuals | Read time from `vsc.time` / `onFrame`, not `Date.now()`; seed randomness with `vsc.util.seededRandom`. |
| A duration | In the manifest, or explicitly per export. |
| Audio (optional) | `vsc.audio.defineOffline(fn)` + `"audio": true` in the manifest. |

Documents using raw `requestAnimationFrame` also work: in render mode the runtime re-drives
rAF from the virtual clock. Documents without the runtime shim at all can still be exported
via approximate real-time capture, but the deterministic path is always preferred.

## Verifying output

```bash
ffprobe -v error -select_streams v:0 -show_entries stream=width,height,codec_name:format=duration out.mp4
```

The test suite does exactly this ([browser tests](../packages/agent/test/browser.test.mjs)):
render a document, probe the MP4/WebM, assert dimensions, codec and duration.

## Troubleshooting

- **"FFmpeg not found"** — install FFmpeg and ensure `ffmpeg` is on PATH
  ([details](troubleshooting.md)).
- **"No duration to render"** — the document is live; pass `--duration`.
- **Flicker/blank frames** — the document likely repaints outside the clock; see
  [the deterministic rules](create-vsc.md#3-rules-for-deterministic-export-friendly-animation).
- **Audio missing** — the document must implement `vsc.audio.defineOffline` for lossless
  audio; otherwise the video exports without sound and a warning is reported.
