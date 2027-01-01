// [LAYER: UI]
// MEOW96.org/extend/blueprints — Declarative Vertical Commerce Blueprints Gallery (`meow96-blueprint.v1`).
// Mirrors & supersedes WordPress Playground Blueprints + Block Patterns with real conserved stock & promos.

import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check, Code2, Copy, Layers, ShieldCheck } from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { formatCents } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { INDEX_ROBOTS, usePageSeo } from "@/lib/seo";
import type { CommerceBlueprint } from "@/types/meow96";

const FALLBACK_BLUEPRINTS: CommerceBlueprint[] = [
  {
    schema_version: 1,
    blueprint_id: "artisan-coffee-roaster",
    name: "Artisan Coffee Roaster",
    vertical: "Physical Goods & Subscriptions",
    tagline: "Single-origin bags, grind variants, pour-over hardware, and repeat-buyer promos.",
    recommended_mode: "single_tenant",
    recommended_extensions: ["meow96-linktree-nfc", "meow96-theme-tokens"],
    default_currency: "USD",
    products: [
      {
        product_id: "bp_roast_yuzu",
        sku: "ROAST-YUZU",
        title: "Yuzu Bloom Washed Espresso",
        description: "Light-medium roast with citrus aromatics; roasted to order.",
        base_price_minor: 2200,
        is_digital: false,
        track_inventory: true,
        initial_stock: 0,
        variants: [
          { variant_id: "v_whole_250g", sku: "ROAST-YUZU-250W", label: "250g Whole Bean", price_minor: 2200, initial_stock: 40 },
          { variant_id: "v_espresso_1kg", sku: "ROAST-YUZU-1KGE", label: "1kg Espresso Grind", price_minor: 6800, initial_stock: 15 },
        ],
      },
      {
        product_id: "bp_ceramic_dripper",
        sku: "HW-DRIPPER-01",
        title: "Creme Ribbed Ceramic Dripper",
        description: "Hand-glazed V60-compatible studio ceramic pour-over cone.",
        base_price_minor: 4800,
        is_digital: false,
        track_inventory: true,
        initial_stock: 25,
        variants: [],
      },
    ],
    promotions: [{ code: "FIRSTBREW10", discount_bps: 1000, fixed_off_minor: null, min_subtotal_minor: 2000, max_uses_per_customer: 1 }],
  },
  {
    schema_version: 1,
    blueprint_id: "flash-drop-streetwear",
    name: "Flash-Drop Streetwear Studio",
    vertical: "Limited Drops & High Contention",
    tagline: "Numbered capsule drops backed by 64-stripe zero-oversell inventory and ExpressSettling.",
    recommended_mode: "single_tenant",
    recommended_extensions: ["meow96-linktree-nfc", "meow96-signed-webhooks"],
    default_currency: "USD",
    products: [
      {
        product_id: "bp_drop_hoodie",
        sku: "DROP96-HOODIE",
        title: "Heavyweight 520gsm Studio Hoodie (Drop 01)",
        description: "Limited batch of 30 units with woven serial label; zero oversell guaranteed.",
        base_price_minor: 14500,
        is_digital: false,
        track_inventory: true,
        initial_stock: 0,
        variants: [
          { variant_id: "v_size_m", sku: "DROP96-HOODIE-M", label: "Medium (10 units)", price_minor: 14500, initial_stock: 10 },
          { variant_id: "v_size_l", sku: "DROP96-HOODIE-L", label: "Large (12 units)", price_minor: 14500, initial_stock: 12 },
          { variant_id: "v_size_xl", sku: "DROP96-HOODIE-XL", label: "X-Large (8 units)", price_minor: 14500, initial_stock: 8 },
        ],
      },
      {
        product_id: "bp_drop_tote",
        sku: "DROP96-TOTE",
        title: "Tangerine Canvas Record Tote",
        description: "16oz Japanese cotton duck tote sized for 12-inch vinyl sleeves.",
        base_price_minor: 3800,
        is_digital: false,
        track_inventory: true,
        initial_stock: 50,
        variants: [],
      },
    ],
    promotions: [{ code: "DROPACCESS15", discount_bps: null, fixed_off_minor: 1500, min_subtotal_minor: 10000, max_uses_per_customer: 1 }],
  },
  {
    schema_version: 1,
    blueprint_id: "tcg-collectibles-vault",
    name: "TCG & Graded Collectibles Vault",
    vertical: "Collectibles & High-SKU Retail",
    tagline: "1-of-1 graded slabs, sealed booster boxes, and strict single-unit inventory conservation.",
    recommended_mode: "single_tenant",
    recommended_extensions: ["meow96-theme-tokens", "meow96-signed-webhooks"],
    default_currency: "USD",
    products: [
      {
        product_id: "bp_tcg_slab_01",
        sku: "SLAB-PSA10-001",
        title: "Holo First-Edition Promo (PSA 10 Gem Mint)",
        description: "Unique 1-of-1 authenticated slab — atomic lock prevents double-purchase.",
        base_price_minor: 42000,
        is_digital: false,
        track_inventory: true,
        initial_stock: 1,
        variants: [],
      },
      {
        product_id: "bp_tcg_booster",
        sku: "BOX-SET04-SEALED",
        title: "Series 04 Sealed Collector Booster Box (36 Packs)",
        description: "Factory-sealed collector display box with tamper-evident wrap.",
        base_price_minor: 12900,
        is_digital: false,
        track_inventory: true,
        initial_stock: 18,
        variants: [],
      },
    ],
    promotions: [{ code: "VAULT5", discount_bps: 500, fixed_off_minor: null, min_subtotal_minor: 10000, max_uses_per_customer: 2 }],
  },
  {
    schema_version: 1,
    blueprint_id: "indie-digital-arcade",
    name: "Indie Digital Studio & WASM Arcade",
    vertical: "Digital Downloads, Music & Micro-Apps",
    tagline: "Instant digital entitlements, lossless soundtrack packs, and quarantined browser micro-apps.",
    recommended_mode: "single_tenant",
    recommended_extensions: ["meow96-micro-apps", "meow96-music-streaming", "meow96-paid-dms"],
    default_currency: "USD",
    products: [
      {
        product_id: "bp_dig_synth_pack",
        sku: "DIG-SYNTH-OST",
        title: "Neko Synth 96 — Complete Game + Lossless OST",
        description: "DRM-free desktop builds plus 24-bit FLAC soundtrack unlocked on settlement.",
        base_price_minor: 1900,
        is_digital: true,
        track_inventory: false,
        initial_stock: 0,
        variants: [],
      },
      {
        product_id: "bp_dig_zine",
        sku: "DIG-ARTBOOK-PDF",
        title: "Making of MEOW96 — 120-Page Concept Art Zine (PDF/EPUB)",
        description: "High-resolution digital monograph with instant entitlement download.",
        base_price_minor: 1400,
        is_digital: true,
        track_inventory: false,
        initial_stock: 0,
        variants: [],
      },
    ],
    promotions: [{ code: "INDIEBUNDLE20", discount_bps: 2000, fixed_off_minor: null, min_subtotal_minor: 2500, max_uses_per_customer: 2 }],
  },
  {
    schema_version: 1,
    blueprint_id: "neighborhood-bakery-local",
    name: "Neighborhood Bakery & Local Delivery",
    vertical: "Local Pickup & Self-Delivery Routes",
    tagline: "Daily small-batch bake drops paired with BOPIS counter pickup and 2-Opt driver routes.",
    recommended_mode: "single_tenant",
    recommended_extensions: ["meow96-linktree-nfc", "meow96-theme-tokens"],
    default_currency: "USD",
    products: [
      {
        product_id: "bp_bakery_box",
        sku: "BAKE-MORNING-6",
        title: "Morning Croissant & Cardamom Bun Box (6 pcs)",
        description: "Baked at 5 AM for same-day pickup or neighborhood driver delivery.",
        base_price_minor: 2800,
        is_digital: false,
        track_inventory: true,
        initial_stock: 30,
        variants: [],
      },
      {
        product_id: "bp_bakery_sourdough",
        sku: "BAKE-COUNTRY-LOAF",
        title: "36-Hour Fermented Country Sourdough Loaf",
        description: "Stone-milled heritage wheat boule; limited oven batch.",
        base_price_minor: 1100,
        is_digital: false,
        track_inventory: true,
        initial_stock: 24,
        variants: [],
      },
    ],
    promotions: [{ code: "NEIGHBOR5", discount_bps: null, fixed_off_minor: 500, min_subtotal_minor: 2500, max_uses_per_customer: 3 }],
  },
  {
    schema_version: 1,
    blueprint_id: "sovereign-creator-marketplace",
    name: "Sovereign Multi-Tenant Marketplace",
    vertical: "Multi-Tenant SaaS & Agency Fleet",
    tagline: "Multi-store platform seed with Project Breakwater $0 live guardrails and flagship demo catalog.",
    recommended_mode: "multi_tenant",
    recommended_extensions: ["meow96-theme-tokens", "meow96-linktree-nfc", "meow96-signed-webhooks"],
    default_currency: "USD",
    products: [
      {
        product_id: "bp_mkt_starter_kit",
        sku: "MKT-FLAGSHIP-01",
        title: "Flagship Collective Print Edition",
        description: "Reference catalog item verifying multi-tenant catalog, inventory, and ledger isolation.",
        base_price_minor: 4500,
        is_digital: false,
        track_inventory: true,
        initial_stock: 50,
        variants: [],
      },
    ],
    promotions: [{ code: "WELCOME10", discount_bps: 1000, fixed_off_minor: null, min_subtotal_minor: 2000, max_uses_per_customer: 1 }],
  },
];

