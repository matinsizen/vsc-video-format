/**
 * @vsc/core — embedded asset handling.
 *
 * Assets live in a single JSON registry inside the document:
 *
 *   <script type="application/vnd.vsc.assets+json">
 *   { "assets": {
 *       "hero": { "mime": "image/svg+xml", "encoding": "utf8", "data": "<svg .../>", ... },
 *       "sfx":  { "mime": "audio/wav", "encoding": "gzip+base64", "data": "H4sI...", ... }
 *   } }
 *   </script>
 *
 * Encodings (format v1):
 *   - "utf8"        text payloads stored verbatim (SVG, JSON, CSS, JS, OBJ, …)
 *   - "base64"      binary payloads stored as base64 (PNG, JPEG, MP4, WOFF2, …)
 *   - "gzip+base64" compressed binary payloads (large or compressible blobs);
 *                   decoded by the runtime via DecompressionStream('gzip')
 *
 * Every entry carries its byte size and a sha256 checksum so corrupted or
 * truncated assets can be detected reliably.
 */

import { createHash } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { Buffer } from "node:buffer";

const TEXT_MIME_RE =
  /^(text\/|application\/(json|xml|javascript|ecmascript|xhtml\+xml|svg\+xml|obj|mtl|yaml|toml)|image\/svg\+xml|model\/)/i;
const ALREADY_COMPRESSED_RE = /^(image\/(png|jpeg|jpg|gif|webp|avif)|video\/|audio\/(mpeg|mp4|ogg|opus|aac|flac|webm)|application\/(zip|gzip|pdf|wasm)|font\/woff2)/i;

function sha256(data) {
  return createHash("sha256").update(data).digest("hex");
}

function isTextMime(mime) {
  return TEXT_MIME_RE.test(mime || "");
}

/**
 * Encode one asset for embedding.
 * @param {Buffer|string} data raw payload
 * @param {object} opts { mime, encoding? (force), id }
 * @returns registry entry { mime, encoding, data, size, originalSize?, sha256 }
 */
export function encodeAsset(data, { mime, encoding = null, id = null } = {}) {
  if (mime === undefined || mime === null || mime === "") {
    throw new Error(`encodeAsset: asset${id ? ` '${id}'` : ""} is missing a mime type`);
  }
  const buffer = typeof data === "string" ? Buffer.from(data, "utf8") : data;

  let chosen = encoding;
  if (!chosen) {
    if (typeof data === "string" || isTextMime(mime)) {
      chosen = "utf8";
    } else if (ALREADY_COMPRESSED_RE.test(mime)) {
      chosen = "base64";
    } else {
      // Compressible binary: prefer gzip+base64 when it actually helps.
      chosen = "gzip+base64";
    }
  }

  let entry;
  switch (chosen) {
    case "utf8": {
      const text = typeof data === "string" ? data : buffer.toString("utf8");
      entry = { mime, encoding: "utf8", data: text, size: Buffer.byteLength(text, "utf8"), sha256: sha256(text) };
      break;
    }
    case "base64": {
      const b64 = buffer.toString("base64");
      entry = {
        mime,
        encoding: "base64",
        data: b64,
        size: b64.length,
        originalSize: buffer.length,
        sha256: sha256(buffer)
      };
      break;
    }
    case "gzip+base64": {
      const gz = gzipSync(buffer);
      const b64 = gz.toString("base64");
      const plainB64 = buffer.toString("base64").length;
      // Only keep gzip when it is genuinely better than plain base64.
      if (b64.length < plainB64 * 0.95) {
        entry = { mime, encoding: "gzip+base64", data: b64, size: b64.length, originalSize: buffer.length, sha256: sha256(buffer) };
      } else {
        const p = buffer.toString("base64");
        entry = { mime, encoding: "base64", data: p, size: p.length, originalSize: buffer.length, sha256: sha256(buffer) };
      }
      break;
    }
    default:
      throw new Error(`encodeAsset: unsupported encoding '${chosen}'`);
  }
  return entry;
}

/**
 * Decode a registry entry back to raw bytes (Node side; browser side the
 * runtime shim does the equivalent with atob + DecompressionStream).
 */
