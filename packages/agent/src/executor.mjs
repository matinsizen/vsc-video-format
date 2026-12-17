/**
 * VSC Agent Plugin — headless browser execution.
 *
 * Locates a Chromium-based browser and runs VSC documents headlessly with the
 * same deterministic time contract the Player uses. Used by vsc_execute,
 * vsc_screenshot and vsc_render.
 */

import { existsSync, readdirSync, readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { homedir, platform, tmpdir } from "node:os";
import { execSync } from "node:child_process";

const PUPPETEER_CANDIDATES = ["puppeteer-core"];

/**
 * Find a usable Chromium executable. Order:
 *   1. $VSC_BROWSER
 *   2. well-known Chrome/Chromium install locations
 *   3. PATH (which google-chrome / chromium …)
 *   4. Playwright browser cache (chromium-… / chrome-linux/chrome)
 * Returns absolute path or null.
 */
export function findChromeExecutable() {
  const env = process.env.VSC_BROWSER;
  if (env && existsSync(env)) return env;

  const candidates = [];
  if (platform() === "win32") {
    const pf = process.env["ProgramFiles"] || "C:\\Program Files";
    const pf86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    const localAppData = process.env["LOCALAPPDATA"] || join(homedir(), "AppData", "Local");
    for (const root of [pf, pf86, localAppData]) {
      candidates.push(
        join(root, "Google\\Chrome\\Application\\chrome.exe"),
        join(root, "Chromium\\Application\\chrome.exe"),
        join(root, "Microsoft\\Edge\\Application\\msedge.exe")
      );
    }
  } else if (platform() === "darwin") {
    candidates.push(
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"
    );
  } else {
    candidates.push(
      "/usr/bin/google-chrome",
      "/usr/bin/google-chrome-stable",
      "/usr/bin/chromium",
      "/usr/bin/chromium-browser",
      "/usr/local/bin/chromium",
      "/snap/bin/chromium"
    );
  }
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }

  // PATH lookup
  const isWin = platform() === "win32";
  for (const name of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]) {
    try {
      const cmd = isWin ? `where ${name}` : `command -v ${name}`;
      const p = execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim().split(/\r?\n/)[0];
      if (p && existsSync(p)) return p;
    } catch {
      /* keep looking */
    }
  }

  // Playwright cache
  const roots = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    join(homedir(), ".cache", "ms-playwright"),
    join(homedir(), "AppData", "Local", "ms-playwright")
  ].filter(Boolean);
  for (const root of roots) {
    if (!existsSync(root)) continue;
    for (const entry of readdirSync(root)) {
      if (!entry.startsWith("chromium")) continue;
      for (const sub of ["chrome-linux/chrome", "chrome-linux64/chrome", "chrome-win/chrome.exe", "chrome-win64/chrome.exe", "chrome-mac/Chromium.app/Contents/MacOS/Chromium"]) {
        const p = join(root, entry, sub);
        if (existsSync(p)) return p;
      }
    }
  }
  return null;
}

export function hasPuppeteer() {
  try {
    return import.meta.resolve ? Boolean(import.meta.resolve("puppeteer-core")) : true;
  } catch {
    return false;
  }
}

async function loadPuppeteer() {
  for (const name of PUPPETEER_CANDIDATES) {
    try {
      return await import(name);
    } catch {
      /* not installed */
    }
  }
  return null;
}

const DEFAULT_ARGS = [
  "--no-sandbox",
  "--disable-dev-shm-usage",
  "--allow-file-access-from-files",
  "--autoplay-policy=no-user-gesture-required",
  "--disable-background-timer-throttling",
  "--disable-backgrounding-occluded-windows",
  "--disable-renderer-backgrounding",
  "--force-color-profile=srgb",
  "--hide-scrollbars",
  "--mute-audio",
  "--enable-unsafe-swiftshader"
];

/**
 * Launch a browser and run `fn(page, browser)`; always cleans up.
 * @returns whatever fn returns
 */
export async function withHeadlessPage({ executablePath = null, width = 1280, height = 720, args = [] } = {}, fn) {
  const puppeteer = await loadPuppeteer();
  if (!puppeteer) {
    const err = new Error("puppeteer-core is not installed");
    err.code = "VSC_NO_PUPPETEER";
    throw err;
  }
  const exe = executablePath || findChromeExecutable();
  if (!exe) {
    const err = new Error(
      "No Chromium/Chrome browser found. Install Google Chrome, or set VSC_BROWSER to a Chromium executable, or run: npx playwright install chromium"
    );
    err.code = "VSC_NO_BROWSER";
    throw err;
  }
  const browser = await puppeteer.launch({
    executablePath: exe,
    headless: true,
    args: [...DEFAULT_ARGS, ...args, `--window-size=${width},${height}`]
  });
  let page = null;
  try {
    page = await browser.newPage();
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    return await fn(page, browser);
  } finally {
    if (page && page.__vscTmpDir) {
      try { rmSync(page.__vscTmpDir, { recursive: true, force: true }); } catch { /* best effort */ }
    }
    try { await browser.close(); } catch { /* already gone */ }
  }
}

