/**
 * Build the VSC documentation website (docs/site/).
 * Static, responsive, SEO-optimized pages with per-page meta descriptions,
 * Open Graph/Twitter cards, JSON-LD, sitemap.xml and robots.txt.
 * Run: node scripts/build-site.mjs
 */
import { mkdirSync, writeFileSync, copyFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const OUT = join(ROOT, "docs", "site");
mkdirSync(OUT, { recursive: true });

// Canonical URL is filled by Pages deployment; use a relative-friendly placeholder
const CANON = "https://matinsizen.github.io/vsc/";

const CSS = `
:root{--ink:#0b1020;--ink2:#121a3a;--line:#263159;--text:#eef2ff;--muted:#8ea0d0;--accent:#6366f1;--accent2:#22d3ee}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:var(--ink);color:var(--text);font:16px/1.7 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:var(--accent2);text-decoration:none}a:hover{text-decoration:underline}
.wrap{max-width:980px;margin:0 auto;padding:0 clamp(16px,4vw,32px)}
header.site{position:sticky;top:0;background:rgba(11,16,32,.92);backdrop-filter:blur(8px);border-bottom:1px solid var(--line);z-index:9}
header.site .wrap{display:flex;align-items:center;gap:16px;height:60px}
.logo{display:flex;align-items:center;gap:10px;font-weight:800;font-size:18px;color:var(--text)}
.logo svg{width:26px;height:26px}
nav.top{margin-left:auto;display:flex;gap:clamp(10px,2vw,22px);font-size:14px;flex-wrap:wrap}
nav.top a{color:var(--muted)}
nav.top a:hover{color:var(--text)}
.hero{padding:clamp(40px,8vw,88px) 0 clamp(28px,5vw,48px);background:radial-gradient(1100px 480px at 50% -8%,rgba(99,102,241,.16),transparent 60%)}
h1{font-size:clamp(30px,6vw,54px);line-height:1.12;margin:0 0 14px;letter-spacing:-.02em}
.sub{color:var(--muted);font-size:clamp(15px,2vw,19px);max-width:760px}
.cta{display:flex;gap:12px;margin-top:26px;flex-wrap:wrap}
.btn{display:inline-block;padding:12px 22px;border-radius:10px;font-weight:700;font-size:15px}
.btn.primary{background:linear-gradient(135deg,var(--accent),#8b5cf6);color:#fff}
.btn.ghost{border:1px solid var(--line);color:var(--text)}
section{padding:clamp(28px,5vw,56px) 0;border-top:1px solid rgba(38,49,89,.5)}
h2{font-size:clamp(22px,3.4vw,32px);margin:0 0 16px}
h3{font-size:19px;margin:26px 0 8px}
p{margin:10px 0;max-width:76ch}
ul,ol{padding-left:22px;max-width:76ch}
li{margin:6px 0}
code,pre{font-family:ui-monospace,"Cascadia Code",Menlo,Consolas,monospace;font-size:.92em}
code{background:var(--ink2);border:1px solid var(--line);border-radius:6px;padding:1px 7px}
pre{background:var(--ink2);border:1px solid var(--line);border-radius:12px;padding:16px 18px;overflow-x:auto}
pre code{background:none;border:none;padding:0}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));gap:16px}
.card{background:var(--ink2);border:1px solid var(--line);border-radius:14px;padding:20px}
.card h3{margin-top:0}
.card p{color:var(--muted);font-size:14.5px}
table{border-collapse:collapse;width:100%;font-size:14.5px;margin:14px 0}
th,td{border:1px solid var(--line);padding:9px 12px;text-align:left}
th{background:var(--ink2)}
.tablewrap{overflow-x:auto}
img.preview{width:100%;height:auto;border-radius:12px;border:1px solid var(--line)}
footer.site{border-top:1px solid var(--line);padding:26px 0;color:var(--muted);font-size:13.5px}
.badges{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}
.badge{font-size:12px;border:1px solid var(--line);border-radius:999px;padding:4px 12px;color:var(--muted)}
`;

const LOGO_SVG = `<svg viewBox="0 0 512 512" aria-hidden="true"><rect x="16" y="16" width="480" height="480" rx="112" fill="#171F42"/><path d="M148 168 H 236" stroke="#6366F1" stroke-width="30" stroke-linecap="round"/><path d="M148 168 V 256" stroke="#6366F1" stroke-width="30" stroke-linecap="round"/><path d="M364 344 H 276" stroke="#22D3EE" stroke-width="30" stroke-linecap="round"/><path d="M364 344 V 256" stroke="#22D3EE" stroke-width="30" stroke-linecap="round"/><path d="M226 206 L 306 256 L 226 306 Z" fill="url(#g)"/><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6366F1"/><stop offset="1" stop-color="#22D3EE"/></linearGradient></defs></svg>`;

function page({ path, title, description, keywords, body, breadcrumb = null }) {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<meta name="keywords" content="${keywords}">
<link rel="canonical" href="${CANON}${path === "index.html" ? "" : path}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="VSC">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:image" content="${CANON}assets/github-preview.png">
<meta property="og:url" content="${CANON}${path === "index.html" ? "" : path}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${CANON}assets/github-preview.png">
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect x='2' y='2' width='60' height='60' rx='14' fill='%23171F42'/%3E%3Cpath d='M22 26 H 32' stroke='%236366F1' stroke-width='5' stroke-linecap='round'/%3E%3Cpath d='M42 38 H 32' stroke='%2322D3EE' stroke-width='5' stroke-linecap='round'/%3E%3Cpath d='M26 24 L 38 32 L 26 40 Z' fill='%234F7BE8'/%3E%3C/svg%3E">
<script type="application/ld+json">
${JSON.stringify({
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "VSC — Visual Self-Contained Computing",
  applicationCategory: "DeveloperApplication",
  operatingSystem: "Windows 10/11 (Player), any (Node.js)",
  description,
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  license: "https://opensource.org/licenses/MIT",
  url: CANON
}, null, 1)}
</script>
<style>${CSS}</style>
</head>
<body>
<header class="site"><div class="wrap">
  <a class="logo" href="index.html">${LOGO_SVG}<span>VSC</span></a>
  <nav class="top">
    <a href="what-is-vsc.html">What is VSC</a>
    <a href="render-html-to-mp4.html">Render to MP4</a>
    <a href="ai-agents-video.html">AI Agents</a>
    <a href="format-spec.html">Spec</a>
    <a href="https://github.com/matinsizen/vsc-video-format">GitHub ↗</a>
  </nav>
</div></header>
<main>
${breadcrumb ? `<div class="wrap" style="padding-top:14px;color:var(--muted);font-size:13.5px">${breadcrumb}</div>` : ""}
${body}
</main>
<footer class="site"><div class="wrap">
  VSC — Visual Self-Contained Computing · open source under the MIT License ·
  <a href="https://github.com/matinsizen/vsc-video-format">github.com/matinsizen/vsc-video-format</a>
</div></footer>
</body>
</html>`;
  writeFileSync(join(OUT, path), html);
  console.log("✔", path);
}

const README_LINK = "https://github.com/matinsizen/vsc-video-format#readme";

/* --------------------------------------------- index */
page({
  path: "index.html",
  title: "VSC — Self-Contained Video & Visual Document Format (.vsc) | HTML/CSS/JS in one file",
  description:
    "VSC is an open single-file visual computing format: HTML, CSS, JavaScript and every asset embedded in one .vsc file. Play it in a dedicated Chromium-powered player, render it to MP4/WebM deterministically, and let AI agents build videos through MCP.",
  keywords: "self-contained video format, single-file video format, html video generation, mcp video tools, ai agent video",
  body: `
<div class="hero"><div class="wrap">
  <h1>One file. Any visual.<br>HTML, CSS, JS — and every asset — in a single <code>.vsc</code> document.</h1>
  <p class="sub">VSC is an open format for <strong>computational visual media</strong>: animations, simulations,
  3D scenes, data stories, interactive documents and video-like content. Files are plain, readable
  HTML — fully self-contained, fully inspectable, renderable to standard video, and agent-friendly.</p>
  <div class="cta">
    <a class="btn primary" href="https://github.com/matinsizen/vsc-video-format/releases">Get VSC Player</a>
    <a class="btn ghost" href="what-is-vsc.html">What is VSC?</a>
    <a class="btn ghost" href="ai-agents-video.html">For AI agents</a>
  </div>
  <div class="badges">
    <span class="badge">MIT licensed</span><span class="badge">MCP 2024-11-05</span><span class="badge">MP4 · WebM export</span><span class="badge">Chromium runtime</span><span class="badge">≤ 10 MB installers</span>
  </div>
</div></div>

<section><div class="wrap">
  <h2>Three products, one format</h2>
  <div class="grid">
    <div class="card"><h3>📘 VSC Format</h3><p>A <code>.vsc</code> file is UTF-8 HTML with a small manifest,
    an embedded asset registry (with SHA-256 integrity and gzip compression) and an embedded runtime.
    No proprietary language, no compiler, no asset folders — it runs in any browser.</p></div>
    <div class="card"><h3>▶️ VSC Player</h3><p>A dedicated desktop runtime powered by Chromium. Sandbox and strict CSP
    keep documents isolated with zero network access. Export any document to
    <strong>MP4 or WebM</strong> — offscreen, at the exact target resolution, frame by frame.</p></div>
    <div class="card"><h3>🤖 VSC Agent Plugin</h3><p>Twelve MCP tools that turn any AI coding agent into a visual studio:
    create, validate, edit, execute, screenshot and render — headless, deterministic, with coded diagnostics.</p></div>
  </div>
</div></section>

<section><div class="wrap">
  <h2>See it running</h2>
  <p>Real frames from real <code>.vsc</code> documents (captured deterministically by the render pipeline):</p>
  <div class="grid">
    <div><img class="preview" src="preview/01-hello-vsc.png" alt="Preview of the Hello VSC intro animation document"></div>
    <div><img class="preview" src="preview/02-particle-flow.png" alt="Preview of the particle flow field canvas document"></div>
    <div><img class="preview" src="preview/04-nebula-webgl.png" alt="Preview of the raymarched WebGL nebula document"></div>
    <div><img class="preview" src="preview/05-soundwave.png" alt="Preview of the synthesized audio waveform document"></div>
  </div>
  <p>Each example is one file you can open in a text editor. Downloads live in the
  <a href="https://github.com/matinsizen/vsc-video-format/tree/main/examples">examples directory</a>.</p>
</div></section>

<section><div class="wrap">
  <h2>How rendering works</h2>
  <p>VSC does not screen-record. The player drives the document's virtual clock
  (<code>vsc.__step</code>) frame by frame in a hidden window at the <em>target</em> resolution,
  captures every frame, and pipes them to FFmpeg. The result is deterministic: the same
  document always produces the same frames, at 480p or 4K.
  <a href="render-html-to-mp4.html">How HTML/JS animations become MP4 →</a></p>
</div></section>

<section><div class="wrap">
  <h2>Start in two minutes</h2>
  <pre><code># validate and render an example without installing anything
npx @vsc/agent-mcp render https://github.com/matinsizen/vsc-video-format/raw/main/examples/01-hello-vsc.vsc --out hello.mp4</code></pre>
  <p>Or read <a href="what-is-vsc.html">What is VSC?</a> and build your first document by hand —
  it is just HTML.</p>
</div></section>`
});

/* --------------------------------------------- what-is */
page({
  path: "what-is-vsc.html",
  title: "What Is VSC? The Self-Contained Visual Computing Format Explained",
  description:
    "VSC explained: why a single-file HTML/CSS/JS document format with embedded assets beats both frozen video files and fragile project folders — for humans and for AI agents.",
  keywords: "what is vsc, self-contained html document, programmable visual documents, single file animation format",
  breadcrumb: '<a href="index.html">VSC</a> › What is VSC',
  body: `<div class="wrap">
  <h1>What is VSC?</h1>
  <p><strong>VSC (Visual Self-Contained Computing)</strong> is an open document format for content
  that is computed — animations, simulations, interactive scenes, data stories and video-like
  media — stored as <strong>one plain HTML file</strong> with every asset embedded inside it.</p>
  <h2>The problem it solves</h2>
  <p>Traditional video formats store finished pixels: nothing inside an MP4 is editable or computable.
  Web projects express anything, but as fragile folders of loose files. VSC takes the second
  superpower and packs it into the first convenience: <strong>a single portable file that still
  contains live, editable logic</strong>.</p>
  <h2>What a .vsc file contains</h2>
  <ol>
    <li>A <strong>manifest</strong> — title, size, frame rate, duration, capabilities (JSON in a script tag).</li>
    <li>An <strong>asset registry</strong> — every embedded image/audio/font/model, with mime type,
        encoding (<code>utf8</code>, <code>base64</code>, <code>gzip+base64</code>) and a SHA-256 checksum.</li>
    <li>An embedded <strong>runtime</strong> — a deterministic clock, asset decoding and an offline audio hook.</li>
    <li>Your readable <strong>HTML, CSS and JavaScript</strong>.</li>
  </ol>
  <h2>What it is not</h2>
  <ul>
    <li>Not a new programming language — it is HTML/CSS/JS with conventions.</li>
    <li>Not a template system — no whitelist of allowed visual styles, ever.</li>
    <li>Not an editor — the Player executes documents; you author them in editors or agents.</li>
  </ul>
  <h2>Next steps</h2>
  <ul>
    <li><a href="https://github.com/matinsizen/vsc-video-format/blob/main/docs/create-vsc.md">Create your first document</a></li>
    <li><a href="render-html-to-mp4.html">Render an animation to MP4</a></li>
    <li><a href="format-spec.html">The full format specification</a></li>
  </ul>
</div>`
});

/* --------------------------------------------- render */
page({
  path: "render-html-to-mp4.html",
  title: "Render HTML & JavaScript Animations to MP4 — Deterministic, Frame-Exact | VSC",
  description:
    "How to render HTML/CSS/JS animations to MP4 or WebM without screen recording: VSC drives a virtual clock in headless Chromium, captures every frame at the target resolution and encodes with FFmpeg.",
  keywords: "render html to mp4, javascript video rendering, headless chrome video export, canvas to mp4, webgl to mp4, browser-based video rendering",
  breadcrumb: '<a href="index.html">VSC</a> › Render HTML to MP4',
  body: `<div class="wrap">
  <h1>How to render HTML/JS animations to MP4 (without screen recording)</h1>
  <p>Screen capture gives you whatever the window happens to show, at whatever pace the
  machine manages. VSC's pipeline is different: the <strong>animation clock is driven by the
  renderer</strong>, not by the wall clock.</p>
  <h2>The pipeline</h2>
  <pre><code>document (.vsc)
   │  loaded into a hidden Chromium window at W×H
   │  window.__VSC_RENDER_MODE__ injected before scripts run
   ▼
for each frame f:
   vsc.__step(f · 1000 / fps)   ← virtual clock, frame-exact
   capture frame
   ▼
FFmpeg ──► MP4 (H.264) / WebM (VP9)   + lossless offline audio</code></pre>
  <h2>Three ways to run it</h2>
  <h3>1. VSC Player (desktop)</h3>
  <p>Open a document, press <code>Ctrl+E</code>, choose format/resolution/fps/duration/quality,
  render. Progress is per-frame; cancel any time.</p>
  <h3>2. CLI (headless)</h3>
  <pre><code>npx @vsc/agent-mcp render my-video.vsc --out out.mp4 --quality good</code></pre>
  <h3>3. MCP tool (AI agents)</h3>
  <pre><code>{"name": "vsc_render", "arguments": {"path": "my-video.vsc", "outPath": "out.mp4"}}</code></pre>
  <h2>Requirements</h2>
  <ul>
    <li>Animation driven by the document's clock (<code>vsc.time</code> / <code>onFrame</code>) — not <code>Date.now()</code>.</li>
    <li>A duration in the manifest, or an explicit duration at export.</li>
    <li>FFmpeg on PATH (both the Player and the CLI detect it and tell you exactly what to install).</li>
    <li>For audio: the document registers its graph via <code>vsc.audio.defineOffline</code> —
        it is then rendered losslessly through <code>OfflineAudioContext</code> and muxed in.</li>
  </ul>
  <h2>Why deterministic matters</h2>
  <p>60 fps × 10 s is exactly 600 captured frames — on any machine. The same document
  renders byte-consistently, which makes it testable, reproducible and CI-friendly.
  The full guide (including troubleshooting) lives in
  <a href="https://github.com/matinsizen/vsc-video-format/blob/main/docs/render-html-to-mp4.md">the repository docs</a>.</p>
</div>`
});

/* --------------------------------------------- agents */
page({
  path: "ai-agents-video.html",
  title: "AI Agent Video Generation — MCP Server & Tools | VSC Agent Plugin",
  description:
    "The VSC Agent Plugin gives AI coding agents 12 MCP tools to create, validate, edit, execute and render self-contained .vsc video documents — the complete agent workflow, headless.",
  keywords: "ai agent video generation, mcp video tools, mcp server video, ai video tools, agent-driven video production",
  breadcrumb: '<a href="index.html">VSC</a> › AI Agents',
  body: `<div class="wrap">
  <h1>AI agents that create and render videos</h1>
  <p>Agents write code well; they cannot hand-edit pixels. VSC makes code the source of truth
  for video — and the <strong>VSC Agent Plugin</strong> exposes the whole pipeline as MCP tools.</p>
  <h2>The 12 tools</h2>
  <div class="grid">
    <div class="card"><h3>Create & understand</h3><p><code>vsc_create</code>, <code>vsc_read</code>,
    <code>vsc_inspect</code>, <code>vsc_validate</code> — schema-driven creation and coded diagnostics.</p></div>
    <div class="card"><h3>Edit & embed</h3><p><code>vsc_edit</code> (targeted span edits),
    <code>vsc_asset_add</code> / <code>vsc_asset_extract</code> — iterate without regenerating.</p></div>
    <div class="card"><h3>Verify & render</h3><p><code>vsc_execute</code> (headless smoke run),
    <code>vsc_screenshot</code> (deterministic frame), <code>vsc_render</code> (MP4/WebM),
    <code>vsc_fix</code>, <code>vsc_environment</code>.</p></div>
  </div>
  <h2>The workflow</h2>
  <pre><code>user request
 → vsc_create { title, size, duration, html, css, js }
 → vsc_validate          (fix loop until green)
 → vsc_execute           (catch runtime errors early)
 → vsc_screenshot t=…    (self-review the look)
 → vsc_edit              (iterate on style/script)
 → vsc_render            (frame-exact MP4/WebM)
 → deliver</code></pre>
  <h2>Wire it up</h2>
  <pre><code>{ "mcpServers": { "vsc": { "command": "npx", "args": ["-y", "@vsc/agent-mcp@latest", "serve"] } } }</code></pre>
  <p>Works with any MCP-compatible client (protocol 2024-11-05 over stdio). No MCP support?
  Every tool is also a CLI command (<code>vsc-agent …</code>). Full guide:
  <a href="https://github.com/matinsizen/vsc-video-format/blob/main/docs/mcp-integration.md">MCP integration</a>.</p>
  <h2>Honest capability reporting</h2>
  <p><code>vsc_environment</code> reports exactly which browser and FFmpeg were discovered.
  Missing pieces produce structured errors with fix hints — never silent failure, never
  fake success.</p>
</div>`
});

/* --------------------------------------------- spec */
page({
  path: "format-spec.html",
  title: "VSC File Format Specification v1.0 — Manifest, Assets, Time Contract",
  description:
    "The official VSC 1.0 format specification: document anatomy, manifest fields, asset registry encodings, the deterministic render contract, self-containment rules and diagnostic codes.",
  keywords: "vsc file format specification, single file format spec, html document format, deterministic rendering contract",
  breadcrumb: '<a href="index.html">VSC</a> › Format spec',
  body: `<div class="wrap">
  <h1>VSC Format Specification — v1.0</h1>
  <p>Status: <strong>Stable</strong> · normative source:
  <a href="https://github.com/matinsizen/vsc-video-format/blob/main/docs/spec/VSC-FORMAT-SPEC.md">VSC-FORMAT-SPEC.md</a>.
  This page is the summary; the repository spec is authoritative.</p>
  <h2>Anatomy</h2>
  <pre><code>&lt;!DOCTYPE html&gt;
&lt;html&gt;&lt;head&gt;
  &lt;script type="application/vnd.vsc.manifest+json"&gt;{ … }&lt;/script&gt;
  &lt;script type="application/vnd.vsc.assets+json"&gt;{ … }&lt;/script&gt;  &lt;!-- optional --&gt;
  &lt;script id="vsc-runtime"&gt;/*! VSC Runtime … */&lt;/script&gt;        &lt;!-- recommended --&gt;
&lt;/head&gt;&lt;body&gt; … &lt;script id="vsc-main"&gt;…&lt;/script&gt;&lt;/body&gt;&lt;/html&gt;</code></pre>
  <h2>Manifest (required fields)</h2>
  <div class="tablewrap"><table>
    <tr><th>Field</th><th>Meaning</th></tr>
    <tr><td><code>vsc.format</code></td><td>Format version (1)</td></tr>
    <tr><td><code>title</code></td><td>Non-empty title</td></tr>
    <tr><td><code>width / height</code></td><td>Canonical render size (px)</td></tr>
    <tr><td><code>frameRate</code></td><td>Export frame rate (default 60)</td></tr>
    <tr><td><code>duration</code></td><td>Seconds, or <code>null</code> = live/interactive</td></tr>
  </table></div>
  <h2>Asset encodings</h2>
  <ul>
    <li><code>utf8</code> — text payloads verbatim (SVG, JSON, GLSL, OBJ…)</li>
    <li><code>base64</code> — binary payloads (PNG, JPEG, WOFF2, MP4 clips…)</li>
    <li><code>gzip+base64</code> — compressed binaries, decoded via <code>DecompressionStream</code></li>
  </ul>
  <p>Every entry carries <code>mime</code>, <code>size</code> and a SHA-256 checksum of the decoded
  bytes, so corruption is detectable.</p>
  <h2>Deterministic render contract</h2>
  <p>The host sets <code>window.__VSC_RENDER_MODE__</code> before scripts run and advances frames
  with <code>vsc.__step(t)</code>; the runtime re-drives <code>requestAnimationFrame</code> from that
  virtual clock, so any document — including ones using raw rAF — renders frame-exactly.
  Audio is rendered by the document through <code>OfflineAudioContext</code>.</p>
  <h2>Self-containment</h2>
  <p>External references are validation <strong>errors</strong> (strict mode) and are blocked at
  runtime by the Player's CSP. <code>data:</code>, <code>blob:</code> and <code>vscdoc:</code> are allowed.</p>
  <h2>Diagnostics</h2>
  <p>All tooling reports coded problems (<code>VSC001</code>…<code>VSC070</code>) with fix hints —
  the full table is in the
  <a href="https://github.com/matinsizen/vsc-video-format/blob/main/docs/spec/VSC-FORMAT-SPEC.md#10-diagnostics-codes">spec</a>.</p>
</div>`
});

/* --------------------------------------------- install */
page({
  path: "player-install.html",
  title: "VSC Player Installation — Windows Installer, .vsc File Association",
  description:
    "Install VSC Player on Windows: bootstrap installer (≤10 MB), .vsc file association, dedicated icons, keyboard-driven playback, deterministic video export. Development setup on any OS.",
  keywords: "vsc player installation, vsc file association, open vsc file, single file video player, document player download",
  breadcrumb: '<a href="index.html">VSC</a> › Install',
  body: `<div class="wrap">
  <h1>Install VSC Player</h1>
  <h2>Windows</h2>
  <ol>
    <li>Download <code>VSC-Player-Setup-1.0.0.exe</code> from
        <a href="https://github.com/matinsizen/vsc-video-format/releases">Releases</a> and verify the SHA-256.</li>
    <li>Run the setup — it downloads the Chromium runtime during installation (shown as progress).</li>
    <li>Double-click any <code>.vsc</code> file: it opens in VSC Player with a dedicated document icon.</li>
  </ol>
  <p>The uninstaller removes the association cleanly.</p>
  <h2>macOS / Linux (from source)</h2>
  <pre><code>git clone https://github.com/matinsizen/vsc-video-format &amp;&amp; cd vsc
npm install
npm run player:start</code></pre>
  <h2>Using the Player</h2>
  <ul>
    <li><code>Space</code> play/pause · <code>R</code> restart · <code>←/→</code> seek · <code>F11</code> presentation</li>
    <li><code>Ctrl+E</code> export — MP4/WebM at any resolution, frame-exact</li>
    <li><code>Ctrl+O</code> open · drag &amp; drop · double-click via file association</li>
  </ul>
  <p>Documents run sandboxed with a strict CSP: no network, no Node, no filesystem —
  just the document, executing like a browser tab.</p>
</div>`
});

/* --------------------------------------------- sitemap + robots */
const PAGES = ["", "what-is-vsc.html", "render-html-to-mp4.html", "ai-agents-video.html", "format-spec.html", "player-install.html"];
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${PAGES.map((p) => `  <url><loc>${CANON}${p}</loc><changefreq>weekly</changefreq><priority>${p === "" ? "1.0" : "0.8"}</priority></url>`).join("\n")}
</urlset>
`;
writeFileSync(join(OUT, "sitemap.xml"), sitemap);
writeFileSync(
  join(OUT, "robots.txt"),
  `User-agent: *\nAllow: /\n\nSitemap: ${CANON}sitemap.xml\n`
);

// copy images the pages reference
mkdirSync(join(OUT, "assets"), { recursive: true });
mkdirSync(join(OUT, "preview"), { recursive: true });
if (existsSync(join(ROOT, "branding", "png", "github-preview.png"))) {
  copyFileSync(join(ROOT, "branding", "png", "github-preview.png"), join(OUT, "assets", "github-preview.png"));
}
const previewDir = join(ROOT, "docs", "preview");
if (existsSync(previewDir)) {
  for (const f of ["01-hello-vsc.png", "02-particle-flow.png", "04-nebula-webgl.png", "05-soundwave.png"]) {
    const p = join(previewDir, f);
    if (existsSync(p)) copyFileSync(p, join(OUT, "preview", f));
  }
}

console.log("SITE OK — docs/site/ + sitemap.xml + robots.txt");
