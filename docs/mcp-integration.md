# VSC MCP Integration Guide

Everything about wiring the **VSC Agent Plugin** into MCP-compatible clients.

## Server identity

| Property | Value |
| --- | --- |
| Server name | `vsc-agent-plugin` |
| Protocol | MCP, `2024-11-05`, JSON-RPC 2.0 over stdio (newline-delimited JSON) |
| Methods | `initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call` |
| Package | `@vsc/agent-mcp` (npm) — ≤ 10 MB |
| Entry | `vsc-agent-mcp` (bin) — runs until stdin closes |

## Client configurations

### Claude Desktop (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "vsc": {
      "command": "npx",
      "args": ["-y", "@vsc/agent-mcp@latest", "serve"]
    }
  }
}
```

### Generic (installed globally)

```bash
npm i -g @vsc/agent-mcp
```

```json
{ "mcpServers": { "vsc": { "command": "vsc-agent-mcp" } } }
```

### From a checkout of this repository

```json
{
  "mcpServers": {
    "vsc": {
      "command": "node",
      "args": ["/path/to/vsc/packages/agent/bin/vsc-agent-mcp.mjs"]
    }
  }
}
```

## Environment variables

| Variable | Effect |
| --- | --- |
| `VSC_BROWSER` | Absolute path to a Chromium executable; overrides auto-discovery |
| `PLAYWRIGHT_BROWSERS_PATH` | Where to look for Playwright-installed Chromium builds |
| `PATH` | FFmpeg discovery (standard lookup) |

## Tool call examples

Create, validate, iterate, render — one round-trip each:

```json
{"name": "vsc_create", "arguments": {
  "path": "outro.vsc", "title": "Outro", "width": 1080, "height": 1080,
  "duration": 5, "frameRate": 30,
  "css": "html,body{margin:0;height:100%;background:#0b1020;color:#22d3ee;display:grid;place-items:center;font:800 96px system-ui}",
  "html": "<div id='t'>0.0</div>",
  "js": "window.vsc.time.onFrame(t => document.getElementById('t').textContent = t.toFixed(1));"
}}
```

```json
{"name": "vsc_validate", "arguments": {"path": "outro.vsc"}}
```

```json
{"name": "vsc_edit", "arguments": {"path": "outro.vsc", "ops": [
  {"type": "setManifestField", "path": "duration", "value": 8},
  {"type": "setStyle", "css": "…new stylesheet…"},
  {"type": "setMainScript", "js": "…new script…"}
]}}
```

```json
{"name": "vsc_render", "arguments": {"path": "outro.vsc", "outPath": "outro.mp4", "quality": "high"}}
```

Every response is JSON with an `ok` field; failures carry `error` plus `hint` where a fix
is known. `tools/call` responses set MCP `isError` accordingly.

## Handshake example (for client authors)

```
→ {"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"client","version":"1"}}}
← {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":"2024-11-05","capabilities":{"tools":{"listChanged":false}},"serverInfo":{"name":"vsc-agent-plugin","title":"VSC Agent Plugin","version":"1.0.0"}}}
→ {"jsonrpc":"2.0","method":"notifications/initialized"}
→ {"jsonrpc":"2.0","id":2,"method":"tools/list"}
← {"jsonrpc":"2.0","id":2,"result":{"tools":[ …12 tools with JSON Schemas… ]}}
```

## Why stdio MCP (and not something else)?

- Stdio MCP is the most widely supported agent integration surface today.
- The protocol subset used here is ~200 lines of dependency-free code — keeping the
  package small (a hard ≤ 10 MB requirement) and auditable.
- HTTP adapters can wrap the same `callTool()` function; the protocol logic is isolated
  in `src/mcp.mjs` and the logic lives in `src/tools.mjs`.
