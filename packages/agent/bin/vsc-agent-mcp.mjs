#!/usr/bin/env node
/**
 * vsc-agent-mcp — MCP stdio server for the VSC Agent Plugin.
 *
 * Configure in any MCP-compatible client:
 *   { "mcpServers": { "vsc": { "command": "vsc-agent-mcp", "args": [] } } }
 */
import { attachMcpServer } from "../src/mcp.mjs";

attachMcpServer();
