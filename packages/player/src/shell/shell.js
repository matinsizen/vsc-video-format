/**
 * VSC Player — shell UI logic.
 * Talks to the main process exclusively through window.vscPlayer (preload).
 */
"use strict";

const $ = (id) => document.getElementById(id);

const ui = {
  welcome: $("welcome"),
  topbar: $("topbar"),
  controls: $("controls"),
  docTitle: $("doc-title"),
  docMeta: $("doc-meta"),
  status: $("status"),
  btnPlay: $("btn-play"),
  iconPlay: $("icon-play"),
  btnRestart: $("btn-restart"),
  btnExport: $("btn-export"),
  btnPresentation: $("btn-presentation"),
  btnErrors: $("btn-errors"),
  errorBadge: $("error-badge"),
  timeline: $("timeline"),
  timelineFill: $("timeline-fill"),
  timelineHead: $("timeline-head"),
  timeReadout: $("time-readout"),
  exportDialog: $("export-dialog"),
  expResolution: $("exp-resolution"),
  expFramerate: $("exp-framerate"),
  expDuration: $("exp-duration"),
  expAudio: $("exp-audio"),
  expOutpath: $("exp-outpath"),
  expBrowse: $("exp-browse"),
  expStart: $("exp-start"),
  expCancel: $("exp-cancel"),
  expCancelJob: $("exp-cancel-job"),
  exportProgress: $("export-progress"),
  progressFill: $("progress-fill"),
  progressText: $("progress-text"),
  exportHint: $("export-hint"),
  errorsPanel: $("errors"),
  errorsList: $("errors-list"),
  toast: $("toast")
};

const state = {
  doc: null,           // { path, title, manifest, hasRuntime, bytes }
  playing: false,
  duration: null,
  now: 0,
  frame: 0,
  lastFrameAt: 0,
  fps: 0,
  errorCount: 0,
  presentation: false,
  exporting: false,
  outPath: null,
  format: "mp4",
  quality: "good"
};

let pollTimer = null;
let hideChromeTimer = null;

/* ------------------------------------------------ helpers */

function show(el, on = true) {
  el.classList.toggle("hidden", !on);
}

let toastTimer = null;
function toast(text, isError = false) {
  ui.toast.textContent = text;
  ui.toast.classList.toggle("error", isError);
  show(ui.toast, true);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => show(ui.toast, false), isError ? 5000 : 2600);
}

