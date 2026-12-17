/**
 * @vsc/core — manifest creation, normalization and schema checks.
 *
 * The manifest is the machine-readable header of a VSC document, stored as
 * JSON inside <script type="application/vnd.vsc.manifest+json"> in <head>.
 */

import { VSC_FORMAT_VERSION } from "./constants.js";

/**
 * Build a complete manifest from user-supplied options, applying spec v1
 * defaults. Unknown fields are preserved as-is so documents can carry
 * extension metadata without breaking older tooling.
 */
export function buildManifest(options = {}) {
  const o = options;
  const width = o.responsive ? (o.width ?? 1920) : (o.width ?? 1920);
  const height = o.responsive ? (o.height ?? 1080) : (o.height ?? 1080);
  const manifest = {
    vsc: { format: o.format ?? VSC_FORMAT_VERSION },
    generator: o.generator ?? "@vsc/core 1.0.0",
    title: o.title ?? "Untitled VSC Document",
    author: o.author ?? null,
    description: o.description ?? null,
    language: o.language ?? null,
    width,
    height,
    responsive: Boolean(o.responsive),
    frameRate: o.frameRate ?? 60,
    duration: o.duration === undefined ? null : o.duration, // null = live / interactive
    audio: Boolean(o.audio),
    loop: Boolean(o.loop),
    capabilities: Array.isArray(o.capabilities) ? o.capabilities.slice() : [],
    created: o.created ?? new Date().toISOString()
  };
  if (o.assetsSummary) manifest.assetsSummary = o.assetsSummary;
  if (o.assets) manifest.assets = o.assets;
  if (o.thumbnail !== undefined) manifest.thumbnail = o.thumbnail;
  for (const [k, v] of Object.entries(o.extensions ?? {})) manifest[k] = v;
  return manifest;
}

/**
 * Validate the shape of a manifest object (not the whole document).
 * Returns an array of { code, message } problems; empty array means valid.
 */
export function checkManifestShape(manifest) {
  const problems = [];
  if (!manifest || typeof manifest !== "object") {
    return [{ code: "VSC002", message: "Manifest is not a JSON object" }];
  }
  if (!manifest.vsc || typeof manifest.vsc !== "object") {
    problems.push({ code: "VSC003", message: 'Manifest is missing the required "vsc" object' });
  } else if (!Number.isInteger(manifest.vsc.format)) {
    problems.push({ code: "VSC004", message: 'Manifest "vsc.format" must be an integer' });
  } else if (manifest.vsc.format > VSC_FORMAT_VERSION) {
    problems.push({
      code: "VSC004",
      message: `Manifest declares format ${manifest.vsc.format}, newer than this tooling supports (${VSC_FORMAT_VERSION})`
    });
  }
  if (typeof manifest.title !== "string" || manifest.title.trim() === "") {
    problems.push({ code: "VSC003", message: 'Manifest is missing a non-empty "title"' });
  }
  for (const key of ["width", "height"]) {
    const v = manifest[key];
    if (!Number.isInteger(v) || v < 1 || v > 32767) {
      problems.push({ code: "VSC003", message: `Manifest "${key}" must be an integer in [1, 32767]` });
    }
  }
  if (manifest.frameRate !== undefined) {
    if (!Number.isFinite(manifest.frameRate) || manifest.frameRate < 1 || manifest.frameRate > 240) {
      problems.push({ code: "VSC033", message: 'Manifest "frameRate" must be a number in [1, 240]' });
    }
  }
  if (manifest.duration !== undefined && manifest.duration !== null) {
    if (!Number.isFinite(manifest.duration) || manifest.duration <= 0 || manifest.duration > 86400) {
      problems.push({
        code: "VSC033",
        message: 'Manifest "duration" must be a positive number of seconds (or null for live documents)'
      });
    }
  }
  return problems;
}
