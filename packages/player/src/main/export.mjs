/**
 * VSC Player — deterministic video export.
 *
 * Render Mode uses a dedicated hidden offscreen window at the *target*
 * resolution (never the preview window size). The document clock is driven
 * frame-by-frame via vsc.__step(t) — the same deterministic contract the
 * Agent Plugin uses — and frames are piped into FFmpeg. Audio is rendered
 * offline by the document itself (vsc.audio.renderOffline) and muxed.
 *
 * A failed export never touches the original document; partial outputs are
 * deleted on error or cancel.
 */

import { spawn } from "node:child_process";
import { BrowserWindow } from "electron";
import { existsSync, rmSync, mkdtempSync, writeFileSync, statSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { parseDocument } from "@vsc/core";
import { registerDocument, releaseDocument } from "./docserver.mjs";
import { findFfmpeg, buildEncodeArgs } from "./ffmpeg.mjs";

let activeExport = null; // { cancel: boolean }

export function cancelActiveExport() {
  if (activeExport) activeExport.cancel = true;
}

export async function runExport({ player, opts }) {
  const {
    outPath,
    format = "mp4",
    width = null,
    height = null,
    frameRate = null,
    duration = null,
    quality = "good",
    withAudio = true,
    docPath
  } = opts;

  const send = (payload) => player.sendToShell({ type: "export-progress", ...payload });

  // Resolve format from extension when not explicit
  const fmt = (format || (outPath && outPath.toLowerCase().endsWith(".webm") ? "webm" : "mp4")).toLowerCase();
  if (!["mp4", "webm"].includes(fmt)) {
    return { ok: false, error: `Unsupported format '${fmt}' — use mp4 or webm` };
  }

  const ffmpeg = findFfmpeg();
  if (!ffmpeg) {
    return {
      ok: false,
      error: "FFmpeg was not found on this system.",
      hint: "Install FFmpeg from https://ffmpeg.org and make sure 'ffmpeg' is on your PATH, then try again."
    };
  }

  // Manifest defaults
  let manifest = null;
  try {
    manifest = (parseDocument(readDoc(docPath)).manifest) || null;
  } catch {
    manifest = null;
  }
  const W = Math.max(16, Math.min(7680, Number(width) || (manifest && manifest.width) || 1920));
  const H = Math.max(16, Math.min(4320, Number(height) || (manifest && manifest.height) || 1080));
  const FPS = Math.max(1, Math.min(120, Number(frameRate) || (manifest && manifest.frameRate) || 60));
  const DUR = Number(duration);
  if (!Number.isFinite(DUR) || DUR <= 0) {
    return {
      ok: false,
      error: "No duration to render.",
      hint: "This document is live/interactive. Enter an export duration in the export dialog."
    };
  }

  const totalFrames = Math.max(1, Math.round(DUR * FPS));
  const state = { cancel: false };
  activeExport = state;
  const tmpDir = mkdtempSync(join(tmpdir(), "vsc-player-export-"));
  let wavPath = null;
  let audioReady = false;
  const warnings = [];

  try {
    // ---- Audio pass (offline, inside a page at target resolution) ----
    const manifestAudio = manifest ? Boolean(manifest.audio) : false;
    if (withAudio && manifestAudio) {
      send({ phase: "audio", progress: 0 });
      try {
        const token = registerDocument(docPath);
        const audioWin = new BrowserWindow({
          show: false,
          width: W,
          height: H,
          useContentSize: true,
          webPreferences: {
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            backgroundThrottling: false,
            autoplayPolicy: "no-user-gesture-required"
          }
        });
        try {
          await audioWin.loadURL(`vscdoc://${token}/document.html`);
          const b64 = await audioWin.webContents.executeJavaScript(
            `(async () => {
              if (!window.vsc || !window.vsc.audio || !window.vsc.audio.renderOffline) return null;
              const res = await window.vsc.audio.renderOffline(${DUR});
              if (!res || !res.wav) return null;
              const bytes = new Uint8Array(res.wav);
              let bin = "";
              for (let i = 0; i < bytes.length; i += 0x8000) {
                bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
              }
              return btoa(bin);
            })()`,
            true
          );
          if (b64) {
            wavPath = join(tmpDir, "audio.wav");
            writeFileSync(wavPath, Buffer.from(b64, "base64"));
            audioReady = true;
          } else {
            warnings.push("Document declares audio but does not implement vsc.audio.defineOffline — exporting video only.");
          }
        } finally {
          try { audioWin.destroy(); } catch { /* gone */ }
          releaseDocument(token);
        }
      } catch (err) {
        warnings.push(`Audio offline render failed: ${trim(String(err.message || err))} — exporting video only.`);
      }
    }

    // ---- Video pass ----
    send({ phase: "render", progress: 0, total: totalFrames });
    const token = registerDocument(docPath, {
      renderMode: { fps: FPS, duration: DUR, width: W, height: H }
    });
    const encodeArgs = buildEncodeArgs({
      format: fmt,
      frameRate: FPS,
      quality,
      hasAudio: audioReady,
      audioPath: wavPath,
      outPath
    });

    await new Promise((resolve, reject) => {
      const proc = spawn(ffmpeg.bin, encodeArgs, { stdio: ["pipe", "ignore", "pipe"], windowsHide: true });
      let stderr = "";
      proc.stderr.on("data", (d) => {
        stderr = (stderr + d.toString()).slice(-60000);
      });
      proc.on("error", reject);

      let cancelled = false;
      (async () => {
        let renderWin = null;
        try {
          renderWin = new BrowserWindow({
            show: false,
            width: W,
            height: H,
            useContentSize: true,
            webPreferences: {
              sandbox: true,
              contextIsolation: true,
              nodeIntegration: false,
              backgroundThrottling: false,
              offscreen: true,
              autoplayPolicy: "no-user-gesture-required"
            }
          });
          renderWin.webContents.setFrameRate(FPS);
          await renderWin.loadURL(`vscdoc://${token}/document.html`);
          for (let f = 0; f < totalFrames; f++) {
            if (state.cancel) {
              cancelled = true;
              break;
            }
            const tMs = Math.round((f * 1000) / FPS);
            await renderWin.webContents.executeJavaScript(`window.vsc.__step(${tMs})`, true);
            const image = await renderWin.webContents.capturePage();
            const buf = Buffer.from(image.toPNG());
            if (!proc.stdin.write(buf)) {
              await new Promise((r) => proc.stdin.once("drain", r));
            }
            if (f % 5 === 0 || f === totalFrames - 1) {
              send({ phase: "render", progress: (f + 1) / totalFrames, frame: f + 1, total: totalFrames });
            }
          }
        } catch (err) {
          reject(err);
          try { proc.kill("SIGKILL"); } catch { /* gone */ }
          return;
        } finally {
          if (renderWin) {
            try { renderWin.destroy(); } catch { /* gone */ }
          }
          releaseDocument(token);
        }
        proc.stdin.end();
        if (cancelled) {
          try { proc.kill("SIGKILL"); } catch { /* gone */ }
        }
      })();

      proc.on("close", (code) => {
        if (cancelled) {
          reject(new Error("__cancelled__"));
        } else if (code === 0) {
          resolve();
        } else {
          reject(new Error(`FFmpeg exited with code ${code}: ${stderr.slice(-1500)}`));
        }
      });
    });

    if (!existsSync(outPath)) throw new Error("Export finished but the output file is missing");
    return {
      ok: true,
      outPath,
      bytes: statSync(outPath).size,
      width: W,
      height: H,
      frameRate: FPS,
      duration: DUR,
      frames: totalFrames,
      hasAudio: audioReady,
      ffmpeg: ffmpeg.version,
      warnings
    };
  } catch (err) {
    const cancelled = err.message === "__cancelled__" || state.cancel;
    try { rmSync(outPath, { force: true }); } catch { /* best effort */ }
    return {
      ok: false,
      cancelled,
      error: cancelled ? "Export cancelled — no file was written." : String(err.message || err)
    };
  } finally {
    activeExport = null;
    try { rmSync(tmpDir, { recursive: true, force: true }); } catch { /* best effort */ }
  }
}

function trim(s) {
  return s.length > 160 ? s.slice(0, 160) + "…" : s;
}

function readDoc(docPath) {
  return readFileSync(docPath, "utf8");
}
