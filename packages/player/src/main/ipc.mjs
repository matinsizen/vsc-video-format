/**
 * VSC Player — IPC surface between shell UI, documents and main process.
 * Every handler validates its arguments; documents can never reach the
 * filesystem or shell directly (they only talk through the doc preload).
 */

import { ipcMain, dialog, app } from "electron";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { cancelActiveExport } from "./export.mjs";
import { findFfmpeg } from "./ffmpeg.mjs";
import { activeDocumentCount } from "./docserver.mjs";

export function registerIpc({ player, version }) {
  ipcMain.handle("vsc:version", () => ({
    player: version,
    electron: process.versions.electron,
    chrome: process.versions.chrome
  }));

  ipcMain.handle("vsc:open-dialog", async () => {
    const result = await dialog.showOpenDialog(player.window, {
      title: "Open VSC Document",
      filters: [{ name: "VSC Document", extensions: ["vsc"] }],
      properties: ["openFile"]
    });
    if (result.canceled || !result.filePaths[0]) return { ok: false, cancelled: true };
    const path = result.filePaths[0];
    const opened = player.openDocument(path);
    return { ok: opened.ok, path, ...opened };
  });

  ipcMain.handle("vsc:doc-info", () => {
    if (!player.doc) return { ok: true, doc: null };
    return {
      ok: true,
      doc: {
        path: player.doc.path,
        title: player.doc.manifest && player.doc.manifest.title,
        manifest: player.doc.manifest,
        hasRuntime: player.doc.hasRuntime,
        bytes: player.doc.bytes
      }
    };
  });

  ipcMain.handle("vsc:control", (_e, cmd, arg) => {
    if (typeof cmd !== "string") return { ok: false, error: "cmd must be a string" };
    return player.control(cmd, arg);
  });

  ipcMain.handle("vsc:presentation", (_e, on) => {
    player.window.setFullScreen(Boolean(on));
    player.sendToShell({ type: "presentation", active: Boolean(on) });
    return { ok: true };
  });

  ipcMain.handle("vsc:choose-output", async (_e, { defaultName = "export.mp4" } = {}) => {
    const ext = defaultName.toLowerCase().endsWith(".webm") ? "webm" : "mp4";
    const result = await dialog.showSaveDialog(player.window, {
      title: "Export video",
      defaultPath: join(app.getPath("documents"), defaultName),
      filters: [ext === "webm"
        ? { name: "WebM Video", extensions: ["webm"] }
        : { name: "MP4 Video", extensions: ["mp4"] }]
    });
    if (result.canceled || !result.filePath) return { ok: false, cancelled: true };
    return { ok: true, path: result.filePath };
  });

  ipcMain.handle("vsc:export", async (_e, opts = {}) => {
    if (typeof opts !== "object" || opts === null) return { ok: false, error: "opts must be an object" };
    // Defensive: only pass through known options.
    const safe = {
      outPath: typeof opts.outPath === "string" ? opts.outPath : undefined,
      format: opts.format === "webm" ? "webm" : "mp4",
      width: Number(opts.width) || undefined,
      height: Number(opts.height) || undefined,
      frameRate: Number(opts.frameRate) || undefined,
      duration: Number(opts.duration) || undefined,
      quality: ["draft", "good", "high"].includes(opts.quality) ? opts.quality : "good",
      withAudio: opts.withAudio !== false
    };
    if (!safe.outPath) return { ok: false, error: "outPath is required" };
    const result = await player.exportDocument(safe);
    return result;
  });

  ipcMain.handle("vsc:export-cancel", () => {
    cancelActiveExport();
    return { ok: true };
  });

  ipcMain.handle("vsc:environment", () => {
    const ffmpeg = findFfmpeg();
    return {
      ok: true,
      ffmpeg: ffmpeg ? { bin: ffmpeg.bin, version: ffmpeg.version } : null,
      openDocuments: activeDocumentCount(),
      webgpu: "delegated to Chromium — check inside the document"
    };
  });

  // Events arriving FROM the sandboxed document (console + errors via preload)
  ipcMain.on("vsc:doc-console", (_e, payload) => {
    player.sendToShell({ type: "doc-console", ...payload });
  });
  ipcMain.on("vsc:doc-error", (_e, payload) => {
    player.sendToShell({ type: "doc-error", ...payload });
  });
}
