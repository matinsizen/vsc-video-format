/**
 * VSC Agent Plugin — tool definitions and handlers.
 *
 * Every tool: JSON-schema input, structured JSON output, meaningful errors.
 * Handlers never throw for expected failure modes; they return
 * { ok: false, error, hint } so agents can react programmatically.
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import * as core from "@vsc/core";
import { runDocumentInBrowser, hasPuppeteer, findChromeExecutable } from "./executor.mjs";
import { renderVideo, screenshotFrame, findFfmpeg } from "./renderer.mjs";
import { buildPreviewHtml } from "./preview.mjs";

/* ---------------------------------------------------------------- */
/* helpers                                                          */
/* ---------------------------------------------------------------- */

function need(args, field, type, { optional = false } = {}) {
  const v = args?.[field];
  if (v === undefined || v === null) {
    if (optional) return undefined;
    throw new InputError(`Missing required argument: '${field}'`);
  }
  if (type === "string" && typeof v !== "string") throw new InputError(`'${field}' must be a string`);
  if (type === "number" && typeof v !== "number") throw new InputError(`'${field}' must be a number`);
  if (type === "boolean" && typeof v !== "boolean") throw new InputError(`'${field}' must be a boolean`);
  if (type === "object" && (typeof v !== "object" || Array.isArray(v))) throw new InputError(`'${field}' must be an object`);
  if (type === "array" && !Array.isArray(v)) throw new InputError(`'${field}' must be an array`);
  return v;
}

class InputError extends Error {}

function ok(payload) {
  return { ok: true, ...payload };
}

function fail(error, hint = null, extra = {}) {
  return { ok: false, error: String(error.message || error), hint, ...extra };
}

function readDoc(path) {
  const p = resolve(path);
  if (!existsSync(p)) throw new InputError(`File not found: ${p}`);
  return { p, source: readFileSync(p, "utf8") };
}

function writeDocAtomic(p, source) {
  mkdirSync(dirname(p), { recursive: true });
  const tmp = p + ".tmp-" + Date.now();
  writeFileSync(tmp, source, "utf8");
  writeFileSync(p, source, "utf8");
  try { statSync(tmp); } catch { /* removed */ }
}

/* ---------------------------------------------------------------- */
/* tool schemas                                                     */
/* ---------------------------------------------------------------- */

