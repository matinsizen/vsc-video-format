#!/usr/bin/env node
/**
 * vsc-agent — command line interface for the VSC Agent Plugin.
 * Thin wrapper around the same handlers the MCP tools use.
 *
 *   vsc-agent serve                     start the MCP stdio server
 *   vsc-agent create <file> [opts]      create a .vsc document
 *   vsc-agent inspect <file>            structural summary
 *   vsc-agent validate <file> [--extended]
 *   vsc-agent fix <file>
 *   vsc-agent execute <file> [--seconds 1]
 *   vsc-agent screenshot <file> --time 2 --out frame.png
 *   vsc-agent preview <file> [--out preview.html]   instant browser preview
 *   vsc-agent render <file> --out video.mp4 [--quality good]
 *   vsc-agent environment
 */
import { attachMcpServer } from "../src/mcp.mjs";
import { callTool } from "../src/tools.mjs";
import { parseArgs } from "node:util";

const [, , command = "help", ...rest] = process.argv;

function argValue(flag, args) {
  const i = args.indexOf(flag);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : undefined;
}
function argNumber(flag, args, fallback) {
  const v = argValue(flag, args);
  return v === undefined ? fallback : Number(v);
}

async function main() {
  const file = rest.find((a) => !a.startsWith("--"));

  switch (command) {
    case "serve":
      attachMcpServer();
      return;

    case "create": {
      if (!file) return usage("create <file> [--title T] [--width 1920] [--height 1080] [--duration 10]");
      const result = await callTool("vsc_create", {
        path: file,
        title: argValue("--title", rest) ?? "Untitled VSC Document",
        width: argNumber("--width", rest, 1920),
        height: argNumber("--height", rest, 1080),
        frameRate: argNumber("--frame-rate", rest, 60),
        duration: argValue("--duration", rest) ? argNumber("--duration", rest, 10) : undefined
      });
      console.log(JSON.stringify(result, null, 2));
      break;
    }
    case "inspect":
    case "validate":
    case "fix": {
      if (!file) return usage(`${command} <file>`);
      const tool = command === "inspect" ? "vsc_inspect" : command === "validate" ? "vsc_validate" : "vsc_fix";
      const result = await callTool(tool, { path: file, mode: rest.includes("--extended") ? "extended" : "strict" });
      console.log(JSON.stringify(result, null, 2));
      process.exitCode = result.valid === false ? 2 : 0;
      break;
    }
    case "execute": {
      if (!file) return usage("execute <file> [--seconds 1] [--width 1280] [--height 720]");
      const result = await callTool("vsc_execute", {
        path: file,
        seconds: argNumber("--seconds", rest, 1),
        width: argNumber("--width", rest, 1280),
        height: argNumber("--height", rest, 720)
      });
      console.log(JSON.stringify(result, null, 2));
      process.exitCode = result.ok === false ? 2 : result.result?.pageErrors?.length ? 2 : 0;
      break;
    }
    case "screenshot": {
      if (!file) return usage("screenshot <file> [--time 0] [--out frame.png] [--width 1280] [--height 720]");
      const result = await callTool("vsc_screenshot", {
        path: file,
        time: argNumber("--time", rest, 0),
        width: argNumber("--width", rest, 1280),
        height: argNumber("--height", rest, 720),
        outPath: argValue("--out", rest)
      });
      console.log(JSON.stringify(result, null, 2));
      process.exitCode = result.ok === false ? 2 : 0;
      break;
    }
    case "preview": {
      if (!file) return usage("preview <file> [--out watch-me.html]");
      const result = await callTool("vsc_preview", {
        path: file,
        outPath: argValue("--out", rest)
      });
      console.log(JSON.stringify(result, null, 2));
      process.exitCode = result.ok === false ? 2 : 0;
      break;
    }
    case "render": {
      if (!file) return usage("render <file> --out video.mp4 [--format mp4|webm] [--quality draft|good|high] [--duration S] [--width W] [--height H] [--frame-rate N]");
      const result = await callTool("vsc_render", {
        path: file,
        outPath: argValue("--out", rest),
        format: argValue("--format", rest),
        quality: argValue("--quality", rest),
        duration: argValue("--duration", rest) ? argNumber("--duration", rest, undefined) : undefined,
        width: argValue("--width", rest) ? argNumber("--width", rest, undefined) : undefined,
        height: argValue("--height", rest) ? argNumber("--height", rest, undefined) : undefined,
        frameRate: argValue("--frame-rate", rest) ? argNumber("--frame-rate", rest, undefined) : undefined
      });
      console.log(JSON.stringify(result, null, 2));
      process.exitCode = result.ok === false ? 2 : 0;
      break;
    }
    case "environment": {
      console.log(JSON.stringify(await callTool("vsc_environment"), null, 2));
      break;
    }
    default:
      usage();
  }
}

function usage(cmd) {
  const header = `VSC Agent Plugin CLI — tools for AI agents working with .vsc documents`;
  console.error(
    [
      header,
      cmd ? `\nUsage: vsc-agent ${cmd}` : "\nRun 'vsc-agent help <command>' style usage via: vsc-agent <command> (no args prints this help).",
      "",
      "Commands:",
      "  serve                          start the MCP stdio server",
      "  create <file> [--title …]      create a minimal .vsc document",
      "  inspect <file>                 structural summary",
      "  validate <file> [--extended]   coded diagnostics",
      "  fix <file>                     auto-repair common issues",
      "  execute <file> [--seconds 1]   headless smoke run",
      "  screenshot <file> [--time T]   deterministic frame capture",
      "  preview <file> [--out f.html]  instant browser preview (no render)",
      "  render <file> --out video.mp4  deterministic video export",
      "  environment                    browser/ffmpeg availability"
    ].join("\n")
  );
  if (cmd) process.exitCode = 2;
}

main().catch((err) => {
  console.error("vsc-agent:", err.message || err);
  process.exitCode = 1;
});
