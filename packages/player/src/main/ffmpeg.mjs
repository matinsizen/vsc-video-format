/**
 * VSC Player — FFmpeg discovery and encoder arguments.
 * Small, dependency-free; mirrors the Agent Plugin behavior so both products
 * behave identically on the same machine.
 */

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { homedir, platform } from "node:os";

const CANDIDATES = {
  win32: [
    "ffmpeg",
    join(process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"), "VSCPlayer", "ffmpeg", "ffmpeg.exe"),
    "C:\\ffmpeg\\bin\\ffmpeg.exe",
    "C:\\Program Files\\ffmpeg\\bin\\ffmpeg.exe"
  ],
  darwin: ["ffmpeg", "/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"],
  linux: ["ffmpeg", "/usr/local/bin/ffmpeg", "/usr/bin/ffmpeg", "/snap/bin/ffmpeg"]
};

export function findFfmpeg() {
  for (const bin of CANDIDATES[platform()] || CANDIDATES.linux) {
    try {
      const out = execFileSync(bin, ["-version"], { encoding: "utf8", timeout: 10000, windowsHide: true });
      const version = (out.match(/ffmpeg version (\S+)/) || [])[1];
      return { bin, version: version || out.split(/\r?\n/)[0] };
    } catch {
      /* try next */
    }
  }
  return null;
}

export const QUALITY_PRESETS = {
  draft: { mp4: { crf: 28, preset: "veryfast" }, webm: { crf: 40 } },
  good: { mp4: { crf: 23, preset: "medium" }, webm: { crf: 34 } },
  high: { mp4: { crf: 18, preset: "slow" }, webm: { crf: 28 } }
};

/**
 * Build the ffmpeg argument list for the export run.
 * Frame stream is fed as a series of PNGs on stdin; audio as a WAV file.
 */
export function buildEncodeArgs({ format, frameRate, quality, hasAudio, audioPath, outPath }) {
  const preset = QUALITY_PRESETS[quality] || QUALITY_PRESETS.good;
  const args = ["-y", "-f", "image2pipe", "-framerate", String(frameRate), "-i", "pipe:0"];
  if (hasAudio) args.push("-i", audioPath);
  if (format === "webm") {
    args.push("-c:v", "libvpx-vp9", "-crf", String(preset.webm.crf), "-b:v", "0", "-row-mt", "1", "-deadline", "good", "-cpu-used", "2");
    if (hasAudio) args.push("-c:a", "libopus", "-b:a", "160k");
  } else {
    args.push("-c:v", "libx264", "-preset", preset.mp4.preset, "-crf", String(preset.mp4.crf), "-pix_fmt", "yuv420p", "-movflags", "+faststart");
    if (hasAudio) args.push("-c:a", "aac", "-b:a", "192k");
  }
  if (hasAudio) args.push("-shortest");
  args.push(outPath);
  return args;
}

export function probeFfmpegEncoders(bin) {
  const out = spawnSync(bin, ["-hide_banner", "-encoders"], { encoding: "utf8", timeout: 10000, windowsHide: true });
  const text = out.stdout || "";
  return {
    h264: /libx264/.test(text),
    vp9: /libvpx-vp9/.test(text),
    aac: /\baac\b/.test(text),
    opus: /libopus/.test(text)
  };
}