export const TOOLS = [
  {
    name: "vsc_create",
    title: "Create a VSC document",
    description:
      "Create a new self-contained .vsc visual computing document (HTML+CSS+JS in one file). Provide title, size and the document source parts (html, css, js). Assets can be embedded directly. The result is validated before it is written.",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Output path for the .vsc file" },
        title: { type: "string" },
        author: { type: "string" },
        description: { type: "string" },
        width: { type: "number", default: 1920 },
        height: { type: "number", default: 1080 },
        frameRate: { type: "number", default: 60 },
        duration: { type: "number", description: "Seconds; omit for a live/interactive document" },
        audio: { type: "boolean", default: false },
        loop: { type: "boolean", default: false },
        responsive: { type: "boolean", default: false },
        html: { type: "string", description: "Body markup" },
        css: { type: "string", description: "Stylesheet" },
        js: { type: "string", description: "Main script. Use window.vsc.time.onFrame((t, dt) => {…}) for deterministic animation." },
        assets: {
          type: "array",
          description: "Assets to embed",
          items: {
            type: "object",
            properties: {
              id: { type: "string", pattern: "^[A-Za-z0-9_-]+$" },
              mime: { type: "string" },
              data: { type: "string", description: "Payload; utf8 text or base64 depending on dataEncoding" },
              dataEncoding: { type: "string", enum: ["utf8", "base64"], default: "utf8" }
            },
            required: ["id", "mime", "data"]
          }
        }
      },
      required: ["path", "title"]
    }
  },
  {
    name: "vsc_read",
    title: "Read a VSC document",
    description:
      "Read a .vsc document: structure summary, manifest, asset index and — optionally — the source of a specific section (css, js, html, manifest, runtime).",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string" },
        section: { type: "string", enum: ["css", "js", "html", "manifest", "runtime"], description: "Return this section's source" },
        maxChars: { type: "number", default: 20000, description: "Truncate section source beyond this" }
      },
      required: ["path"]
    }
  },
  {
    name: "vsc_inspect",
    title: "Inspect a VSC document",
    description: "Cheap structural inspection: manifest fields, asset list with encodings and sizes, runtime version, byte size. Does not decode payloads.",
    inputSchema: { type: "object", properties: { path: { type: "string" } }, required: ["path"] }
  },
  {
    name: "vsc_validate",
    title: "Validate a VSC document",
    description:
      "Validate structure, manifest, embedded assets (checksums), and self-containment. Returns coded diagnostics (VSCnnn) with hints. mode=strict (default) treats external references as errors; mode=extended allows them with a warning.",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string" },
        mode: { type: "string", enum: ["strict", "extended"], default: "strict" }
      },
      required: ["path"]
    }
  },
  {
    name: "vsc_edit",
    title: "Edit a VSC document",
    description:
      "Apply targeted, span-based edits without regenerating the file. Operations: setManifestField (path/value), setStyle (css), setMainScript (js), setBodyMarkup (html), appendScript (js/id). All operations are applied in order; the file is rewritten atomically and re-validated.",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string" },
        ops: {
          type: "array",
          minItems: 1,
          items: {
            type: "object",
            properties: {
              type: { type: "string", enum: ["setManifestField", "setStyle", "setMainScript", "setBodyMarkup", "appendScript"] },
              path: { type: "string", description: "manifest dot-path (setManifestField)" },
              value: { description: "value (setManifestField)" },
              css: { type: "string" },
              js: { type: "string" },
              html: { type: "string" },
              id: { type: "string" }
            },
            required: ["type"]
          }
        }
      },
      required: ["path", "ops"]
    }
  },
  {
    name: "vsc_asset_add",
    title: "Embed an asset into a VSC document",
    description:
      "Add (or replace) an embedded asset: text (utf8) or binary (base64). Choose the registry encoding explicitly or let the codec pick (gzip+base64 for compressible binaries).",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string" },
        id: { type: "string", pattern: "^[A-Za-z0-9_-]+$" },
        mime: { type: "string" },
        data: { type: "string" },
        dataEncoding: { type: "string", enum: ["utf8", "base64"], default: "utf8" },
        encoding: { type: "string", enum: ["utf8", "base64", "gzip+base64"], description: "Force the registry encoding" },
        replace: { type: "boolean", default: true }
      },
      required: ["path", "id", "mime", "data"]
    }
  },
  {
    name: "vsc_asset_extract",
    title: "Extract an embedded asset",
    description: "Decode an embedded asset and write it to a file (outPath), or return small payloads inline as base64/text.",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string" },
        id: { type: "string" },
        outPath: { type: "string", description: "Write decoded bytes here" },
        inlineMaxBytes: { type: "number", default: 65536 }
      },
      required: ["path", "id"]
    }
  },
  {
    name: "vsc_execute",
    title: "Execute a VSC document headlessly",
    description:
      "Run the document in headless Chromium and collect console output, page errors, runtime errors, and basic timing. This is a smoke test for correctness; use vsc_render for video.",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string" },
        seconds: { type: "number", default: 1, description: "Deterministic seconds to step through" },
        width: { type: "number", default: 1280 },
        height: { type: "number", default: 720 }
      },
      required: ["path"]
    }
  },
  {
    name: "vsc_screenshot",
    title: "Screenshot a VSC frame",
    description: "Capture one deterministic frame of the document as PNG (stepped to `time` seconds in render mode). Returns the file path if outPath is given, otherwise base64.",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string" },
        time: { type: "number", default: 0 },
        width: { type: "number", default: 1280 },
        height: { type: "number", default: 720 },
        outPath: { type: "string" }
      },
      required: ["path"]
    }
  },
  {
    name: "vsc_render",
    title: "Render a VSC document to video",
    description:
      "Export the document to MP4 (H.264) or WebM (VP9) with frame-exact deterministic timing via headless Chromium + FFmpeg. Audio is muxed when the document implements vsc.audio.defineOffline.",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string" },
        outPath: { type: "string" },
        format: { type: "string", enum: ["mp4", "webm"] },
        width: { type: "number" },
        height: { type: "number" },
        frameRate: { type: "number" },
        duration: { type: "number", description: "Required for live documents" },
        quality: { type: "string", enum: ["draft", "good", "high"], default: "good" },
        withAudio: { type: "boolean", default: true }
      },
      required: ["path"]
    }
  },
  {
    name: "vsc_fix",
    title: "Auto-fix a VSC document",
    description: "Apply common repairs (missing manifest, missing runtime shim, missing title) and re-validate.",
    inputSchema: { type: "object", properties: { path: { type: "string" } }, required: ["path"] }
  },
  {
    name: "vsc_preview",
    title: "Create an instant browser preview",
    description:
      "Build a self-contained preview HTML file for a .vsc document. Open it in ANY browser to watch the document live — WITHOUT headless Chromium, puppeteer or FFmpeg, and without a full video render. The document is embedded (base64) and runs in a sandboxed iframe (no network, no storage). Validation diagnostics and the manifest are included in the response and on the page.",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Path to the .vsc document" },
        outPath: { type: "string", description: "Where to write the preview HTML (default: '<document>.preview.html' next to the document)" }
      },
      required: ["path"]
    }
  },
  {
    name: "vsc_environment",
    title: "Check rendering environment",
    description: "Report whether a browser and FFmpeg are available, and which ones — so agents can decide between full render and preview fallback. Preview (vsc_preview) always works: it needs no browser and no FFmpeg.",
    inputSchema: { type: "object", properties: {} }
  }
];

