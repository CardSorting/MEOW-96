// [LAYER: UI]
import assert from "node:assert/strict";
import test from "node:test";
import { FALLBACK_EDITORIAL_ARTICLES } from "../src/data/editorialFallback.ts";
import {
  formatBenchmarkMarkdownTable,
  getPseoBenchmark,
  PSEO_BENCHMARKS,
} from "../src/data/pseoBenchmarks.ts";
import { getPseoCountry, PSEO_COUNTRIES } from "../src/data/pseoCountries.ts";
import { getPseoEngine, PSEO_ENGINES } from "../src/data/pseoEngines.ts";
import { getPseoGlossaryEntry, PSEO_GLOSSARY } from "../src/data/pseoGlossary.ts";
import { getPseoMigration, PSEO_MIGRATIONS } from "../src/data/pseoMigrations.ts";
import { getPseoPlayCategory, PSEO_PLAY_CATEGORIES } from "../src/data/pseoPlay.ts";
import { getPseoSellGuide, PSEO_SELL_GUIDES } from "../src/data/pseoSell.ts";
import { getPseoSolution, PSEO_SOLUTIONS } from "../src/data/pseoSolutions.ts";
import { getPseoTemplate, PSEO_TEMPLATES } from "../src/data/pseoTemplates.ts";
import { getPseoVersus, PSEO_VERSUS } from "../src/data/pseoVersus.ts";
import {
  calculateGraduatedPublishCost,
  getPseoTool,
  PSEO_TOOLS,
} from "../src/data/pseoTools.ts";
import {
  INDEX_ROBOTS,
  NOINDEX_FOLLOW_ROBOTS,
  resolveRouteSeoMeta,
} from "../src/lib/seo.ts";
import {
  buildAttributedSignupUrl,
  classifyReferrerHost,
} from "../src/lib/seo-attribution.ts";

test("pSEO Solutions catalog has 11 unique, non-templated vertical blueprints with valid SEO hygiene", () => {
  assert.equal(PSEO_SOLUTIONS.length, 11);
  const slugs = new Set<string>();
  const titles = new Set<string>();

  for (const sol of PSEO_SOLUTIONS) {
    assert.ok(!slugs.has(sol.slug), `duplicate solution slug: ${sol.slug}`);
    slugs.add(sol.slug);
    assert.ok(!titles.has(sol.title), `duplicate solution title: ${sol.title}`);
    titles.add(sol.title);
    assert.ok(sol.metaDescription.length >= 100 && sol.metaDescription.length <= 170, `${sol.slug} desc length=${sol.metaDescription.length}`);
    assert.ok(sol.faqs.length >= 4, `${sol.slug} should have >= 4 FAQs`);
    assert.ok(sol.comparisonRows.length >= 4, `${sol.slug} should have >= 4 comparison rows`);
    assert.ok(sol.whenToStayElsewhere.length >= 1, `${sol.slug} must include honest fit guidance`);
    assert.ok(getPseoTool(sol.relatedToolSlug), `${sol.slug} references valid tool ${sol.relatedToolSlug}`);
  }

  assert.ok(getPseoSolution("tcg-card-shops"));
  assert.ok(getPseoSolution("indie-game-micro-app-developers"));
  assert.equal(getPseoSolution("nonexistent-vertical"), null);
});

test("pSEO Free Tools catalog and graduated TCG bulk publish math stay exact", () => {
  assert.equal(PSEO_TOOLS.length, 5);
  assert.equal(getPseoTool("llm-token-savings-calculator"), null);
  // Canonical pricing verification: 1-100 @ $0.15 ($15), 101-1000 @ $0.05 ($45), 1001-10000 @ $0.015 ($135) = $195
  assert.equal(calculateGraduatedPublishCost(100), 15);
  assert.equal(calculateGraduatedPublishCost(1000), 60);
  assert.equal(calculateGraduatedPublishCost(10000), 195);
  assert.equal(calculateGraduatedPublishCost(20000), 245);

  for (const tool of PSEO_TOOLS) {
    assert.ok(getPseoTool(tool.slug));
    assert.ok(tool.faqs.length >= 3, `${tool.slug} should have >= 3 FAQs`);
  }
  assert.ok(getPseoTool("game-revenue-calculator"));
  assert.ok(getPseoTool("store-readiness-grader"));
});

