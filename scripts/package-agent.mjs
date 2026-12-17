/**
 * Package the VSC Agent Plugin for distribution.
 *
 * Produces:
 *   packages/agent/dist/vsc-agent-plugin-<version>.zip
 *
 * Contents: package.json, bin/, src/, README/TOOLS docs and a vendored copy of
 * @vsc/core under vendor/core/ (so the zip works without npm). The package must
 * stay under 10 MB — verified by scripts/verify-sizes.mjs.
 */
import { mkdirSync, cpSync, writeFileSync, readFileSync, existsSync, readdirSync, statSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const AGENT = join(ROOT, "packages", "agent");
const CORE = join(ROOT, "packages", "core");
const DIST = join(AGENT, "dist");
const STAGE = join(DIST, "stage");

const pkg = JSON.parse(readFileSync(join(AGENT, "package.json"), "utf8"));
const version = pkg.version;

rmSync(DIST, { recursive: true, force: true });
mkdirSync(join(STAGE, "vsc-agent-plugin"), { recursive: true });
const out = join(STAGE, "vsc-agent-plugin");

// Application files
cpSync(join(AGENT, "bin"), join(out, "bin"), { recursive: true });
cpSync(join(AGENT, "src"), join(out, "src"), { recursive: true });
for (const f of ["package.json", "README.md", "TOOLS.md"]) {
  if (existsSync(join(AGENT, f))) cpSync(join(AGENT, f), join(out, f));
}

// Vendored @vsc/core (dependency-free) placed where Node module resolution
// finds it, so the archive runs without npm install.
mkdirSync(join(out, "node_modules", "@vsc"), { recursive: true });
cpSync(join(CORE, "src"), join(out, "node_modules", "@vsc", "core"), { recursive: true });
writeFileSync(
  join(out, "node_modules", "@vsc", "core", "package.json"),
  JSON.stringify(
    {
      name: "@vsc/core",
      version: JSON.parse(readFileSync(join(CORE, "package.json"), "utf8")).version,
      type: "module",
      main: "./index.js",
      exports: { ".": "./index.js", "./runtime": "./runtime/runtime-shim.js" }
    },
    null,
    2
  )
);

// Install notes
writeFileSync(
  join(out, "INSTALL.txt"),
  [
    "VSC Agent Plugin — installation",
    "================================",
    "",
    "Option A — npm (recommended for MCP clients):",
    "    npm i -g @vsc/agent-mcp",
    "",
    "Option B — this archive (no npm):",
    "    unzip vsc-agent-plugin-<version>.zip",
    "    node vsc-agent-plugin/bin/vsc-agent-mcp.mjs        # MCP stdio server",
    "    node vsc-agent-plugin/bin/vsc-agent.mjs --help     # CLI",
    "",
    "Point your MCP client at the server command:",
    '    { "mcpServers": { "vsc": { "command": "node",',
    '      "args": ["…/vsc-agent-plugin/bin/vsc-agent-mcp.mjs"] } } }',
    "",
    "Optional capabilities:",
    "    headless Chromium (system Chrome/Chromium/Edge or `npx playwright install chromium`)",
    "      → vsc_execute / vsc_screenshot / vsc_render",
    "    FFmpeg on PATH → vsc_render",
    "",
    "See TOOLS.md for the full tool reference and README.md for docs."
  ].join("\n")
);

// zip
const zipName = `vsc-agent-plugin-${version}.zip`;
const zipPath = join(DIST, zipName);
rmSync(zipPath, { force: true });
execFileSync("zip", ["-qr", zipPath, "vsc-agent-plugin"], { cwd: STAGE });

const bytes = statSync(zipPath).size;
const sha = createHash("sha256").update(readFileSync(zipPath)).digest("hex");

// size guard: the hard 10 MB budget from the release policy
if (bytes > 10 * 1024 * 1024) {
  console.error(`FAIL: ${zipName} is ${(bytes / 1024 / 1024).toFixed(2)} MB — exceeds the 10 MB budget`);
  process.exit(1);
}

console.log(`✔ ${zipName}`);
console.log(`  ${(bytes / 1024).toFixed(0)} KB — within the 10 MB budget`);
console.log(`  sha256 ${sha}`);

writeFileSync(
  join(DIST, `${zipName}.sha256`),
  `${sha}  ${zipName}\n`
);

rmSync(STAGE, { recursive: true, force: true });
console.log("PACKAGE OK");
