/**
 * VSC Player — vscdoc:// protocol.
 *
 * Documents are served to the Player's sandboxed web contents through a
 * custom, privileged scheme. This gives us three things ordinary file:// cannot:
 *
 *   1. Isolation — documents load from a dedicated origin with a strict CSP
 *      that blocks every external network request (self-containment is
 *      enforced at runtime, not just linted).
 *   2. Render-mode injection — window.__VSC_RENDER_MODE__ is inserted before
 *      any document script runs, enabling deterministic, frame-exact export.
 *   3. No filesystem surface — the renderer only ever sees bytes we hand it.
 *
 * The scheme's privileges are registered in bootstrap.cjs (before app ready);
 * this module owns the handler and the document registry.
 */

import electron from "electron";
const { protocol } = electron;
import { readFileSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";

const CSP = [
  "default-src 'none'",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self' 'unsafe-inline' data: blob:",
  "font-src 'self' data: blob:",
  "connect-src 'self' data: blob:",
  "worker-src 'self' data: blob:",
  "frame-src 'self' data: blob:"
].join("; ");

const docs = new Map(); // token -> { path, renderMode, bytes }

export function registerDocument(path, { renderMode = null } = {}) {
  const token = randomBytes(9).toString("base64url");
  const bytes = readFileSync(path);
  docs.set(token, { path, renderMode, bytes });
  return token;
}

export function releaseDocument(token) {
  docs.delete(token);
}

export function activeDocumentCount() {
  return docs.size;
}

export function attachVscdocHandler() {
  protocol.handle("vscdoc", (request) => {
    const url = new URL(request.url);
    const token = url.host;
    const entry = docs.get(token);
    if (!entry) {
      return new Response("VSC document session not found (it may have been released)", {
        status: 404,
        headers: { "content-type": "text/plain; charset=utf-8" }
      });
    }
    let html = entry.bytes.toString("utf8");
    if (entry.renderMode) {
      const injection = `<script>window.__VSC_RENDER_MODE__=${JSON.stringify(entry.renderMode)};</script>`;
      if (/<head[^>]*>/i.test(html)) {
        html = html.replace(/<head([^>]*)>/i, `<head$1>${injection}`);
      } else {
        html = injection + html;
      }
    }
    return new Response(html, {
      status: 200,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "content-security-policy": CSP,
        "cache-control": "no-store",
        "x-vsc-document": entry.path
      }
    });
  });
}

/** Stable short hash for logs/status display (never security relevant). */
export function shortHash(text) {
  return createHash("sha256").update(text).digest("hex").slice(0, 8);
}
