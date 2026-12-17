/*!
 * VSC Runtime v1.0.0 — part of the VSC ecosystem (Visual Self-Contained Computing)
 * https://github.com/matinsizen/vsc-video-format
 *
 * This shim is embedded inside VSC documents so that each document stays fully
 * self-contained. It provides:
 *   - window.vsc.time    — deterministic clock (play / pause / seek / onFrame)
 *   - window.vsc.assets  — lazy decoding of the embedded asset registry
 *   - window.vsc.audio   — shared AudioContext + offline rendering hook
 *   - window.vsc.render  — render-mode activation for deterministic export
 *   - window.vsc.util    — small deterministic math helpers
 *
 * The runtime is optional: a VSC document without this shim is still a valid
 * self-contained HTML document and the Player will execute it, but timed
 * deterministic export falls back to approximate real-time capture.
 *
 * Render-mode contract: the host (VSC Player / headless renderer) sets
 * window.__VSC_RENDER_MODE__ = { fps, duration, width, height } before the
 * document scripts run (or calls vsc.render.begin(opts) later). In render mode
 * window.requestAnimationFrame is re-driven by the host through vsc.__step(tMs)
 * so that every frame is deterministic and independent of wall-clock speed.
 */
(function () {
  "use strict";

  var VERSION = "1.0.0";
  var MANIFEST_TYPE = "application/vnd.vsc.manifest+json";
  var ASSETS_TYPE = "application/vnd.vsc.assets+json";

  /* ------------------------------------------------------------------ */
  /* Helpers                                                             */
  /* ------------------------------------------------------------------ */

  function readJsonScript(type) {
    try {
      var el = document.querySelector('script[type="' + type + '"]');
      if (!el) return null;
      return JSON.parse(el.textContent);
    } catch (err) {
      return { __parseError: err && err.message ? err.message : String(err) };
    }
  }

  function base64ToUint8(b64) {
    var bin = atob(b64);
    var len = bin.length;
    var bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function gunzip(bytes) {
    if (typeof DecompressionStream === "undefined") {
      return Promise.reject(
        new Error("DecompressionStream unavailable: cannot decode gzip asset in this browser")
      );
    }
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Response(stream).arrayBuffer().then(function (buf) {
      return new Uint8Array(buf);
    });
  }

  function encodeWav(samples, sampleRate) {
    // samples: Float32Array mono; returns ArrayBuffer of a 16-bit PCM WAV file
    var n = samples.length;
    var buffer = new ArrayBuffer(44 + n * 2);
    var view = new DataView(buffer);
    function wstr(off, s) {
      for (var i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
    }
    wstr(0, "RIFF");
    view.setUint32(4, 36 + n * 2, true);
    wstr(8, "WAVE");
    wstr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);        // PCM
    view.setUint16(22, 1, true);        // mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    wstr(36, "data");
    view.setUint32(40, n * 2, true);
    var off = 44;
    for (var i = 0; i < n; i++) {
      var s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      off += 2;
    }
    return buffer;
  }

  function mergeInto(base, extra) {
    if (!extra) return base;
    var out = {};
    var k;
    for (k in base) out[k] = base[k];
    for (k in extra) out[k] = extra[k];
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* State                                                               */
  /* ------------------------------------------------------------------ */

  var manifest = readJsonScript(MANIFEST_TYPE) || {};
  var registry = readJsonScript(ASSETS_TYPE) || { assets: {} };
  var assetsIndex = (registry && registry.assets) || {};

  var errors = [];
  var errorListeners = [];

  function emitError(err, context) {
    var entry = {
      message: err && err.message ? err.message : String(err),
      stack: err && err.stack ? String(err.stack) : null,
      context: context || null,
      time: (typeof performance !== "undefined" ? performance.now() : 0) / 1000
    };
    errors.push(entry);
    if (errors.length > 200) errors.shift();
    for (var i = 0; i < errorListeners.length; i++) {
      try { errorListeners[i](entry); } catch (_) { /* never throw from listeners */ }
    }
  }
  window.addEventListener("error", function (ev) {
    emitError(ev.error || new Error(ev.message || "unknown script error"), "window.onerror");
  });
  window.addEventListener("unhandledrejection", function (ev) {
    emitError(ev.reason instanceof Error ? ev.reason : new Error(String(ev.reason)), "unhandledrejection");
  });

  /* ------------------------------------------------------------------ */
  /* Render mode + deterministic clock                                   */
  /* ------------------------------------------------------------------ */

  var renderMode = (window.__VSC_RENDER_MODE__ && typeof window.__VSC_RENDER_MODE__ === "object")
    ? mergeInto({ fps: 60, duration: null }, window.__VSC_RENDER_MODE__)
    : null;

  var nativeRAF = window.requestAnimationFrame
    ? window.requestAnimationFrame.bind(window)
    : function (cb) { return setTimeout(function () { cb(performance.now()); }, 16); };

  var vtMs = 0;              // virtual clock in milliseconds
  var playing = !renderMode; // live documents autoplay; render docs are host-driven
  var lastRealMs = performance.now();
  var rafStarted = false;
  var frameCbs = [];
  var pendingRAF = [];

  if (renderMode) {
    // Host-driven rAF: callbacks collected and flushed by __step().
    window.requestAnimationFrame = function (cb) {
      pendingRAF.push(cb);
      return pendingRAF.length;
    };
  }

  function flushPendingRAF(tMs) {
    var q = pendingRAF;
    pendingRAF = [];
    for (var i = 0; i < q.length; i++) {
      try { q[i](tMs); } catch (err) { emitError(err, "rAF callback"); }
    }
  }

  function fireFrame(tSec, dtSec) {
    for (var i = 0; i < frameCbs.length; i++) {
      try { frameCbs[i](tSec, dtSec); } catch (err) { emitError(err, "vsc.onFrame callback"); }
    }
  }

  function liveLoop(realNowMs) {
    if (!playing) { rafStarted = false; return; }
    var dt = Math.max(0, realNowMs - lastRealMs);
    lastRealMs = realNowMs;
    vtMs += dt;
    flushPendingRAF(vtMs);
    fireFrame(vtMs / 1000, dt / 1000);
    nativeRAF(liveLoop);
  }

  function ensureLiveLoop() {
    if (!playing || renderMode || rafStarted) return;
    rafStarted = true;
    lastRealMs = performance.now();
    nativeRAF(liveLoop);
  }

  // Host-driven frame step: advances the virtual clock and runs one frame.
  function step(tMs) {
    if (!renderMode) {
      renderMode = { fps: 60, duration: null };
      window.requestAnimationFrame = function (cb) { pendingRAF.push(cb); return pendingRAF.length; };
      playing = false;
    }
    var dt = Math.max(0, tMs - vtMs);
    vtMs = tMs;
    flushPendingRAF(tMs);
    fireFrame(tMs / 1000, dt / 1000);
  }

  /* ------------------------------------------------------------------ */
  /* Asset decoding (lazy, cached)                                       */
  /* ------------------------------------------------------------------ */

  var decodedCache = Object.create(null);

  function decodeAsset(id) {
    if (decodedCache[id]) return Promise.resolve(decodedCache[id]);
    var meta = assetsIndex[id];
    if (!meta) {
      return Promise.reject(new Error("VSC asset not found: " + id));
    }
    var bytesPromise;
    if (meta.encoding === "gzip+base64") {
      try {
        bytesPromise = gunzip(base64ToUint8(meta.data));
      } catch (err) {
        return Promise.reject(new Error("VSC asset '" + id + "' base64 decode failed: " + err.message));
      }
    } else if (meta.encoding === "base64") {
      try {
        bytesPromise = Promise.resolve(base64ToUint8(meta.data));
      } catch (err) {
        return Promise.reject(new Error("VSC asset '" + id + "' base64 decode failed: " + err.message));
      }
    } else { // "utf8" (plain text payload)
      bytesPromise = Promise.resolve(new TextEncoder().encode(meta.data));
    }
    return bytesPromise.then(function (bytes) {
      var mime = meta.mime || "application/octet-stream";
      var blob = new Blob([bytes], { type: mime });
      var entry = {
        id: id,
        mime: mime,
        bytes: bytes,
        blob: blob,
        url: URL.createObjectURL(blob),
        arrayBuffer: function () { return blob.arrayBuffer(); },
        text: function () { return blob.text(); },
        json: function () { return blob.text().then(function (t) { return JSON.parse(t); }); },
        image: function () {
          return new Promise(function (resolve, reject) {
            var img = new Image();
            img.onload = function () { resolve(img); };
            img.onerror = function () { reject(new Error("VSC asset '" + id + "' could not be decoded as an image")); };
            img.src = entry.url;
          });
        }
      };
      decodedCache[id] = entry;
      return entry;
    }, function (err) {
      emitError(err, "asset decode: " + id);
      throw err;
    });
  }

  var objectUrlCache = Object.create(null);

  /* ------------------------------------------------------------------ */
  /* Audio                                                               */
  /* ------------------------------------------------------------------ */

  var sharedCtx = null;
  var offlineHook = null;

  function ensureCtx() {
    if (!sharedCtx) {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      sharedCtx = new Ctx();
    }
    if (sharedCtx.state === "suspended" && sharedCtx.resume) {
      sharedCtx.resume().catch(function () { /* autoplay policy: resume later on gesture */ });
    }
    return sharedCtx;
  }

  function renderOffline(duration, sampleRate) {
    var sr = sampleRate || 44100;
    var Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Ctx) return Promise.reject(new Error("OfflineAudioContext unavailable in this browser"));
    if (!offlineHook) {
      return Promise.reject(new Error(
        "Document does not define an offline audio render. " +
        "It must call vsc.audio.defineOffline(function (ctx, duration) { ... }) to support audio export."
      ));
    }
    var frames = Math.max(1, Math.round(duration * sr));
    var octx = new Ctx(1, frames, sr); // mono; documents may use ChannelSplitter if stereo needed
    offlineHook(octx, duration);
    return octx.startRendering().then(function (buf) {
      var ch = buf.getChannelData(0);
      return {
        wav: encodeWav(ch, sr),
        sampleRate: sr,
        samples: ch
      };
    });
  }

  /* ------------------------------------------------------------------ */
  /* Deterministic utilities                                             */
  /* ------------------------------------------------------------------ */

  function hashSeed(str) {
    var h = 2166136261 >>> 0;
    var s = String(str);
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var EASE = {
    linear: function (t) { return t; },
    inQuad: function (t) { return t * t; },
    outQuad: function (t) { return 1 - (1 - t) * (1 - t); },
    inOutQuad: function (t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; },
    inCubic: function (t) { return t * t * t; },
    outCubic: function (t) { return 1 - Math.pow(1 - t, 3); },
    inOutCubic: function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
    outElastic: function (t) {
      var c4 = (2 * Math.PI) / 3;
      if (t === 0) return 0;
      if (t === 1) return 1;
      return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
    },
    outBounce: function (t) {
      var n1 = 7.5625, d1 = 2.75;
      if (t < 1 / d1) return n1 * t * t;
      if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
      if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
      return n1 * (t -= 2.625 / d1) * t + 0.984375;
    }
  };

  /* ------------------------------------------------------------------ */
  /* Public API                                                          */
  /* ------------------------------------------------------------------ */

  var api = {
    version: VERSION,
    manifest: manifest,
    isRenderMode: function () { return !!renderMode; },

    time: {
      get now() { return vtMs / 1000; },
      get duration() { return manifest && typeof manifest.duration === "number" ? manifest.duration : null; },
      get playing() { return playing; },
      get frame() { return Math.floor((vtMs / 1000) * ((manifest && manifest.frameRate) || 60)); },
      play: function () { playing = true; ensureLiveLoop(); },
      pause: function () { playing = false; },
      seek: function (seconds) {
        vtMs = Math.max(0, seconds * 1000);
        if (!playing && !renderMode) fireFrame(vtMs / 1000, 0);
      },
      onFrame: function (cb) {
        if (typeof cb !== "function") throw new TypeError("vsc.time.onFrame expects a function");
        frameCbs.push(cb);
        return function () {
          var i = frameCbs.indexOf(cb);
          if (i >= 0) frameCbs.splice(i, 1);
        };
      }
    },

    assets: {
      get: decodeAsset,
      objectUrl: function (id) {
        if (!objectUrlCache[id]) {
          var meta = assetsIndex[id];
          if (!meta) throw new Error("VSC asset not found: " + id);
          var bytes;
          if (meta.encoding === "utf8") {
            bytes = new TextEncoder().encode(meta.data);
          } else {
            bytes = base64ToUint8(meta.data); // gzip handled lazily by get(); sync url() for raw base64
          }
          objectUrlCache[id] = URL.createObjectURL(new Blob([bytes], { type: meta.mime || "application/octet-stream" }));
        }
        return objectUrlCache[id];
      },
      meta: function (id) { return assetsIndex[id] || null; },
      ids: function () { return Object.keys(assetsIndex); }
    },

    audio: {
      context: ensureCtx,
      defineOffline: function (fn) {
        if (typeof fn !== "function") throw new TypeError("vsc.audio.defineOffline expects a function(ctx, duration)");
        offlineHook = fn;
      },
      renderOffline: renderOffline
    },

    render: {
      get active() { return !!renderMode; },
      begin: function (opts) {
        renderMode = mergeInto({ fps: 60, duration: null }, opts);
        window.requestAnimationFrame = function (cb) { pendingRAF.push(cb); return pendingRAF.length; };
        playing = false;
        pendingRAF = [];
      }
    },

    util: {
      clamp: function (v, min, max) { return v < min ? min : v > max ? max : v; },
      lerp: function (a, b, t) { return a + (b - a) * t; },
      ease: EASE,
      seededRandom: function (seedStr) { return mulberry32(hashSeed(seedStr === undefined ? 0 : seedStr)); },
      seededRandomInt: function (seedStr, min, max) {
        var rnd = mulberry32(hashSeed(seedStr === undefined ? 0 : seedStr));
        return function () { return min + Math.floor(rnd() * (max - min + 1)); };
      }
    },

    /* Diagnostics */
    getErrors: function () { return errors.slice(); },
    onError: function (cb) { errorListeners.push(cb); },

    /* Host-only interfaces (used by VSC Player / headless renderers) */
    __step: step,
    __flush: flushPendingRAF,
    __fireFrame: function () { fireFrame(vtMs / 1000, 0); }
  };

  // Live documents start their clock as soon as the runtime loads.
  if (!renderMode) ensureLiveLoop();

  window.vsc = api;

  // Readiness signal: resolved once the DOM and the runtime are ready.
  var readyResolve = null;
  var readyPromise = new Promise(function (res) { readyResolve = res; });
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { readyResolve(api); });
  } else {
    readyResolve(api);
  }
  window.__vscReady = readyPromise;
})();
