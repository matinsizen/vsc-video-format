# VSC Player — Installation, Usage and Windows Integration

**VSC Player** is a desktop application that opens, executes, previews and renders `.vsc`
documents. It is powered by a full Chromium engine (Electron) — documents run with all
modern web capabilities, in a sandbox, with no network access. It is **not an editor**:
documents are created and modified in editors/agents; the Player executes them.

## Install (Windows)

1. Download `VSC-Player-Setup-<version>.exe` from the repository's
   [Releases](https://github.com/matinsizen/vsc-video-format/releases) page.
2. Run it. The setup wizard lets you choose the install folder and creates shortcuts.
3. Done. The installer:
   - associates **`.vsc`** with VSC Player (double-click a `.vsc` file to play it),
   - registers a dedicated document icon and application identity,
   - registers a clean uninstaller that removes the association.

The installer is a bootstrap package (≤ 10 MB): the Chromium runtime is downloaded during
installation and shown as progress. Verify checksums from `SHA256SUMS.txt`:

```powershell
Get-FileHash VSC-Player-Setup-1.0.0.exe -Algorithm SHA256
```

> Status note: releases are produced by CI (GitHub Actions on a Windows runner, with an
> automated silent-install + file-association smoke test). See
> [IMPLEMENTATION-STATUS.md](IMPLEMENTATION-STATUS.md) for exactly what is verified where.

## Install (development / other platforms)

```bash
git clone https://github.com/matinsizen/vsc-video-format
cd vsc
npm install
npm run player:start              # runs the Player from source (Electron)
```

Linux/macOS run from source today; packaged installers are produced for Windows first
(see the roadmap in the README).

## Using the Player

| Action | How |
| --- | --- |
| Open | Double-click a `.vsc` file, drag it into the window, `Ctrl+O`, or the welcome screen |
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