test("Expanded competitor battlegrounds cover all 19 alternatives and 33 blog guides", () => {
  const alts = FALLBACK_EDITORIAL_ARTICLES.filter((a) => a.kind === "alternative");
  const blogs = FALLBACK_EDITORIAL_ARTICLES.filter((a) => a.kind === "blog");
  assert.equal(alts.length, 19);
  assert.equal(blogs.length, 33);

  for (const slug of [
    "bandcamp",
    "tcgplayer",
    "itch-io",
    "stan-store",
    "kofi",
    "fourthwall",
    "square-online",
    "helicone",
    "portkey",
  ]) {
    assert.ok(
      alts.some((a) => a.slug === slug),
      `missing expanded competitor alternative: ${slug}`,
    );
  }
});

test("resolveRouteSeoMeta handles /solutions, /tools, filter noindex, and new competitor aliases", () => {
  assert.equal(resolveRouteSeoMeta("/solutions").robots, INDEX_ROBOTS);
  assert.equal(resolveRouteSeoMeta("/solutions", "?category=commerce").robots, NOINDEX_FOLLOW_ROBOTS);
  assert.equal(resolveRouteSeoMeta("/solutions/tcg-card-shops").robots, INDEX_ROBOTS);
  assert.equal(resolveRouteSeoMeta("/tools").robots, INDEX_ROBOTS);
  assert.equal(resolveRouteSeoMeta("/tools/marketplace-fee-calculator").robots, INDEX_ROBOTS);

  const cmp = resolveRouteSeoMeta("/compare/galx-vs-bandcamp");
  assert.equal(cmp.robots, NOINDEX_FOLLOW_ROBOTS);
  assert.equal(cmp.canonicalPath, "/alternatives/bandcamp");
});

test("GEO / SEO referrer classification and attributed signup URL generation preserve campaign intent", () => {
  assert.deepEqual(classifyReferrerHost("chatgpt.com"), {
    channel: "ai_search",
    sourceLabel: "chatgpt",
  });
  assert.deepEqual(classifyReferrerHost("www.perplexity.ai"), {
    channel: "ai_search",
    sourceLabel: "perplexity",
  });
  assert.deepEqual(classifyReferrerHost("claude.ai"), {
    channel: "ai_search",
    sourceLabel: "claude",
  });
  assert.deepEqual(classifyReferrerHost("www.google.com"), {
    channel: "organic_search",
    sourceLabel: "google",
  });
  assert.deepEqual(classifyReferrerHost("www.reddit.com"), {
    channel: "social",
    sourceLabel: "reddit",
  });
  assert.deepEqual(classifyReferrerHost("galx.ai"), {
    channel: "direct",
    sourceLabel: "direct",
  });

  const url = buildAttributedSignupUrl({
    handle: "My TCG Shop!",
    plan: "growth",
    archetype: "business",
    theme: "velocity-launch",
    intent: "player",
    returnTo: "/discover/apps",
    source: "pseo_solution",
    medium: "pseo_capture",
    campaign: "tcg-card-shops",
  });
  assert.ok(url.startsWith("/console/auth?"));
  const qs = new URLSearchParams(url.split("?")[1]);
  assert.equal(qs.get("tab"), "signup");
  assert.equal(qs.get("handle"), "my-tcg-shop");
  assert.equal(qs.get("plan"), "growth");
  assert.equal(qs.get("archetype"), "business");
  assert.equal(qs.get("theme"), "velocity-launch");
  assert.equal(qs.get("intent"), "player");
  assert.equal(qs.get("returnTo"), "/discover/apps");
  assert.equal(qs.get("utm_source"), "pseo_solution");
  assert.equal(qs.get("utm_campaign"), "tcg-card-shops");
});