/**
 * Load a VSC document into a page and wait for the runtime to be ready.
 *
 * `.vsc` is served as text/plain by Chromium when loaded directly from the
 * filesystem (scripts would never run), so the source is copied to a temp
 * .html file and loaded from there. The Player has the same guarantee built
 * into its vscdoc:// protocol handler.
 */
export async function loadDocument(page, docPath, { renderMode = null } = {}) {
  const source = readFileSync(docPath, "utf8");
  const tmpDir = mkdtempSync(join(tmpdir(), "vsc-doc-"));
  page.__vscTmpDir = tmpDir;
  const htmlPath = join(tmpDir, "document.html");
  writeFileSync(htmlPath, source, "utf8");
  const url = "file://" + htmlPath.split("\\").join("/");
  if (renderMode) {
    await page.evaluateOnNewDocument((mode) => {
      window.__VSC_RENDER_MODE__ = mode;
    }, renderMode);
  }
  const consoleLog = [];
  const pageErrors = [];
  page.on("console", (msg) => {
    if (consoleLog.length < 500) {
      consoleLog.push({ type: msg.type(), text: String(msg.text()).slice(0, 2000) });
    }
  });
  page.on("pageerror", (err) => {
    if (pageErrors.length < 100) {
      pageErrors.push({ message: String(err && err.message || err).slice(0, 2000) });
    }
  });
  await page.goto(url, { waitUntil: "load", timeout: 30000 });
  const hasRuntime = await page.evaluate(() => Boolean(window.vsc));
  if (hasRuntime) {
    await page.evaluate(() => window.__vscReady);
  } else {
    // document without shim — give scripts a moment to run
    await new Promise((r) => setTimeout(r, 150));
  }
  return { hasRuntime, consoleLog, pageErrors, url };
}

/**
 * Drive a document deterministically from time a to time b in frame steps.
 * No-op for documents without the runtime (they are live-only).
 */
export async function stepTo(page, tMs, fps = 60) {
  const hasRuntime = await page.evaluate(() => Boolean(window.vsc));
  if (!hasRuntime) return false;
  await page.evaluate(async (target, frameRate) => {
    const api = window.vsc;
    const step = 1000 / frameRate;
    let t = api.time.now * 1000;
    if (target < t) t = 0;
    while (t < target - 0.01) {
      t = Math.min(target, t + step);
      api.__step(t);
    }
  }, tMs, fps);
  return true;
}

/**
 * Full smoke-run of a document: load, step deterministically for `seconds`,
 * then collect console output, page errors and runtime (shim) errors.
 */
export async function runDocumentInBrowser({ docPath, seconds = 1, width = 1280, height = 720, fps = 60 } = {}) {
  return withHeadlessPage({ width, height }, async (page) => {
    const load = await loadDocument(page, docPath);
    let stepped = false;
    const steps = Math.max(1, Math.round(seconds * fps));
    const t0 = Date.now();
    if (load.hasRuntime) {
      // enter deterministic render mode, then step frame by frame
      await page.evaluate((rate, dur) => {
        window.vsc.render.begin({ fps: rate, duration: dur });
      }, fps, seconds);
      for (let f = 1; f <= steps; f++) {
        await page.evaluate((t) => window.vsc.__step(t), Math.round((f * 1000) / fps));
      }
      stepped = true;
    }
    const elapsedMs = Date.now() - t0;
    const vscErrors = load.hasRuntime ? await page.evaluate(() => window.vsc.getErrors()) : [];
    const manifest = load.hasRuntime ? await page.evaluate(() => window.vsc.manifest) : null;
    const capabilities = await page.evaluate(() => ({
      canvas2d: Boolean(document.createElement("canvas").getContext("2d")),
      webgl: Boolean(document.createElement("canvas").getContext("webgl") || document.createElement("canvas").getContext("experimental-webgl")),
      webgpu: Boolean(navigator.gpu),
      webaudio: Boolean(window.AudioContext || window.webkitAudioContext),
      wasm: typeof WebAssembly !== "undefined",
      decompressionStream: typeof DecompressionStream !== "undefined"
    }));
    return {
      docPath,
      hasRuntime: load.hasRuntime,
      stepped,
      secondsRequested: seconds,
      elapsedMs,
      manifest,
      console: load.consoleLog,
      pageErrors: load.pageErrors,
      vscErrors,
      capabilities
    };
  });
}

export function describeBrowserSupport() {
  return {
    chrome: findChromeExecutable(),
    puppeteer: hasPuppeteer()
  };
}
