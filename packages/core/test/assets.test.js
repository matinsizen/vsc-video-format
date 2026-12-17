/**
 * Core tests — asset encoding / decoding / integrity.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  encodeAsset,
  decodeAssetData,
  toDataUrl,
  newRegistry,
  addToRegistry,
  removeFromRegistry,
  verifyAssetEntry,
  registrySummary,
  serializeRegistry
} from "../src/assets.js";

const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

test("text assets are stored verbatim as utf8", () => {
  const svg = "<svg xmlns='http://www.w3.org/2000/svg'><circle r='5'/></svg>";
  const e = encodeAsset(svg, { mime: "image/svg+xml" });
  assert.equal(e.encoding, "utf8");
  assert.equal(e.data, svg);
  const back = decodeAssetData(e).toString("utf8");
  assert.equal(back, svg);
  assert.equal(e.sha256, createHash("sha256").update(svg).digest("hex"));
});

test("binary assets are stored as base64 and round-trip byte-exact", () => {
  const raw = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4, 255, 0]);
  const e = encodeAsset(raw, { mime: "image/png" });
  assert.equal(e.encoding, "base64");
  assert.deepEqual(decodeAssetData(e), raw);
});

test("compressible binary assets choose gzip+base64 and round-trip", () => {
  const raw = Buffer.concat([Buffer.alloc(64 * 1024, 0x41), Buffer.from([1, 2, 3])]); // highly compressible
  const e = encodeAsset(raw, { mime: "application/octet-stream" });
  assert.equal(e.encoding, "gzip+base64");
  assert.ok(e.size < raw.length / 2, "gzip should shrink repetitive data massively");
  assert.deepEqual(decodeAssetData(e), raw);
  assert.equal(e.sha256, createHash("sha256").update(raw).digest("hex"));
});

test("already-compressed payloads stay plain base64 (no wasted gzip)", () => {
  const raw = Buffer.alloc(4096, 0x5a);
  const e = encodeAsset(raw, { mime: "image/png" });
  assert.equal(e.encoding, "base64");
});

test("forced encoding is respected", () => {
  const e = encodeAsset("plain", { mime: "text/plain", encoding: "base64" });
  assert.equal(e.encoding, "base64");
});

test("checksum verification detects corrupted payloads", () => {
  const raw = Buffer.from("payload-payload-payload");
  const e = encodeAsset(raw, { mime: "text/plain", encoding: "base64" });
  assert.deepEqual(verifyAssetEntry(e), [], "intact entry has no problems");
  const tampered = { ...e, data: Buffer.from("payload-payload-payloadX").toString("base64") };
  const problems = verifyAssetEntry(tampered);
  assert.ok(problems.some((p) => p.code === "VSC013"), "tampered payload flagged VSC013");
  const badB64 = { ...e, data: "!!!not-base64!!!" };
  assert.ok(verifyAssetEntry(badB64).some((p) => p.code === "VSC012"), "undecodable payload flagged VSC012");
  const badEncoding = { ...e, encoding: "zip+hex" };
  assert.ok(verifyAssetEntry(badEncoding).some((p) => p.code === "VSC011"));
});

test("registry add / remove / summary / serialization", () => {
  const reg = newRegistry();
  addToRegistry(reg, { id: "logo", mime: "image/svg+xml", data: "<svg/>" });
  addToRegistry(reg, { id: "shot", mime: "image/jpeg", data: Buffer.from([1, 2, 3]) });
  assert.deepEqual(registrySummary(reg).ids.sort(), ["logo", "shot"]);
  const summary = registrySummary(reg);
  assert.equal(summary.count, 2);
  removeFromRegistry(reg, "shot");
  assert.equal(registrySummary(reg).count, 1);
  assert.throws(() => addToRegistry(reg, { id: "bad id!", mime: "text/plain", data: "x" }), /asset id/);
  assert.throws(() => addToRegistry(reg, { id: "nomime", data: "x" }), /mime/);
});

test("registry serialization produces parseable, readable JSON", () => {
  const reg = newRegistry();
  addToRegistry(reg, { id: "a", mime: "text/plain", data: "aaa" });
  addToRegistry(reg, { id: "b", mime: "text/plain", data: "bbb" });
  const text = serializeRegistry(reg);
  const back = JSON.parse(text);
  assert.equal(back.assets.a.data, "aaa");
  assert.ok(text.includes('"a"'), "human-scannable structure");
  assert.ok(text.split("\n").length > 4, "multi-line output");
});

test("toDataUrl builds usable data URLs", () => {
  const url = toDataUrl(Buffer.from("hello"), "text/plain");
  assert.equal(url, "data:text/plain;base64," + Buffer.from("hello").toString("base64"));
});

test("1px PNG fixture is a real PNG", () => {
  assert.deepEqual(PNG_1PX.subarray(0, 4), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
});
