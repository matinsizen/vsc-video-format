/**
 * Core tests — parse / scaffold round-trips and damaged-document handling.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createDocument } from "../src/scaffold.js";
import { parseDocument, findScriptBlock, findStyleBlock, findMainScript, replaceBlockContent } from "../src/parse.js";
import { validateDocument } from "../src/validate.js";
import { MANIFEST_SCRIPT_TYPE, ASSETS_SCRIPT_TYPE, RUNTIME_SCRIPT_ID } from "../src/constants.js";

const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

function sampleDoc() {
  return createDocument({
    title: "Parse Test",
    author: "VSC Test Suite",
    width: 1280,
    height: 720,
    duration: 5,
    frameRate: 30,
    css: "body { background: #123; }",
    html: "<div id=\"stage\"><h1>Hello VSC</h1></div>",
    js: "const el = document.getElementById('stage');\nwindow.vsc.time.onFrame((t) => { el.style.opacity = String(Math.min(1, t)); });",
    assets: [
      { id: "dot", mime: "image/png", data: PNG_1PX },
      { id: "note", mime: "text/plain", data: "hello world" }
    ]
  });
}

test("scaffold → parse round-trip recovers manifest, registry, runtime and spans", () => {
  const source = sampleDoc();
  const parsed = parseDocument(source);

  assert.ok(parsed.manifestBlock, "manifest block found");
  assert.equal(parsed.manifest.title, "Parse Test");
  assert.equal(parsed.manifest.width, 1280);
  assert.equal(parsed.manifest.duration, 5);
  assert.equal(parsed.manifest.vsc.format, 1);

  assert.ok(parsed.registryBlock, "registry block found");
  assert.ok(parsed.registry.assets.dot, "asset 'dot' in registry");
  assert.equal(parsed.registry.assets.dot.encoding, "base64");
  assert.equal(parsed.registry.assets.note.encoding, "utf8");

  assert.ok(parsed.runtimeBlock, "runtime shim found");
  assert.match(parsed.runtimeVersion, /^\d+\.\d+\.\d+$/);
  assert.ok(parsed.mainScript, "main script found");
  assert.ok(parsed.style, "style block found");
  assert.equal(parsed.title, "Parse Test");

  // spans: replacing content keeps surrounding bytes identical
  const replaced = replaceBlockContent(source, parsed.style, "/* replaced */");
  assert.ok(replaced.includes("/* replaced */"));
  assert.ok(replaced.includes("Hello VSC"));
  assert.equal(parsed.sizes.totalBytes, Buffer.byteLength(source, "utf8"));
});

test("documents without optional blocks parse cleanly with diagnostics", () => {
  const bare = "<!DOCTYPE html><html><head><title>Bare</title></head><body><p>hi</p></body></html>";
  const parsed = parseDocument(bare);
  assert.equal(parsed.manifest, null);
  assert.ok(parsed.problems.some((p) => p.code === "VSC001"), "missing manifest reported as VSC001");
  assert.equal(parsed.registryBlock, null);
  assert.equal(parsed.runtimeBlock, null);
});

test("malformed documents never throw — problems carry codes instead", () => {
  const broken = `<!DOCTYPE html><html><head>
  <script type="${MANIFEST_SCRIPT_TYPE}">{ this is not json </script>
  <script type="${ASSETS_SCRIPT_TYPE}">{"assets": {"x": {"mime":"image/png","encoding":"base64","data":"@@@not-base64@@@"}}}</script>
  </head><body></body></html>`;
  const parsed = parseDocument(broken);
  assert.ok(parsed.problems.some((p) => p.code === "VSC002"), "invalid manifest JSON → VSC002");
  // the registry JSON itself is valid; the *payload* is corrupt base64 and is
  // flagged by validation, not by parsing
  assert.ok(parsed.registry && parsed.registry.assets.x, "valid registry JSON parses");
  const result = validateDocument(broken);
  assert.ok(result.errors.some((d) => d.code === "VSC012"), "corrupt base64 payload → VSC012");
});

test("duplicate manifest / registry blocks are flagged", () => {
  const dup = `<!DOCTYPE html><html><head>
  <script type="${MANIFEST_SCRIPT_TYPE}">{"vsc":{"format":1},"title":"A","width":10,"height":10}</script>
  <script type="${MANIFEST_SCRIPT_TYPE}">{"vsc":{"format":1},"title":"B","width":10,"height":10}</script>
  </head><body></body></html>`;
  const parsed = parseDocument(dup);
  assert.ok(parsed.problems.some((p) => p.code === "VSC040"));
});

test("findScriptBlock / findStyleBlock / findMainScript handle attribute variants", () => {
  const source = sampleDoc();
  const m = findScriptBlock(source, { type: MANIFEST_SCRIPT_TYPE });
  assert.equal(JSON.parse(m.content).title, "Parse Test");
  const r = findScriptBlock(source, { id: RUNTIME_SCRIPT_ID });
  assert.ok(r.content.includes("VSC Runtime"));
  const s = findStyleBlock(source, { id: "does-not-exist" }); // falls back to first
  assert.ok(s.content.includes("background"));
  const main = findMainScript(source);
  assert.ok(main.content.includes("onFrame"));
});

test("asset registry data never contains </script and stays valid HTML", () => {
  const source = sampleDoc();
  const reg = findScriptBlock(source, { type: ASSETS_SCRIPT_TYPE });
  assert.ok(!reg.content.includes("</script"), "registry payload must not contain closing script tag");
});

test("large embedded assets keep the document parseable", () => {
  // incompressible data → the document really is megabyte-scale
  const big = randomBytes(1024 * 1024);
  const source = createDocument({
    title: "Big Doc",
    width: 640,
    height: 360,
    assets: [{ id: "big", mime: "application/octet-stream", data: big }]
  });
  const parsed = parseDocument(source);
  assert.ok(parsed.registry.assets.big);
  assert.ok(parsed.sizes.totalBytes > 1024 * 1024);
  assert.equal(parsed.manifest.assetsSummary.count, 1);
});

test("runtime shim source is readable and self-describing", () => {
  const shim = readFileSync(new URL("../src/runtime/runtime-shim.js", import.meta.url), "utf8");
  assert.ok(shim.includes("VSC Runtime v"));
  assert.ok(!shim.includes("</script"), "shim must never contain a closing script tag");
});
