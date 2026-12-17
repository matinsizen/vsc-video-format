/**
 * @vsc/core — document parsing.
 *
 * A VSC document is plain HTML, so parsing means locating its well-known
 * blocks and returning *spans* (exact character ranges) instead of re-serializing
 * a DOM tree. This keeps documents byte-stable: unedited regions are never
 * touched, and files stay diff-friendly and human-readable.
 */

import {
  MANIFEST_SCRIPT_TYPE,
  ASSETS_SCRIPT_TYPE,
  RUNTIME_SCRIPT_ID,
  MAIN_SCRIPT_ID,
  STYLE_ID
} from "./constants.js";

/**
 * Locate a <script> block by type or id.
 * Returns { start, contentStart, contentEnd, end, attrs, content } or null.
 */
export function findScriptBlock(source, { type = null, id = null } = {}) {
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  let m;
  while ((m = re.exec(source)) !== null) {
    const attrs = parseAttrs(m[1]);
    if (type !== null && (attrs.type || "").trim().toLowerCase() !== type.toLowerCase()) continue;
    if (id !== null && (attrs.id || "") !== id) continue;
    return {
      start: m.index,
      contentStart: m.index + m[0].indexOf(">") + 1,
      contentEnd: m.index + m[0].length - "</script>".length,
      end: m.index + m[0].length,
      attrs,
      content: m[2]
    };
  }
  return null;
}

/**
 * Locate a <style> block, preferring the given id, falling back to the first one.
 */
export function findStyleBlock(source, { id = STYLE_ID } = {}) {
  const re = /<style\b([^>]*)>([\s\S]*?)<\/style\s*>/gi;
  let first = null;
  let m;
  while ((m = re.exec(source)) !== null) {
    const attrs = parseAttrs(m[1]);
    const block = {
      start: m.index,
      contentStart: m.index + m[0].indexOf(">") + 1,
      contentEnd: m.index + m[0].length - "</style>".length,
      end: m.index + m[0].length,
      attrs,
      content: m[2]
    };
    if (id && attrs.id === id) return block;
    if (!first) first = block;
  }
  return first;
}

/**
 * Locate the main document script (<script id="vsc-main">), falling back to the
 * last <script> before </body>.
 */
export function findMainScript(source) {
  const byId = findScriptBlock(source, { id: MAIN_SCRIPT_ID });
  if (byId) return byId;
  const bodyEnd = source.search(/<\/body\s*>/i);
  const limit = bodyEnd === -1 ? source.length : bodyEnd;
  let last = null;
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  let m;
  while ((m = re.exec(source)) !== null && m.index < limit) {
    const attrs = parseAttrs(m[1]);
    if ((attrs.type || "").toLowerCase().startsWith("application/vnd.vsc.")) continue;
    last = {
      start: m.index,
      contentStart: m.index + m[0].indexOf(">") + 1,
      contentEnd: m.index + m[0].length - "</script>".length,
      end: m.index + m[0].length,
      attrs,
      content: m[2]
    };
  }
  return last;
}

function parseAttrs(attrString) {
  const attrs = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(attrString)) !== null) {
    attrs[m[1].toLowerCase()] = m[3] !== undefined ? m[3] : m[4];
  }
  const bare = /(^|\s)([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?=\s|$)/g;
  while ((m = bare.exec(attrString.replace(re, ""))) !== null) {
    if (m[2] && !(m[2].toLowerCase() in attrs)) attrs[m[2].toLowerCase()] = "";
  }
  return attrs;
}

function safeJsonParse(text) {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (err) {
    return { ok: false, error: err };
  }
}

/**
 * Parse a VSC document. Never throws for structurally damaged files — the
 * result carries `problems` entries describing what is wrong so agents and
 * the Player can report diagnostics instead of crashing.
 */
