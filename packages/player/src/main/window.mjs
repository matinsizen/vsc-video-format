/**
 * VSC Player — window management.
 *
 * The Player window hosts two layers:
 *   - the shell UI (title, playback controls, status bar, export dialog)
 *   - a sandboxed WebContentsView that renders the VSC document itself
 *
 * The document view fills the whole content area; the shell draws its chrome
 * on top and fades it out (presentation behavior) during playback.
 * Documents run with sandbox: true, contextIsolation: true and no Node access.
 */

import { BrowserWindow, Menu, WebContentsView } from "electron";
import { join, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
import { readFileSync } from "node:fs";
import { parseDocument } from "@vsc/core";
import { registerDocument, releaseDocument } from "./docserver.mjs";
import { runExport } from "./export.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DOC_PRELOAD = join(__dirname, "../preload/doc-preload.cjs");
const SHELL_PRELOAD = join(__dirname, "../preload/shell-preload.cjs");

export class PlayerWindow {
  constructor({ version = "" } = {}) {
    this.version = version;
    this.doc = null; // { path, token, manifest, hasRuntime }
    this.exporting = false;

    this.window = new BrowserWindow({
      width: 1280,
      height: 800,
      minWidth: 940,
      minHeight: 600,
      backgroundColor: "#0b1020",
      show: false,
      autoHideMenuBar: true,
      title: "VSC Player",
      webPreferences: {
        preload: SHELL_PRELOAD,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false
      }
    });
    this.window.removeMenu();
    this.menu = buildMenu(this);
    // setMenuBar is unavailable in some builds/platforms — the autoHideMenuBar
    // setting and the shell's own chrome make the menu optional.
    try {
      if (typeof this.window.setMenuBar === "function") this.window.setMenuBar(this.menu);
    } catch { /* menu stays default/hidden */ }

    this.window.once("ready-to-show", () => this.window.show());
    this.window.on("resize", () => this.layoutDocumentView());
    this.window.on("close", () => this.releaseDocument());
    this.window.loadFile(join(__dirname, "../shell/index.html"));

    // Guard against documents trying to navigate the shell window itself.
    this.window.webContents.on("will-navigate", (e) => e.preventDefault());
    this.window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));

    PlayerWindow.current = this;
  }

  /* ------------------------------------------------ document lifecycle */

  openDocument(docPath) {
    if (this.exporting) return { ok: false, error: "Cannot open a document while exporting" };
    try {
      this.releaseDocument();
      const source = readFileSync(docPath, "utf8");
      const parsed = parseDocument(source);
      const token = registerDocument(docPath);
      this.doc = {
        path: docPath,
        token,
        manifest: parsed.manifest || null,
        hasRuntime: Boolean(parsed.runtimeBlock),
        bytes: source.length
      };
      this.docView = new WebContentsView({
        webPreferences: {
          preload: DOC_PRELOAD,
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          backgroundThrottling: false,
          autoplayPolicy: "no-user-gesture-required"
        }
      });
      this.window.contentView.addChildView(this.docView);
      this.layoutDocumentView();
      this.docView.setBackgroundColor("#0b1020");
      this.docView.webContents
        .loadURL(`vscdoc://${token}/document.html`)
        .then(() => {
          this.sendToShell({ type: "doc-loaded", path: docPath, title: basename(docPath), manifest: this.doc.manifest, hasRuntime: this.doc.hasRuntime, bytes: this.doc.bytes });
        })
        .catch((err) => {
          this.sendToShell({ type: "doc-error", message: `Failed to load document: ${err.message}` });
        });
      this.docView.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      this.docView.webContents.on("will-navigate", (e) => e.preventDefault());
      this.docView.webContents.on("render-process-gone", (_e, details) => {
        this.sendToShell({ type: "doc-error", message: `Document renderer gone: ${details.reason}` });
      });
      return { ok: true, manifest: this.doc.manifest };
    } catch (err) {
      this.sendToShell({ type: "doc-error", message: `Cannot open: ${err.message}` });
      return { ok: false, error: err.message };
    }
  }

  layoutDocumentView() {
    if (!this.docView || this.docView.webContents.isDestroyed()) return;
    const [w, h] = this.window.getContentSize();
    this.docView.setBounds({ x: 0, y: 0, width: w, height: h });
  }

  releaseDocument() {
    if (this.doc) {
      releaseDocument(this.doc.token);
      this.doc = null;
    }
    if (this.docView) {
      try { this.window.contentView.removeChildView(this.docView); } catch { /* closing */ }
      try { this.docView.webContents.close(); } catch { /* closing */ }
      this.docView = null;
    }
  }

  /* ------------------------------------------------ document commands */

  async docExecute(expression) {
    if (!this.docView) return null;
    try {
      return await this.docView.webContents.executeJavaScript(expression, true);
    } catch {
      return null;
    }
  }

  async control(cmd, arg = null) {
    if (!this.docView) return { ok: false, error: "No document open" };
    const hasRuntime = this.doc && this.doc.hasRuntime;
    switch (cmd) {
      case "play":
        if (!hasRuntime) return { ok: false, error: "Document has no runtime clock" };
        return { ok: true, result: await this.docExecute("window.vsc.time.play()") };
      case "pause":
        if (!hasRuntime) return { ok: false, error: "Document has no runtime clock" };
        return { ok: true, result: await this.docExecute("window.vsc.time.pause()") };
      case "toggle":
        if (!hasRuntime) return { ok: false, error: "Document has no runtime clock" };
        return { ok: true, result: await this.docExecute("window.vsc.time.playing ? window.vsc.time.pause() : window.vsc.time.play()") };
      case "restart":
        await this.docView.webContents.reload();
        return { ok: true };
      case "seek": {
        if (!hasRuntime) return { ok: false, error: "Document has no runtime clock" };
        const seconds = Number(arg) || 0;
        return { ok: true, result: await this.docExecute(`window.vsc.time.seek(${seconds})`) };
      }
      case "state":
        if (!hasRuntime) return { ok: true, state: null };
        return {
          ok: true,
          state: await this.docExecute(
            "window.vsc ? { now: window.vsc.time.now, duration: window.vsc.time.duration, playing: window.vsc.time.playing, frame: window.vsc.time.frame, errors: window.vsc.getErrors().length } : null"
          )
        };
      default:
        return { ok: false, error: `Unknown control command '${cmd}'` };
    }
  }

  /* ------------------------------------------------ export */

  async exportDocument(opts) {
    if (this.exporting) return { ok: false, error: "An export is already running" };
    if (!this.doc) return { ok: false, error: "No document open" };
    this.exporting = true;
    try {
      return await runExport({
        player: this,
        opts: { ...opts, docPath: this.doc.path }
      });
    } finally {
      this.exporting = false;
    }
  }

  /* ------------------------------------------------ shell messaging */

  sendToShell(payload) {
    if (!this.window.isDestroyed()) {
      this.window.webContents.send("vsc:doc-event", payload);
    }
  }
}

function buildMenu(player) {
  const template = [
    {
      label: "File",
      submenu: [
        {
          label: "Open Document…",
          accelerator: "CmdOrCtrl+O",
          click: () => player.window.webContents.send("vsc:menu", { action: "open" })
        },
        {
          label: "Export…",
          accelerator: "CmdOrCtrl+E",
          click: () => player.window.webContents.send("vsc:menu", { action: "export" })
        },
        { type: "separator" },
        { role: "quit", label: "Exit" }
      ]
    },
    {
      label: "View",
      submenu: [
        {
          label: "Presentation Mode",
          accelerator: "F11",
          click: () => player.window.webContents.send("vsc:menu", { action: "presentation" })
        },
        { role: "togglefullscreen" }
      ]
    },
    {
      label: "Help",
      submenu: [
        {
          label: "About VSC Player",
          click: () => player.sendToShell({ type: "about", version: player.version })
        }
      ]
    }
  ];
  return Menu.buildFromTemplate(template);
}
