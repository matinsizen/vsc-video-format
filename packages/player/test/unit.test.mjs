/**
 * VSC Player — unit tests (no GUI needed).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { findFfmpeg, buildEncodeArgs, QUALITY_PRESETS } from "../src/main/ffmpeg.mjs";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

test("ffmpeg is discovered and reports a version", () => {
  const ff = findFfmpeg();
  if (!ff) {
    console.log("  (ffmpeg not installed — skipping version assert)");
    return;
  }
  assert.ok(ff.bin);
  assert.ok(ff.version.length > 3);
});

test("encode args produce a valid ffmpeg command for mp4 and webm", () => {
  const mp4 = buildEncodeArgs({
    format: "mp4", frameRate: 30, quality: "good", hasAudio: false, outPath: "out.mp4"
  });
  assert.deepEqual(mp4.slice(0, 6), ["-y", "-f", "image2pipe", "-framerate", "30", "-i"]);
  assert.ok(mp4.includes("libx264"));
  assert.ok(mp4.includes("yuv420p"), "mp4 needs yuv420p for players");
  assert.ok(mp4.includes("+faststart"));
  assert.equal(mp4[mp4.length - 1], "out.mp4");

  const webmAudio = buildEncodeArgs({
    format: "webm", frameRate: 24, quality: "high", hasAudio: true, audioPath: "a.wav", outPath: "out.webm"
  });
  assert.ok(webmAudio.includes("libvpx-vp9"));
  assert.ok(webmAudio.includes("a.wav"));
  assert.ok(webmAudio.includes("libopus"));
  assert.ok(webmAudio.includes("-shortest"), "audio muxing must respect -shortest");
});

test("quality presets are ordered (draft < good < high crf)", () => {
  assert.ok(QUALITY_PRESETS.draft.mp4.crf > QUALITY_PRESETS.good.mp4.crf);
  assert.ok(QUALITY_PRESETS.good.mp4.crf > QUALITY_PRESETS.high.mp4.crf);
});

test("player package.json declares Windows file association for .vsc", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const fa = pkg.build.win.fileAssociations[0];
  assert.equal(fa.ext, "vsc");
  assert.ok(fa.name.includes("VSC"));
  assert.ok(fa.icon.endsWith(".ico"));
  assert.equal(pkg.build.appId, "dev.vsc.player");
  assert.equal(pkg.build.nsis.oneClick, false, "installer must offer install choices");
});
