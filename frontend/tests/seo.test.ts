// [LAYER: UI]
import test from "node:test";
import assert from "node:assert/strict";
import {
  INDEX_ROBOTS,
  buildBreadcrumbJsonLd,
  buildDiscoverDetailSeo,
  canonicalizeSeoPath,
  resolveRouteSeoMeta,
} from "../src/lib/seo.ts";

test("resolveRouteSeoMeta marks public routes indexable and transactional/private routes noindex", () => {
  const home = resolveRouteSeoMeta("/");
  assert.equal(home.robots, INDEX_ROBOTS);
  assert.equal(home.canonicalPath, "/");

  const discover = resolveRouteSeoMeta("/discover/");
  assert.equal(discover.robots, INDEX_ROBOTS);
  assert.equal(discover.canonicalPath, "/discover");

  const store = resolveRouteSeoMeta("/store/acme-studio/products/prod_1");
  assert.equal(store.robots, INDEX_ROBOTS);
  assert.equal(store.ogType, "product");
  assert.ok(store.title.includes("acme-studio"));

  for (const priv of [
    "/store/acme-studio/cart",
    "/store/acme-studio/checkout",
    "/store/acme-studio/account",
    "/store/acme-studio/orders/ord_1",
    "/store/acme-studio/track",
    "/store/acme-studio/messages",
    "/console/orders",
    "/galx/admin/billing",
    "/auth/login",
    "/portal",
  ]) {
    assert.equal(resolveRouteSeoMeta(priv).robots, "noindex, nofollow", `${priv} must be noindex`);
  }
});

test("canonicalizeSeoPath strips query/hash and buildBreadcrumbJsonLd emits Schema.org list", () => {
  assert.equal(canonicalizeSeoPath("/discover/?utm_source=x#top"), "/discover");
  const bc = buildBreadcrumbJsonLd("/store/acme/products", "https://galx.ai");
  assert.ok(bc);
  const list = bc.itemListElement as Array<{ name: string; item: string }>;
  assert.equal(list.length, 4);
  assert.equal(list[0].item, "https://galx.ai/");
  assert.equal(list[3].item, "https://galx.ai/store/acme/products");
});

test("resolveRouteSeoMeta handles internal search noindex and buildDiscoverDetailSeo builds entity schemas", () => {
  const searchMeta = resolveRouteSeoMeta("/discover", "?q=synth");
  assert.equal(searchMeta.robots, "noindex, follow");
  assert.ok(searchMeta.title.includes("synth"));

  const tagMeta = resolveRouteSeoMeta("/discover", "?tag=ambient");
  assert.equal(tagMeta.robots, INDEX_ROBOTS);
  assert.ok(tagMeta.title.includes("#ambient"));

  const priceMeta = resolveRouteSeoMeta("/discover", "?price=free");
  assert.equal(priceMeta.robots, "noindex, follow");
  assert.equal(priceMeta.canonicalPath, "/discover");

  const prodSeo = buildDiscoverDetailSeo({
    kind: "product",
    product: {
      id: "p1",
      title: "Tape Pack",
      storeName: "Synth Lab",
      rating: 4.9,
      reviewCount: 12,
      tags: ["ambient", "tape"],
      priceCents: 1500,
      currency: "usd",
    },
  });
  assert.equal(prodSeo?.ogType, "product");
  assert.equal(prodSeo?.priceAmount, "15.00");
  assert.equal(prodSeo?.priceCurrency, "USD");
  assert.deepEqual(prodSeo?.keywords, ["ambient", "tape"]);
  assert.ok(prodSeo?.jsonLd && "aggregateRating" in prodSeo.jsonLd);
});
