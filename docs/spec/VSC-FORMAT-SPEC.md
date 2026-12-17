# VSC Format Specification — Version 1.0

Status: **Stable** · Reference implementation: [`@vsc/core`](../../packages/core) · Format version: `1`

VSC (Visual Self-Contained Computing) is a single-file document format for computational
visual media — animations, simulations, data visualization, interactive scenes, and
video-like content. A `.vsc` file is a **plain UTF-8 HTML document** with a small set of
conventions that make it self-contained, inspectable, time-controllable, and renderable
to video. There is no proprietary language, no compiler, and no external project folder.

> Design principle: **a `.vsc` file should behave like an SVG or HTML file** — open it in
> any text editor, understand it, edit it, and run it anywhere. Binary payloads may be
> encoded, but structure and logic stay readable.

---

## 1. File identity

| Property | Value |
| --- | --- |
| Extension | `.vsc` |
| Encoding | UTF-8, LF line endings recommended |
| Media type (tooling) | `application/vnd.vsc+html` |
| Actual content | HTML5 (what a browser executes) |
| Format version marker | `vsc.format` integer inside the manifest |

A VSC document **must** remain a single physical file. Every resource it needs at runtime
(images, audio, video, fonts, 3D models, data, libraries) is embedded inside it.

## 2. Document anatomy

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>My Document</title>
  <meta name="viewport" content="width=device-width, initial-scale=1">

  <!-- (1) Manifest — machine-readable metadata -->
  <script type="application/vnd.vsc.manifest+json">{ … }</script>

  <!-- (2) Asset registry — optional, present when assets are embedded -->
  <script type="application/vnd.vsc.assets+json">{ … }</script>

  <!-- (3) Runtime shim — optional but recommended -->
  <script id="vsc-runtime">/*! VSC Runtime v1 … */</script>

  <style id="vsc-style">/* readable CSS */</style>
</head>
<body>
  <!-- (4) Markup, then the main script -->
  <script id="vsc-main">/* readable JS */</script>
</body>
</html>
```

| # | Block | Type | Required |
| --- | --- | --- | --- |
| 1 | Manifest | `<script type="application/vnd.vsc.manifest+json">` | Required |
| 2 | Asset registry | `<script type="application/vnd.vsc.assets+json">` | When assets exist |
| 3 | Runtime shim | `<script id="vsc-runtime">` | Recommended |
| 4 | Content | Free HTML/CSS/JS | The document itself |

Exactly **one** manifest and **at most one** asset registry may exist. Their JSON payloads
must not contain the substring `</script` (base64 never does; the validator rejects it).

## 3. Manifest

```json
{
  "vsc": { "format": 1 },
  "generator": "@vsc/core 1.0.0",
  "title": "My Document",
  "author": "Ada Lovelace",
  "description": "Optional human summary",
  "language": "en",
  "width": 1920,
  "height": 1080,
  "responsive": false,
  "frameRate": 60,
  "duration": 10,
  "audio": false,
  "loop": false,
  "capabilities": ["canvas", "webgl", "audio"],
  "created": "2026-12-17T00:00:00.000Z",
  "assets": [
    { "id": "hero", "mime": "image/svg+xml", "encoding": "utf8", "size": 1234 }
  ],
  "assetsSummary": { "count": 1, "bytes": 1234 }
}
```

### 3.1 Field reference

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `vsc.format` | int | — | **Required.** Format version. Tooling must refuse documents declaring a *newer* major format than it supports. |
| `title` | string | — | **Required.** Non-empty. Should match `<title>`. |
| `width`, `height` | int | 1920×1080 | **Required.** Canonical render size in px (1–32767). |
| `responsive` | bool | `false` | Document adapts to its container; `width/height` still declare the canonical size. |
| `frameRate` | number | 60 | Target frame rate for deterministic export (1–240). |
| `duration` | number \| null | `null` | Timeline length in seconds. `null` (or absent) = **live document** (interactive/endless). |
| `audio` | bool | `false` | Document produces sound; enables the offline audio pass in renderers. |
| `loop` | bool | `false` | Playback restarts after `duration`. |
| `capabilities` | string[] | `[]` | Advisory hints: `canvas`, `webgl`, `webgpu`, `audio`, `workers`, `wasm`, `dom`, `css-animations`. Never used to gate execution. |
| `author`, `description`, `language`, `generator`, `created` | — | — | Metadata. |
| `assets`, `assetsSummary` | — | — | Optional index and size summary; tooling keeps them in sync with the registry. |

Unknown fields are **preserved** by all VSC tooling — documents may carry extension
metadata without breaking older readers (see §9).

## 4. Asset registry

```json
{
  "assets": {
    "hero":  { "mime": "image/svg+xml", "encoding": "utf8",        "data": "<svg …/>", "size": 1234, "sha256": "…" },
    "photo": { "mime": "image/jpeg",    "encoding": "base64",      "data": "/9j/4AA…", "size": 345678, "originalSize": 259201, "sha256": "…" },
    "score": { "mime": "audio/wav",     "encoding": "gzip+base64", "data": "H4sIA…",   "size": 40960,  "originalSize": 1048576, "sha256": "…" }
  }
}
```

| Encoding | Payload | Typical use |
| --- | --- | --- |
| `utf8` | text, verbatim | SVG, JSON, CSS, JS libs, OBJ/MTL, GLSL, CSV |
| `base64` | binary, base64 | PNG/JPEG/WEBP, MP4 clips, WOFF2, already-compressed data |
| `gzip+base64` | gzip(base64(data)) | large or repetitive binaries; decoded via `DecompressionStream("gzip")` |

Rules:

- Asset ids match `[A-Za-z0-9_-]+`.
- Every entry carries `mime`, `encoding`, `data`, `size`, and (strongly recommended) `sha256`
  of the **decoded** bytes, so corrupted payloads are detectable.
- `gzip+base64` is chosen only when it beats plain base64 by ≥5%.
- Documents may additionally use inline `data:` URLs anywhere in HTML/CSS/JS — both styles
  are valid VSC; the registry exists for large payloads and lazy decoding.

## 5. Runtime shim and the time contract

The shim (`<script id="vsc-runtime">`, source in [`packages/core/src/runtime/runtime-shim.js`](../../packages/core/src/runtime/runtime-shim.js))
is embedded **inside** the document so documents stay self-contained. It exposes `window.vsc`:

| API | Purpose |
| --- | --- |
| `vsc.manifest` | Parsed manifest object |
| `vsc.time.now / duration / playing / frame` | Deterministic clock (seconds) |
| `vsc.time.play() / pause() / seek(s)` | Transport control |
| `vsc.time.onFrame((t, dt) => …)` | Central frame loop |
| `vsc.assets.get(id)` → `{ blob, url, bytes, text(), json(), image() }` | Lazy asset decoding |
| `vsc.audio.context()` / `defineOffline(fn)` / `renderOffline(dur)` | Audio + offline render hook |
| `vsc.util` | `clamp`, `lerp`, easing, `seededRandom` (deterministic PRNG) |
| `vsc.getErrors() / onError(cb)` | Diagnostics stream |
| `vsc.__step(tMs)` | **Host-only**: advance the clock exactly one frame |

### 5.1 Deterministic render contract

For frame-exact export (VSC Player, Agent Plugin, any third-party renderer):

1. The host sets `window.__VSC_RENDER_MODE__ = { fps, duration, width, height }` **before**
   document scripts run (Player/agent: injected via the loading protocol).
2. In render mode the shim replaces `window.requestAnimationFrame` with a queue flushed by
   `vsc.__step(tMs)` — even documents using raw `rAF` become deterministic.
3. The host calls `vsc.__step(f * 1000 / fps)` for frame `f`, then captures the frame.
4. Audio: if `manifest.audio`, the host calls `await vsc.audio.renderOffline(duration)` and
   receives a WAV; documents must register their audio graph via
   `vsc.audio.defineOffline((ctx, duration) => …)`.

Documents without the shim are still valid — they execute normally — but deterministic
export falls back to requiring a `window.__vscRender` hook or approximate real-time capture.

## 6. Self-containment

Documents **must not** reference external resources at runtime. The validator scans for
`src`/`href`/`srcset`/`poster` attributes, CSS `url()`/`@import`, `fetch()`, `import()`,
`XMLHttpRequest`, `WebSocket`, `Worker`. `data:`, `blob:`, `about:`, and `vscdoc:` are allowed.

The VSC **Player enforces this at runtime** with a strict Content-Security-Policy on its
`vscdoc://` origin: documents cannot reach the network even if they try. The validator's
`extended` mode downgrades external references to warnings for documents that deliberately
target a CDN — such files are valid HTML but not fully VSC-compliant.

