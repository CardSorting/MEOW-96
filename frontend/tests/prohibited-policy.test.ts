// [LAYER: UI]
import assert from "node:assert/strict";
import test from "node:test";
import {
  GALX_PROHIBITED_CATEGORIES,
  GALX_PROHIBITED_POLICY_VERSION,
} from "../src/lib/prohibited-items-policy.ts";
import { buildDynamicPageContent } from "../src/lib/storefront-policies.ts";

test("GALX Prohibited & Restricted Items Policy has 49 categories and zero eBay branding", () => {
  assert.equal(GALX_PROHIBITED_POLICY_VERSION, "2026.11-galx-4207");
  assert.equal(GALX_PROHIBITED_CATEGORIES.length, 49);

  const codes = new Set<string>();
  for (const cat of GALX_PROHIBITED_CATEGORIES) {
    assert.equal(codes.has(cat.code), false, `duplicate code ${cat.code}`);
    codes.add(cat.code);
    assert.equal(
      `${cat.code} ${cat.title} ${cat.summary}`.toLowerCase().includes("ebay"),
      false,
      `unexpected ebay mention in ${cat.code}`,
    );
  }

  for (const slug of ["prohibited", "prohibited-items", "restricted-items"]) {
    const page = buildDynamicPageContent(
      slug,
      "Aurora Studio",
      "aurora-studio",
      "Curated goods",
      "USD",
      "support@aurora.example",
      ["Home"],
    );
    assert.equal(page.title, "GALX Prohibited & Restricted Items Policy");
    assert.equal(page.sections.length, 4);
    assert.equal(
      JSON.stringify(page).toLowerCase().includes("ebay"),
      false,
      "rendered policy page must not contain ebay",
    );
  }
});
