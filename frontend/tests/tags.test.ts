// [LAYER: UI]
import assert from "node:assert/strict";
import test from "node:test";
import {
  computeTagOverlapScore,
  normalizeTag,
  normalizeTags,
  parseTagInputString,
  suggestTagsFromText,
} from "../src/lib/tags.ts";

test("normalizeTag enforces canonical lowercase kebab-case and rejects noise/control chars", () => {
  assert.equal(normalizeTag("  #Lo-Fi Beats! "), "lo-fi-beats");
  assert.equal(normalizeTag("Procreate_Brushes"), "procreate-brushes");
  assert.equal(normalizeTag("a"), null);
  assert.equal(normalizeTag("general"), null);
  assert.equal(normalizeTag("bad\u0000tag"), null);
});

test("normalizeTags deduplicates preserving order and enforces max count", () => {
  const res = normalizeTags(["#Synthwave", "synthwave", "Limited Edition", "all", "Vinyl"], 3);
  assert.deepEqual(res, ["synthwave", "limited-edition", "vinyl"]);
});

test("parseTagInputString splits comma and newline pasted tag lists", () => {
  const res = parseTagInputString("lo-fi, #Gift Idea\nhandmade; lo-fi");
  assert.deepEqual(res, ["lo-fi", "gift-idea", "handmade"]);
});

test("suggestTagsFromText extracts hashtags, category, and curated vocabulary without duplicates", () => {
  const suggested = suggestTagsFromText(
    "Limited edition #synthwave ambient soundtrack with procreate cover art",
    "audio",
    ["synthwave"],
    6,
  );
  assert.ok(!suggested.includes("synthwave"), "already-present tags are skipped");
  assert.ok(suggested.includes("audio"));
  assert.ok(suggested.includes("limited-edition"));
  assert.ok(suggested.includes("ambient"));
});

test("computeTagOverlapScore ranks shared-tag items higher", () => {
  const high = computeTagOverlapScore(["lo-fi", "stems", "audio"], ["lo-fi", "stems"]);
  const low = computeTagOverlapScore(["lo-fi", "stems", "audio"], ["ceramics"]);
  assert.ok(high.score > low.score);
  assert.deepEqual(high.shared, ["lo-fi", "stems"]);
});
