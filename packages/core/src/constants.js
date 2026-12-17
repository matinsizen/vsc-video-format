/**
 * @vsc/core — format constants.
 *
 * A VSC document is a UTF-8 HTML5 file with the `.vsc` extension. All magic
 * strings used to locate the machine-readable sections of a document live here.
 */

export const VSC_FORMAT_VERSION = 1;

/** File extension of VSC documents. */
export const VSC_EXTENSION = ".vsc";

/** IANA-style marker for the machine-readable manifest block. */
export const MANIFEST_SCRIPT_TYPE = "application/vnd.vsc.manifest+json";

/** IANA-style marker for the embedded asset registry block. */
export const ASSETS_SCRIPT_TYPE = "application/vnd.vsc.assets+json";

/** id of the embedded runtime shim script. */
export const RUNTIME_SCRIPT_ID = "vsc-runtime";

/** id of the main document script written by scaffolding/edit tooling. */
export const MAIN_SCRIPT_ID = "vsc-main";

/** id of the main stylesheet written by scaffolding/edit tooling. */
export const STYLE_ID = "vsc-style";

/** Asset encodings supported by format version 1. */
export const ASSET_ENCODINGS = Object.freeze(["utf8", "base64", "gzip+base64"]);

/** Supported media types reported by tooling for documents. */
export const DOCUMENT_MEDIA_TYPE = "application/vnd.vsc+html";

export const MANIFEST_FIELDS = Object.freeze({
  required: Object.freeze(["vsc", "title", "width", "height"]),
  optional: Object.freeze([
    "generator",
    "author",
    "description",
    "language",
    "responsive",
    "frameRate",
    "duration",
    "audio",
    "loop",
    "capabilities",
    "assets",
    "thumbnail",
    "created"
  ])
});
