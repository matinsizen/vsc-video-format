/**
 * @vsc/core — single-file integrity.
 *
 * The defining property of VSC is self-containment: one physical file, no
 * external dependencies at runtime. This module scans a document for anything
 * that would reach out to the network or the filesystem when executed.
 *
 * Matching is intentionally conservative (it reports *candidates* with exact
 * locations) so agents can review and fix each hit. Purely local references
 * (#anchors, data:, blob:, vscdoc:, about:) are always allowed.
 */

const ALLOWED_URL_SCHEMES = ["data:", "blob:", "about:", "javascript:", "vscdoc:", "asset:"];

function isAllowedRef(ref) {
  const r = (ref || "").trim().toLowerCase();
  if (r.startsWith("#") || r === "") return true;
  return ALLOWED_URL_SCHEMES.some((s) => r.startsWith(s));
}

/**
 * Find potential external references in a document source.
 * @returns [{ index, kind, match, ref, context }]
 */
export function findExternalReferences(source) {
  const hits = [];
  const seen = new Set();

  const patterns = [
    // resource attributes: src / href / srcset / poster
    {
      re: /\b(src|href|poster)\s*=\s*("([^"]*)"|'([^']*)')/gi,
      ref: (m) => m[3] ?? m[4],
      kind: "attribute"
    },
    {
      re: /\bsrcset\s*=\s*("([^"]*)"|'([^']*)')/gi,
      ref: (m) => (m[2] ?? m[3]).split(",").map((s) => s.trim().split(/\s+/)[0]).join(", "),
      kind: "attribute"
    },
    // CSS url(...)
    {
      re: /url\(\s*(['"]?)([^)'"]+)\1\s*\)/g,
      ref: (m) => m[2],
      kind: "css-url",
      skip: (source, m) =>
        // already reported by the css-import pattern above
        /@import\s*(url\s*)?$/.test(source.slice(Math.max(0, m.index - 20), m.index))
    },
    // CSS @import "..." or @import url("...")
    {
      re: /@import\s+(?:url\s*\(\s*)?(['"])([^'"]+)\1\s*\)?/g,
      ref: (m) => m[2],
      kind: "css-import"
    },
    // JS: fetch("..."), new URL("..."), import("...")
    {
      re: /\b(fetch|import|XMLHttpRequest\.open)\s*\(\s*(['"`])([^'"`]+)\2/g,
      ref: (m) => m[3],
      kind: "js-network"
    },
    // JS: WebSocket / EventSource
    {
      re: /\b(new\s+(?:WebSocket|EventSource|Worker|SharedWorker))\s*\(\s*(['"`])([^'"`]+)\2/g,
      ref: (m) => m[3],
      kind: "js-network"
    }
  ];

  for (const { re, ref, kind, skip } of patterns) {
    let m;
    while ((m = re.exec(source)) !== null) {
      if (skip && skip(source, m)) continue;
      const r = ref(m);
      if (r === undefined || r === null) continue;
      for (const part of r.split(/,\s*/)) {
        const candidate = part.trim();
        if (!candidate || isAllowedRef(candidate)) continue;
        if (/^(https?:)?\/\//i.test(candidate) || /^https?:/i.test(candidate)) {
          const key = kind + ":" + candidate;
          if (!seen.has(key)) {
            seen.add(key);
            hits.push({
              index: m.index,
              kind,
              ref: candidate,
              match: m[0].length > 120 ? m[0].slice(0, 120) + "…" : m[0]
            });
          }
          break;
        }
      }
    }
  }
  return hits;
}

/**
 * Convenience: true when the document contains no external references.
 */
export function isSelfContained(source) {
  return findExternalReferences(source).length === 0;
}
