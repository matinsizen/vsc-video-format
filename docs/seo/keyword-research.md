# VSC Keyword & SEO Research

Research basis for repository metadata, README wording and documentation pages.
Rule applied throughout: **only keywords that accurately describe what VSC actually
does**. No keyword stuffing, no claims about rankings we don't have.

## Primary keywords (high relevance, clear intent)

| Keyword | Intent | Where it lives |
| --- | --- | --- |
| self-contained video format | developers wanting portable visual files | README title/description, what-is-vsc |
| single-file video format | same, alternative phrasing | README, docs site title |
| HTML video generation | programmatic video from web tech | README, render guide |
| render HTML animation to MP4 | practical how-to searchers | docs/render-html-to-mp4.md |
| programmatic video creation | automation-minded developers | README capabilities |
| browser-based video rendering | pipeline-curious developers | architecture doc |
| MCP video tools / MCP server video | agent-integration searchers | mcp-integration doc, repo topics |
| AI agent video generation | agent-workflow searchers | docs/agents.md |

## Secondary keywords

- javascript video rendering, canvas to mp4, webgl to mp4
- html animation export, chromium render to video, headless chrome video export
- single file html, portable html document, self-contained html
- ffmpeg html to video, deterministic video rendering, frame-exact rendering
- electron video player, document player

## Long-tail (specific problems people search)

- "how to convert html/css/javascript animation to mp4 without screen recording"
- "render webgl animation to video deterministically"
- "single file format like svg but for video/animation"
- "mcp server that renders video for ai agents"
- "ai agent create video programmatically html"
- "embed all assets in one html file video"

## Search intent mapping

| Intent | Best page | 
| --- | --- |
| What is this thing? | `/docs/what-is-vsc.md`, docs site `what-is-vsc.html` |
| How do I do X? | `create-vsc`, `render-html-to-mp4` |
| Can my agent do it? | `agents.md`, `mcp-integration.md` |
| Is it trustworthy/compatible? | spec, tests, IMPLEMENTATION-STATUS |
| How do I install/run it? | `player.md`, README quick start |

## Competing/adjacent projects (positioning research)

| Project | Overlap | VSC difference |
| --- | --- | --- |
| Remotion (react video) | programmatic video | VSC needs no build step/framework; single-file artifact; browser-native, format-level |
| CCapture.js / html2canvas pipelines | capture web animations | VSC = full format + player + agent tooling, deterministic clock contract, CSP sandbox |
| Puppeteer screencast recipes | headless capture | VSC drives a virtual clock (frame-exact), handles audio offline-render, ships a player |
| Excalidraw/tldraw "export" | single-file artifacts | not video/animation formats |
| Interactive canvas libs (p5, three) | creation runtime | VSC is format-agnostic around them (embed the lib!) |

## GitHub repository metadata (chosen)

- **Name:** `vsc`
- **Description:** `VSC — Visual Self-Contained Computing: a single-file .vsc format (HTML/CSS/JS, all assets embedded), a Chromium-powered desktop Player with deterministic MP4/WebM export, and an MCP plugin so AI agents can create and render videos programmatically.`
- **Topics:** `video-generation`, `video-rendering`, `html`, `javascript`, `css`, `animation`, `mcp`, `mcp-server`, `ai-agents`, `self-contained`, `visual-computing`, `developer-tools`, `electron`, `chromium`, `single-file`, `webgl`, `canvas`, `ffmpeg`, `html5-animation`, `open-source`

## Docs site technical SEO checklist

- [x] Descriptive `<title>` per page (unique)
- [x] Meta description per page
- [x] Canonical URLs (relative, prepared for GitHub Pages domain)
- [x] Open Graph + Twitter card metadata
- [x] JSON-LD `SoftwareApplication` (no invented ratings/reviews)
- [x] `sitemap.xml` + `robots.txt`
- [x] Semantic headings, one `h1` per page
- [x] Mobile-friendly (single-column fluid layout, clamp() type)
- [x] Image alt text
- [x] No thin pages — every page answers a real intent with working examples

## Honesty constraints

Never claim: Google ranking position, download counts, star counts, or "used by X" without
evidence. Rankings are earned over time; this repository is *prepared* for discovery —
clear titles, real content, no games.