export function decodeAssetData(entry) {
  switch (entry.encoding) {
    case "utf8":
      return Buffer.from(entry.data, "utf8");
    case "base64":
      return Buffer.from(entry.data, "base64");
    case "gzip+base64":
      return gunzipSync(Buffer.from(entry.data, "base64"));
    default:
      throw new Error(`decodeAssetData: unsupported encoding '${entry.encoding}'`);
  }
}

/**
 * Build a data: URL for inline embedding in HTML/CSS/JS.
 */
export function toDataUrl(buffer, mime) {
  const b = typeof buffer === "string" ? Buffer.from(buffer, "utf8") : buffer;
  return `data:${mime};base64,${b.toString("base64")}`;
}

/**
 * Registry helpers -------------------------------------------------------
 */

export function newRegistry() {
  return { assets: {} };
}

export function addToRegistry(registry, { id, data, mime, encoding = null }) {
  if (!registry || typeof registry !== "object" || !registry.assets) {
    throw new TypeError("addToRegistry: registry must be { assets: {} }");
  }
  if (!/^[A-Za-z0-9_-]+$/.test(id)) {
    throw new Error(`addToRegistry: asset id '${id}' must match [A-Za-z0-9_-]+`);
  }
  registry.assets[id] = encodeAsset(data, { mime, encoding, id });
  return registry.assets[id];
}

export function removeFromRegistry(registry, id) {
  if (!registry || !registry.assets || !(id in registry.assets)) {
    return false;
  }
  delete registry.assets[id];
  return true;
}

export function verifyAssetEntry(entry) {
  const problems = [];
  if (!entry || typeof entry !== "object") {
    return [{ code: "VSC011", message: "Asset entry is not an object" }];
  }
  if (!entry.mime) problems.push({ code: "VSC011", message: "Asset is missing 'mime'" });
  if (!["utf8", "base64", "gzip+base64"].includes(entry.encoding)) {
    problems.push({ code: "VSC011", message: `Asset encoding '${entry.encoding}' is not one of utf8 | base64 | gzip+base64` });
    return problems;
  }
  if (typeof entry.data !== "string") {
    problems.push({ code: "VSC012", message: "Asset payload is not a string" });
    return problems;
  }
  if (entry.encoding === "base64" || entry.encoding === "gzip+base64") {
    // Node's Buffer.from(x, 'base64') silently ignores invalid characters, so
    // validity must be checked explicitly to detect truncated payloads.
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(entry.data) || entry.data.length % 4 !== 0) {
      problems.push({ code: "VSC012", message: "Asset payload is not valid base64 (bad charset, padding or truncated)" });
      return problems;
    }
  }
  let raw;
  try {
    raw = decodeAssetData(entry);
  } catch (err) {
    problems.push({ code: "VSC012", message: `Asset payload could not be decoded: ${err.message}` });
    return problems;
  }
  if (entry.sha256) {
    const actual = sha256(raw);
    if (actual !== entry.sha256) {
      problems.push({
        code: "VSC013",
        message: `Asset checksum mismatch (declared ${entry.sha256.slice(0, 12)}…, actual ${actual.slice(0, 12)}…) — payload is corrupted or was modified`
      });
    }
  }
  return problems;
}

export function registrySummary(registry) {
  const assets = (registry && registry.assets) || {};
  const ids = Object.keys(assets);
  let embeddedBytes = 0;
  let originalBytes = 0;
  for (const id of ids) {
    const a = assets[id];
    embeddedBytes += a.size || 0;
    originalBytes += a.originalSize || a.size || 0;
  }
  return { count: ids.length, embeddedBytes, originalBytes, ids };
}

/**
 * Serialize the registry into a readable multi-line JSON block. Each asset
 * keeps a single-line `data` field so the surrounding structure stays
 * scannable even when payloads are large.
 */
export function serializeRegistry(registry) {
  const assets = (registry && registry.assets) || {};
  const ids = Object.keys(assets);
  if (ids.length === 0) return JSON.stringify({ assets: {} }, null, 2);
  const lines = ['{', '  "assets": {'];
  ids.forEach((id, i) => {
    const comma = i < ids.length - 1 ? "," : "";
    const compact = JSON.stringify(assets[id]);
    lines.push(`    ${JSON.stringify(id)}: ${compact}${comma}`);
  });
  lines.push("  }", "}");
  return lines.join("\n");
}