test("pSEO Migration Playbooks and GEO Glossary maintain complete non-templated coverage", () => {
  assert.equal(PSEO_MIGRATIONS.length, 7);
  assert.equal(getPseoMigration("openrouter"), null);
  for (const mig of PSEO_MIGRATIONS) {
    assert.ok(getPseoMigration(mig.slug));
    assert.ok(mig.checklist.length >= 4, `${mig.slug} should have >= 4 checklist steps`);
    assert.ok(mig.faqs.length >= 3, `${mig.slug} should have >= 3 FAQs`);
    assert.ok(mig.metaDescription.length >= 100 && mig.metaDescription.length <= 170, `${mig.slug} desc length=${mig.metaDescription.length}`);
    assert.doesNotMatch(JSON.stringify(mig), /galx|openrouter|litellm|joyride/i, `${mig.slug} should use MEOW96 commerce branding only`);
  }

  assert.equal(PSEO_GLOSSARY.length, 10);
  for (const entry of PSEO_GLOSSARY) {
    assert.ok(getPseoGlossaryEntry(entry.slug));
    assert.ok(entry.faqs.length >= 2, `${entry.slug} should have >= 2 FAQs`);
    assert.ok(entry.metaDescription.length >= 100 && entry.metaDescription.length <= 170, `${entry.slug} desc length=${entry.metaDescription.length}`);
  }

  assert.equal(resolveRouteSeoMeta("/migrate").robots, INDEX_ROBOTS);
  assert.equal(resolveRouteSeoMeta("/migrate/shopify").robots, INDEX_ROBOTS);
  assert.equal(resolveRouteSeoMeta("/glossary").robots, INDEX_ROBOTS);
  assert.equal(resolveRouteSeoMeta("/glossary/direct-stripe-connect-payouts").robots, INDEX_ROBOTS);
});

