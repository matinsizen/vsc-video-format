/**
 * Core tests — single-file integrity scanning.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createDocument } from "../src/scaffold.js";
import { findExternalReferences, isSelfContained } from "../src/integrity.js";
import { addAsset } from "../src/edit.js";

test("scaffolded documents are fully self-contained", () => {
  const source = createDocument({
    title: "Self",
    width: 100,
    height: 100,
    assets: [{ id: "i", mime: "image/png", data: Buffer.from([1, 2, 3]) }],
    html: '<img id="pic" alt="">',
    js: "const url = await window.vsc.assets.get('i');"
  });
  assert.equal(isSelfContained(source), true);
  assert.deepEqual(findExternalReferences(source), []);
});

test("detector finds every kind of external reach-out", () => {
  const html = `<!DOCTYPE html><html><head>
    <link rel="stylesheet" href="https://fonts.example.com/x.css">
    <script src="//cdn.example.com/lib.js" defer></script>
    <style>@import url('https://x.example.com/a.css'); .b { background: url(HTTPS://img.example.com/b.png); }</style>
    </head><body>
    <img srcset="https://img.example.com/a@2x.png 2x" poster="https://v.example.com/p.jpg">
    <video poster="https://v.example.com/poster.jpg"></video>
    <script>
      fetch("https://api.example.com/v1/data");
      import("https://cdn.example.com/mod.mjs");
      new WebSocket("wss://ws.example.com/live");
      new Worker("https://cdn.example.com/worker.js");
      const xhr = XMLHttpRequest; xhr.open("GET", "http://api.example.com/legacy");
    </script>
    </body></html>`;
  const refs = findExternalReferences(html);
  const kinds = new Set(refs.map((r) => r.kind));
  assert.ok(kinds.has("attribute"), "src/href attributes detected");
  assert.ok(kinds.has("css-url"), "css url() detected");
  assert.ok(kinds.has("css-import"), "@import detected");
  assert.ok(kinds.has("js-network"), "fetch/import/XHR/WS/Worker detected");
  assert.ok(refs.length >= 8, `expected >=8 hits, got ${refs.length}`);
  assert.ok(refs.every((r) => /^https?:|^\/\//i.test(r.ref) || r.ref.startsWith("wss")), "all hits are genuinely external");
});

test("local and embedded references are ignored", () => {
  const html = `<!DOCTYPE html><html><head>
    <style>.a { background: url(data:image/png;base64,iVBOR); } .b { background: url(#frag); }</style>
    </head><body>
    <img src="data:image/gif;base64,R0lGOD" alt="">
    <a href="#section">jump</a>
    <a href="/relative/page.html">internal</a>
    <script>const worker = new Worker(blob_url);</script>
    </body></html>`;
  assert.deepEqual(findExternalReferences(html), []);
});

test("adding assets does not introduce external references", () => {
  let source = createDocument({ title: "Chain", width: 100, height: 100 });
  source = addAsset(source, { id: "x", mime: "image/jpeg", data: Buffer.alloc(100, 9) });
  source = addAsset(source, { id: "y", mime: "font/woff2", data: Buffer.alloc(500, 1) });
  assert.equal(isSelfContained(source), true);
});
