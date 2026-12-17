/**
 * Integration test — VSC Player smoke test as a node:test wrapper.
 * Spawns the real Electron app under Xvfb (Linux CI / this sandbox) and
 * verifies the exported WebM with ffprobe. Skips when Electron is absent.
 */
import { test } from "node:test";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

test("VSC Player end-to-end (open → deterministic export → ffprobe)", { timeout: 320000 }, async (t) => {
  const electronPkg = join(ROOT, "node_modules", "electron", "package.json");
  if (!existsSync(electronPkg)) {
    t.skip("electron not installed");
    return;
  }
  await new Promise((resolve) => {
    const proc = spawn("node", ["test/smoke.mjs"], { cwd: join(ROOT, "packages", "player"), stdio: "inherit" });
    proc.on("exit", (code) => {
      if (code !== 0) throw new Error("player smoke failed with exit code " + code);
      resolve();
    });
  });
});
