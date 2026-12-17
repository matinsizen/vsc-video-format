/**
 * Verify distribution size budgets (release policy §19).
 *   - VSC Agent Plugin package: ≤ 10 MB
 *   - VSC Player installer:     ≤ 10 MB
 * Documents and rendered videos have no size restriction by design.
 * Exits non-zero (failing the release) if any budget is exceeded.
 */
import { existsSync, readdirSync, statSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LIMIT = 10 * 1024 * 1024;

const targets = [
  { label: "VSC Agent Plugin", dir: join(ROOT, "packages", "agent", "dist"), patterns: [/\.zip$/] },
  { label: "VSC Player installer", dir: join(ROOT, "packages", "player", "dist"), patterns: [/Setup-.*\.exe$/i] }
];

let failures = 0;
const rows = [];

for (const t of targets) {
  if (!existsSync(t.dir)) {
    rows.push([t.label, "MISSING", "—", "not built yet"]);
    failures++;
    continue;
  }
  const files = readdirSync(t.dir).filter((f) => t.patterns.some((p) => p.test(f)));
  if (files.length === 0) {
    rows.push([t.label, "MISSING", "—", "no matching artifact"]);
    failures++;
    continue;
  }
  for (const f of files) {
    const bytes = statSync(join(t.dir, f)).size;
    const ok = bytes <= LIMIT;
    rows.push([t.label, f, `${(bytes / 1024 / 1024).toFixed(2)} MB`, ok ? "OK" : "OVER BUDGET"]);
    if (!ok) failures++;
  }
}

console.log("Distribution size check");
console.log("=".repeat(70));
for (const [label, file, size, verdict] of rows) {
  console.log(`${label.padEnd(20)} ${String(file).padEnd(36)} ${size.padEnd(10)} ${verdict}`);
}
console.log("=".repeat(70));
console.log(`Budget: 10.00 MB per distributable (Player installer + Agent Plugin).`);

if (failures > 0) {
  console.error(`\nFAIL: ${failures} artifact(s) missing or over budget.`);
  process.exit(1);
}
console.log("SIZE CHECK OK");
