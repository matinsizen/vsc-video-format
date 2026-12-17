# VSC Agent Plugin — Tool Reference

All tools accept a JSON object and return `{ "ok": true, … }` or
`{ "ok": false, "error": "…", "hint": "…" }`. MCP responses wrap this JSON as text
content and set `isError` accordingly. `vscnnn` codes come from the
[format spec's diagnostics table](https://github.com/matinsizen/vsc-video-format/blob/main/docs/spec/VSC-FORMAT-SPEC.md#10-diagnostics-codes).

## vsc_create

Create a validated `.vsc` document from parts.

| Argument | Type | Notes |
| --- | --- | --- |
| `path` | string | Output file path (required) |
| `title` | string | Required |
| `author`, `description` | string | Optional metadata |
| `width`, `height` | number | Canonical size (default 1920×1080) |
| `frameRate` | number | Default 60 |
| `duration` | number | Seconds; omit for a live/interactive document |
| `audio`, `loop`, `responsive` | boolean | |
| `html`, `css`, `js` | string | Document source parts |
| `assets` | array | `{ id, mime, data, dataEncoding: "utf8"\|"base64" }` |

The document embeds the runtime shim; use `window.vsc.time.onFrame((t, dt) => …)` in `js`
for deterministic animation. The result includes validation diagnostics.

## vsc_read

Read structure and (optionally) one section's source.

| Argument | Type |
| --- | --- |
| `path` | string |
| `section` | `"css" \| "js" \| "html" \| "manifest" \| "runtime"` |
| `maxChars` | number (default 20000) |

## vsc_inspect

Cheap structural summary (manifest, asset list with encodings/sizes, runtime version,
byte size). Decodes no payloads.

## vsc_validate

Full diagnostics. Argument: `path`, optional `mode: "strict" | "extended"`.
Strict mode treats external references as **errors** (self-containment is the format);
extended mode downgrades them to warnings for documents that deliberately target a CDN.

## vsc_edit

Targeted, span-based edits — applied in order, file rewritten atomically, revalidated:

| `type` | Fields |
| --- | --- |
| `setManifestField` | `path` (dot-path, e.g. `"title"`, `"vsc.format"`), `value` |
| `setStyle` | `css` — replaces the main `<style>` |
| `setMainScript` | `js` — replaces the main `<script>` |
| `setBodyMarkup` | `html` — replaces body markup, preserves body scripts/styles |
| `appendScript` | `js`, optional `id` |

## vsc_asset_add

Embed an asset. `path`, `id` (`[A-Za-z0-9_-]+`), `mime`, `data`, `dataEncoding`
(`utf8`/`base64`), optional `encoding` force (`utf8`/`base64`/`gzip+base64`),
optional `replace`. Manifest asset list stays in sync.

## vsc_asset_extract

Decode an embedded asset. `path`, `id`, optional `outPath` (write bytes to file) or
`inlineMaxBytes` (return base64/text inline, default 64 KiB).

## vsc_execute

Headless smoke run: `path`, `seconds` (default 1, deterministic stepping), `width`,
`height`. Returns console log, page errors, runtime (shim) errors, manifest, and a
capability probe (`canvas2d`, `webgl`, `webgpu`, `webaudio`, `wasm`, `decompressionStream`).

## vsc_screenshot

One deterministic frame: `path`, `time` (seconds), `width`, `height`, optional `outPath`
(PNG file) — otherwise base64. Identical virtual time ⇒ byte-identical PNG.

## vsc_preview

Instant playable preview **without a render**: wraps the document into a self-contained
`<name>.preview.html` (default, next to the document; override with `outPath`) that plays
in ANY browser — no headless Chromium, no FFmpeg, no render pipeline. The document source
is embedded base64 and executed in a sandboxed iframe (no network, no storage). The
response carries validation diagnostics and the manifest; the page shows them too.
This is a live preview, not the deterministic export — use `vsc_render` for video.

| Argument | Type | Notes |
| --- | --- | --- |
| `path` | string | Document to preview (required) |
| `outPath` | string | Where to write the preview HTML (default `<name>.preview.html`) |

## vsc_render

Deterministic video export. `path`, optional `outPath` (default `<title>.mp4`),
`format` (`mp4`/`webm`), `width`, `height`, `frameRate`, `duration` (required for live
documents), `quality` (`draft`/`good`/`high`), `withAudio`. Returns output metadata
(bytes, frames, dimensions, audio presence, warnings).

## vsc_fix

Auto-repair: adds a missing manifest (from provided or default options), injects the
runtime shim, adds `<title>`. Returns applied fixes + revalidation.

## vsc_environment

Reports what the machine can do: discovered browser path, puppeteer availability,
FFmpeg binary/version, `canExecute`, `canRender` — and always `canPreview: true`
(`vsc_preview` needs nothing beyond Node). Check this first when planning a
pipeline from an agent.
