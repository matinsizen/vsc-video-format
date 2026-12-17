# VSC Agent Plugin — How AI Agents Create and Render Videos

The **VSC Agent Plugin** (`@vsc/agent-mcp`) turns any MCP-compatible AI agent into a VSC
studio. The agent writes HTML/CSS/JS the way it writes any code — the plugin supplies the
format awareness, validation, execution and rendering.

## Design goals

- **Standard protocol.** MCP (Model Context Protocol) over stdio, JSON-RPC 2.0. No
  proprietary APIs, no lock-in to one agent product.
- **Structure-aware.** Tools understand the VSC anatomy (manifest / registry / runtime /
  main script) — edits are targeted, not whole-file regenerations.
- **Actionable diagnostics.** Coded problems (`VSCnnn`) with hints, so an agent can fix its
  own output in one loop.
- **Full workflow, no GUI.** Create → embed → validate → execute → screenshot → preview →
  render, entirely headless.

## The 13 tools

| Tool | Purpose |
| --- | --- |
| `vsc_create` | Create a document (manifest + shim + your html/css/js + assets), validated on write |
| `vsc_read` | Structure summary and/or a specific section's source |
| `vsc_inspect` | Cheap metadata: manifest, asset list, runtime version, size |
| `vsc_validate` | Full diagnostics (`strict` / `extended`) |
| `vsc_edit` | Targeted ops: `setManifestField`, `setStyle`, `setMainScript`, `setBodyMarkup`, `appendScript` |
| `vsc_asset_add` | Embed an asset (text or base64; encoding auto-chosen or forced) |
| `vsc_asset_extract` | Decode an embedded asset to a file or inline |
| `vsc_execute` | Headless smoke run: console, page errors, runtime errors, capability probe |
| `vsc_screenshot` | One deterministic frame at time `t` (PNG, file or base64) |
| `vsc_preview` | Instant playable preview: self-contained `<name>.preview.html` for ANY browser — no Chromium/FFmpeg needed |
| `vsc_render` | Full video export: MP4/WebM + offline audio |
| `vsc_fix` | Auto-repair: missing manifest/shim/title |
| `vsc_environment` | Browser + FFmpeg availability report (always `canPreview: true`) |

## Typical agent workflow

```
user request
   → agent designs the visual (any style — no templates)
   → vsc_create { title, width, height, duration, html, css, js }
   → vsc_validate            (fix loops until green)
   → vsc_execute             (catch runtime errors early)
   → vsc_screenshot t=…      (self-review the look)
   → vsc_edit                (iterate: replace style/script blocks)
   → vsc_preview             (instant playable preview for the user — no render required)
   → vsc_render { outPath }  (frame-exact MP4/WebM)
   → deliver file
```

Because `vsc_edit` operations splice spans in place, iteration is cheap: the agent never
regenerates a document to change one stylesheet.

## Installation

### Claude Desktop / any MCP client

```json
{
  "mcpServers": {
    "vsc": { "command": "npx", "args": ["-y", "@vsc/agent-mcp@latest", "serve"] }
  }
}
```

Or install globally:

```bash
npm i -g @vsc/agent-mcp
# client config:
{ "mcpServers": { "vsc": { "command": "vsc-agent-mcp" } } }
```

From this repository (development):

```bash
npm install
node packages/agent/bin/vsc-agent-mcp.mjs          # serve
node packages/agent/bin/vsc-agent.mjs validate file.vsc
```

### Runtime requirements

| Capability | Needs | Missing it means |
| --- | --- | --- |
| create/read/edit/validate/fix/assets | Node ≥ 20 (nothing else) | — |
| **preview** | **nothing beyond Node** — produces a self-contained HTML that plays in any browser | — |
| execute / screenshot | headless Chromium (system Chrome, Chromium, Edge, or Playwright's build) + `puppeteer-core` | tools return a structured "browser not found" diagnostic |
| render | the above + FFmpeg on PATH | `vsc_environment` reports exactly what is missing |

`puppeteer-core` ships as an optional dependency; no browser is downloaded by this package
(it stays under its 10 MB budget). Point `VSC_BROWSER` at any Chromium executable, or run
`npx playwright install chromium` for a zero-config setup.

## Non-MCP agents

Everything is also a plain CLI:

```bash
vsc-agent create clip.vsc --title "Clip" --duration 6
vsc-agent validate clip.vsc
vsc-agent execute clip.vsc --seconds 1
vsc-agent screenshot clip.vsc --time 2 --out frame.png
vsc-agent preview clip.vsc            # → clip.preview.html, plays in any browser
vsc-agent render clip.vsc --out clip.mp4
vsc-agent environment
```

and a JavaScript API — the MCP server itself is a thin wrapper over
`callTool(name, args)` from `@vsc/agent-mcp/src/tools.mjs`.

## Compatibility

Verified: the MCP surface is exercised by automated tests (real JSON-RPC over stdio:
initialize → tools/list → tools/call) and every tool has schema-driven inputs and
structured JSON outputs. The server implements `initialize`, `ping`, `tools/list`,
`tools/call` (protocol `2024-11-05`). Clients implementing that subset — including Claude
Desktop, Cline, Continue, Cursor and open-source MCP SDK clients — are expected to work;
the [compatibility matrix](IMPLEMENTATION-STATUS.md) separates verified from expected.

## Package size

The distributable package is **≤ 10 MB by design** (verified automatically before each
release). No bundled browser, no bundled FFmpeg — the plugin discovers them at runtime and
says so honestly when they are missing.
