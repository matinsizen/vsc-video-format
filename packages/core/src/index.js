/**
 * @vsc/core — public API.
 *
 * Parse, validate, create, edit and serialize self-contained .vsc documents.
 * Zero runtime dependencies; works in Node (>=20) tooling. The browser-side
 * counterpart of this API is the runtime shim embedded in each document.
 */

export * from "./constants.js";
export { buildManifest, checkManifestShape } from "./manifest.js";
export {
  parseDocument,
  replaceBlockContent,
  insertIntoHead,
  insertBeforeBodyEnd,
  findScriptBlock,
  findStyleBlock,
  findMainScript
} from "./parse.js";
export {
  encodeAsset,
  decodeAssetData,
  toDataUrl,
  newRegistry,
  addToRegistry,
  removeFromRegistry,
  verifyAssetEntry,
  registrySummary,
  serializeRegistry
} from "./assets.js";
export { findExternalReferences, isSelfContained } from "./integrity.js";
export { validateDocument, formatDiagnostics } from "./validate.js";
export { createDocument, runtimeSource } from "./scaffold.js";
export {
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
} from "./edit.js";
