/**
 * VSC Agent Plugin — video rendering pipeline.
 *
 * Drives a VSC document deterministically in headless Chromium (the same
 * __step contract VSC Player uses), captures every frame and pipes it into
 * FFmpeg to produce MP4 (H.264) or WebM (VP9), optionally muxing an offline
 * audio render produced by the document itself via vsc.audio.renderOffline.
 *
 * Timing is frame-exact: the wall clock never influences the output.
 */

import { spawn } from "node:child_process";
import { mkdtempSync, existsSync, writeFileSync, rmSync, readdirSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { withHeadlessPage, loadDocument, stepTo } from "./executor.mjs";

const FFMPEG_CANDIDATES = {
  win32: ["ffmpeg", "C:\\ffmpeg\\bin\\ffmpeg.exe", "C:\\Program Files\\ffmpeg\\bin\\ffmpeg.exe"],
  darwin: ["ffmpeg", "/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"],
  linux: ["ffmpeg", "/usr/local/bin/ffmpeg", "/usr/bin/ffmpeg", "/snap/bin/ffmpeg"]
};

/** Locate an ffmpeg binary; returns { bin, version } or null. */
export function findFfmpeg() {
  const list = FFMPEG_CANDIDATES[process.platform] || FFMPEG_CANDIDATES.linux;
  for (const bin of list) {
    try {
      const version = execFileSync(bin, ["-version"], { encoding: "utf8", timeout: 10000 }).split(/\r?\n/)[0];
      return { bin, version };
    } catch {
      /* try next */
    }
  }
  // Playwright browser installs bundle a small ffmpeg build — usable fallback.
  try {
    const roots = [
      process.env.PLAYWRIGHT_BROWSERS_PATH,
      join(homedir(), ".cache", "ms-playwright"),
      join(homedir(), "AppData", "Local", "ms-playwright")
    ].filter(Boolean);
    for (const root of roots) {
      if (!existsSync(root)) continue;
      for (const entry of readdirSync(root)) {
        if (!entry.startsWith("ffmpeg-")) continue;
        for (const sub of ["ffmpeg-linux", "ffmpeg-win64.exe", "ffmpeg-mac"]) {
          const p = join(root, entry, sub);
          if (existsSync(p)) {
            try {
              const version = execFileSync(p, ["-version"], { encoding: "utf8", timeout: 10000 }).split(/\r?\n/)[0];
              return { bin: p, version };
            } catch { /* keep looking */ }
          }
        }
      }
    }
  } catch { /* ignore */ }
  return null;
}

const QUALITY_PRESETS = {
  draft: { mp4: { crf: 28, preset: "veryfast" }, webm: { crf: 40 } },
  good: { mp4: { crf: 23, preset: "medium" }, webm: { crf: 34 } },
  high: { mp4: { crf: 18, preset: "slow" }, webm: { crf: 28 } }
};

/**
 * Render a VSC document to video.
 *
 * @param {object} opts
 *   docPath     absolute path to the .vsc file
 *   outPath     output .mp4 / .webm
 *   format      "mp4" | "webm" (default from extension, fallback mp4)
 *   width/height/frameRate/duration — optional overrides; fall back to manifest
 *   quality     "draft" | "good" | "high"
 *   withAudio   include offline audio render when the document supports it
 *   onProgress  ({frame, total}) => void
 * @returns {outPath, bytes, width, height, frameRate, duration, frames, hasAudio, ffmpeg, warnings}
 */
export async function renderVideo(opts) {
  const {
    docPath,
    outPath,
    format = null,
    width = null,
    height = null,
    frameRate = null,
    duration = null,
    quality = "good",
    withAudio = true,
    onProgress = null
  } = opts;

  const fmt = (format || (outPath && outPath.toLowerCase().endsWith(".webm") ? "webm" : "mp4")).toLowerCase();
  if (!["mp4", "webm"].includes(fmt)) {
    throw new Error(`renderVideo: unsupported format '${fmt}' (mp4 | webm)`);
  }
  const ffmpeg = findFfmpeg();
  if (!ffmpeg) {
    const err = new Error(
      "FFmpeg not found. Install FFmpeg and make sure 'ffmpeg' is on PATH (or set one of the well-known install locations)."
    );
    err.code = "VSC_NO_FFMPEG";
    throw err;
  }
  const preset = QUALITY_PRESETS[quality] || QUALITY_PRESETS.good;

  const tmpDir = mkdtempSync(join(tmpdir(), "vsc-render-"));
  let wavPath = null;
  const warnings = [];

  try {
    // Read manifest for defaults
    const { readFileSync } = await import("node:fs");
    const { parseDocument } = await import("@vsc/core");
    const parsed = parseDocument(readFileSync(docPath, "utf8"));
    const m = parsed.manifest || {};
    const W = width || m.width || 1920;
    const H = height || m.height || 1080;
    const FPS = Math.min(120, Math.max(1, frameRate || m.frameRate || 60));
    const DUR = duration ?? m.duration ?? 10;
    if (!Number.isFinite(DUR) || DUR <= 0) {
      throw new Error(
        "renderVideo: no duration available. The document declares a live (interactive) timeline; pass an explicit 'duration' in seconds."
      );
    }
    const totalFrames = Math.max(1, Math.round(DUR * FPS));

    // Optional audio: offline render inside the page (mono WAV)
    let audioReady = false;
    if (withAudio && m.audio) {
      try {
        const b64 = await withHeadlessPage({ width: W, height: H }, async (page) => {
          await loadDocument(page, docPath);
          return page.evaluate(async (dur) => {
            if (!window.vsc || !window.vsc.audio || !window.vsc.audio.renderOffline) return null;
            const res = await window.vsc.audio.renderOffline(dur);
            if (!res || !res.wav) return null;
            let bin = "";
            const bytes = new Uint8Array(res.wav);
            const CHUNK = 0x8000;
            for (let i = 0; i < bytes.length; i += CHUNK) {
              bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
            }
            return btoa(bin);
          }, DUR);
        });
        if (b64) {
          wavPath = join(tmpDir, "audio.wav");
          writeFileSync(wavPath, Buffer.from(b64, "base64"));
          audioReady = true;
        } else {
          warnings.push("Document declares audio but does not implement vsc.audio.defineOffline; exporting video only.");
        }
      } catch (err) {
        warnings.push(`Audio offline render failed (${String(err.message || err).slice(0, 200)}); exporting video only.`);
      }
    }

    // Video pass: deterministic stepping + frame capture
    let frames = 0;
    const args = [
      "-y",
      "-f", "image2pipe",
      "-framerate", String(FPS),
      "-i", "pipe:0"
    ];
    if (audioReady) args.push("-i", wavPath);
    args.push(
      "-c:v", fmt === "mp4" ? "libx264" : "libvpx-vp9"
    );
    if (fmt === "mp4") {
      args.push("-preset", preset.mp4.preset, "-crf", String(preset.mp4.crf), "-pix_fmt", "yuv420p", "-movflags", "+faststart");
    } else {
      args.push("-crf", String(preset.webm.crf), "-b:v", "0", "-row-mt", "1", "-deadline", "good", "-cpu-used", "2");
    }
    if (audioReady) {
      if (fmt === "mp4") args.push("-c:a", "aac", "-b:a", "192k");
      else args.push("-c:a", "libopus", "-b:a", "160k");
      args.push("-shortest");
    }
    // PNG frames are already W×H; no scaling needed.
    args.push(outPath);

    await new Promise((resolve, reject) => {
      const proc = spawn(ffmpeg.bin, args, { stdio: ["pipe", "ignore", "pipe"] });
      let stderr = "";
      proc.stderr.on("data", (d) => {
        stderr += d.toString();
        if (stderr.length > 60000) stderr = stderr.slice(-30000);
      });
      proc.on("error", reject);

      (async () => {
        try {
          await withHeadlessPage({ width: W, height: H }, async (page) => {
            const info = await loadDocument(page, docPath, { renderMode: { fps: FPS, duration: DUR, width: W, height: H } });
            if (!info.hasRuntime) {
              throw new Error(
                "Document has no VSC runtime and no deterministic render contract; timed export requires the embedded runtime shim (edit.injectRuntime) or window.__vscRender."
              );
            }
            for (let f = 0; f < totalFrames; f++) {
              const tMs = Math.round((f * 1000) / FPS);
              await page.evaluate((t) => window.vsc.__step(t), tMs);
              const buf = Buffer.from(await page.screenshot({ type: "png", optimizeForSpeed: true, captureBeyondViewport: false }));
              frames = f + 1;
              if (!proc.stdin.write(buf)) {
                await new Promise((r) => proc.stdin.once("drain", r));
              }
              if (onProgress && (f % 10 === 0 || f === totalFrames - 1)) {
                try { onProgress({ frame: f + 1, total: totalFrames }); } catch { /* ignore */ }
              }
            }
          });
          proc.stdin.end();
        } catch (err) {
          try { proc.kill("SIGKILL"); } catch { /* gone */ }
          reject(err);
        }
      })();

      proc.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`FFmpeg exited with code ${code}: ${stderr.slice(-2000)}`));
      });
    });

    if (!existsSync(outPath)) throw new Error("FFmpeg reported success but the output file is missing");
    return {
      outPath,
      bytes: existsSync(outPath) ? (await import("node:fs")).statSync(outPath).size : 0,
      width: W,
      height: H,
      frameRate: FPS,
      duration: DUR,
      frames,
      hasAudio: audioReady,
      ffmpeg: ffmpeg.version,
      warnings
    };
  } finally {
    try { rmSync(tmpDir, { recursive: true, force: true }); } catch { /* best effort */ }
  }
}

/**
 * Capture a single deterministic frame as a PNG buffer.
 */
export async function screenshotFrame({ docPath, time = 0, width = 1280, height = 720, fps = 60 }) {
  const tMs = Math.round(time * 1000);
  let png = null;
  await withHeadlessPage({ width, height }, async (page) => {
    await loadDocument(page, docPath, { renderMode: { fps, duration: null, width, height } });
    await stepTo(page, tMs, fps);
    // puppeteer returns a plain Uint8Array — wrap for correct toString/streams
    png = Buffer.from(await page.screenshot({ type: "png", captureBeyondViewport: false }));
  });
  return png;
}
