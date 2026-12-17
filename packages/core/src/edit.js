/**
 * @vsc/core — targeted document editing.
 *
 * All operations parse the current source, locate the exact span to change and
 * splice it, so untouched regions of a document are preserved byte-for-byte.
 * This is what lets an agent iterate on a VSC file without regenerating it.
 */

import {
  parseDocument,
  replaceBlockContent,
  insertIntoHead,
  insertBeforeBodyEnd,
  findScriptBlock,
  findStyleBlock,
  findMainScript
} from "./parse.js";
import { buildManifest } from "./manifest.js";
import { addToRegistry, removeFromRegistry, serializeRegistry } from "./assets.js";
import {
  MANIFEST_SCRIPT_TYPE,
  ASSETS_SCRIPT_TYPE,
  RUNTIME_SCRIPT_ID,
  MAIN_SCRIPT_ID,
  STYLE_ID,
  VSC_FORMAT_VERSION
} from "./constants.js";
import { runtimeSource } from "./scaffold.js";

function getPath(obj, path) {
  const parts = String(path).split(".");
  let cur = obj;
  for (const p of parts) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[p];
  }
  return cur;
}

function setPath(obj, path, value) {
  const parts = String(path).split(".");
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (typeof cur[parts[i]] !== "object" || cur[parts[i]] === null) {
      cur[parts[i]] = {};
    }
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = value;
  return obj;
}

/**
 * Set one manifest field (dot-path supported, e.g. "title", "duration",
 * "vsc.format", "assetsSummary.count"). Returns the new source string.
 */
export function setManifestField(source, path, value) {
  const parsed = parseDocument(source);
  if (!parsed.manifestBlock) {
    throw new Error("setManifestField: document has no manifest block");
  }
  const manifest = parsed.manifest ?? {};
  setPath(manifest, path, value);
  const newRaw = JSON.stringify(manifest, null, 2);
  return replaceBlockContent(source, parsed.manifestBlock, newRaw);
}

/**
 * Replace the main stylesheet (<style id="vsc-style"> or first style block).
 */
export function setStyle(source, css) {
  const block = findStyleBlock(source);
  if (!block) {
    const styleTag = `<style id="${STYLE_ID}">\n${css}\n</style>\n`;
    return insertIntoHead(source, styleTag);
  }
  return replaceBlockContent(source, block, css);
}

/**
 * Replace the main document script (<script id="vsc-main"> or the last script
 * before </body>).
 */
export function setMainScript(source, js) {
  const block = findMainScript(source);
  if (!block) {
    return insertBeforeBodyEnd(source, `<script id="${MAIN_SCRIPT_ID}">\n${js}\n</script>`);
  }
  if ((block.attrs.type || "").startsWith("application/vnd.vsc.")) {
    throw new Error("setMainScript: refusing to overwrite a VSC metadata block");
  }
  return replaceBlockContent(source, block, js);
}

/**
 * Replace the body markup (content between <body …> and </body>), preserving
 * script/style elements that live inside the body.
 */
export function setBodyMarkup(source, markup) {
  const open = source.match(/<body\b[^>]*>/i);
  const close = source.search(/<\/body\s*>/i);
  if (!open || close === -1) {
    throw new Error("setBodyMarkup: document has no <body> element");
  }
  const start = open.index + open[0].length;
  const scriptsAndStyles = [];
  const re = /<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
  let m;
  while ((m = re.exec(source)) !== null) {
    if (m.index >= start && m.index < close) scriptsAndStyles.push(m[0]);
  }
  const rebuilt = "\n" + markup + "\n" + scriptsAndStyles.join("\n") + "\n";
  return source.slice(0, start) + rebuilt + source.slice(close);
}

/**
 * Append an extra script before </body> (after the main script).
 */
export function appendScript(source, js, { id = null } = {}) {
  const attr = id ? ` id="${id}"` : "";
  return insertBeforeBodyEnd(source, `<script${attr}>\n${js}\n</script>`);
}

/**
 * Add (or replace) an embedded asset and keep manifest.assets in sync.
 * @param {Buffer|string} data
 */
export function addAsset(source, { id, mime, data, encoding = null, replace = true }) {
  const parsed = parseDocument(source);
  let registryBlock = parsed.registryBlock;
  let registry = parsed.registry && parsed.registry.assets ? parsed.registry : { assets: {} };

  if (id in registry.assets && !replace) {
    throw new Error(`addAsset: asset '${id}' already exists`);
  }
  const entry = addToRegistry(registry, { id, mime, data, encoding });

  let out = source;
  const registryJson = serializeRegistry(registry);
  if (registryBlock) {
    out = replaceBlockContent(out, registryBlock, registryJson);
  } else {
    const tag = `<script type="${ASSETS_SCRIPT_TYPE}">\n${registryJson}\n</script>\n`;
    out = insertIntoHead(out, tag);
  }

  // Keep manifest.assets in sync
  const parsed2 = parseDocument(out);
  if (parsed2.manifestBlock && parsed2.manifest) {
    const manifest = parsed2.manifest;
    const list = Array.isArray(manifest.assets) ? manifest.assets.filter((a) => a.id !== id) : [];
    list.push({ id, mime: entry.mime, encoding: entry.encoding, size: entry.size });
    manifest.assets = list;
    const summary = manifest.assetsSummary ?? { count: 0 };
    const bytes = list.reduce((acc, a) => acc + (a.size || 0), 0);
    manifest.assetsSummary = { count: list.length, bytes };
    out = replaceBlockContent(out, parsed2.manifestBlock, JSON.stringify(manifest, null, 2));
  }
  return out;
}

