/**
 * Validate every example document (used by CI).
 * Run: node scripts/validate-examples.mjs
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { validateDocument } from "@vsc/core";

const HERE = dirname(fileURLToPath(import.meta.url));
const EXAMPLES = join(HERE, "..", "examples");

const files = readdirSync(EXAMPLES).filter((f) => f.endsWith(".vsc")).sort();
if (files.length === 0) {
  console.error("No example documents found");
  process.exit(1);
}

let failures = 0;
for (const f of files) {
  const source = readFileSync(join(EXAMPLES, f), "utf8");
  const result = validateDocument(source);
  const kb = (Buffer.byteLength(source) / 1024).toFixed(0);
  if (result.valid) {
    console.log(`✔ ${f} (${kb} KB, ${result.stats.assets} assets, self-contained: ${result.stats.externalRefs === 0})`);
  } else {
    failures++;
    console.log(`✖ ${f}`);
    for (const e of result.errors) console.log(`    ${e.code}: ${e.message}`);
  }
}
console.log(failures === 0 ? `ALL ${files.length} EXAMPLES VALID` : `${failures} EXAMPLES FAILED`);
process.exit(failures === 0 ? 0 : 1);
