// [LAYER: UI]
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  buildAnalyticsPagePath,
  GA_MEASUREMENT_ID,
  sanitizeAnalyticsSearch,
  shouldSkipGaTracking,
} from "../src/lib/analytics.ts";

test("GA4 configuration uses Measurement ID G-541C6XYWPZ and is wired into index.html", () => {
  assert.equal(GA_MEASUREMENT_ID, "G-541C6XYWPZ");
  const indexHtml = fs.readFileSync(
    path.resolve(import.meta.dirname, "../index.html"),
    "utf8",
  );
  assert.match(indexHtml, /googletagmanager\.com\/gtag\/js\?id=G-541C6XYWPZ/);
  assert.match(indexHtml, /gtag\('config',\s*'G-541C6XYWPZ',\s*\{\s*send_page_view:\s*false\s*\}\)/);
});

test("GA4 helper strips sensitive tokens and skips platform admin and unconsented storefront routes", () => {
  assert.equal(shouldSkipGaTracking("/galx/admin"), true);
  assert.equal(shouldSkipGaTracking("/galx/admin/audit"), true);
  assert.equal(shouldSkipGaTracking("/store/qa-test-store"), true);
  assert.equal(shouldSkipGaTracking("/store/qa-test-store/products/item-1"), true);
  assert.equal(shouldSkipGaTracking("/alternatives/litellm"), false);
  assert.equal(shouldSkipGaTracking("/"), false);

  assert.equal(
    sanitizeAnalyticsSearch("?utm_source=google&token=secret123&tab=signup&order_token=abc"),
    "?utm_source=google&tab=signup",
  );
  assert.equal(
    buildAnalyticsPagePath("/console/auth", "?tab=signup&code=oauth_code"),
    "/console/auth?tab=signup",
  );
});
