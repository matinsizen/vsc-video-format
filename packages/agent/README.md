# @vsc/agent-mcp — VSC Agent Plugin

MCP server and CLI that let AI coding agents work directly with **VSC documents**
(self-contained `.vsc` visual computing files): create, read, inspect, validate, edit,
embed assets, execute headlessly, screenshot deterministically, and render to MP4/WebM.

Part of the [VSC ecosystem](https://github.com/matinsizen/vsc-video-format).

## Install

```bash
npm i -g @vsc/agent-mcp
```

MCP client configuration:

```json
{ "mcpServers": { "vsc": { "command": "vsc-agent-mcp" } } }
```

No npm? Use the zip distribution from
[Releases](https://github.com/matinsizen/vsc-video-format/releases) — it vendors everything:

```bash
unzip vsc-agent-plugin-*.zip
node vsc-agent-plugin/bin/vsc-agent-mcp.mjs
```

Package size: **≤ 10 MB** (enforced in CI). It never downloads a browser or FFmpeg at
runtime; it discovers what is on the machine and reports precisely what is missing.

## Tools

See [TOOLS.md](TOOLS.md) for schemas and examples. Short list:

`vsc_create` · `vsc_read` · `vsc_inspect` · `vsc_validate` · `vsc_edit` ·
`vsc_asset_add` · `vsc_asset_extract` · `vsc_execute` · `vsc_screenshot` ·
`vsc_render` · `vsc_fix` · `vsc_environment`

## Environment

| Capability | Needs | Auto-discovery |
| --- | --- | --- |
| File tools (create/edit/validate/…) | Node ≥ 20 | — |
| execute / screenshot | Chromium-based browser | system Chrome/Chromium/Edge, Playwright cache, `$VSC_BROWSER` |
| render | the above + FFmpeg | `PATH` + well-known locations |

## CLI (no MCP required)

```bash
vsc-agent validate clip.vsc
vsc-agent execute clip.vsc --seconds 1
vsc-agent screenshot clip.vsc --time 2 --out frame.png
vsc-agent render clip.vsc --out clip.mp4 --quality good
vsc-agent environment
```

## Documentation

- [How agents create and render videos](https://github.com/matinsizen/vsc-video-format/blob/main/docs/agents.md)
- [MCP integration guide](https://github.com/matinsizen/vsc-video-format/blob/main/docs/mcp-integration.md)
- [Format specification](https://github.com/matinsizen/vsc-video-format/blob/main/docs/spec/VSC-FORMAT-SPEC.md)

MIT licensed. The package contains no telemetry, no network calls of its own, and no
credentials.
