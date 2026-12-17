/**
 * Core tests — the embedded runtime shim, executed in a simulated browser
 * environment (Node provides atob/Blob/TextEncoder/Response/DecompressionStream).
 *
 * This verifies the deterministic-clock contract that the whole render
 * pipeline depends on, before any GUI/browser is involved.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { readFileSync } from "node:fs";

const SHIM = readFileSync(new URL("../src/runtime/runtime-shim.js", import.meta.url), "utf8");
const MANIFEST_TYPE = "application/vnd.vsc.manifest+json";
const ASSETS_TYPE = "application/vnd.vsc.assets+json";

function makeEnv({ manifest = {}, registry = null, renderMode = null } = {}) {
  const scripts = [];
  if (manifest !== null) {
    scripts.push({ type: MANIFEST_TYPE, textContent: JSON.stringify(manifest) });
  }
  if (registry) {
    scripts.push({ type: ASSETS_TYPE, textContent: JSON.stringify(registry) });
  }
  const listeners = { window: [] };
  const document = {
    readyState: "complete",
    querySelector(sel) {
      if (sel.includes(MANIFEST_TYPE)) return scripts.find((s) => s.type === MANIFEST_TYPE) ?? null;
      if (sel.includes(ASSETS_TYPE)) return scripts.find((s) => s.type === ASSETS_TYPE) ?? null;
      return null;
    },
    addEventListener() {}
  };
  let nowMs = 10_000;
  const rafQueue = [];
  const window = {
    addEventListener(type, cb) {
      if (type === "error" || type === "unhandledrejection") listeners.window.push(cb);
    },
    requestAnimationFrame(cb) {
      rafQueue.push(cb);
      return rafQueue.length;
    }
  };
  const fakeURL = { createObjectURL: () => "blob:mock-" + Math.random(), revokeObjectURL() {} };
  const env = { window, document, performance: { now: () => nowMs }, URL: fakeURL, Image: function MockImage() {} };
  if (renderMode) window.__VSC_RENDER_MODE__ = renderMode;

  const fn = new Function(
    "window",
    "document",
    "performance",
    "URL",
    "Image",
    SHIM
  );
  fn(window, document, env.performance, fakeURL, env.Image);
  return { window, api: window.vsc, rafQueue, performance: { advance(ms) { nowMs += ms; } } };
}

test("runtime defines window.vsc with the full API surface", () => {
  const { api } = makeEnv({ manifest: { title: "M", duration: 10, frameRate: 60 } });
  assert.ok(api, "window.vsc defined");
  assert.equal(api.version, "1.0.0");
  assert.equal(api.manifest.title, "M");
  for (const k of ["time", "assets", "audio", "render", "util", "getErrors", "onError", "__step"]) {
    assert.ok(k in api, `api.${k} exists`);
  }
  for (const k of ["now", "duration", "playing", "play", "pause", "seek", "onFrame"]) {
    assert.ok(k in api.time, `time.${k} exists`);
  }
});

test("live mode: clock advances via requestAnimationFrame", () => {
  const env = makeEnv({ manifest: { title: "L", duration: null } });
  assert.equal(env.api.time.playing, true, "live documents autoplay");
  const frames = [];
  env.api.time.onFrame((t, dt) => frames.push([t, dt]));
  // pump the rAF loop manually: first call starts the loop
  assert.ok(env.rafQueue.length > 0, "loop scheduled");
  env.performance.advance(100);
  env.rafQueue.shift()(10_100);
  env.performance.advance(33);
  env.rafQueue.shift()(10_133);
  assert.ok(frames.length >= 2, "frames fired");
  assert.equal(env.api.time.now, (10_133 - 10_000) / 1000, "virtual clock equals pumped time");
  assert.ok(Math.abs(frames[1][0] - 0.133) < 1e-9);
  assert.ok(Math.abs(frames[1][1] - 0.033) < 1e-9, "dt computed from clock delta");
});

test("render mode: requestAnimationFrame is host-driven and fully deterministic", () => {
  const env = makeEnv({ manifest: { title: "R", duration: 2 }, renderMode: { fps: 60, duration: 2 } });
  assert.equal(env.api.isRenderMode(), true);
  assert.equal(env.api.time.playing, false, "render docs are host-driven");

  const seen = [];
  env.api.time.onFrame((t, dt) => seen.push([t, dt]));

  env.api.__step(0);      // frame 0
  assert.equal(seen.length, 1);
  assert.equal(seen[0][0], 0);
  env.api.__step(1000 / 60); // frame 1 at exactly 60fps
  assert.equal(seen[1][0], 1 / 60);
  assert.ok(Math.abs(seen[1][1] - 1 / 60) < 1e-12, "dt is frame-exact");
  env.api.__step(1000);   // 1 second
  assert.equal(env.api.time.now, 1);
  assert.equal(seen.length, 3);
});

test("render.begin() upgrades a live document to deterministic mode", () => {
  const env = makeEnv({ manifest: { title: "B", duration: null } });
  assert.equal(env.api.isRenderMode(), false);
  env.api.render.begin({ fps: 30, duration: 5 });
  assert.equal(env.api.isRenderMode(), true);
  const seen = [];
  env.api.time.onFrame((t) => seen.push(t));
  env.api.__step(33.3);
  assert.equal(seen.length, 1);
  assert.ok(Math.abs(seen[0] - 0.0333) < 1e-9);
});

test("seek and pause behave in live mode", () => {
  const env = makeEnv({ manifest: { title: "S", duration: 10 } });
  env.api.time.pause();
  assert.equal(env.api.time.playing, false);
  env.api.time.seek(4.5);
  assert.equal(env.api.time.now, 4.5);
  const seen = [];
  env.api.time.onFrame((t) => seen.push(t));
  env.api.time.seek(5);
  assert.equal(seen.length, 1, "seek fires one frame while paused");
});

test("assets decode: utf8, base64 and gzip+base64 all round-trip", async () => {
  const payload = Buffer.from([1, 2, 3, 4, 5, 250, 251]);
  const gz = gzipSync(Buffer.alloc(4096, 0x42));
  const { api } = makeEnv({
    manifest: { title: "A" },
    registry: {
      assets: {
        text: { mime: "text/plain", encoding: "utf8", data: "héllo world", size: 12 },
        bin: { mime: "application/octet-stream", encoding: "base64", data: payload.toString("base64"), size: payload.length },
        zipped: { mime: "application/octet-stream", encoding: "gzip+base64", data: gz.toString("base64"), size: gz.length }
      }
    }
  });
  const text = await api.assets.get("text");
  assert.equal(await text.text(), "héllo world");
  const bin = await api.assets.get("bin");
  assert.deepEqual(Buffer.from(bin.bytes), payload);
  const zipped = await api.assets.get("zipped");
  assert.equal(zipped.bytes.length, 4096);
  assert.equal(zipped.bytes[0], 0x42);
  await assert.rejects(() => api.assets.get("missing"), /not found/);
});

test("callback errors are captured, never crash the runtime", () => {
  const env = makeEnv({ manifest: { title: "E", duration: 1 }, renderMode: { fps: 60, duration: 1 } });
  const observed = [];
  env.api.onError((e) => observed.push(e));
  env.api.time.onFrame(() => {
    throw new Error("boom from frame");
  });
  env.api.__step(100);
  assert.ok(env.api.getErrors().some((e) => e.message.includes("boom from frame")));
  assert.ok(observed.length > 0, "onError listeners notified");
  env.api.time.onFrame(() => {}); // runtime still alive
  env.api.__step(200);
});

test("deterministic utilities are stable across calls", () => {
  const { api } = makeEnv({ manifest: {} });
  const a = api.util.seededRandom("particle-42");
  const b = api.util.seededRandom("particle-42");
  const seq1 = [a(), a(), a()];
  const seq2 = [b(), b(), b()];
  assert.deepEqual(seq1, seq2, "same seed → same sequence");
  assert.ok(seq1.every((v) => v >= 0 && v < 1));
  const clamped = api.util.clamp(5, 0, 1);
  assert.equal(clamped, 1);
  assert.ok(typeof api.util.ease.outCubic(0.5) === "number");
});

test("frame counter respects frameRate", () => {
  const env = makeEnv({ manifest: { title: "F", frameRate: 30, duration: 2 }, renderMode: { fps: 30, duration: 2 } });
  env.api.__step(1000);
  assert.equal(env.api.time.frame, 30);
  env.api.__step(1033);
  assert.equal(env.api.time.frame, 30); // 1.033s * 30 = 30.99 → floor 30
});