export function ExtendBlueprintsPage() {
  const [blueprints, setBlueprints] = useState<CommerceBlueprint[]>(FALLBACK_BLUEPRINTS);
  const [liveApi, setLiveApi] = useState(false);
  const [inspectId, setInspectId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  usePageSeo(
    useMemo(
      () => ({
        title: "MEOW96 Vertical Commerce Blueprints — 1-Click Starter Store Recipes",
        description:
          "Browse declarative meow96-blueprint.v1 vertical commerce recipes with conserved inventory, integer pricing, and starter promos. Launch directly in the 5-minute installer.",
        canonicalPath: "/extend/blueprints",
        robots: INDEX_ROBOTS,
      }),
      [],
    ),
  );

  useEffect(() => {
    let alive = true;
    fetch("/api/v1/setup/blueprints")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: CommerceBlueprint[] | null) => {
        if (alive && Array.isArray(data) && data.length > 0) {
          setBlueprints(data);
          setLiveApi(true);
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const inspected = blueprints.find((b) => b.blueprint_id === inspectId) ?? null;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="skip-links">
        <a href="#main-content" className="skip-link">Skip to main content</a>
      </div>
      <PublicHeader />
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <Breadcrumbs
          items={[
            { label: "Extend Directory", to: ROUTES.extend },
            { label: "Vertical Blueprints" },
          ]}
          className="mb-6"
        />

        <section className="rounded-3xl border-2 border-border bg-card p-6 shadow-xs sm:p-10">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              <p className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-primary">
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                MEOW96-BLUEPRINT.V1 · DECLARATIVE VERTICAL STARTER RECIPES
              </p>
              <h1 className="meow-font-studio mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                Launch a complete vertical storefront with conserved inventory in 1 step.
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
                Every blueprint seeds real products, variants, 64-stripe stock buckets, and promo
                codes atomically during <code className="font-mono text-xs">/setup</code> (or via{" "}
                <code className="font-mono text-xs">POST /api/v1/stores/:slug/blueprints/apply</code>)
                with verified inventory conservation from second one.
              </p>
            </div>
            <span className="self-start rounded-full border border-border bg-background px-3 py-1 font-mono text-[11px] font-bold text-foreground">
              {liveApi ? "LIVE /api/v1/setup/blueprints" : "BUILT-IN BLUEPRINT SCHEMA v1"}
            </span>
          </div>
        </section>

        <section aria-label="Commerce blueprints" className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {blueprints.map((bp) => {
            const totalUnits = bp.products.reduce(
              (acc, p) =>
                acc +
                (p.variants.length > 0
                  ? p.variants.reduce((va, v) => va + v.initial_stock, 0)
                  : p.initial_stock),
              0,
            );
            return (
              <article key={bp.blueprint_id} className="flex flex-col justify-between rounded-2xl border border-border bg-card p-5 shadow-xs">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-accent px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-primary">
                      {bp.recommended_mode}
                    </span>
                    <span className="font-mono text-[10px] font-semibold text-muted-foreground">
                      {bp.products.length} SKUs · {totalUnits} units
                    </span>
                  </div>
                  <h2 className="meow-font-studio mt-3 text-lg font-bold text-foreground">
                    {bp.name}
                  </h2>
                  <p className="font-mono text-[11px] text-primary">{bp.vertical}</p>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                    {bp.tagline}
                  </p>

                  <ul className="mt-3 space-y-1.5 border-t border-border pt-3 text-xs">
                    {bp.products.map((p) => (
                      <li key={p.product_id} className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium text-foreground">{p.title}</span>
                        <span className="shrink-0 font-mono font-bold text-primary">
                          {formatCents(p.base_price_minor)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {bp.promotions.length > 0 && (
                    <div className="mt-2 inline-flex items-center gap-1 rounded-md bg-background px-2 py-0.5 font-mono text-[10px] font-bold text-success border border-border">
                      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                      Promo: {bp.promotions[0].code}
                    </div>
                  )}
                </div>

                <div className="mt-5 flex items-center justify-between gap-2 border-t border-border pt-4">
                  <Link
                    to={`${ROUTES.setup}?blueprint=${encodeURIComponent(bp.blueprint_id)}`}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-bold text-primary-foreground hover:opacity-90"
                  >
                    <span>Install in Setup</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => setInspectId(inspectId === bp.blueprint_id ? null : bp.blueprint_id)}
                    className="inline-flex h-9 items-center gap-1 rounded-full border border-border bg-background px-3 text-xs font-bold text-foreground hover:border-primary/50 cursor-pointer"
                  >
                    <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>JSON</span>
                  </button>
                </div>
              </article>
            );
          })}
        </section>

        {inspected ? (
          <section className="mt-8 rounded-3xl border border-primary/40 bg-[#140d08] p-6 text-[#fff7ed]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-mono text-[11px] font-bold uppercase text-[#ff8533]">
                  BLUEPRINT JSON SCHEMA v{inspected.schema_version}
                </span>
                <h2 className="meow-font-studio text-xl font-bold">{inspected.name}</h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(JSON.stringify(inspected, null, 2));
                  setCopiedId(inspected.blueprint_id);
                  setTimeout(() => setCopiedId(null), 1800);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#ff6b1a] px-4 text-xs font-bold text-white cursor-pointer"
              >
                {copiedId === inspected.blueprint_id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedId === inspected.blueprint_id ? "Copied JSON" : "Copy Blueprint JSON"}</span>
              </button>
            </div>
            <pre className="mt-4 max-h-96 overflow-auto rounded-2xl bg-black/40 p-4 font-mono text-xs leading-relaxed text-[#ffd2a6]">
              <code>{JSON.stringify(inspected, null, 2)}</code>
            </pre>
          </section>
        ) : null}
      </main>
      <PublicFooter />
    </div>
  );
}
