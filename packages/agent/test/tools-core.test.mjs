/**
 * Agent Plugin tests — core tools (no browser required).
 */
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { callTool } from "../src/tools.mjs";

let work = null;
beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), "vsc-agent-test-"));
});

function fixtureDoc() {
  return `<html><head><title>F</title></head><body><p>plain html</p></body></html>`;
}

test("vsc_create writes a valid document and reports diagnostics", async () => {
  const p = join(work, "out", "demo.vsc");
  const r = await callTool("vsc_create", {
    path: p,
    title: "Demo",
    width: 800,
    height: 600,
    duration: 4,
    js: "window.vsc.time.onFrame((t) => { document.body.style.opacity = t; });",
    assets: [{ id: "badge", mime: "text/plain", data: "made with vsc" }]
  });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.valid, true, JSON.stringify(r.errors));
  assert.ok(existsSync(p));
  assert.ok(r.bytes > 1000, "document includes runtime shim");
  const r2 = await callTool("vsc_validate", { path: p });
  assert.equal(r2.valid, true);
  assert.equal(r2.stats.assets, 1);
});

test("vsc_create rejects missing required arguments", async () => {
  const r = await callTool("vsc_create", { title: "no path" });
  assert.equal(r.ok, false);
  assert.equal(r.errorCode, "invalid_arguments");
  assert.match(r.error, /'path'/);
});

test("vsc_read returns structure and requested sections", async () => {
  const p = join(work, "doc.vsc");
  await callTool("vsc_create", { path: p, title: "Read me", css: "body{color:red}", js: "// main", duration: 2 });
  const r = await callTool("vsc_read", { path: p, section: "css" });
  assert.equal(r.ok, true);
  assert.equal(r.sectionSource.includes("color:red"), true);
  const rjs = await callTool("vsc_read", { path: p, section: "js" });
  assert.ok(rjs.sectionSource.includes("// main"));
  const rm = await callTool("vsc_read", { path: p, section: "manifest" });
  assert.ok(rm.sectionSource.includes('"duration": 2'));
});

test("vsc_edit applies multiple ops in order and revalidates", async () => {
  const p = join(work, "doc.vsc");
  await callTool("vsc_create", { path: p, title: "Edit target", duration: 3 });
  const r = await callTool("vsc_edit", {
    path: p,
    ops: [
      { type: "setManifestField", path: "title", value: "Edited!" },
      { type: "setManifestField", path: "duration", value: 12 },
      { type: "setStyle", css: "body{background:#0af}" },
      { type: "setMainScript", js: "console.log('new logic');" }
    ]
  });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.valid, true, JSON.stringify(r.errors));
  const read = await callTool("vsc_read", { path: p, section: "manifest" });
  assert.ok(read.sectionSource.includes("Edited!"));
  const js = await callTool("vsc_read", { path: p, section: "js" });
  assert.ok(js.sectionSource.includes("new logic"));
});

test("vsc_edit rejects unknown op types", async () => {
  const p = join(work, "doc.vsc");
  await callTool("vsc_create", { path: p, title: "X" });
  const r = await callTool("vsc_edit", { path: p, ops: [{ type: "nukeEverything" }] });
  assert.equal(r.ok, false);
  assert.match(r.error, /Unknown edit op/);
});

test("vsc_asset_add embeds base64 binaries; vsc_asset_extract round-trips them", async () => {
  const p = join(work, "doc.vsc");
  await callTool("vsc_create", { path: p, title: "Assets" });
  const payload = Buffer.from([137, 80, 78, 71, 1, 2, 3, 250, 251]).toString("base64");
  const add = await callTool("vsc_asset_add", { path: p, id: "blob", mime: "image/png", data: payload, dataEncoding: "base64" });
  assert.equal(add.ok, true, JSON.stringify(add));
  assert.equal(add.valid, true);
  assert.equal(add.assets.find((a) => a.id === "blob").mime, "image/png");

  const outP = join(work, "restored.bin");
  const ex = await callTool("vsc_asset_extract", { path: p, id: "blob", outPath: outP });
  assert.equal(ex.ok, true);
  const restored = readFileSync(outP);
  assert.deepEqual([...restored], [137, 80, 78, 71, 1, 2, 3, 250, 251]);

  const inline = await callTool("vsc_asset_extract", { path: p, id: "blob" });
  assert.equal(inline.base64, payload);
});

test("vsc_asset_add rejects corrupt base64", async () => {
  const p = join(work, "doc.vsc");
  await callTool("vsc_create", { path: p, title: "Assets" });
  const r = await callTool("vsc_asset_add", { path: p, id: "bad", mime: "image/png", data: "@@@@@", dataEncoding: "base64" });
  assert.equal(r.ok, false, "invalid base64 input must be rejected upfront");
  assert.equal(r.errorCode, "invalid_arguments");
});

test("vsc_fix repairs broken documents", async () => {
  const p = join(work, "broken.vsc");
  writeFileSync(p, fixtureDoc());
  const before = await callTool("vsc_validate", { path: p });
  assert.equal(before.valid, false, "bare html must fail strict validation (no manifest)");
  const r = await callTool("vsc_fix", { path: p });
  assert.equal(r.ok, true);
  assert.ok(r.applied.length >= 2);
  assert.equal(r.valid, true, JSON.stringify(r.errors));
});

test("vsc_validate reports external references with codes", async () => {
  const p = join(work, "ext.vsc");
  await callTool("vsc_create", { path: p, title: "Ext", html: '<img src="https://example.com/x.png" alt="">' });
  const strict = await callTool("vsc_validate", { path: p });
  assert.equal(strict.valid, false);
  const extended = await callTool("vsc_validate", { path: p, mode: "extended" });
  assert.equal(extended.valid, true);
  assert.ok(extended.warnings.some((w) => w.code === "VSC020"));
});

test("tools return structured errors for missing files", async () => {
  const r = await callTool("vsc_validate", { path: join(work, "nope.vsc") });
  assert.equal(r.ok, false);
  assert.match(r.error, /File not found/);
});