test("pSEO Play categories, Storefront Templates, Benchmarks, and standalone /pricing maintain strict SEO hygiene", () => {
  assert.equal(PSEO_PLAY_CATEGORIES.length, 10);
  for (const cat of PSEO_PLAY_CATEGORIES) {
    assert.ok(getPseoPlayCategory(cat.slug));
    assert.ok(cat.faqs.length >= 3, `${cat.slug} should have >= 3 FAQs`);
    assert.ok(cat.metaDescription.length >= 100 && cat.metaDescription.length <= 185, `${cat.slug} desc length=${cat.metaDescription.length}`);
  }

  assert.equal(PSEO_TEMPLATES.length, 6);
  for (const tpl of PSEO_TEMPLATES) {
    assert.ok(getPseoTemplate(tpl.slug));
    assert.ok(tpl.faqs.length >= 2, `${tpl.slug} should have >= 2 FAQs`);
    assert.ok(tpl.metaDescription.length >= 100 && tpl.metaDescription.length <= 185, `${tpl.slug} desc length=${tpl.metaDescription.length}`);
  }

  assert.equal(PSEO_BENCHMARKS.length, 4);
  for (const study of PSEO_BENCHMARKS) {
    assert.ok(getPseoBenchmark(study.slug));
    assert.ok(study.faqs.length >= 3, `${study.slug} should have >= 3 FAQs`);
    assert.ok(study.tableRows.length >= 4, `${study.slug} should have >= 4 rows`);
    assert.ok(study.metaDescription.length >= 100 && study.metaDescription.length <= 185, `${study.slug} desc length=${study.metaDescription.length}`);
    const md = formatBenchmarkMarkdownTable(study);
    assert.ok(md.includes(`https://galx.ai/benchmarks/${study.slug}`));
  }

  assert.equal(resolveRouteSeoMeta("/pricing").robots, INDEX_ROBOTS);
  assert.equal(resolveRouteSeoMeta("/play").robots, INDEX_ROBOTS);
  assert.equal(resolveRouteSeoMeta("/play/3d-webgl-games").robots, INDEX_ROBOTS);
  assert.equal(resolveRouteSeoMeta("/play/puzzle-logic-browser-games").robots, INDEX_ROBOTS);
  assert.equal(resolveRouteSeoMeta("/templates").robots, INDEX_ROBOTS);
  assert.equal(resolveRouteSeoMeta("/templates/tcg-card-shop-template").robots, INDEX_ROBOTS);
  assert.equal(resolveRouteSeoMeta("/benchmarks").robots, INDEX_ROBOTS);
  assert.equal(resolveRouteSeoMeta("/benchmarks/creator-commerce-fee-benchmark-2026").robots, INDEX_ROBOTS);

  assert.equal(PSEO_SELL_GUIDES.length, 7);
  for (const guide of PSEO_SELL_GUIDES) {
    assert.ok(getPseoSellGuide(guide.slug));
    assert.ok(guide.steps.length >= 4, `${guide.slug} should have >= 4 HowTo steps`);
    assert.ok(guide.faqs.length >= 3, `${guide.slug} should have >= 3 FAQs`);
    assert.ok(guide.metaDescription.length >= 100 && guide.metaDescription.length <= 185, `${guide.slug} desc length=${guide.metaDescription.length}`);
    assert.ok(getPseoTemplate(guide.relatedTemplateSlug), `${guide.slug} references valid template`);
    assert.ok(getPseoTool(guide.relatedToolSlug), `${guide.slug} references valid tool`);
    assert.ok(getPseoBenchmark(guide.relatedBenchmarkSlug), `${guide.slug} references valid benchmark`);
  }
  assert.equal(resolveRouteSeoMeta("/compare").robots, INDEX_ROBOTS);
  assert.equal(resolveRouteSeoMeta("/sell").robots, INDEX_ROBOTS);
  assert.equal(resolveRouteSeoMeta("/sell/browser-games").robots, INDEX_ROBOTS);

  assert.equal(PSEO_COUNTRIES.length, 10);
  for (const c of PSEO_COUNTRIES) {
    assert.ok(getPseoCountry(c.slug));
    assert.ok(c.faqs.length >= 3, `${c.slug} should have >= 3 FAQs`);
    assert.ok(c.metaDescription.length >= 100 && c.metaDescription.length <= 185, `${c.slug} desc length=${c.metaDescription.length}`);
    assert.ok(getPseoSolution(c.relatedSolutionSlug), `${c.slug} references valid solution`);
  }

  assert.equal(PSEO_ENGINES.length, 6);
  for (const e of PSEO_ENGINES) {
    assert.ok(getPseoEngine(e.slug));
    assert.ok(e.exportSteps.length >= 4, `${e.slug} should have >= 4 export steps`);
    assert.ok(e.faqs.length >= 3, `${e.slug} should have >= 3 FAQs`);
    assert.ok(e.metaDescription.length >= 100 && e.metaDescription.length <= 185, `${e.slug} desc length=${e.metaDescription.length}`);
    assert.ok(getPseoPlayCategory(e.relatedPlayCategorySlug), `${e.slug} references valid play category`);
  }
  assert.equal(resolveRouteSeoMeta("/countries").robots, INDEX_ROBOTS);
  assert.equal(resolveRouteSeoMeta("/countries/uae-mena").robots, INDEX_ROBOTS);
  assert.equal(resolveRouteSeoMeta("/engines").robots, INDEX_ROBOTS);
  assert.equal(resolveRouteSeoMeta("/engines/godot-html5").robots, INDEX_ROBOTS);

  assert.equal(PSEO_VERSUS.length, 6);
  assert.equal(getPseoVersus("openrouter-vs-litellm"), null);
  for (const battle of PSEO_VERSUS) {
    assert.ok(getPseoVersus(battle.slug));
    assert.ok(battle.rows.length >= 5, `${battle.slug} should have >= 5 comparison rows`);
    assert.ok(battle.faqs.length >= 3, `${battle.slug} should have >= 3 FAQs`);
    assert.ok(battle.metaDescription.length >= 100 && battle.metaDescription.length <= 185, `${battle.slug} desc length=${battle.metaDescription.length}`);
    assert.ok(getPseoTool(battle.relatedToolSlug), `${battle.slug} references valid tool`);
  }
  assert.equal(resolveRouteSeoMeta("/versus").robots, INDEX_ROBOTS);
  assert.equal(resolveRouteSeoMeta("/versus/steam-vs-itch-io").robots, INDEX_ROBOTS);
});
