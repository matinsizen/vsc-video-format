/**
 * @vsc/core — document scaffolding.
 *
 * createDocument() produces a complete, readable, self-contained .vsc source
 * string. Documents it produces can be opened directly in a browser, executed
 * by VSC Player, rendered to video, and edited by agents.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { buildManifest } from "./manifest.js";
import { newRegistry, addToRegistry, serializeRegistry } from "./assets.js";
import { MANIFEST_SCRIPT_TYPE, ASSETS_SCRIPT_TYPE, RUNTIME_SCRIPT_ID, MAIN_SCRIPT_ID, STYLE_ID } from "./constants.js";

const RUNTIME_SOURCE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "runtime", "runtime-shim.js"), "utf8");

/** The embedded runtime shim source text (for injection tooling). */
export function runtimeSource() {
  return RUNTIME_SOURCE;
}

/**
 * Create a complete VSC document.
 *
 * @param {object} options
 *   title, author, description, language
 *   width, height, responsive, frameRate, duration (seconds | null), audio, loop
 *   capabilities: string[]
 *   css: string           — main stylesheet body
 *   html: string          — body markup
 *   js: string            — main script body
 *   assets: [{ id, mime, data, encoding? }]
 *   includeRuntime: bool  — embed the runtime shim (default true)
 *   generator: string
 */
export function createDocument(options = {}) {
  const o = options;
  const includeRuntime = o.includeRuntime !== false;

  const registry = newRegistry();
  const manifestAssets = [];
  for (const a of o.assets ?? []) {
    const entry = addToRegistry(registry, a);
    manifestAssets.push({ id: a.id, mime: entry.mime, encoding: entry.encoding, size: entry.size });
  }
  const summary = { count: manifestAssets.length };
  for (const a of manifestAssets) summary.bytes = (summary.bytes ?? 0) + a.size;

  const manifest = buildManifest({
    ...o,
    assets: manifestAssets.length ? manifestAssets : undefined,
    assetsSummary: summary,
    generator: o.generator ?? "@vsc/core 1.0.0 (scaffold)"
  });

  const css = o.css ?? DEFAULT_CSS(o);
  const html = o.html ?? DEFAULT_HTML(o);
  const js = o.js ?? DEFAULT_JS(o);

  const head = [
    "<!DOCTYPE html>",
    "<!--",
    `  ${manifest.title}${o.author ? ` — ${o.author}` : ""}`,
    "  VSC document (Visual Self-Contained Computing) — format 1",
    "  One file. All assets embedded. Open with VSC Player or any modern browser.",
    "  Spec: https://github.com/matinsizen/vsc-video-format/docs/spec/VSC-FORMAT-SPEC.md",
    "-->",
    "<html" + (o.language ? ` lang="${o.language}"` : "") + ">",
    "<head>",
    '<meta charset="utf-8">',
    `<title>${escapeHtml(manifest.title)}</title>`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    "",
    `<!-- VSC manifest: machine-readable metadata -->`,
    `<script type="${MANIFEST_SCRIPT_TYPE}">`,
    JSON.stringify(manifest, null, 2),
    "</script>"
  ];

  if (manifestAssets.length > 0) {
    head.push(
      "",
      "<!-- Embedded assets: fully self-contained. Binary payloads may be gzip+base64. -->",
      `<script type="${ASSETS_SCRIPT_TYPE}">`,
      serializeRegistry(registry),
      "</script>"
    );
  }

  if (includeRuntime) {
    head.push(
      "",
      "<!-- VSC runtime: deterministic time, asset decoding, audio helpers (embedded) -->",
      `<script id="${RUNTIME_SCRIPT_ID}">`,
      RUNTIME_SOURCE,
      "</script>"
    );
  }

  head.push(
    "",
    "<!-- Document styles -->",
    `<style id="${STYLE_ID}">`,
    css,
    "</style>",
    "</head>",
    "<body>",
    html,
    "",
    "<!-- Document script -->",
    `<script id="${MAIN_SCRIPT_ID}">`,
    js,
    "</script>",
    "</body>",
    "</html>"
  );

  return head.join("\n");
}

function escapeHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function DEFAULT_CSS() {
  return `/* Stage is sized by the manifest; the Player scales it responsively. */
* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #0b1020;
  color: #eef2ff;
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
}
#stage {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
}`;
}

function DEFAULT_HTML() {
  return `<!-- Your markup here -->`;
}

function DEFAULT_JS() {
  return `"use strict";

// Deterministic animation: vsc.time drives every frame.
// In render mode the Player controls the clock, so output is frame-exact.
const { onFrame, time } = window.vsc.time;

onFrame((t, dt) => {
  // t  = seconds since start (virtual clock in render mode)
  // dt = seconds since previous frame
  // example: document.getElementById('demo').textContent = t.toFixed(2) + 's';
});`;
}