/**
 * Remove an embedded asset and keep manifest.assets in sync.
 */
export function removeAsset(source, id) {
  const parsed = parseDocument(source);
  if (!parsed.registryBlock || !parsed.registry) {
    throw new Error(`removeAsset: document has no asset registry`);
  }
  const registry = parsed.registry;
  const removed = removeFromRegistry(registry, id);
  if (!removed) throw new Error(`removeAsset: no asset with id '${id}'`);

  let out = replaceBlockContent(source, parsed.registryBlock, serializeRegistry(registry));

  const parsed2 = parseDocument(out);
  if (parsed2.manifestBlock && parsed2.manifest && Array.isArray(parsed2.manifest.assets)) {
    const manifest = parsed2.manifest;
    manifest.assets = manifest.assets.filter((a) => a.id !== id);
    const bytes = manifest.assets.reduce((acc, a) => acc + (a.size || 0), 0);
    manifest.assetsSummary = { count: manifest.assets.length, bytes };
    out = replaceBlockContent(out, parsed2.manifestBlock, JSON.stringify(manifest, null, 2));
  }
  return out;
}

/**
 * Inject the runtime shim into a document that lacks it. The shim is inserted
 * in <head> so it always runs before document scripts.
 */
export function injectRuntime(source) {
  const parsed = parseDocument(source);
  if (parsed.runtimeBlock) return source; // already present
  const tag =
    `<script id="${RUNTIME_SCRIPT_ID}">\n` +
    `/*! VSC Runtime (embedded) — https://github.com/matinsizen/vsc-video-format */\n` +
    `${runtimeSource()}\n` +
    `</script>\n`;
  return insertIntoHead(source, tag);
}

/**
 * Ensure a valid manifest exists; creates one from options when missing.
 */
export function ensureManifest(source, options = {}) {
  const parsed = parseDocument(source);
  if (parsed.manifestBlock && parsed.manifest) return source;
  const manifest = buildManifest({ ...options, format: VSC_FORMAT_VERSION });
  const tag = `<script type="${MANIFEST_SCRIPT_TYPE}">\n${JSON.stringify(manifest, null, 2)}\n</script>\n`;
  return insertIntoHead(source, tag);
}

/**
 * High-level summary of a document for agents that need to understand the
 * structure before editing (cheap; decodes no asset payloads).
 */
export function inspectDocument(source) {
  const parsed = parseDocument(source);
  const manifest = parsed.manifest ?? null;
  const registry = parsed.registry;
  const assets = (registry && registry.assets) || {};
  return {
    bytes: parsed.sizes.totalBytes,
    title: parsed.title,
    manifest,
    manifestValidJson: parsed.manifestBlock ? Boolean(parsed.manifest) : null,
    runtime: parsed.runtimeBlock ? { version: parsed.runtimeVersion } : null,
    assets: Object.keys(assets).map((id) => {
      const a = assets[id];
      return { id, mime: a.mime, encoding: a.encoding, size: a.size, originalSize: a.originalSize ?? null };
    }),
    scripts: {
      main: Boolean(parsed.mainScript),
      extra: countExtraScripts(parsed.source)
    },
    styles: countStyles(parsed.source)
  };
}

function countExtraScripts(source) {
  let n = 0;
  const re = /<script\b([^>]*)>/gi;
  let m;
  while ((m = re.exec(source)) !== null) {
    if (!/type\s*=\s*["']application\/vnd\.vsc\./i.test(m[1]) && !/id\s*=\s*["']vsc-runtime["']/i.test(m[1])) n++;
  }
  return n;
}

function countStyles(source) {
  return (source.match(/<style\b/gi) || []).length;
}

/**
 * Common auto-fixes. Returns { source, applied: string[] }.
 */
export function autoFix(source, options = {}) {
  const fixes = [];
  let out = source;

  if (!parseDocument(out).manifestBlock) {
    out = ensureManifest(out, options.manifest ?? {});
    fixes.push("added missing manifest");
  }
  const parsed = parseDocument(out);
  if (!parsed.runtimeBlock) {
    out = injectRuntime(out);
    fixes.push("injected runtime shim");
  }
  if (!parseDocument(out).title) {
    out = out.replace(/<head([^>]*)>/i, `<head$1>\n<title>Untitled VSC Document</title>`);
    fixes.push("added <title>");
  }
  return { source: out, applied: fixes };
}
