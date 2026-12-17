/**
 * VSC Agent Plugin — MCP (Model Context Protocol) server over stdio.
 *
 * Implements the subset of the MCP spec an agent client needs:
 *   initialize / notifications/initialized / ping / tools/list / tools/call
 *   (protocol version 2024-11-05, newline-delimited JSON-RPC 2.0 on stdio)
 *
 * Zero framework dependencies — the protocol surface is small and this keeps
 * the distributable package well under its size budget.
 */

import { createInterface } from "node:readline";
import { TOOLS, callTool } from "./tools.mjs";

const PROTOCOL_VERSION = "2024-11-05";
const SERVER_INFO = { name: "vsc-agent-plugin", title: "VSC Agent Plugin", version: "1.0.0" };

export function createServerHandlers({ logger = null } = {}) {
  const tools = TOOLS.map((t) => ({
    name: t.name,
    title: t.title,
    description: t.description,
    inputSchema: t.inputSchema
  }));

  const toolNames = tools.map((t) => t.name);

  async function handleMessage(message) {
    if (!message || typeof message !== "object") return null;
    const isNotification = message.id === undefined || message.id === null;
    switch (message.method) {
      case "initialize":
        return respond(message, {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER_INFO
        });
      case "notifications/initialized":
      case "notifications/cancelled":
        return null; // notifications get no response
      case "ping":
        return respond(message, {});
      case "tools/list":
        return respond(message, { tools });
      case "tools/call": {
        const { name, arguments: args } = message.params || {};
        if (!name || !toolNames.includes(name)) {
          return respondError(message, -32602, `Unknown tool '${name ?? ""}'. Available: ${toolNames.join(", ")}`);
        }
        const result = await callTool(name, args ?? {});
        const text = JSON.stringify(result, null, 2);
        return respond(message, {
          content: [{ type: "text", text }],
          isError: result.ok === false
        });
      }
      default:
        if (!isNotification) {
          return respondError(message, -32601, `Method not found: ${message.method}`);
        }
        return null;
    }
  }

  function respond(message, result) {
    return { jsonrpc: "2.0", id: message.id, result };
  }
  function respondError(message, code, errorMessage) {
    return { jsonrpc: "2.0", id: message.id, error: { code, message: errorMessage } };
  }

  return { handleMessage, tools, toolNames, serverInfo: SERVER_INFO, protocolVersion: PROTOCOL_VERSION };
}

/**
 * Attach the MCP server to a Node stream pair (stdin/stdout by default).
 * Returns a close() function.
 */
export function attachMcpServer({ input = process.stdin, output = process.stdout, logger = null } = {}) {
  const { handleMessage } = createServerHandlers({ logger });
  const rl = createInterface({ input, terminal: false });
  let closed = false;

  const send = (obj) => {
    if (closed || !obj) return;
    output.write(JSON.stringify(obj) + "\n");
  };

  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let message;
    try {
      message = JSON.parse(trimmed);
    } catch {
      send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error: not JSON" } });
      return;
    }
    try {
      const response = await handleMessage(message);
      send(response);
    } catch (err) {
      if (message && message.id !== undefined) {
        send({ jsonrpc: "2.0", id: message.id, error: { code: -32603, message: String(err.message || err) } });
      }
      if (logger) logger(`internal error: ${err}`);
    }
  });
  rl.on("close", () => { closed = true; });

  return {
    close() {
      closed = true;
      rl.close();
    }
  };
}
