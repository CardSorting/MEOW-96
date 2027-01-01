// [LAYER: UI]
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  runHamiltonAllocation,
  sha256HexBrowser,
  simulateFlashDrop,
} from "../src/lib/commerce-playground.ts";
import {
  buildDeploymentCommand,
  FOUR_COMMERCE_FREEDOMS_FALLBACK,
} from "../src/lib/ecosystem-blueprints.ts";
import { detectSurface, ROUTES } from "../src/lib/routes.ts";

test("Hamilton allocator guarantees 0-cent penny drift across prime and uneven weights", () => {
  const prime = runHamiltonAllocation(10_000, [
    { label: "A", weight: 17 },
    { label: "B", weight: 29 },
    { label: "C", weight: 53 },
    { label: "D", weight: 11 },
    { label: "E", weight: 7 },
  ]);
  assert.equal(prime.allocatedSumMinor, 10_000);
  assert.equal(prime.hamiltonDriftMinor, 0);
  assert.equal(prime.journalBalanced, true);
  assert.ok(prime.naiveDriftMinor > 0, "naive floor should exhibit measurable drift on prime weights");

  const thirds = runHamiltonAllocation(10_000, [
    { label: "X", weight: 1 },
    { label: "Y", weight: 1 },
    { label: "Z", weight: 1 },
  ]);
  assert.equal(thirds.allocatedSumMinor, 10_000);
  assert.equal(thirds.hamiltonDriftMinor, 0);
  assert.deepEqual(
    thirds.lines.map((l) => l.hamiltonMinor),
    [3334, 3333, 3333],
  );

  const zero = runHamiltonAllocation(0, [{ label: "A", weight: 5 }]);
  assert.equal(zero.allocatedSumMinor, 0);
  assert.equal(zero.hamiltonDriftMinor, 0);
  assert.equal(zero.journalBalanced, true);
});

test("Flash-drop simulator enforces 0 oversells and strict stock conservation", () => {
  const res = simulateFlashDrop(5, 50, 20);
  assert.equal(res.winners, 5);
  assert.equal(res.oversells, 0);
  assert.equal(res.remainingAvailable, 0);
  assert.equal(res.conservationHealthy, true);
  assert.equal(res.expressWinners, 5);
  assert.equal(res.soldOutRejections + res.shed429Rejections + res.winners, 50);

  const surplus = simulateFlashDrop(20, 8, 50);
  assert.equal(surplus.winners, 8);
  assert.equal(surplus.remainingAvailable, 12);
  assert.equal(surplus.oversells, 0);
  assert.equal(surplus.conservationHealthy, true);
});

test("Deployment blueprint generator produces valid Single-Tenant and Multi-Tenant commands", () => {
  const binCmd = buildDeploymentCommand({
    target: "binary",
    mode: "single_tenant",
    storeSlug: "mikan-coffee",
  });
  assert.match(binCmd, /MEOW96_DEPLOYMENT_MODE=single_tenant/);
  assert.match(binCmd, /mikan-coffee\.sqlite/);
  assert.match(binCmd, /MEOW96_SETUP_TOKEN/);

  const dockerCmd = buildDeploymentCommand({
    target: "docker",
    mode: "multi_tenant",
    storeSlug: "guild-market",
  });
  assert.match(dockerCmd, /docker run/);
  assert.match(dockerCmd, /MEOW96_DEPLOYMENT_MODE=multi_tenant/);

  const cfCmd = buildDeploymentCommand({
    target: "cloudflare",
    mode: "single_tenant",
    storeSlug: "edge-shop",
  });
  assert.match(cfCmd, /wrangler d1 migrations apply/);
  assert.match(cfCmd, /wrangler deploy/);
});

test("SHA-256 browser helper detects 1-byte tampering and dual-ecosystem routes resolve cleanly", async () => {
  const h1 = await sha256HexBrowser('{"on_hand":25}');
  const h2 = await sha256HexBrowser('{"on_hand":25}');
  const h3 = await sha256HexBrowser('{"on_hand":26}');
  assert.equal(h1.length, 64);
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);

  assert.equal(FOUR_COMMERCE_FREEDOMS_FALLBACK.length, 4);

  assert.equal(ROUTES.openSource, "/open-source");
  assert.equal(ROUTES.openSourceHosting, "/open-source/hosting");
  assert.equal(ROUTES.openSourceDevelopers, "/open-source/developers");
  assert.equal(ROUTES.openSourceCommunity, "/open-source/community");
  assert.equal(ROUTES.cloud, "/cloud");
  assert.equal(ROUTES.cloudAgencies, "/cloud/agencies");
  assert.equal(ROUTES.cloudVip, "/cloud/vip");
  assert.equal(ROUTES.cloudStudio, "/cloud/studio");
  assert.equal(ROUTES.playground, "/playground");
  assert.equal(ROUTES.extend, "/extend");
  assert.equal(ROUTES.extendBlueprints, "/extend/blueprints");
  assert.equal(ROUTES.showcase, "/showcase");
  for (const route of [
    "/open-source",
    "/open-source/hosting",
    "/open-source/developers",
    "/open-source/community",
    "/cloud",
    "/cloud/agencies",
    "/cloud/vip",
    "/cloud/studio",
    "/playground",
    "/extend",
    "/extend/blueprints",
    "/showcase",
    "/setup",
  ]) {
    assert.equal(detectSurface(route), "marketing", `expected marketing surface for ${route}`);
  }
});

test("Primary header navigation uses clear product-first groups with zero .org/.com domain splits", () => {
  const navSrc = fs.readFileSync(
    path.resolve("src/components/marketing/PrimaryNavMenu.tsx"),
    "utf8",
  );
  for (const topLevel of ["Hosting", "Storefronts", "Solutions", "Developers", "Pricing"]) {
    assert.ok(
      navSrc.includes(`"${topLevel}"`) || navSrc.includes(`>${topLevel}<`) || navSrc.includes(`\n        ${topLevel}\n`),
      `expected top-level nav label ${topLevel} in PrimaryNavMenu.tsx`,
    );
  }
  const navFiles = [
    "src/components/marketing/PrimaryNavMenu.tsx",
    "src/components/marketing/PublicHeader.tsx",
    "src/components/marketing/PublicFooter.tsx",
    "src/pages/landing/LandingHeader.tsx",
    "src/pages/ecosystem/OrgPillarNav.tsx",
    "src/pages/ecosystem/CloudPillarNav.tsx",
  ];
  for (const rel of navFiles) {
    const src = fs.readFileSync(path.resolve(rel), "utf8");
    const nonCommentLines = src
      .split("\n")
      .filter((line) => !line.trim().startsWith("//"))
      .join("\n");
    assert.doesNotMatch(
      nonCommentLines,
      /meow96\.org|meow96\.com|\.org vs \.com|\(\.org\)|\(\.com\)/i,
      `unexpected .org/.com domain split label in ${rel}`,
    );
  }
});
