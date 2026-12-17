/**
 * Build all binary brand assets from the SVG sources:
 *   branding/png/          logo-mark-{16,32,64,128,256,512}.png, format/player/agent icons,
 *                          social preview (github-preview.png 1280×640)
 *   branding/ico/          icon.ico (Player app), vsc-doc.ico (file association)
 *   packages/player/src/shell/assets/logo-mark.png   (welcome screen)
 *   packages/player/build/ icon.ico + icon.png + vsc-doc.ico (electron-builder resources)
 *   docs/preview/logo variants if needed
 *
 * Run: node scripts/build-icons.mjs
 */
import { mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SVG = join(ROOT, "branding", "svg");

const sharp = (await import("sharp")).default;

mkdirSync(join(ROOT, "branding", "png"), { recursive: true });
mkdirSync(join(ROOT, "branding", "ico"), { recursive: true });
mkdirSync(join(ROOT, "packages", "player", "src", "shell", "assets"), { recursive: true });
mkdirSync(join(ROOT, "packages", "player", "build"), { recursive: true });

/* ---------------- PNG renders ---------------- */

async function renderPng(svgPath, outPath, size) {
  const img = sharp(svgPath, { density: 96 * (size / 64) }).resize(size, size, {
    fit: "contain",
    background: { r: 0, g: 0, b: 0, alpha: 0 }
  });
  await img.png().toFile(outPath);
}

const RENDERS = [
  [join(SVG, "vsc-logo.svg"), "logo-mark", [16, 32, 64, 128, 256, 512]],
  [join(SVG, "vsc-format-icon.svg"), "format-icon", [32, 128, 256]],
  [join(SVG, "vsc-player-icon.svg"), "player-icon", [32, 128, 256, 512]],
  [join(SVG, "vsc-agent-icon.svg"), "agent-icon", [32, 128, 256]]
];

for (const [svg, name, sizes] of RENDERS) {
  for (const size of sizes) {
    await renderPng(svg, join(ROOT, "branding", "png", `${name}-${size}.png`), size);
  }
  console.log(`✔ ${name}: ${sizes.join(", ")}`);
}

// Social preview (aspect != square)
await sharp(join(ROOT, "branding", "social", "github-preview.svg"), { density: 96 * 2 })
  .resize(1280, 640)
  .png()
  .toFile(join(ROOT, "branding", "png", "github-preview.png"));
console.log("✔ github-preview.png 1280×640");

/* ---------------- ICO (PNG-in-ICO container) ---------------- */

// ICO format: 6-byte header + one directory entry (16 bytes) per image + data.
function buildIco(pngBuffers) {
  const count = pngBuffers.length;
  const headerSize = 6 + count * 16;
  let offset = headerSize;
  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(count, 4);
  let pos = 6;
  for (const { size, data } of pngBuffers) {
    header.writeUInt8(size >= 256 ? 0 : size, pos);       // width
    header.writeUInt8(size >= 256 ? 0 : size, pos + 1);   // height
    header.writeUInt8(0, pos + 2);                        // palette
    header.writeUInt8(0, pos + 3);                        // reserved
    header.writeUInt16LE(1, pos + 4);                     // color planes
    header.writeUInt16LE(32, pos + 6);                    // bits per pixel
    header.writeUInt32LE(data.length, pos + 8);
    header.writeUInt32LE(offset, pos + 12);
    offset += data.length;
    pos += 16;
  }
  return Buffer.concat([header, ...pngBuffers.map((p) => p.data)]);
}

async function pngBuffer(svgPath, size) {
  return {
    size,
    data: await sharp(svgPath, { density: 96 * (size / 64) })
      .resize(size, size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer()
  };
}

// Player app icon
const playerIco = buildIco([
  await pngBuffer(join(SVG, "vsc-player-icon.svg"), 16),
  await pngBuffer(join(SVG, "vsc-player-icon.svg"), 32),
  await pngBuffer(join(SVG, "vsc-player-icon.svg"), 48),
  await pngBuffer(join(SVG, "vsc-player-icon.svg"), 64),
  await pngBuffer(join(SVG, "vsc-player-icon.svg"), 128),
  await pngBuffer(join(SVG, "vsc-player-icon.svg"), 256)
]);
writeFileSync(join(ROOT, "branding", "ico", "icon.ico"), playerIco);

// Document file-association icon
const docIco = buildIco([
  await pngBuffer(join(SVG, "vsc-format-icon.svg"), 16),
  await pngBuffer(join(SVG, "vsc-format-icon.svg"), 32),
  await pngBuffer(join(SVG, "vsc-format-icon.svg"), 48),
  await pngBuffer(join(SVG, "vsc-format-icon.svg"), 64),
  await pngBuffer(join(SVG, "vsc-format-icon.svg"), 128),
  await pngBuffer(join(SVG, "vsc-format-icon.svg"), 256)
]);
writeFileSync(join(ROOT, "branding", "ico", "vsc-doc.ico"), docIco);
console.log("✔ icon.ico + vsc-doc.ico");

/* ---------------- Player resources ---------------- */

copyFileSync(join(ROOT, "branding", "ico", "icon.ico"), join(ROOT, "packages", "player", "build", "icon.ico"));
copyFileSync(join(ROOT, "branding", "ico", "vsc-doc.ico"), join(ROOT, "packages", "player", "build", "vsc-doc.ico"));
copyFileSync(
  join(ROOT, "branding", "png", "player-icon-512.png"),
  join(ROOT, "packages", "player", "build", "icon.png")
);
copyFileSync(
  join(ROOT, "branding", "png", "logo-mark-256.png"),
  join(ROOT, "packages", "player", "src", "shell", "assets", "logo-mark.png")
);
console.log("✔ player build resources + shell logo");

// Verify non-empty
const { statSync } = await import("node:fs");
for (const p of ["branding/ico/icon.ico", "branding/ico/vsc-doc.ico", "branding/png/github-preview.png"]) {
  const s = statSync(join(ROOT, p));
  if (s.size < 1000) throw new Error(`${p} is suspiciously small (${s.size} bytes)`);
}
console.log("ICON BUILD OK");
