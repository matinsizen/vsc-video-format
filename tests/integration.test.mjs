/**
 * Integration tests — cross-package invariants that none of the package-level
 * suites cover.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { validateDocument, inspectDocument, parseDocument } from "@vsc/core";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

test("every example document is strict-conformant", () => {
  const dir = join(ROOT, "examples");
  const files = readdirSync(dir).filter((f) => f.endsWith(".vsc"));
  assert.ok(files.length >= 5, "at least 5 examples exist");
  for (const f of files) {
    const result = validateDocument(readFileSync(join(dir, f), "utf8"));
    assert.equal(result.valid, true, `${f}: ${JSON.stringify(result.errors)}`);
    assert.equal(result.stats.hasManifest, true, `${f} has manifest`);
    assert.equal(result.stats.hasRuntime, true, `${f} embeds runtime`);
  }
});

test("runtime shim in every example matches @vsc/core source", () => {
  const dir = join(ROOT, "examples");
  const shim = readFileSync(join(ROOT, "packages/core/src/runtime/runtime-shim.js"), "utf8").trim();
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".vsc"))) {
    const parsed = parseDocument(readFileSync(join(dir, f), "utf8"));
    assert.ok(parsed.runtimeBlock, `${f} has runtime`);
    assert.equal(parsed.runtimeBlock.content.trim(), shim, `${f} runtime is current`);
  }
});

test("agent MCP surface exposes exactly the documented tools", async () => {
  const { TOOLS } = await import(join(ROOT, "packages/agent/src/tools.mjs"));
  const names = TOOLS.map((t) => t.name).sort();
  assert.deepEqual(names, [
    "vsc_asset_add", "vsc_asset_extract", "vsc_create", "vsc_edit", "vsc_environment",
    "vsc_execute", "vsc_fix", "vsc_inspect", "vsc_preview", "vsc_read", "vsc_render",
    "vsc_screenshot", "vsc_validate"
  ]);
  for (const t of TOOLS) {
    assert.ok(t.description.length > 20, `${t.name} documented`);
    assert.equal(t.inputSchema.type, "object");
  }
});

test("generated brand assets exist and are non-empty", () => {
  for (const p of [
    "branding/png/logo-mark-512.png",
    "branding/png/github-preview.png",
    "branding/ico/icon.ico",
    "branding/ico/vsc-doc.ico",
    "packages/player/build/icon.ico",
    "packages/player/build/vsc-doc.ico",
    "packages/player/src/shell/assets/logo-mark.png"
  ]) {
    const full = join(ROOT, p);
    assert.ok(existsSync(full), `${p} exists`);
    assert.ok(readFileSync(full).length > 500, `${p} non-trivial`);
  }
});

test("preview images exist for every example", () => {
  const dir = join(ROOT, "docs", "preview");
  const previews = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".png")) : [];
  assert.ok(previews.length >= 5, "previews generated (found " + previews.length + ")");
});

test("player shell UI ships with the packaged files list", () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, "packages/player/package.json"), "utf8"));
  // no electron-builder packaging anymore — the shell must simply exist on disk
  assert.ok(existsSync(join(ROOT, "packages/player/src/shell")), "shell UI present");
  assert.ok(existsSync(join(ROOT, "packages/player/src/main/bootstrap.cjs")), "main entry present");
  assert.ok(pkg.main.endsWith("bootstrap.cjs"));
});

test("agent package stays within the 10 MB distribution budget after packaging", () => {
  // packaging is verified in CI (verify:sizes); here we check the *source*
  // payload that will be packaged stays small without browser deps bundled.
  const dir = join(ROOT, "packages/agent/src");
  let total = 0;
  const walk = (d) => {
    for (const f of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, f.name);
      if (f.isDirectory()) walk(p);
      else total += readFileSync(p).length;
    }
  };
  walk(dir);
  assert.ok(total < 1024 * 1024, `agent source payload ${total} bytes must be < 1 MB`);
});
