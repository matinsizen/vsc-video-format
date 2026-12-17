# VSC Player — Web Player, Desktop (from Source) and Usage

**VSC Player** opens, executes, previews and renders `.vsc`
documents. Documents run with all modern web capabilities, in a sandbox, with no network
access. There are two ways to play a document:

1. **Web Player — nothing to install.** Open
   [player.html on GitHub Pages](https://matinsizen.github.io/vsc-video-format/player.html),
   drag a `.vsc` file onto it (or click through to the file dialog) and it plays in a
   sandboxed iframe — no upload, no network, fully offline-capable once the page is loaded.
   The seven example documents are one click away.
2. **Desktop Player — from source.** The Electron/Chromium desktop runtime adds keyboard
   transport, timeline scrubbing, presentation mode and frame-exact MP4/WebM export:

```bash
git clone https://github.com/matinsizen/vsc-video-format
cd vsc-video-format
npm install
npm run player:start              # runs the Player from source (Electron)
```

> There is no packaged installer by design: documents are plain HTML — the Web Player
> covers "double-click to watch", and the desktop runtime is a developer tool that lives
> in the repository. See [IMPLEMENTATION-STATUS.md](IMPLEMENTATION-STATUS.md) for exactly
> what is verified where.

## Using the Player

| Action | How |
| --- | --- |
| Open | Drag it into the window, `Ctrl+O`, or the welcome screen (Web Player: drag & drop or file picker) |
| Play / Pause | `Space` or the transport button (documents with the runtime clock) |
| Restart | `R` |
| Seek | Click/drag the timeline (timed documents) |
| Presentation mode | `F11` or `F` — chrome fades, document fills the window |
| Diagnostics | `⚑` panel — document console output and errors, live |
| Export | `Ctrl+E` — format, resolution, frame rate, duration, quality, audio, output path |

Documents run in a **sandboxed view**: `sandbox: true`, `contextIsolation: true`, no Node
integration, and a strict Content-Security-Policy (no network, embedded resources only).
A malformed or broken document cannot reach the operating system; errors surface in the
diagnostics panel instead of crashing the Player.

## Exporting video

See [render-html-to-mp4.md](render-html-to-mp4.md) for the full pipeline description.
Short version: exports render **offscreen at the chosen resolution** with the deterministic
clock — never a screen recording. FFmpeg must be on PATH; the Player detects it and tells
you exactly what to install if it isn't there.

## Keyboard reference

| Key | Action |
| --- | --- |
| `Space` | Play / pause |
| `R` | Restart |
| `←` / `→` | Seek ±1 s |
| `F` / `F11` | Presentation mode |
| `Ctrl+O` | Open document |
| `Ctrl+E` | Export dialog |
| `Esc` | Exit presentation / close dialogs |

## Troubleshooting

See [troubleshooting.md](troubleshooting.md).