function fmtTime(s) {
  if (!Number.isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  const tenth = Math.floor((s % 1) * 10);
  return `${m}:${String(sec).padStart(2, "0")}.${tenth}`;
}

function addDiagnostic(kind, text) {
  const line = document.createElement("div");
  line.className = "err-line " + kind;
  const t = new Date().toTimeString().slice(0, 8);
  line.textContent = `[${t}] ${text}`;
  ui.errorsList.prepend(line);
  if (kind === "error") {
    state.errorCount += 1;
    ui.errorBadge.textContent = String(state.errorCount);
    show(ui.errorBadge, true);
  }
}

/* ------------------------------------------------ chrome visibility */

function wakeChrome() {
  document.body.classList.remove("presentation-idle");
  ui.topbar.classList.remove("hidden");
  ui.controls.classList.remove("hidden");
  clearTimeout(hideChromeTimer);
  hideChromeTimer = setTimeout(hideChromeIfPlaying, 2600);
}

function hideChromeIfPlaying() {
  if (state.playing && !state.exporting && !isDialogOpen()) {
    ui.topbar.classList.add("hidden");
    ui.controls.classList.add("hidden");
  }
}

function isDialogOpen() {
  return !ui.exportDialog.classList.contains("hidden") || !ui.errorsPanel.classList.contains("hidden");
}

["mousemove", "mousedown", "wheel", "touchstart"].forEach((ev) =>
  window.addEventListener(ev, wakeChrome, { passive: true })
);

/* ------------------------------------------------ document lifecycle */

async function onDocLoaded(payload) {
  state.doc = payload;
  state.errorCount = 0;
  state.now = 0;
  state.fps = 0;
  show(ui.errorBadge, false);
  ui.errorsList.replaceChildren();

  show(ui.welcome, false);
  show(ui.topbar, true);
  show(ui.controls, true);
  ui.btnPlay.disabled = !payload.hasRuntime;
  ui.btnRestart.disabled = false;
  ui.btnExport.disabled = false;

  const m = payload.manifest;
  ui.docTitle.textContent = m && m.title ? m.title : payload.title;
  const bits = [];
  if (m) {
    bits.push(`${m.width}×${m.height}`);
    bits.push(`${Math.round(m.frameRate || 60)} fps`);
    bits.push(m.duration ? `${m.duration}s` : "live / interactive");
    if (m.audio) bits.push("audio");
  }
  bits.push(`${(payload.bytes / 1024).toFixed(0)} KB`);
  ui.docMeta.textContent = bits.join(" · ");

  state.duration = m && typeof m.duration === "number" ? m.duration : null;
  ui.expDuration.value = state.duration ?? 10;
  ui.expDuration.disabled = false;

  addDiagnostic("muted", `Opened ${payload.path}${payload.hasRuntime ? "" : " (no VSC runtime — plain HTML document)"}`);
  startPolling();
  wakeChrome();
}

function startPolling() {
  clearInterval(pollTimer);
  pollTimer = setInterval(async () => {
    const r = await window.vscPlayer.control("state");
    if (!r || !r.ok) return;
    if (r.state) {
      const prevFrame = state.frame;
      const prevAt = state.lastFrameAt;
      state.now = r.state.now;
      state.duration = r.state.duration ?? state.duration;
      state.playing = r.state.playing;
      state.frame = r.state.frame;
      if (state.frame !== prevFrame && prevAt) {
        const dt = Date.now() - prevAt;
        if (dt > 0) state.fps = Math.round(((state.frame - prevFrame) / dt) * 1000);
      }
      state.lastFrameAt = Date.now();
      updatePlayhead();
    } else if (state.doc && !state.doc.hasRuntime) {
      // live document without runtime: show a gentle pulse instead of a clock
      state.now = (state.now + 0.25) % 1;
      ui.timeReadout.textContent = "live";
    }
    ui.iconPlay.textContent = state.playing ? "❚❚" : "▶";
    ui.status.textContent = state.fps ? `${state.fps} fps` : "";
  }, 250);
}

function updatePlayhead() {
  const dur = state.duration;
  const frac = dur ? Math.min(1, state.now / dur) : ((state.now % 4) / 4);
  ui.timelineFill.style.width = `${frac * 100}%`;
  ui.timelineHead.style.left = `${frac * 100}%`;
  ui.timeReadout.textContent = dur
    ? `${fmtTime(state.now)} / ${fmtTime(dur)}`
    : `${fmtTime(state.now)}`;
}

/* ------------------------------------------------ playback actions */

async function togglePlay() {
  const r = await window.vscPlayer.control("toggle");
  if (r && !r.ok && r.error) toast(r.error, true);
}
async function restart() {
  await window.vscPlayer.control("restart");
  state.now = 0;
  updatePlayhead();
}
async function seekTo(clientX) {
  const rect = ui.timeline.getBoundingClientRect();
  const frac = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  const target = state.duration ? frac * state.duration : frac * 10;
  const r = await window.vscPlayer.control("seek", target);
  if (r && r.ok) {
    state.now = target;
    updatePlayhead();
  }
}

ui.btnPlay.addEventListener("click", togglePlay);
ui.btnRestart.addEventListener("click", restart);
ui.timeline.addEventListener("mousedown", (e) => seekTo(e.clientX));
ui.timeline.addEventListener("touchstart", (e) => seekTo(e.touches[0].clientX), { passive: true });

ui.btnPresentation.addEventListener("click", async () => {
  const next = !state.presentation;
  state.presentation = next;
  document.body.classList.toggle("presentation", next);
  await window.vscPlayer.presentation(next);
});

ui.btnErrors.addEventListener("click", () => show(ui.errorsPanel, ui.errorsPanel.classList.contains("hidden")));
$("errors-close").addEventListener("click", () => show(ui.errorsPanel, false));
$("errors-clear").addEventListener("click", () => {
  ui.errorsList.replaceChildren();
  state.errorCount = 0;
  show(ui.errorBadge, false);
});

/* ------------------------------------------------ export dialog */

const RES_PRESETS = [
  ["Document size", null],
  ["2160p · 3840×2160", 3840],
  ["1080p · 1920×1080", 1080],
  ["720p · 1280×720", 720],
  ["480p · 854×480", 480]
];

function openExportDialog() {
  if (!state.doc) {
    toast("Open a document first", true);
    return;
  }
  const m = state.doc.manifest || {};
  // Resolution presets: keep aspect ratio of the manifest.
  ui.expResolution.replaceChildren();
  for (const [label, target] of RES_PRESETS) {
    const opt = document.createElement("option");
    if (target === null) {
      opt.value = "doc";
      opt.textContent = `Document size · ${m.width || 1920}×${m.height || 1080}`;
    } else {
      const h = target;
      const w = Math.round((h * (m.width || 1920)) / (m.height || 1080) / 2) * 2;
      opt.value = `${w}x${h}`;
      opt.textContent = `${label.split(" · ")[0]} · ${w}×${h}`;
    }
    ui.expResolution.append(opt);
  }
  ui.expResolution.value = "doc";

  ui.expFramerate.replaceChildren();
  for (const fps of [24, 25, 30, 50, 60]) {
    const opt = document.createElement("option");
    opt.value = String(fps);
    opt.textContent = `${fps} fps${m.frameRate && Math.round(m.frameRate) === fps ? " (document)" : ""}`;
    ui.expFramerate.append(opt);
  }
  ui.expFramerate.value = String(Math.round(m.frameRate || 60) in { 24: 1, 25: 1, 30: 1, 50: 1, 60: 1 } ? Math.round(m.frameRate) : 30);
  if (!["24", "25", "30", "50", "60"].includes(ui.expFramerate.value)) ui.expFramerate.value = "60";

  ui.expDuration.value = state.duration ?? 10;
  setFormat(state.format);
  show(ui.exportDialog, true);
  ui.exportHint.textContent = "";
  show(ui.exportProgress, false);
  show(ui.expCancelJob, false);
  ui.expStart.disabled = false;
  if (!state.outPath) {
    const base = (state.doc.title || "vsc-export").replace(/[^\w-]+/g, "-").toLowerCase();
    state.outPath = `${base}.${state.format}`;
  }
  ui.expOutpath.value = state.outPath;
}

function setFormat(fmt) {
  state.format = fmt;
  document.querySelectorAll("#seg-format button").forEach((b) => b.classList.toggle("active", b.dataset.value === fmt));
  if (state.outPath) state.outPath = state.outPath.replace(/\.(mp4|webm)$/i, `.${fmt}`);
  ui.expOutpath.value = state.outPath || "";
}

document.querySelectorAll("#seg-format button").forEach((b) =>
  b.addEventListener("click", () => setFormat(b.dataset.value))
);
document.querySelectorAll("#seg-quality button").forEach((b) =>
  b.addEventListener("click", () => {
    state.quality = b.dataset.value;
    document.querySelectorAll("#seg-quality button").forEach((x) => x.classList.toggle("active", x === b));
  })
);

ui.expBrowse.addEventListener("click", async () => {
  const defaultName = ui.expOutpath.value || `export.${state.format}`;
  const r = await window.vscPlayer.chooseOutput(defaultName);
  if (r && r.ok) {
    state.outPath = r.path;
    ui.expOutpath.value = r.path;
    if (r.path.toLowerCase().endsWith(".webm")) setFormat("webm");
    else setFormat("mp4");
  }
});

ui.expStart.addEventListener("click", async () => {
  const [w, h] = parseResolution(ui.expResolution.value, state.doc.manifest);
  const opts = {
    outPath: state.outPath,
    format: state.format,
    width: w,
    height: h,
    frameRate: Number(ui.expFramerate.value),
    duration: Number(ui.expDuration.value),
    quality: state.quality,
    withAudio: ui.expAudio.checked
  };
  if (!opts.outPath) {
    ui.exportHint.textContent = "Choose an output file first.";
    return;
  }
  state.exporting = true;
  ui.expStart.disabled = true;
  show(ui.exportProgress, true);
  show(ui.expCancelJob, true);
  ui.exportHint.textContent = "";
  setProgress(0, "Preparing…");
  const result = await window.vscPlayer.exportDoc(opts);
  state.exporting = false;
  ui.expStart.disabled = false;
  show(ui.expCancelJob, false);
  if (result.ok) {
    setProgress(1, `Done — ${fmtBytes(result.bytes)} · ${result.width}×${result.height} · ${result.frames} frames${result.hasAudio ? " · audio" : ""}`);
    toast("Export complete");
    (result.warnings || []).forEach((w) => addDiagnostic("warn", w));
    setTimeout(() => show(ui.exportDialog, false), 1200);
  } else if (result.cancelled) {
    setProgress(0, result.error);
  } else {
    ui.exportHint.textContent = `${result.error}${result.hint ? " " + result.hint : ""}`;
    addDiagnostic("error", `Export failed: ${result.error}`);
  }
});

ui.expCancelJob.addEventListener("click", () => window.vscPlayer.cancelExport());
ui.expCancel.addEventListener("click", async () => {
  if (state.exporting) await window.vscPlayer.cancelExport();
  show(ui.exportDialog, false);
});

function parseResolution(value, m) {
  if (value === "doc") return [m && m.width, m && m.height];
  const [w, h] = value.split("x").map(Number);
  return [w, h];
}
function fmtBytes(b) {
  if (b > 1024 * 1024) return `${(b / 1024 / 1024).toFixed(1)} MB`;
  return `${(b / 1024).toFixed(0)} KB`;
}
function setProgress(frac, text) {
  ui.progressFill.style.width = `${Math.round(frac * 100)}%`;
  ui.progressText.textContent = text;
}

/* ------------------------------------------------ events from main */

window.vscPlayer.onDocEvent((payload) => {
  switch (payload.type) {
    case "doc-loaded":
      onDocLoaded(payload);
      break;
    case "doc-console":
      addDiagnostic(payload.level === "error" ? "error" : payload.level === "warn" ? "warn" : "muted", payload.text);
      break;
    case "doc-error":
      addDiagnostic("error", payload.message);
      toast(payload.message, true);
      break;
    case "export-progress":
      if (payload.phase === "audio") {
        setProgress(0.02, "Rendering audio…");
      } else if (payload.phase === "render") {
        setProgress(payload.progress || 0, `Rendering frame ${payload.frame || 0} / ${payload.total}`);
      }
      break;
    case "about":
      addDiagnostic("muted", `VSC Player ${payload.version} — Electron ${navigator.userAgent.match(/Electron\/([\d.]+)/)?.[1] || "?"}`);
      break;
  }
});

window.vscPlayer.onMenu(async ({ action }) => {
  if (action === "open") openDocument();
  if (action === "export") openExportDialog();
  if (action === "presentation") ui.btnPresentation.click();
});

/* ------------------------------------------------ open + drag & drop */

async function openDocument() {
  const r = await window.vscPlayer.openDialog();
  if (r && r.ok === false && !r.cancelled) toast(r.error || "Could not open document", true);
}
$("welcome-open").addEventListener("click", openDocument);
ui.btnExport.addEventListener("click", openExportDialog);

window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", async (e) => {
  e.preventDefault();
  const file = [...(e.dataTransfer.files || [])].find((f) => /\.vsc$/i.test(f.name));
  if (!file) {
    toast("Drop a .vsc document", true);
    return;
  }
  // The main process resolves dropped files by path; IPC path comes through openDialog for
  // security. For drops we ask the shell to open via dialog pre-fill workaround:
  // Electron does not expose File.path in sandboxed renderers, so we show a hint instead.
  toast("Use Open Document… or open the file from your file manager");
});

/* ------------------------------------------------ keyboard */

window.addEventListener("keydown", async (e) => {
  if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT" || e.target.tagName === "TEXTAREA") return;
  const k = e.key.toLowerCase();
  if (e.ctrlKey && k === "o") { e.preventDefault(); openDocument(); }
  else if (e.ctrlKey && k === "e") { e.preventDefault(); openExportDialog(); }
  else if (k === " ") { e.preventDefault(); togglePlay(); }
  else if (k === "r") restart();
  else if (k === "f11" || k === "f") ui.btnPresentation.click();
  else if (k === "escape") {
    if (state.presentation) ui.btnPresentation.click();
    show(ui.exportDialog, false);
    show(ui.errorsPanel, false);
  }
  else if (k === "arrowright" && state.duration) {
    await window.vscPlayer.control("seek", Math.min(state.duration, state.now + 1));
  }
  else if (k === "arrowleft") {
    await window.vscPlayer.control("seek", Math.max(0, state.now - 1));
  }
});

/* ------------------------------------------------ boot */

(async function boot() {
  const v = await window.vscPlayer.version();
  document.title = `VSC Player ${v.player}`;
  wakeChrome();
})();
