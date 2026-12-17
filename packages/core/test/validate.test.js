/**
 * Core tests — validation diagnostics.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createDocument } from "../src/scaffold.js";
import { validateDocument } from "../src/validate.js";
import { setManifestField } from "../src/edit.js";

function codeOf(result, code) {
  return result.all.filter((d) => d.code === code);
}

test("a freshly scaffolded document validates cleanly (strict mode)", () => {
  const source = createDocument({
    title: "Clean",
    width: 1920,
    height: 1080,
    duration: 8,
    assets: [{ id: "n", mime: "text/plain", data: "x" }]
  });
  const result = validateDocument(source);
  assert.equal(result.valid, true, "errors: " + JSON.stringify(result.errors, null, 2));
  assert.equal(result.errors.length, 0);
  assert.equal(result.stats.assets, 1);
  assert.equal(result.stats.hasRuntime, true);
});

test("external references are errors in strict mode, warnings in extended mode", () => {
  const cases = [
    `<!DOCTYPE html><html><head><title>X</title><script type="application/vnd.vsc.manifest+json">{"vsc":{"format":1},"title":"X","width":10,"height":10}</script></head><body><img src="https://cdn.example.com/a.png"></body></html>`,
    `<!DOCTYPE html><html><head><title>X</title><script type="application/vnd.vsc.manifest+json">{"vsc":{"format":1},"title":"X","width":10,"height":10}<\/script><style>body{background:url(http://evil.example/bg.jpg)}</style></head><body></body></html>`,
    `<!DOCTYPE html><html><head><title>X</title><script type="application/vnd.vsc.manifest+json">{"vsc":{"format":1},"title":"X","width":10,"height":10}</script></head><body><script>fetch("https://api.example.com/data").then(r=>r.json())</script></body></html>`,
    `<!DOCTYPE html><html><head><title>X</title><script type="application/vnd.vsc.manifest+json">{"vsc":{"format":1},"title":"X","width":10,"height":10}</script><link rel="stylesheet" href="//fonts.example.com/x.css"></head><body></body></html>`,
    `<!DOCTYPE html><html><head><title>X</title><script type="application/vnd.vsc.manifest+json">{"vsc":{"format":1},"title":"X","width":10,"height":10}</script><style>@import url("https://cdn.example.com/lib.css");</style></head><body></body></html>`
  ];
  for (const source of cases) {
    const strict = validateDocument(source, { mode: "strict" });
    assert.equal(strict.valid, false, "strict should fail for: " + source.slice(0, 80));
    assert.ok(strict.errors.some((d) => d.code === "VSC020"), "expected VSC020 in: " + source.slice(0, 120));
    const extended = validateDocument(source, { mode: "extended" });
    assert.equal(extended.valid, true, "extended should pass");
    assert.ok(extended.warnings.some((d) => d.code === "VSC020"));
  }
});

test("data: URLs and anchors never count as external references", () => {
  const source = createDocument({
    title: "Data refs",
    width: 640,
    height: 360,
    html: '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt=""><a href="#intro">go</a>',
    css: "body { background-image: url(data:image/png;base64,iVBORw0K); }"
  });
  const result = validateDocument(source);
  assert.equal(result.errors.filter((d) => d.code === "VSC020").length, 0);
});

test("manifest shape problems are reported with codes", () => {
  let source = createDocument({ title: "T", width: 100, height: 100 });
  source = setManifestField(source, "width", 0);
  let result = validateDocument(source);
  assert.ok(result.errors.some((d) => d.code === "VSC003" && d.message.includes("width")));

  source = setManifestField(source, "frameRate", 500);
  result = validateDocument(source);
  assert.ok(result.errors.some((d) => d.code === "VSC033"));

  source = setManifestField(source, "duration", -5);
  result = validateDocument(source);
  assert.ok(result.errors.some((d) => d.code === "VSC033"));
});

test("registry ↔ manifest asset sync problems are detected", () => {
  // Manifest lists an asset that is not in the registry
  const source = `<!DOCTYPE html><html><head><title>X</title>
  <script type="application/vnd.vsc.manifest+json">{"vsc":{"format":1},"title":"X","width":10,"height":10,"assets":[{"id":"ghost","mime":"text/plain","encoding":"utf8","size":1}]}</script>
  </head><body></body></html>`;
  const result = validateDocument(source);
  assert.ok(result.errors.some((d) => d.code === "VSC014" && d.message.includes("ghost")));
});

test("missing runtime shim yields a warning, not an error", () => {
  const source = `<!DOCTYPE html><html><head><title>NoShim</title>
  <script type="application/vnd.vsc.manifest+json">{"vsc":{"format":1},"title":"NoShim","width":10,"height":10}</script>
  </head><body></body></html>`;
  const result = validateDocument(source);
  assert.equal(result.valid, true);
  assert.ok(result.warnings.some((d) => d.code === "VSC030"));
});

test("stats summarize self-containment", () => {
  const source = createDocument({ title: "S", width: 640, height: 480 });
  const result = validateDocument(source);
  assert.equal(result.stats.externalRefs, 0);
  assert.equal(result.stats.registrySummary.count, 0);
  assert.equal(result.stats.bytes, Buffer.byteLength(source, "utf8"));
});
