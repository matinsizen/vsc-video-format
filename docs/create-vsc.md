# How to Create a Self-Contained Video Document (.vsc)

A VSC document is authored like a web page and ships like a video file. This guide walks
through creating one by hand, and where the tooling helps.

## 1. The fastest path — scaffold with @vsc/core

```bash
npm i @vsc/core
node -e "
import('@vsc/core').then(({ createDocument, writeFileSync }) => null)
"
```

Or with the Agent Plugin CLI, which scaffolds and validates in one step:

```bash
npx @vsc/agent-mcp create my-video.vsc --title "My Video" --duration 8
```

The scaffold contains a manifest, the embedded runtime shim, a style block and a main
script using `window.vsc.time.onFrame` — everything wired correctly. Replace the markup,
styles and script with your own.

## 2. Anatomy of an authored document

Start from the spec ([full specification](spec/VSC-FORMAT-SPEC.md)); the essential skeleton:

```html
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>My Video</title>
<script type="application/vnd.vsc.manifest+json">
{
  "vsc": { "format": 1 },
  "title": "My Video",
  "width": 1920,
  "height": 1080,
  "frameRate": 60,
  "duration": 8
}
</script>
<script id="vsc-runtime">
<!-- paste the runtime shim from @vsc/core (createDocument() does this for you) -->
</script>
<style id="vsc-style">
  html, body { margin: 0; height: 100%; overflow: hidden; background: #0b1020; }
</style>
</head>
<body>
  <div id="scene"></div>
  <script id="vsc-main">
    const { onFrame } = window.vsc.time;
    onFrame((t, dt) => {
      // t = seconds on the deterministic clock
      // drive every visual change from t → frame-exact export for free
    });
  </script>
</body>
</html>
```

## 3. Rules for deterministic (export-friendly) animation

1. **Drive everything from the clock.** Read `t` inside `onFrame`, or read `window.vsc.time.now`.
   Avoid `Date.now()` and wall-clock timers for anything visible.
2. **Seed your randomness.** Use `window.vsc.util.seededRandom("my-seed")` instead of
   `Math.random()` for anything that must survive export.
3. **Let CSS animations run free if you like** — in render mode the runtime re-drives
   `requestAnimationFrame`, which also drives WAAPI/CSS transitions, so they stay in sync.
4. **For audio**, register the graph with `vsc.audio.defineOffline((ctx, dur) => { … })`
   so renderers can produce it losslessly via `OfflineAudioContext`, and set
   `"audio": true` in the manifest.

## 4. Embedding assets

Small assets: use data URLs directly.

```css
background-image: url("data:image/png;base64,iVBORw0KG…");
```

Large assets: the registry. Via tooling (`vsc_asset_add`) or by hand:

```json
{ "assets": {
    "logo": { "mime": "image/svg+xml", "encoding": "utf8", "data": "<svg …</svg>",
              "size": 512, "sha256": "…" }
} }
```

Consume at runtime:

```js
const logo = await window.vsc.assets.get("logo"); // { url, blob, image(), … }
img.src = logo.url;
```

Everything is inside the file — no asset folder, no network. The Player enforces that with
a strict CSP; the validator (`vsc_validate`) flags external references as errors.

## 5. Timed vs. live documents

- `"duration": 10` → a *timed* document: it has a timeline, scrubbing works, and export
  length defaults to 10 seconds.
- `"duration": null` (or omitted) → a *live* document: interactive, endless. Export is
  still possible — pass an explicit duration (Player export dialog / `vsc_render`'s
  `duration` argument).

## 6. Validate before you ship

```bash
npx @vsc/agent-mcp validate my-video.vsc
```

Green means: single file, manifest sane, assets decode, checksums match, no external
references, deterministic render contract present. Fix hints come with every diagnostic.

## 7. Preview and export

- Double-click the file (with VSC Player installed) or run `vsc-agent execute my-video.vsc`
  for a headless smoke run.
- Export: Player → **Export…**, or `vsc-agent render my-video.vsc --out out.mp4`.

See also:
- [Rendering HTML/JS animations to MP4](render-html-to-mp4.md)
- [Format specification](spec/VSC-FORMAT-SPEC.md)