## 7. Execution model

- VSC documents execute in a standard browser engine (Chromium). All standard web
  capabilities are available: HTML, CSS, Canvas2D, SVG, WebGL, WebGPU (where present),
  Web Audio, Web Animations API, WebCodecs, Workers, WebAssembly.
- There is **no** whitelist of permitted content. If the web can render it, VSC can contain it.
- The Player runs documents with `sandbox: true`, `contextIsolation: true`, no Node access,
  no external network. Documents cannot reach the operating system.

## 8. Conformance levels

| Level | Requirement |
| --- | --- |
| **Valid document** | Parses as HTML; exactly one manifest; manifest shape checks pass. |
| **Strict-conformant (VSC)** | Valid + self-contained (no external refs) + registry entries decode + checksums match. |
| **Render-ready** | Strict-conformant + runtime shim present + `duration` set (or explicit duration supplied at export). |

## 9. Versioning and migration

- The format version lives in `vsc.format`. Version 1 is the current and only version.
- Tooling must **refuse** documents with a newer `vsc.format` (clear error, no silent misparse)
  and may open older ones.
- Compatibility policy: new *optional* manifest fields and asset encodings may be added as
  minor revisions without bumping `vsc.format`; incompatible changes (block structure,
  encoding semantics) must bump the version and ship with a documented migration path in
  `@vsc/core` (converter functions), keeping old files playable.

## 10. Diagnostics codes

| Code | Severity | Meaning |
| --- | --- | --- |
| VSC001 | error | Missing manifest |
| VSC002 | error | Manifest is not valid JSON |
| VSC003 | error | Manifest missing required fields |
| VSC004 | error/info | Unsupported format version |
| VSC010 | error | Registry invalid JSON / contains `</script` |
| VSC011 | error | Asset mime/encoding invalid |
| VSC012 | error | Asset payload undecodable |
| VSC013 | error | Asset checksum mismatch (corruption) |
| VSC014 | error/warning | Manifest ↔ registry asset list mismatch |
| VSC020 | error/warning | External reference found |
| VSC030 | warning | Runtime shim missing |
| VSC031 | info | Shim version unreadable |
| VSC032 | warning | Missing `<title>` |
| VSC033 | error | `frameRate` / `duration` out of range |
| VSC034 | info | `<title>` differs from `manifest.title` |
| VSC040 | error | Duplicate manifest/registry blocks |
| VSC070 | warning | Timed document without deterministic render contract |

## 11. Reference implementation

- `@vsc/core` — parse, validate, scaffold, edit, asset codec (Node ≥ 20, zero dependencies).
- `@vsc/agent-mcp` — agent tooling on top of the format.
- `@vsc/player` — Chromium runtime implementing the strict execution environment.
- The runtime shim is the browser-side reference implementation of the time contract.
