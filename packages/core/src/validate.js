/**
 * @vsc/core — document validation.
 *
 * Produces structured diagnostics (never throws on malformed documents) so
 * that agents and the Player can display actionable problems:
 *
 *   { valid, errors, warnings, infos, stats }
 *
 * Modes:
 *   "strict"   (default) — external references are errors: documents must be
 *                          fully self-contained.
 *   "extended"           — external references downgrade to warnings for
 *                          documents that deliberately load CDN libraries.
 */

import { parseDocument } from "./parse.js";
import { checkManifestShape } from "./manifest.js";
import { verifyAssetEntry, registrySummary } from "./assets.js";
import { findExternalReferences } from "./integrity.js";
import { VSC_FORMAT_VERSION, RUNTIME_SCRIPT_ID } from "./constants.js";

export function validateDocument(source, { mode = "strict", fileLabel = null } = {}) {
  const diagnostics = [];
  const add = (severity, code, message, hint = null, location = null) =>
    diagnostics.push({ severity, code, message, hint, location });

  const parsed = parseDocument(source);
  for (const p of parsed.problems) {
    add(p.severity || "error", p.code, p.message, p.hint);
  }

  const manifest = parsed.manifest;

  if (manifest) {
    for (const p of checkManifestShape(manifest)) {
      add(p.code === "VSC004" ? "error" : "error", p.code, p.message);
    }
    if (manifest.vsc && manifest.vsc.format < VSC_FORMAT_VERSION) {
      add(
        "info",
        "VSC004",
        `Document targets format ${manifest.vsc.format}; current format is ${VSC_FORMAT_VERSION}`
      );
    }
  }

  // Asset registry consistency + integrity
  const registry = parsed.registry;
  const assets = (registry && registry.assets) || {};
  const assetIds = Object.keys(assets);
  let totalOriginalBytes = 0;
  for (const id of assetIds) {
    const problems = verifyAssetEntry(assets[id]);
    for (const p of problems) {
      add("error", p.code, `Asset '${id}': ${p.message}`);
    }
    totalOriginalBytes += assets[id].originalSize || assets[id].size || 0;
    if (manifest && Array.isArray(manifest.assets)) {
      const declared = manifest.assets.find((a) => a.id === id);
      if (!declared) {
        add("warning", "VSC014", `Asset '${id}' exists in the registry but is not listed in manifest.assets`);
      }
    }
  }
  if (manifest && Array.isArray(manifest.assets)) {
    for (const declared of manifest.assets) {
      if (declared.id && !(declared.id in assets)) {
        add("error", "VSC014", `Manifest lists asset '${declared.id}' which is missing from the registry`);
      }
    }
  }

  // Self-containment
  const refs = findExternalReferences(source);
  for (const ref of refs) {
    add(
      mode === "strict" ? "error" : "warning",
      "VSC020",
      `External ${ref.kind} reference: ${ref.ref}`,
      "Embed the resource as a data URL or registry asset, or validate with mode='extended' for documents that intentionally use a CDN.",
      `offset ${ref.index}`
    );
  }

  // Runtime shim
  if (!parsed.runtimeBlock) {
    add(
      "warning",
      "VSC030",
      `Embedded runtime shim not found (missing <script id="${RUNTIME_SCRIPT_ID}">)`,
      "Without the shim the document still runs, but deterministic time control, asset decoding and offline audio rendering are unavailable. Use scaffoldDocument() or edit.injectRuntime() to add it."
    );
  } else if (parsed.runtimeVersion === "unknown") {
    add("info", "VSC031", "Runtime shim present but its version string could not be read");
  }

  // Render contract
  if (manifest && typeof manifest.duration === "number" && !parsed.runtimeBlock && !/window\.__vscRender\b/.test(source)) {
    add(
      "warning",
      "VSC070",
      "Document declares a duration but neither the runtime shim nor a window.__vscRender hook is present",
      "Timed export will fall back to approximate real-time capture."
    );
  }

  // <title>
  if (!parsed.title) {
    add("warning", "VSC032", "Document has no <title> element");
  } else if (manifest && manifest.title && parsed.title !== manifest.title) {
    add("info", "VSC034", `<title> ("${parsed.title}") differs from manifest.title ("${manifest.title}")`);
  }

  // Documents with references to assets that never get used are fine (info only)
  const stats = {
    bytes: parsed.sizes.totalBytes,
    assets: assetIds.length,
    embeddedOriginalBytes: totalOriginalBytes,
    hasRuntime: Boolean(parsed.runtimeBlock),
    hasManifest: Boolean(parsed.manifestBlock),
    hasRegistry: Boolean(parsed.registryBlock),
    externalRefs: refs.length,
    registrySummary: registrySummary(registry)
  };

  const errors = diagnostics.filter((d) => d.severity === "error");
  const warnings = diagnostics.filter((d) => d.severity === "warning");
  const infos = diagnostics.filter((d) => d.severity === "info");

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    infos,
    all: diagnostics,
    stats,
    manifest,
    parsed
  };
}

/**
 * One-line human report, handy for CLI output and agent results.
 */
export function formatDiagnostics(result, { max = 40 } = {}) {
  const label = (d) => `${d.severity.toUpperCase()} [${d.code}] ${d.message}${d.hint ? ` — ${d.hint}` : ""}`;
  const lines = result.all.slice(0, max).map(label);
  if (result.all.length > max) lines.push(`… ${result.all.length - max} more`);
  return lines;
}
