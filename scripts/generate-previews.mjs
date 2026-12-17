/**
 * Generate preview assets from the example documents:
 *   - docs/preview/<name>.png        (deterministic frame @ 40% duration, 640px wide)
 *   - release/examples/*.mp4         (full deterministic renders for the GitHub release)
 *
 * Run: node scripts/generate-previews.mjs [--videos]
 */
import { mkdirSync, readdirSync, writeFileSync, readFileSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDocument } from "@vsc/core";
import { screenshotFrame, renderVideo, findFfmpeg } from "../packages/agent/src/renderer.mjs";
import { findChromeExecutable } from "../packages/agent/src/executor.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const EXAMPLES = join(ROOT, "examples");
const PREVIEW_OUT = join(ROOT, "docs", "preview");
const VIDEO_OUT = join(ROOT, "release", "examples");
const withVideos = process.argv.includes("--videos");
const fpsOverride = (() => {
  const i = process.argv.indexOf("--fps");
  return i >= 0 ? Number(process.argv[i + 1]) : null;
})();
const only = (() => {
  const i = process.argv.indexOf("--only");
  return i >= 0 ? process.argv[i + 1].split(",").map((s) => s.trim()) : null;
})();

mkdirSync(PREVIEW_OUT, { recursive: true });
mkdirSync(VIDEO_OUT, { recursive: true });

if (!findChromeExecutable()) {
  console.error("No Chromium found — cannot generate previews");
  process.exit(1);
}

const files = readdirSync(EXAMPLES)
  .filter((f) => f.endsWith(".vsc"))
  .filter((f) => !only || only.some((n) => f.startsWith(n)))
  .sort();
let failures = 0;

for (const file of files) {
  const t0 = Date.now();
  const docPath = join(EXAMPLES, file);
  const parsed = parseDocument(readFileSync(docPath, "utf8"));
  const m = parsed.manifest || { width: 1280, height: 720, duration: 4, frameRate: 60 };
  const duration = typeof m.duration === "number" ? m.duration : 4;
  const name = basename(file, ".vsc");
  const frameRate = fpsOverride || m.frameRate || 60;

  // preview frame at 40% through the timeline
  const png = await screenshotFrame({
    docPath,
    time: Math.min(duration * 0.4, duration - 0.01),
    width: 640,
    height: Math.round((640 * m.height) / m.width)
  });
  const previewPath = join(PREVIEW_OUT, `${name}.png`);
  writeFileSync(previewPath, png);
  const kb = (png.length / 1024).toFixed(0);
  console.log(`✔ preview ${name}.png (${kb} KB) [${((Date.now() - t0) / 1000).toFixed(1)}s]`);
  if (png.length < 1500) failures++; // suspiciously small = probably blank

  if (withVideos && findFfmpeg()) {
    const result = await renderVideo({
      docPath,
      outPath: join(VIDEO_OUT, `${name}.mp4`),
      quality: "good",
      frameRate,
      withAudio: true,
      onProgress: ({ frame, total }) => {
        if (frame % 60 === 0) console.log(`    ${name}: frame ${frame}/${total}`);
      }
    });
    // renderVideo resolves on success and throws on failure; the ok wrapper is
    // added by the MCP tool layer, not by the function itself.
    if (result && result.bytes > 0 && existsSync(result.outPath)) {
      console.log(`  ✔ video ${name}.mp4 — ${result.width}×${result.height} @ ${result.frameRate}fps, ${(result.bytes / 1024 / 1024).toFixed(1)} MB, audio: ${result.hasAudio} [${((Date.now() - t0) / 1000).toFixed(0)}s]`);
    } else {
      failures++;
      console.log(`  ✖ video failed: ${JSON.stringify(result).slice(0, 400)}`);
    }
  }
}

console.log(failures === 0 ? "PREVIEWS OK" : `${failures} FAILURES`);
process.exit(failures ? 1 : 0);
