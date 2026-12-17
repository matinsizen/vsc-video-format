/**
 * VSC Agent Plugin — instant browser preview.
 *
 * Wraps a .vsc document into a single self-contained preview HTML file. The
 * document source is embedded (base64 — the alphabet can never contain
 * "</script") and executed inside a sandboxed iframe on an opaque origin
 * (allow-scripts, no same-origin, so documents get no network and no storage).
 *
 * Opening the file in ANY browser plays the document — no headless Chromium,
 * no puppeteer, no FFmpeg, no render pipeline. This is a live preview, not the
 * deterministic export (vsc_render / renderer.mjs own that path).
 */

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function diagHtml(diagnostics) {
  const items = [];
  for (const d of diagnostics.errors ?? []) {
    items.push(["err", d]);
  }
  for (const d of diagnostics.warnings ?? []) {
    items.push(["warn", d]);
  }
  if (items.length === 0) {
    return '<div class="diag ok">Validation passed — no errors, no warnings.</div>';
  }
  return items
    .map(([cls, d]) => {
      const text =
        typeof d === "string"
          ? d
          : [d.code, d.message].filter(Boolean).join(" — ") + (d.hint ? ` · hint: ${d.hint}` : "");
      return `<div class="diag ${cls}">${esc(text)}</div>`;
    })
    .join("\n");
}

function infoGrid(manifest, stats, fileName) {
  const cells = [
    ["Title", manifest?.title],
    ["Author", manifest?.author],
    [
      "Size",
      manifest?.width && manifest?.height
        ? `${manifest.width} × ${manifest.height}${manifest.responsive ? " (responsive)" : ""}`
        : null
    ],
    [
      "Duration",
      manifest
        ? manifest.duration == null
          ? "live / interactive"
          : `${manifest.duration} s @ ${manifest.frameRate || 60} fps`
        : null
    ],
    ["Capabilities", Array.isArray(manifest?.capabilities) && manifest.capabilities.length ? manifest.capabilities.join(", ") : null],
    ["Assets", stats && stats.assets ? String(stats.assets) : null],
    ["Document", fileName ? `${fileName} (${(stats?.bytes ?? 0).toLocaleString("en-US")} bytes)` : null]
  ];
  return cells
    .filter(([, v]) => v)
    .map(
      ([label, value]) =>
        `<div class="infoitem"><b>${esc(label)}</b>${esc(value)}</div>`
    )
    .join("\n");
}

/**
 * @param {object} options
 * @param {string} options.sourceBase64  base64 of the UTF-8 .vsc source
 * @param {string|null} options.docTitle manifest title (may be null)
 * @param {string} options.fileName     document file name (display only)
 * @param {object} options.validation   { valid, errors, warnings, manifest, stats }
 * @returns {string} complete standalone preview HTML
 */
export function buildPreviewHtml({ sourceBase64, docTitle, fileName, bytes, validation }) {
  const manifest = validation?.manifest ?? null;
  const stats = validation?.stats ?? null;
  const title = docTitle || fileName || "VSC document";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} — VSC Preview</title>
<style>
:root{--ink:#0b1020;--ink2:#121a3a;--line:#263159;--text:#eef2ff;--muted:#8ea0d0;--accent:#6366f1;--accent2:#22d3ee}
*{box-sizing:border-box}
body{margin:0;background:var(--ink);color:var(--text);font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.wrap{max-width:1080px;margin:0 auto;padding:clamp(14px,3vw,28px)}
header{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;margin-bottom:6px}
h1{font-size:clamp(18px,3vw,24px);margin:0}
header .file{color:var(--muted);font-size:13.5px}
.playerbar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:14px 0 10px}
.pbtn{border:1px solid var(--line);background:var(--ink2);color:var(--text);border-radius:8px;padding:8px 16px;font-size:14px;cursor:pointer;font-family:inherit}
.pbtn:hover{border-color:var(--accent)}
.pbtn.warn{color:#fca5a5}
.stagebox{position:relative;background:#05070f;border:1px solid var(--line);border-radius:14px;overflow:hidden;aspect-ratio:16/9}
.stagebox iframe{width:100%;height:100%;border:0;display:block;background:#05070f}
.infolist{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(200px,100%),1fr));gap:10px;margin:16px 0}
.infoitem{background:var(--ink2);border:1px solid var(--line);border-radius:10px;padding:10px 14px;font-size:14px}
.infoitem b{display:block;color:var(--muted);font-weight:600;font-size:12px;text-transform:uppercase;letter-spacing:.06em}
.diag{font-size:14px;border-radius:10px;padding:10px 14px;margin:8px 0;border:1px solid var(--line)}
.diag.err{border-color:#7f1d1d;background:rgba(127,29,29,.15);color:#fecaca}
.diag.warn{border-color:#78350f;background:rgba(120,53,15,.13);color:#fcd34d}
.diag.ok{border-color:#14532d;background:rgba(20,83,45,.15);color:#bbf7d0}
.note{color:var(--muted);font-size:13.5px;margin-top:14px}
.note a{color:var(--accent2)}
</style>
</head>
<body>
<div class="wrap">
  <header>
    <h1>▶ ${esc(title)}</h1>
    <span class="file">${esc(fileName ?? "")}${bytes ? ` · ${(bytes / 1024).toFixed(1)} KB` : ""} · VSC live preview</span>
  </header>
  <div class="playerbar">
    <button class="pbtn" id="btnRun">↻ Run again</button>
    <button class="pbtn warn" id="btnStop">■ Stop</button>
    <button class="pbtn" id="btnFs">⛶ Fullscreen</button>
  </div>
  <div class="stagebox" id="stage"><iframe id="frame" title="VSC document preview" sandbox="allow-scripts allow-pointer-lock allow-modals allow-popups-to-escape-sandbox"></iframe></div>
  <div class="infolist">
${infoGrid(manifest, stats, fileName)}
  </div>
  <div id="diagnostics">
${diagHtml(validation ?? {})}
  </div>
  <p class="note">Live preview inside a sandboxed iframe (no network, no storage). This is <strong>not</strong> the
  deterministic render — for frame-exact MP4/WebM use <code>vsc_render</code>. Part of the
  <a href="https://github.com/matinsizen/vsc-video-format">VSC project</a>.</p>
</div>
<script type="application/octet-stream" id="vsc-preview-data">${sourceBase64}</script>
<script>
(function(){
  "use strict";
  var b64 = document.getElementById("vsc-preview-data").textContent.trim();
  var bin = atob(b64);
  var buf = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  var src = new TextDecoder().decode(buf);
  var frame = document.getElementById("frame");
  var stage = document.getElementById("stage");
  function run(){ frame.srcdoc = src; }
  function stop(){ frame.removeAttribute("srcdoc"); frame.src = "about:blank"; }
  document.getElementById("btnRun").addEventListener("click", run);
  document.getElementById("btnStop").addEventListener("click", stop);
  document.getElementById("btnFs").addEventListener("click", function(){
    if (stage.requestFullscreen) stage.requestFullscreen();
  });
  run();
})();
</script>
</body>
</html>
`;
}
