# Troubleshooting VSC

## "FFmpeg not found" (Player or `vsc_render`)

The render pipeline shells out to FFmpeg.

1. Install FFmpeg: <https://ffmpeg.org/download.html> (Windows: winget/Gyan builds;
   macOS: `brew install ffmpeg`; Linux: your package manager or a static build).
2. Make sure `ffmpeg` is on `PATH` — verify with `ffmpeg -version`.
3. Re-run. The Agent Plugin also checks a few well-known install locations; the Player
   checks `%LOCALAPPDATA%\VSCPlayer\ffmpeg` too.

Nothing is downloaded silently — if FFmpeg is missing you get a clear error and the
document is untouched.

## "No Chromium/Chrome browser found" (Agent Plugin `vsc_execute` / `vsc_screenshot` / `vsc_render`)

- Install Google Chrome / Chromium / Edge, **or**
- set `VSC_BROWSER` to an absolute Chromium path, **or**
- run `npx playwright install chromium` (the plugin discovers Playwright builds),
- check `vsc-agent environment` (or tool `vsc_environment`) — it reports what was found.

VSC Player does **not** need this: it ships its own Chromium runtime.

## Document opens as plain text / scripts don't run

Browsers treat unknown extensions as plain text. VSC tooling handles this for you
(the Player uses its `vscdoc://` protocol; the agent copies documents to a temp `.html`
before loading). If you load a `.vsc` file **directly** in a browser tab and see source
text, rename a copy to `.html` — that is exactly what the tooling does under the hood.

## Animation looks right in preview but wrong in export

The export drives a virtual clock. Anything reading the wall clock becomes
non-deterministic:

- Replace `Date.now()`/`performance.now()` with `vsc.time.now` or the `t` from `onFrame`.
- Replace `Math.random()` with `vsc.util.seededRandom("seed")`.
- Avoid `setInterval`/`setTimeout` for visible changes — use `onFrame`.

Validation warning `VSC070` hints when a timed document lacks the deterministic contract.

## "No duration to render"

The document is **live** (interactive, `duration: null`). Either pass an explicit duration
(Player export dialog / `vsc_render`'s `duration`) or set one with
`vsc_edit { type: "setManifestField", path: "duration", value: 10 }`.

## Audio missing in exported video

Lossless audio requires the document to register its graph:

```js
window.vsc.audio.defineOffline((ctx, duration) => {
  // schedule oscillators/sources on ctx (an OfflineAudioContext)
});
```

plus `"audio": true` in the manifest. If absent, the export proceeds **without** audio and
reports a warning (it never guesses at microphone/system capture).

## Validation errors

Each diagnostic has a code — look it up in the
[spec's diagnostics table](spec/VSC-FORMAT-SPEC.md#10-diagnostics-codes). Quick hits:

| Code | Fix |
| --- | --- |
| VSC001/VSC002 | manifest missing or broken JSON — `vsc_fix` or `vsc_edit setManifestField` |
| VSC012/VSC013 | embedded payload truncated or edited — re-add the asset (`vsc_asset_add`) |
| VSC020 | external reference — embed the resource or accept `extended` mode consciously |
| VSC030 | runtime shim missing — `vsc_fix` or `edit.injectRuntime()` |

## Playing a `.vsc` file on Windows / any OS

There is no installer and no file association to fix: open the
[Web Player](https://matinsizen.github.io/vsc-video-format/player.html) in your browser and
drag the file onto it — or run the desktop Player from source (`npm run player:start`) and
drag it into the window.

## Player shows "Document renderer gone"

The document crashed Chromium's renderer (usually runaway memory or a GPU driver issue).
The Player reports the reason and stays alive. Try again with hardware acceleration off,
and check the diagnostics panel for the document's last console output.

## Export was cancelled — is my file broken?

No. Cancellation kills the encoder and **deletes the partial output**. The original
`.vsc` document is never written to during export.
