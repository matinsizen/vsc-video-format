/**
 * VSC Player — end-to-end smoke test.
 *
 * Launches the real Electron app (headless via xvfb on Linux), opens a
 * generated VSC document, exports a short WebM through the deterministic
 * render pipeline, and verifies the result with ffprobe.
 *
 * Run: node test/smoke.mjs
 */
import { spawn, execSync } from "node:child_process";
import { mkdtempSync, writeFileSync, existsSync, statSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { platform } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { createDocument } from "@vsc/core";

const PLAYER_DIR = dirname(fileURLToPath(new URL("../package.json", import.meta.url)));

function electronBin() {
  const req = createRequire(join(PLAYER_DIR, "package.json"));
  let dist;
  try {
    dist = join(dirname(req.resolve("electron/package.json")), "dist");
  } catch {
    return null;
  }
  const map = { linux: "electron", darwin: "Electron.app/Contents/MacOS/Electron", win32: "electron.exe" };
  const bin = join(dist, map[platform()] || "electron");
  return existsSync(bin) ? bin : null;
}

async function main() {
  const bin = electronBin();
  if (!bin) {
    console.log("SKIP: electron binary not installed (npm i in packages/player)");
    process.exit(0);
  }

  const work = mkdtempSync(join(tmpdir(), "vsc-player-smoke-"));
  const fixture = join(work, "smoke-fixture.vsc");
  writeFileSync(
    fixture,
    createDocument({
      title: "Player Smoke Fixture",
      width: 480,
      height: 360,
      frameRate: 30,
      duration: 2,
      css: "body{margin:0;height:100vh;background:#0b1020;display:grid;place-items:center;color:#fff;font:28px system-ui}",
      html: "<div id='t'>0.00</div>",
      js: "window.vsc.time.onFrame((t) => { document.getElementById('t').textContent = t.toFixed(2); });"
    })
  );

  const out = join(work, "smoke-export.webm");
  const resultPath = join(work, "result.json");

  const args = [
    PLAYER_DIR,
    // Chromium switches must come as CLI args: the ESM app entry loads after
    // app "ready", so app.commandLine.appendSwitch() would be too late.
    "--no-sandbox",
    "--disable-gpu",
    "--vsc-smoke",
    "--doc", fixture,
    "--out", out,
    "--result", resultPath,
    "--format", "webm",
    "--seconds", "2"
  ];

  // Headless Linux: start our own Xvfb (xvfb-run needs xauth, which is often absent).
  let xvfb = null;
  let env = { ...process.env, ELECTRON_ENABLE_LOGGING: "0" };
  let cmd = bin;
  let cmdArgs = args;
  if (process.platform === "linux" && !process.env.DISPLAY) {
    xvfb = spawn("Xvfb", [":99", "-screen", "0", "1280x800x24", "-nolisten", "tcp"]);
    await new Promise((r) => setTimeout(r, 800));
    env = { ...env, DISPLAY: ":99" };
  }

  console.log("launching electron…");
  const proc = spawn(cmd, cmdArgs, {
    cwd: PLAYER_DIR,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    detached: process.platform !== "win32"
  });
  let output = "";
  proc.stdout.on("data", (d) => (output += d.toString()));
  proc.stderr.on("data", (d) => (output += d.toString()));

  const killTree = () => {
    try { process.kill(-proc.pid, "SIGKILL"); } catch { try { proc.kill("SIGKILL"); } catch {} }
  };

  const code = await new Promise((resolve) => {
    const killer = setTimeout(() => {
      console.error("SMOKE TIMEOUT after 240s");
      killTree();
      resolve(-1);
    }, 240000);
    proc.on("exit", (c) => {
      clearTimeout(killer);
      resolve(c);
    });
  });
  if (xvfb) {
    try { xvfb.kill("SIGTERM"); } catch { /* gone */ }
  }

  console.log("electron exit code:", code);
  if (output.trim()) console.log("last output:\n" + output.split(/\r?\n/).slice(-12).join("\n"));

  if (code !== 0) {
    console.error("SMOKE FAILED (non-zero exit)");
    process.exit(1);
  }

  const result = JSON.parse(readFileSync(resultPath, "utf8"));
  console.log("result:", JSON.stringify(result, null, 2));
  if (!result.ok) {
    console.error("SMOKE FAILED (result.ok false)");
    process.exit(1);
  }
  if (!existsSync(out) || statSync(out).size < 2000) {
    console.error("SMOKE FAILED (output missing or too small)");
    process.exit(1);
  }
  if (!result.steps.hasRuntime) {
    console.error("SMOKE FAILED (document runtime did not start)");
    process.exit(1);
  }

  const probe = JSON.parse(
    execSync(`ffprobe -v error -select_streams v:0 -show_entries stream=width,height,codec_name:format=duration -of json "${out}"`, { encoding: "utf8" })
  );
  const stream = probe.streams[0];
  console.log("probe:", JSON.stringify(stream), "duration:", probe.format.duration);
  const checks = {
    "width=480": stream.width === 480,
    "height=360": stream.height === 360,
    "codec=vp9": stream.codec_name === "vp9",
    "duration≈2s": Math.abs(parseFloat(probe.format.duration) - 2) < 0.5
  };
  let ok = true;
  for (const [name, passed] of Object.entries(checks)) {
    console.log(`  ${passed ? "✔" : "✖"} ${name}`);
    ok = ok && passed;
  }
  if (!ok) {
    console.error("SMOKE FAILED (probe checks)");
    process.exit(1);
  }
  console.log("SMOKE OK — Player opened a document and exported verified WebM");
  process.exit(0);
}

main().catch((err) => {
  console.error("SMOKE ERROR:", err);
  process.exit(1);
});
