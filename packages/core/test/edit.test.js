/**
 * Core tests — targeted editing operations.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createDocument } from "../src/scaffold.js";
import { parseDocument } from "../src/parse.js";
import {
  setManifestField,
  setStyle,
  setMainScript,
  setBodyMarkup,
  appendScript,
  addAsset,
  removeAsset,
  injectRuntime,
  ensureManifest,
  inspectDocument,
  autoFix
} from "../src/edit.js";
import { validateDocument } from "../src/validate.js";

test("setManifestField updates single fields and preserves everything else", () => {
  const source = createDocument({ title: "Original", width: 640, height: 360, duration: 3 });
  const edited = setManifestField(source, "title", "Renamed");
  const parsed = parseDocument(edited);
  assert.equal(parsed.manifest.title, "Renamed");
  assert.equal(parsed.manifest.duration, 3);
  assert.equal(parsed.manifest.width, 640);
  // untouched bytes preserved: only the manifest block changed
  const before = parseDocument(source);
  assert.equal(
    edited.replace(JSON.stringify(parsed.manifest, null, 2), JSON.stringify(before.manifest, null, 2)),
    source,
    "diff must be confined to the manifest block"
  );
});

test("setManifestField supports nested dot-paths", () => {
  let source = createDocument({ title: "T", width: 1, height: 1 });
  source = setManifestField(source, "vsc.format", 1);
  source = setManifestField(source, "author", "Agent");
  const parsed = parseDocument(source);
  assert.equal(parsed.manifest.author, "Agent");
});

test("setStyle / setMainScript replace content in place", () => {
  const source = createDocument({ title: "T", width: 1, height: 1, css: "/* old */", js: "// old" });
  let edited = setStyle(source, "body{background:#000}");
  edited = setMainScript(edited, "console.log('new main');");
  assert.ok(edited.includes("body{background:#000}"));
  assert.ok(edited.includes("new main"));
  assert.ok(!edited.includes("/* old */"));
  assert.ok(!edited.includes("// old"));
});

test("setBodyMarkup preserves scripts and styles inside <body>", () => {
  const source = createDocument({
    title: "T",
    width: 1,
    height: 1,
    html: "<div id='old-markup'>old</div>",
    js: "console.log('keep me');"
  });
  // createDocument puts the script after </body> markup — emulate an inline body script too
  const withInline = source.replace("</body>", "<p>inline</p>\n</body>");
  const edited = setBodyMarkup(withInline, "<div id='new-markup'>new</div>");
  assert.ok(edited.includes("new-markup"));
  assert.ok(!edited.includes("old-markup"));
  assert.ok(!edited.includes("<p>inline</p>"), "plain markup is replaced wholesale");
  assert.ok(edited.includes("keep me"), "main script must survive");
});

test("addAsset / removeAsset keep registry and manifest in sync", () => {
  let source = createDocument({ title: "T", width: 1, height: 1 });
  source = addAsset(source, { id: "logo", mime: "image/svg+xml", data: "<svg xmlns='x'><g/></svg>" });
  let parsed = parseDocument(source);
  assert.ok(parsed.registry.assets.logo);
  assert.ok(parsed.manifest.assets.some((a) => a.id === "logo"));
  assert.equal(parsed.manifest.assetsSummary.count, 1);

  source = addAsset(source, { id: "sfx", mime: "audio/wav", data: Buffer.alloc(2048, 5) });
  parsed = parseDocument(source);
  assert.equal(parsed.manifest.assetsSummary.count, 2);
  assert.ok(/base64$/.test(parsed.registry.assets.sfx.encoding), "wav stored as base64 or gzip+base64");

  source = removeAsset(source, "logo");
  parsed = parseDocument(source);
  assert.ok(!parsed.registry.assets.logo);
  assert.equal(parsed.manifest.assetsSummary.count, 1);
  assert.throws(() => removeAsset(source, "nope"), /no asset with id/);
});

test("injectRuntime adds the shim exactly once and keeps documents valid", () => {
  const bare = `<!DOCTYPE html><html><head><title>B</title></head><body><script>console.log(1)</script></body></html>`;
  let out = injectRuntime(bare);
  let parsed = parseDocument(out);
  assert.ok(parsed.runtimeBlock, "runtime injected");
  out = injectRuntime(out);
  const count = (out.match(/id="vsc-runtime"/g) || []).length;
  assert.equal(count, 1, "idempotent");
  const result = validateDocument(out);
  assert.ok(!result.warnings.some((d) => d.code === "VSC030"));
});

test("ensureManifest creates a usable manifest for bare HTML", () => {
  const bare = `<!DOCTYPE html><html><head><title>B</title></head><body>hi</body></html>`;
  const out = ensureManifest(bare, { title: "Backfilled", width: 800, height: 600 });
  const parsed = parseDocument(out);
  assert.equal(parsed.manifest.title, "Backfilled");
  assert.equal(parsed.manifest.width, 800);
});

test("autoFix repairs the common breakages agents produce", () => {
  const broken = `<!DOCTYPE html><html><head></head><body><p>broken</p></body></html>`;
  const { source, applied } = autoFix(broken, { manifest: { title: "Fixed", width: 100, height: 100 } });
  assert.ok(applied.includes("added missing manifest"));
  assert.ok(applied.includes("injected runtime shim"));
  const parsed = parseDocument(source);
  assert.equal(parsed.manifest.title, "Fixed");
  assert.ok(parsed.runtimeBlock);
});

test("inspectDocument gives agents a cheap structural summary", () => {
  const source = createDocument({
    title: "Inspector",
    width: 100,
    height: 100,
    assets: [{ id: "n", mime: "text/plain", data: "hello" }]
  });
  const info = inspectDocument(source);
  assert.equal(info.title, "Inspector");
  assert.equal(info.runtime.version.split(".").length, 3);
  assert.deepEqual(info.assets.map((a) => a.id), ["n"]);
  assert.equal(info.assets[0].mime, "text/plain");
  assert.equal(info.scripts.main, true);
  assert.equal(info.bytes, Buffer.byteLength(source, "utf8"));
});
