/**
 * VSC Player — application entry point.
 *
 * VSC Player is a dedicated Chromium-powered runtime for .vsc documents.
 * It executes documents in a sandboxed view, provides playback controls, and
 * renders them deterministically to MP4/WebM. It is not an editor.
 */

import { app, BrowserWindow, ipcMain, dialog, shell } from "electron";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { attachVscdocHandler, registerDocument, releaseDocument, activeDocumentCount } from "./docserver.mjs";
import { registerIpc } from "./ipc.mjs";
import { PlayerWindow } from "./window.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_VERSION = app.getVersion();

// Parse CLI arguments early: extra positional args are document paths.
const argv = process.argv.slice(process.defaultApp ? 2 : 1);
const smoke = argv.includes("--vsc-smoke");
const smokeArg = (name) => {
  const i = argv.indexOf("--" + name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : undefined;
};
const docArg = argv.find((a) => !a.startsWith("--") && /\.(vsc|html?)$/i.test(a));

// CI/container environments (and any root user) cannot start the Chromium
// renderer sandbox; smoke mode and explicit opt-in disable it. This only
// relaxes the renderer sandbox of the app's own views — it is never needed
// for normal end-user execution on Windows/macOS/Linux desktops.
if (smoke || process.env.VSC_NO_SANDBOX === "1") {
  app.commandLine.appendSwitch("no-sandbox");
  app.commandLine.appendSwitch("disable-gpu");
  // The ESM entry may load after "ready" in development runs — guard both.
  try {
    if (!app.isReady()) app.disableHardwareAcceleration();
  } catch { /* already ready: switches above still apply to new processes */ }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", (_e, argv2) => {
    const win = PlayerWindow.current;
    if (win) {
      if (win.window.isMinimized()) win.window.restore();
      win.window.focus();
      const path = argv2.find((a) => !a.startsWith("-") && /\.(vsc|html?)$/i.test(a) && existsSync(a));
      if (path) win.openDocument(resolve(path));
    }
  });
}

let player = null;
let smokeSteps = null;

if (smoke) {
  smokeSteps = smokePlan({
    docPath: docArg,
    outPath: smokeArg("out"),
    resultPath: smokeArg("result"),
    format: smokeArg("format") || "webm",
    seconds: Number(smokeArg("seconds") || 2)
  });
}

app.whenReady().then(() => {
  attachVscdocHandler();
  player = new PlayerWindow({ version: APP_VERSION });

  registerIpc({ player, version: APP_VERSION });

  if (smokeSteps) {
    runSmokePlan(smokeSteps, player);
  } else if (docArg && existsSync(docArg)) {
    player.openDocument(resolve(docArg));
  } else {
    player.showWelcome();
  }

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      player = new PlayerWindow({ version: APP_VERSION });
      registerIpc({ player, version: APP_VERSION });
      player.showWelcome();
    }
  });
});

app.on("window-all-closed", () => {
  // Standard desktop behavior; keep running on macOS per convention is NOT
  // required for a document player — quit like a media player does.
  app.quit();
});

app.on("open-file", (event, path) => {
  event.preventDefault();
  if (app.isReady() && player) player.openDocument(resolve(path));
});

function smokePlan({ docPath, outPath, resultPath, format, seconds }) {
  return { docPath, outPath, resultPath, format, seconds };
}

async function runSmokePlan(plan, player) {
  const result = { ok: false, steps: {} };
  const log = (...a) => console.log("[smoke]", ...a);
  try {
    log("waiting for shell to settle");
    await new Promise((r) => setTimeout(r, 500)); // let the shell settle
    log("opening document:", plan.docPath);
    const opened = player.openDocument(resolve(plan.docPath));
    log("opened:", JSON.stringify(opened).slice(0, 300));
    result.steps.opened = opened.ok;
    await new Promise((r) => setTimeout(r, 1500)); // scripts run, time advances
    log("checking document runtime");
    const info = await player.docExecute("window.vsc ? { now: window.vsc.time.now, playing: window.vsc.time.playing } : null");
    log("docState:", JSON.stringify(info));
    result.steps.docState = info;
    result.steps.hasRuntime = Boolean(info && info.now !== undefined);
    log("exporting to", plan.outPath);
    const exportResult = await player.exportDocument({
      outPath: plan.outPath,
      format: plan.format,
      quality: "draft",
      withAudio: false,
      duration: plan.seconds
    });
    log("export:", JSON.stringify(exportResult).slice(0, 400));
    result.steps.export = exportResult;
    result.ok = exportResult.ok === true && existsSync(plan.outPath);
  } catch (err) {
    result.error = String(err && err.stack || err);
    log("ERROR:", result.error);
  }
  try {
    mkdirSync(dirnameof(plan.resultPath), { recursive: true });
    writeFileSync(plan.resultPath, JSON.stringify(result, null, 2));
    log("result written");
  } catch { /* result path problem: exit code still signals failure */ }
  log("exiting with", result.ok ? 0 : 1);
  app.exit(result.ok ? 0 : 1);
}

function dirnameof(p) {
  return p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : ".";
}