export function parseDocument(source) {
  if (typeof source !== "string") {
    throw new TypeError("parseDocument expects a string source");
  }
  const problems = [];
  const parsed = {
    source,
    problems,
    manifest: null,
    manifestRaw: null,
    manifestBlock: null,
    registry: null,
    registryBlock: null,
    runtimeBlock: null,
    runtimeVersion: null,
    mainScript: null,
    style: null,
    title: null,
    sizes: { totalBytes: Buffer.byteLength(source, "utf8") }
  };

  // <title>
  const titleMatch = source.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i);
  parsed.title = titleMatch ? titleMatch[1].trim() : null;

  // Manifest block
  const manifestBlock = findScriptBlock(source, { type: MANIFEST_SCRIPT_TYPE });
  parsed.manifestBlock = manifestBlock;
  if (!manifestBlock) {
    problems.push({
      code: "VSC001",
      severity: "error",
      message: "No manifest block found",
      hint: `Add <script type="${MANIFEST_SCRIPT_TYPE}">{ ... }</script> to the document head.`
    });
  } else {
    const manifestCount = countScriptType(source, MANIFEST_SCRIPT_TYPE);
    if (manifestCount > 1) {
      problems.push({
        code: "VSC040",
        severity: "error",
        message: `Duplicate manifest blocks (${manifestCount} found); only one is allowed`
      });
    }
    parsed.manifestRaw = manifestBlock.content.trim();
    const res = safeJsonParse(parsed.manifestRaw);
    if (res.ok) {
      parsed.manifest = res.value;
    } else {
      problems.push({
        code: "VSC002",
        severity: "error",
        message: `Manifest is not valid JSON: ${res.error.message}`,
        hint: "The manifest block must contain one JSON object."
      });
    }
  }

  // Assets registry block
  const registryBlock = findScriptBlock(source, { type: ASSETS_SCRIPT_TYPE });
  parsed.registryBlock = registryBlock;
  if (registryBlock) {
    const registryCount = countScriptType(source, ASSETS_SCRIPT_TYPE);
    if (registryCount > 1) {
      problems.push({
        code: "VSC040",
        severity: "error",
        message: `Duplicate asset registry blocks (${registryCount} found); only one is allowed`
      });
    }
    if (registryBlock.content.includes("</script")) {
      problems.push({
        code: "VSC010",
        severity: "error",
        message: 'Asset registry contains "</script" inside its data and will break the HTML',
        hint: "Encode payload text so it never contains the closing script tag (base64 does this automatically)."
      });
    }
    const res = safeJsonParse(registryBlock.content.trim());
    parsed.registry = res.ok ? res.value : null;
    if (!res.ok) {
      problems.push({
        code: "VSC010",
        severity: "error",
        message: `Asset registry is not valid JSON: ${res.error.message}`
      });
    }
  }

  // Runtime shim
  const runtimeBlock = findScriptBlock(source, { id: RUNTIME_SCRIPT_ID });
  parsed.runtimeBlock = runtimeBlock;
  if (runtimeBlock) {
    const v = runtimeBlock.content.match(/VSC Runtime v(\d+\.\d+\.\d+)/);
    parsed.runtimeVersion = v ? v[1] : "unknown";
  }

  parsed.mainScript = findMainScript(source);
  parsed.style = findStyleBlock(source);
  return parsed;
}

function countScriptType(source, type) {
  const escaped = type.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp('<script\\b[^>]*type\\s*=\\s*["\']' + escaped + '["\'][^>]*>', "gi");
  return (source.match(re) || []).length;
}

/**
 * Replace the content of a located block, returning a new source string.
 * `block` must come from parsing `source` (spans are absolute offsets).
 * Leading/trailing whitespace of the original content is preserved so the
 * document layout (e.g. the newline before </script>) stays untouched.
 */
export function replaceBlockContent(source, block, newContent) {
  if (!block) throw new Error("replaceBlockContent: block not found");
  const original = source.slice(block.contentStart, block.contentEnd);
  const lead = original.match(/^\s*/)[0];
  const trail = original.match(/\s*$/)[0];
  return source.slice(0, block.contentStart) + lead + newContent + trail + source.slice(block.contentEnd);
}

/**
 * Insert a string immediately before </head> (or after <body> open as fallback).
 */
export function insertIntoHead(source, snippet) {
  const headClose = source.search(/<\/head\s*>/i);
  if (headClose !== -1) {
    return source.slice(0, headClose) + snippet + "\n" + source.slice(headClose);
  }
  const headOpen = source.search(/<head\b[^>]*>/i);
  if (headOpen !== -1) {
    const at = headOpen + source.slice(headOpen).indexOf(">") + 1;
    return source.slice(0, at) + "\n" + snippet + source.slice(at);
  }
  const bodyOpen = source.search(/<body\b[^>]*>/i);
  if (bodyOpen !== -1) {
    const at = bodyOpen + source.slice(bodyOpen).indexOf(">") + 1;
    return source.slice(0, at) + "\n<head>" + snippet + "</head>" + source.slice(at);
  }
  throw new Error("Document has neither <head> nor <body>; cannot insert runtime");
}

/**
 * Insert a string immediately before </body>.
 */
export function insertBeforeBodyEnd(source, snippet) {
  const bodyClose = source.search(/<\/body\s*>/i);
  if (bodyClose !== -1) {
    return source.slice(0, bodyClose) + snippet + "\n" + source.slice(bodyClose);
  }
  return source + "\n" + snippet;
}
