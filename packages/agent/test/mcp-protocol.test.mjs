/**
 * Agent Plugin tests — MCP protocol over stdio (real subprocess).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SERVER = fileURLToPath(new URL("../bin/vsc-agent-mcp.mjs", import.meta.url));

/** Minimal newline-JSON JSON-RPC client over the server's stdio. */
class McpClient {
  constructor() {
    this.proc = spawn(process.execPath, [SERVER], { stdio: ["pipe", "pipe", "pipe"] });
    this.buffer = "";
    this.pending = new Map();
    this.nextId = 1;
    this.proc.stdout.setEncoding("utf8");
    this.proc.stdout.on("data", (chunk) => {
      this.buffer += chunk;
      let idx;
      while ((idx = this.buffer.indexOf("\n")) >= 0) {
        const line = this.buffer.slice(0, idx).trim();
        this.buffer = this.buffer.slice(idx + 1);
        if (!line) continue;
        const msg = JSON.parse(line);
        if (msg.id !== undefined && this.pending.has(msg.id)) {
          const { resolve } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          resolve(msg);
        }
      }
    });
  }
  request(method, params = {}) {
    const id = this.nextId++;
    const promise = new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`timeout waiting for ${method}`));
        }
      }, 20000);
    });
    this.proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    return promise;
  }
  async close() {
    this.proc.stdin.end();
    await new Promise((r) => this.proc.stdout.on("close", r));
    this.proc.kill();
  }
}

test("MCP server: initialize → tools/list → tools/call round-trip", async () => {
  const client = new McpClient();
  try {
    const init = await client.request("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "test-client", version: "0.0.1" }
    });
    assert.equal(init.result.protocolVersion, "2024-11-05");
    assert.equal(init.result.serverInfo.name, "vsc-agent-plugin");
    assert.ok(init.result.capabilities.tools);

    const list = await client.request("tools/list");
    const names = list.result.tools.map((t) => t.name);
    for (const expected of ["vsc_create", "vsc_read", "vsc_inspect", "vsc_validate", "vsc_edit", "vsc_asset_add", "vsc_asset_extract", "vsc_execute", "vsc_screenshot", "vsc_preview", "vsc_render", "vsc_fix", "vsc_environment"]) {
      assert.ok(names.includes(expected), `tool ${expected} listed`);
      const t = list.result.tools.find((x) => x.name === expected);
      assert.ok(t.description && t.description.length > 20, `${expected} has a description`);
      assert.equal(t.inputSchema.type, "object");
    }

    const work = mkdtempSync(join(tmpdir(), "vsc-mcp-test-"));
    const p = join(work, "made-by-mcp.vsc");
    const created = await client.request("tools/call", {
      name: "vsc_create",
      arguments: { path: p, title: "Via MCP", width: 640, height: 360, duration: 2 }
    });
    assert.notEqual(created.result.isError, true, JSON.stringify(created).slice(0, 400));
    const payload = JSON.parse(created.result.content[0].text);
    assert.equal(payload.ok, true);
    assert.equal(payload.valid, true);
    assert.ok(existsSync(p));

    const validated = await client.request("tools/call", { name: "vsc_validate", arguments: { path: p } });
    const vpayload = JSON.parse(validated.result.content[0].text);
    assert.equal(vpayload.ok, true);
    assert.equal(vpayload.valid, true);

    const unknown = await client.request("tools/call", { name: "vsc_nope", arguments: {} });
    assert.equal(unknown.error.code, -32602);

    const badMethod = await client.request("resources/list");
    assert.equal(badMethod.error.code, -32601);
  } finally {
    await client.close();
  }
});