/* ---------------------------------------------------------------- */
/* handlers                                                         */
/* ---------------------------------------------------------------- */

const HANDLERS = {
  async vsc_create(args) {
    const path = need(args, "path", "string");
    const assets = need(args, "assets", "array", { optional: true }) || [];
    const embedded = [];
    for (const a of assets) {
      if (a.dataEncoding === "base64") {
        embedded.push({ id: a.id, mime: a.mime, data: Buffer.from(a.data, "base64"), encoding: a.encoding ?? null });
      } else {
        embedded.push({ id: a.id, mime: a.mime, data: a.data, encoding: a.encoding ?? null });
      }
    }
    const source = core.createDocument({
      title: need(args, "title", "string"),
      author: args.author ?? null,
      description: args.description ?? null,
      width: args.width ?? 1920,
      height: args.height ?? 1080,
      frameRate: args.frameRate ?? 60,
      duration: args.duration ?? null,
      audio: Boolean(args.audio),
      loop: Boolean(args.loop),
      responsive: Boolean(args.responsive),
      html: args.html,
      css: args.css,
      js: args.js,
      assets: embedded
    });
    const result = core.validateDocument(source);
    const p = resolve(path);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, source, "utf8");
    return ok({
      path: p,
      bytes: statSync(p).size,
      valid: result.valid,
      errors: result.errors,
      warnings: result.warnings,
      manifest: result.stats
    });
  },

  async vsc_read(args) {
    const { p, source } = readDoc(need(args, "path", "string"));
    const section = args.section;
    const info = core.inspectDocument(source);
    const maxChars = args.maxChars ?? 20000;
    const parsed = core.parseDocument(source);
    let sectionSource = null;
    if (section === "css") sectionSource = parsed.style ? parsed.style.content : null;
    else if (section === "js") sectionSource = parsed.mainScript ? parsed.mainScript.content : null;
    else if (section === "manifest") sectionSource = parsed.manifestRaw;
    else if (section === "runtime" && parsed.runtimeBlock) sectionSource = parsed.runtimeBlock.content;
    if (section && sectionSource === null) {
      if (section === "html") {
        const body = source.match(/<body\b[^>]*>([\s\S]*?)<\/body\s*>/i);
        sectionSource = body ? body[1] : source;
      } else if (section !== "runtime") {
        throw new InputError(`Unknown section '${section}'`);
      }
    }
    if (section === "html" && sectionSource === null) {
      const body = source.match(/<body\b[^>]*>([\s\S]*?)<\/body\s*>/i);
      sectionSource = body ? body[1] : source;
    }
    let truncated = false;
    if (sectionSource && sectionSource.length > maxChars) {
      sectionSource = sectionSource.slice(0, maxChars);
      truncated = true;
    }
    return ok({ path: p, info, section, sectionSource, truncated });
  },

  async vsc_inspect(args) {
    const { p, source } = readDoc(need(args, "path", "string"));
    return ok({ path: p, info: core.inspectDocument(source) });
  },

  async vsc_validate(args) {
    const { p, source } = readDoc(need(args, "path", "string"));
    const result = core.validateDocument(source, { mode: args.mode === "extended" ? "extended" : "strict" });
    return ok({
      path: p,
      valid: result.valid,
      errors: result.errors,
      warnings: result.warnings,
      infos: result.infos,
      stats: result.stats
    });
  },

  async vsc_edit(args) {
    const p = resolve(need(args, "path", "string"));
    const ops = need(args, "ops", "array");
    let source = readFileSync(p, "utf8");
    const applied = [];
    for (const op of ops) {
      switch (op.type) {
        case "setManifestField":
          source = core.setManifestField(source, need(op, "path", "string"), op.value);
          break;
        case "setStyle":
          source = core.setStyle(source, need(op, "css", "string"));
          break;
        case "setMainScript":
          source = core.setMainScript(source, need(op, "js", "string"));
          break;
        case "setBodyMarkup":
          source = core.setBodyMarkup(source, need(op, "html", "string"));
          break;
        case "appendScript":
          source = core.appendScript(source, need(op, "js", "string"), { id: op.id ?? null });
          break;
        default:
          throw new InputError(`Unknown edit op type '${op.type}'`);
      }
      applied.push(op.type);
    }
    writeDocAtomic(p, source);
    const result = core.validateDocument(source);
    return ok({
      path: p,
      applied,
      bytes: statSync(p).size,
      valid: result.valid,
      errors: result.errors,
      warnings: result.warnings
    });
  },

  async vsc_asset_add(args) {
    const p = resolve(need(args, "path", "string"));
    const id = need(args, "id", "string");
    const mime = need(args, "mime", "string");
    const data = need(args, "data", "string");
    const source = readFileSync(p, "utf8");
    const payload = args.dataEncoding === "base64" ? Buffer.from(data, "base64") : data;
    if (args.dataEncoding === "base64" && payload.length === 0 && data.length > 0) {
      throw new InputError("'data' is not valid base64");
    }
    const out = core.addAsset(source, { id, mime, data: payload, encoding: args.encoding ?? null, replace: args.replace !== false });
    writeDocAtomic(p, out);
    const result = core.validateDocument(out);
    return ok({
      path: p,
      id,
      valid: result.valid,
      errors: result.errors,
      assets: core.inspectDocument(out).assets
    });
  },

  async vsc_asset_extract(args) {
    const { source } = readDoc(need(args, "path", "string"));
    const id = need(args, "id", "string");
    const parsed = core.parseDocument(source);
    const entry = parsed.registry?.assets?.[id];
    if (!entry) throw new InputError(`Asset '${id}' not found`);
    const bytes = core.decodeAssetData(entry);
    if (args.outPath) {
      const out = resolve(args.outPath);
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, bytes);
      return ok({ id, outPath: out, bytes: bytes.length, mime: entry.mime, encoding: entry.encoding });
    }
    const inlineMax = args.inlineMaxBytes ?? 65536;
    if (bytes.length > inlineMax) {
      return fail(
        new Error(`Payload is ${bytes.length} bytes; larger than inlineMaxBytes=${inlineMax}. Provide outPath instead.`),
        "Extract to a file to avoid huge inline payloads.",
        { id, bytes: bytes.length, mime: entry.mime }
      );
    }
    const asText = entry.encoding === "utf8";
    return ok({ id, mime: entry.mime, bytes: bytes.length, [asText ? "text" : "base64"]: asText ? bytes.toString("utf8") : bytes.toString("base64") });
  },

  async vsc_execute(args) {
    const docPath = resolve(need(args, "path", "string"));
    const seconds = args.seconds ?? 1;
    const width = args.width ?? 1280;
    const height = args.height ?? 720;
    try {
      const result = await runDocumentInBrowser({ docPath, seconds, width, height });
      return ok(result);
    } catch (err) {
      if (err.code === "VSC_NO_BROWSER" || err.code === "VSC_NO_PUPPETEER") {
        return fail(err, "Install Google Chrome/Chromium, set VSC_BROWSER, or run: npm i -g @vsc/agent-mcp (with optional browser) — see docs/mcp-integration.md");
      }
      throw err;
    }
  },

  async vsc_screenshot(args) {
    const docPath = resolve(need(args, "path", "string"));
    try {
      const png = await screenshotFrame({
        docPath,
        time: args.time ?? 0,
        width: args.width ?? 1280,
        height: args.height ?? 720
      });
      if (args.outPath) {
        const out = resolve(args.outPath);
        mkdirSync(dirname(out), { recursive: true });
        writeFileSync(out, png);
        return ok({ outPath: out, bytes: png.length, time: args.time ?? 0 });
      }
      return ok({ base64: png.toString("base64"), bytes: png.length, time: args.time ?? 0 });
    } catch (err) {
      if (err.code === "VSC_NO_BROWSER" || err.code === "VSC_NO_PUPPETEER") {
        return fail(err, "No Chromium available — see vsc_environment and docs/mcp-integration.md");
      }
      throw err;
    }
  },

  async vsc_render(args) {
    const docPath = resolve(need(args, "path", "string"));
    try {
      const result = await renderVideo({
        docPath,
        outPath: args.outPath ? resolve(args.outPath) : null,
        format: args.format,
        width: args.width,
        height: args.height,
        frameRate: args.frameRate,
        duration: args.duration,
        quality: args.quality ?? "good",
        withAudio: args.withAudio !== false
      });
      return ok(result);
    } catch (err) {
      if (err.code === "VSC_NO_FFMPEG") {
        return fail(err, "Install FFmpeg (https://ffmpeg.org) and ensure 'ffmpeg' is on PATH.");
      }
      if (err.code === "VSC_NO_BROWSER" || err.code === "VSC_NO_PUPPETEER") {
        return fail(err, "No Chromium available — see vsc_environment.");
      }
      return fail(err);
    }
  },

  async vsc_fix(args) {
    const p = resolve(need(args, "path", "string"));
    const source = readFileSync(p, "utf8");
    const fixed = core.autoFix(source);
    writeDocAtomic(p, fixed.source);
    const result = core.validateDocument(fixed.source);
    return ok({ path: p, applied: fixed.applied, valid: result.valid, errors: result.errors, warnings: result.warnings });
  },

  async vsc_preview(args) {
    const { p, source } = readDoc(need(args, "path", "string"));
    // extended mode: preview is meant for looking at documents, not for gatekeeping —
    // external refs surface as warnings so the document still gets a playable preview.
    const validation = core.validateDocument(source, { mode: "extended" });
    const fileName = p.split(/[\\/]/).pop();
    const html = buildPreviewHtml({
      sourceBase64: Buffer.from(source, "utf8").toString("base64"),
      docTitle: validation.manifest?.title ?? null,
      fileName,
      bytes: validation.stats?.bytes ?? Buffer.byteLength(source, "utf8"),
      validation
    });
    const out = args.outPath ? resolve(args.outPath) : p.replace(/\.vsc$/i, "") + ".preview.html";
    writeDocAtomic(out, html);
    return ok({
      path: p,
      outPath: out,
      bytes: statSync(out).size,
      documentBytes: validation.stats?.bytes,
      valid: validation.valid,
      errors: validation.errors,
      warnings: validation.warnings,
      manifest: validation.manifest,
      hint: "Open outPath in any browser (double-click) — the document plays in a sandboxed iframe. No Chromium, FFmpeg or network needed. This is a live preview, not a deterministic render; use vsc_render for frame-exact video."
    });
  },

  async vsc_environment() {
    const chrome = findChromeExecutable();
    const ffmpeg = findFfmpeg();
    return ok({
      browser: chrome ? { path: chrome } : null,
      puppeteer: hasPuppeteer(),
      ffmpeg: ffmpeg ? { bin: ffmpeg.bin, version: ffmpeg.version } : null,
      canExecute: Boolean(chrome && hasPuppeteer()),
      canRender: Boolean(chrome && ffmpeg && hasPuppeteer()),
      canPreview: true
    });
  }
};

export async function callTool(name, args = {}) {
  const handler = HANDLERS[name];
  if (!handler) {
    return { ok: false, error: `Unknown tool '${name}'` };
  }
  try {
    return await handler(args);
  } catch (err) {
    if (err instanceof InputError) {
      return { ok: false, error: err.message, errorCode: "invalid_arguments" };
    }
    return { ok: false, error: String(err.message || err), errorCode: "tool_failure" };
  }
}
