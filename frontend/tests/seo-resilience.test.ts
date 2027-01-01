// [LAYER: UI]
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  buildBlogPostingJsonLd,
  buildBreadcrumbJsonLd,
  buildFaqPageJsonLd,
  buildHowToJsonLd,
  canonicalizeSeoPath,
  hasEditorialFilterQuery,
  INDEX_ROBOTS,
  NOINDEX_FOLLOW_ROBOTS,
  NOINDEX_NOFOLLOW_ROBOTS,
  NOT_FOUND_SEO_META,
  resolveRouteSeoMeta,
} from "../src/lib/seo.ts";

test("SEO resilience: soft-404 metadata and unknown routes enforce noindex, nofollow", () => {
  assert.equal(NOT_FOUND_SEO_META.robots, NOINDEX_NOFOLLOW_ROBOTS);
  assert.equal(NOT_FOUND_SEO_META.jsonLd, null);

  const unknown = resolveRouteSeoMeta("/this-route-does-not-exist");
  assert.equal(unknown.robots, NOINDEX_NOFOLLOW_ROBOTS);
});

test("SEO resilience: query-param filters trigger noindex, follow and clean canonicals", () => {
  assert.equal(canonicalizeSeoPath("/alternatives/?q=openrouter#top"), "/alternatives");
  assert.equal(canonicalizeSeoPath("/blog/?pillar=inference&utm_source=x"), "/blog");

  assert.equal(hasEditorialFilterQuery("?q=shopify"), true);
  assert.equal(hasEditorialFilterQuery("?pillar=commerce"), true);
  assert.equal(hasEditorialFilterQuery("?utm_source=twitter"), false);

  const cleanHub = resolveRouteSeoMeta("/alternatives", "");
  assert.equal(cleanHub.robots, INDEX_ROBOTS);
  assert.equal(cleanHub.canonicalPath, "/alternatives");

  const trackingOnlyHub = resolveRouteSeoMeta("/alternatives", "?utm_source=newsletter");
  assert.equal(trackingOnlyHub.robots, INDEX_ROBOTS);
  assert.equal(trackingOnlyHub.canonicalPath, "/alternatives");

  const filteredHub = resolveRouteSeoMeta("/alternatives", "?q=openrouter");
  assert.equal(filteredHub.robots, NOINDEX_FOLLOW_ROBOTS);
  assert.equal(filteredHub.canonicalPath, "/alternatives");

  const filteredBlog = resolveRouteSeoMeta("/blog", "?pillar=inference");
  assert.equal(filteredBlog.robots, NOINDEX_FOLLOW_ROBOTS);
  assert.equal(filteredBlog.canonicalPath, "/blog");
});

test("SEO resilience: /compare/:slug canonicalizes to /alternatives/:competitor with noindex, follow", () => {
  const compareMeta = resolveRouteSeoMeta("/compare/galxai-vs-openrouter");
  assert.equal(compareMeta.robots, NOINDEX_FOLLOW_ROBOTS);
  assert.equal(compareMeta.canonicalPath, "/alternatives/openrouter");

  const altMeta = resolveRouteSeoMeta("/alternatives/openrouter");
  assert.equal(altMeta.robots, INDEX_ROBOTS);
  assert.equal(altMeta.canonicalPath, "/alternatives/openrouter");
});

test("SEO resilience: BreadcrumbList, BlogPosting, and FAQPage JSON-LD builders stay valid", () => {
  const bc = buildBreadcrumbJsonLd("/alternatives/openrouter", "https://galx.ai");
  assert.ok(bc);
  const elements = bc.itemListElement as Array<{ name: string; item: string }>;
  assert.equal(elements[1].name, "Alternatives");
  assert.equal(elements[2].name, "OpenRouter");

  const post = buildBlogPostingJsonLd({
    title: "Test Post",
    description: "Test Desc",
    url: "https://galx.ai/blog/test",
    publishedAt: "2026-12-01",
  });
  assert.equal(post["@type"], "BlogPosting");
  assert.equal(post.datePublished, "2026-12-01");

  const faq = buildFaqPageJsonLd([{ question: "Q1?", answer: "A1." }]);
  assert.ok(faq);
  assert.equal(faq["@type"], "FAQPage");

  const howTo = buildHowToJsonLd({
    name: "Migrate",
    description: "Step by step",
    steps: [{ title: "Step 1", detail: "Do 1" }],
  });
  assert.ok(howTo);
  assert.equal(howTo["@type"], "HowTo");
  assert.deepEqual(
    (post.speakable as { cssSelector: string[] }).cssSelector,
    ["h1", "[data-aeo-tldr]", "article h2"],
  );
});

test("SEO resilience: detail pages wire NOT_FOUND_SEO_META and SanitizedProse enforces ugc nofollow", () => {
  const root = path.resolve(import.meta.dirname, "..");
  const altPage = fs.readFileSync(
    path.join(root, "src/pages/alternatives/AlternativeDetailPage.tsx"),
    "utf8",
  );
  const blogPage = fs.readFileSync(
    path.join(root, "src/pages/blog/BlogArticlePage.tsx"),
    "utf8",
  );
  const discoverDetailPage = fs.readFileSync(
    path.join(root, "src/pages/discover/DiscoverDetailPage.tsx"),
    "utf8",
  );
  const prose = fs.readFileSync(
    path.join(root, "src/components/marketing/SanitizedProse.tsx"),
    "utf8",
  );

  assert.match(altPage, /NOT_FOUND_SEO_META/);
  assert.match(blogPage, /NOT_FOUND_SEO_META/);
  assert.match(discoverDetailPage, /NOT_FOUND_SEO_META/);
  assert.match(prose, /ugc nofollow noopener noreferrer/);
});

test("SEO resilience: storefront/discover UGC external links & robots.txt disallows", () => {
  const root = path.resolve(import.meta.dirname, "..");
  for (const relPath of [
    "src/pages/storefront/StoreBioPage.tsx",
    "src/pages/storefront/StoreMessagesBroadcasts.tsx",
    "src/pages/storefront/StoreMessagesThread.tsx",
  ]) {
    const src = fs.readFileSync(path.join(root, relPath), "utf8");
    assert.match(src, /ugc nofollow noopener noreferrer/, `${relPath} missing ugc nofollow`);
  }

  const robots = fs.readFileSync(path.join(root, "public/robots.txt"), "utf8");
  assert.match(robots, /Disallow:\s*\/v1\//);
  assert.match(robots, /Disallow:\s*\/console/);
  assert.match(robots, /Disallow:\s*\/galx\/admin/);
});
