/**
 * Agent Plugin tests — vsc_preview (no browser required).
 */
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { callTool } from "../src/tools.mjs";

let work = null;
beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), "vsc-preview-test-"));
});

test("vsc_preview writes a self-contained preview next to the document", async () => {
  const doc = join(work, "pulse.vsc");
  const created = await callTool("vsc_create", {
    path: doc,
    title: "Pulse",
    width: 640,
    height: 360,
    duration: 2,
    js: "window.vsc.time.onFrame((t) => { document.title = t.toFixed(2); });"
  });
  assert.equal(created.ok, true, created.error ?? "create failed");

  const prev = await callTool("vsc_preview", { path: doc });
  assert.equal(prev.ok, true, prev.error ?? "preview failed");
  assert.match(prev.outPath, /pulse\.preview\.html$/);
  assert.ok(existsSync(prev.outPath), "preview file exists");
  assert.ok(prev.bytes > 0);
  assert.equal(typeof prev.manifest?.title, "string");
  assert.equal(prev.manifest.title, "Pulse");
  assert.equal(typeof prev.hint, "string");
});

test("vsc_preview output embeds the document and sandboxes it", async () => {
  const doc = join(work, "doc.vsc");
  await callTool("vsc_create", { path: doc, title: "Sandboxed", width: 320, height: 180, duration: 1, js: "" });
  const prev = await callTool("vsc_preview", { path: doc });
  assert.equal(prev.ok, true);

  const html = readFileSync(prev.outPath, "utf8");
  assert.ok(html.includes("<iframe"), "has an iframe");
  assert.ok(/sandbox="allow-scripts/.test(html), "iframe is sandboxed");
  assert.ok(!/allow-same-origin/.test(html), "iframe has no same-origin");
  assert.ok(html.includes('id="vsc-preview-data"'), "embeds the document payload");
  assert.ok(html.includes("TextDecoder"), "decodes the payload at runtime");
  // the raw document source must NOT appear unencoded anywhere in the wrapper
  assert.ok(!html.includes("window.vsc.time.onFrame"), "source stays base64-encoded");
  // base64 alphabet cannot contain "<" so the wrapper script can never be broken by it
  const payload = html.match(/id="vsc-preview-data">([A-Za-z0-9+/=]+)</);
  assert.ok(payload, "payload is pure base64");
});

test("vsc_preview surfaces validation problems without failing", async () => {
  const doc = join(work, "plain.vsc");
  writeFileSync(doc, "<html><head><title>P</title></head><body><p>plain html</p></body></html>", "utf8");
  const prev = await callTool("vsc_preview", { path: doc });
  assert.equal(prev.ok, true, "preview still succeeds for imperfect documents");
  assert.equal(prev.valid, false, "but reports the document as invalid");
  assert.ok(Array.isArray(prev.errors) && prev.errors.length > 0, "with coded errors (VSC001)");
  const html = readFileSync(prev.outPath, "utf8");
  assert.ok(html.includes("VSC001"), "diagnostics are rendered on the preview page");
});

test("vsc_preview honors outPath", async () => {
  const doc = join(work, "a.vsc");
  await callTool("vsc_create", { path: doc, title: "A", width: 320, height: 180, duration: 1, js: "" });
  const out = join(work, "nested", "watch-me.html");
  const prev = await callTool("vsc_preview", { path: doc, outPath: out });
  assert.equal(prev.ok, true);
  assert.equal(prev.outPath, out);
  assert.ok(existsSync(out));
});

test("vsc_environment always reports canPreview", async () => {
  const env = await callTool("vsc_environment", {});
  assert.equal(env.ok, true);
  assert.equal(env.canPreview, true);
});
