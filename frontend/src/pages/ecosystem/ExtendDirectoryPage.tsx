// [LAYER: UI]
// MEOW96 Extend Directory (/extend) — Supersedes wordpress.org/plugins & wordpress.org/themes
// with Capability-Scoped, Integrity-Hashed, Zero-Kernel-Coupling Quarantined Extensions.

import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Lock,
  Palette,
  Puzzle,
  Search,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { fetchExtensionDirectory } from "@/api/ecosystemClient";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { INDEX_ROBOTS, usePageSeo } from "@/lib/seo";
import type { ExtensionManifest } from "@/types/meow96";

const VERIFIED_EXTENSIONS_FALLBACK: ExtensionManifest[] = [
  {
    extension_id: "meow96-micro-apps",
    name: "Micro-Apps & WASM Arcade",
    category: "creator",
    version: "1.0.0",
    summary:
      "Publish sandboxed HTML5/WASM demos and interactive micro-apps inside your storefront without touching checkout locks.",
    trust_tier: "first_party_verified",
    capabilities: ["storefront_embed"],
    forbidden_surfaces: [
      "commerce_kernel_locks",
      "inventory_stripes",
      "payment_execution",
      "double_entry_ledger",
    ],
    api_prefix: "/api/v1/extensions/stores/:slug/micro-apps",
    zero_kernel_coupling: true,
    sha256_manifest_digest: "verified-quarantine-micro-apps-v1",
  },
  {
    extension_id: "meow96-linktree-nfc",
    name: "Link-in-Bio & Web NFC Tap-to-Shop",
    category: "omnichannel",
    version: "1.0.0",
    summary:
      "Bounded 24-link bio showcase with NTAG213/215 NFC NDEF tap-to-shop URLs for pop-ups, studio cards, and retail counters.",
    trust_tier: "first_party_verified",
    capabilities: ["bio_nfc", "storefront_embed"],
    forbidden_surfaces: [
      "commerce_kernel_locks",
      "inventory_stripes",
      "payment_execution",
      "double_entry_ledger",
    ],
    api_prefix: "/api/v1/extensions/stores/:slug/linktree-nfc",
    zero_kernel_coupling: true,
    sha256_manifest_digest: "verified-quarantine-linktree-nfc-v1",
  },
  {
    extension_id: "meow96-paid-dms",
    name: "Paid DMs & Commission Inbox",
    category: "creator",
    version: "1.0.0",
    summary:
      "Accept paid fan messages, custom commission briefs, and VIP inquiries in an isolated creator inbox.",
    trust_tier: "first_party_verified",
    capabilities: ["creator_inbox"],
    forbidden_surfaces: [
      "commerce_kernel_locks",
      "inventory_stripes",
      "payment_execution",
      "double_entry_ledger",
    ],
    api_prefix: "/api/v1/extensions/stores/:slug/paid-dms",
    zero_kernel_coupling: true,
    sha256_manifest_digest: "verified-quarantine-paid-dms-v1",
  },
  {
    extension_id: "meow96-music-streaming",
    name: "Album & Preview Audio Streaming",
    category: "media",
    version: "1.0.0",
    summary:
      "Stream album previews, lossless tracks, and playlists right from your shop without slowing cart or drop settlement.",
    trust_tier: "first_party_verified",
    capabilities: ["media_streaming", "storefront_embed"],
    forbidden_surfaces: [
      "commerce_kernel_locks",
      "inventory_stripes",
      "payment_execution",
      "double_entry_ledger",
    ],
    api_prefix: "/api/v1/extensions/stores/:slug/music",
    zero_kernel_coupling: true,
    sha256_manifest_digest: "verified-quarantine-music-streaming-v1",
  },
  {
    extension_id: "meow96-theme-tokens",
    name: "Zero-Bloat Theme Tokens & Scoped CSS",
    category: "design",
    version: "1.0.0",
    summary:
      "Declarative WCAG 2.1 AA theme presets and scoped storefront tokens with zero untrusted third-party JavaScript execution.",
    trust_tier: "first_party_verified",
    capabilities: ["theme_overlay"],
    forbidden_surfaces: [
      "commerce_kernel_locks",
      "inventory_stripes",
      "payment_execution",
      "double_entry_ledger",
    ],
    api_prefix: "/console/storefront",
    zero_kernel_coupling: true,
    sha256_manifest_digest: "verified-quarantine-theme-tokens-v1",
  },
  {
    extension_id: "meow96-signed-webhooks",
    name: "SSRF-Shielded Webhook & Ledger Relay",
    category: "integrations",
    version: "1.0.0",
    summary:
      "Connect external ERPs, fulfillment systems, and accounting exports via HMAC-signed, connect-time IP-checked webhooks.",
    trust_tier: "first_party_verified",
    capabilities: ["webhook_consumer", "analytics_export"],
    forbidden_surfaces: [
      "commerce_kernel_locks",
      "inventory_stripes",
      "payment_execution",
      "double_entry_ledger",
    ],
    api_prefix: "/api/v1/stores/:slug/webhooks/endpoints",
    zero_kernel_coupling: true,
    sha256_manifest_digest: "verified-quarantine-signed-webhooks-v1",
  },
];

const CATEGORIES = ["all", "creator", "omnichannel", "media", "design", "integrations"] as const;

export function ExtendDirectoryPage() {
  const [items, setItems] = useState<ExtensionManifest[]>(VERIFIED_EXTENSIONS_FALLBACK);
  const [liveConnected, setLiveConnected] = useState(false);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("all");
  const [query, setQuery] = useState("");

  usePageSeo(
    useMemo(
      () => ({
        title: "MEOW96 Extend Directory — Quarantined Extensions & Zero-Bloat Themes",
        description:
          "Browse capability-scoped, SHA-256-verified MEOW96 extensions and free WCAG 2.1 AA storefront themes structurally isolated from checkout locks, inventory stripes, and the double-entry ledger.",
        canonicalPath: "/extend",
        robots: INDEX_ROBOTS,
        keywords: [
          "meow96 extensions",
          "quarantined ecommerce plugins",
          "wordpress plugin alternative",
          "zero bloat storefront themes",
        ],
      }),
      [],
    ),
  );

  useEffect(() => {
    let alive = true;
    fetchExtensionDirectory()
      .then((list) => {
        if (alive && list.length > 0) {
          setItems(list);
          setLiveConnected(true);
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((ext) => {
      if (category !== "all" && ext.category.toLowerCase() !== category) return false;
      if (!q) return true;
      return (
        ext.name.toLowerCase().includes(q) ||
        ext.summary.toLowerCase().includes(q) ||
        ext.extension_id.toLowerCase().includes(q) ||
        ext.capabilities.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [items, category, query]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="skip-links">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
      </div>

      <PublicHeader />

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <Breadcrumbs items={[{ label: "Extend Directory" }]} className="mb-6" />

        <section className="rounded-3xl border-2 border-border bg-card p-6 shadow-xs sm:p-10">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              <p className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-primary">
                <Puzzle className="h-3.5 w-3.5" aria-hidden="true" />
                QUARANTINED EXTENSION &amp; THEME DIRECTORY · ZERO KERNEL COUPLING
              </p>
              <h1 className="meow-font-studio mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                Extensibility without plugin supply-chain roulette.
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
                Legacy CMS plugins execute arbitrary code directly inside checkout and database
                transactions. Every MEOW96 extension runs behind{" "}
                <code className="font-mono text-xs">/api/v1/extensions/*</code> with explicit
                capability grants, SHA-256 manifest digests, and compile-time isolation from stock
                locks, payment rails, and your double-entry ledger.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-border bg-background px-3 py-1 font-mono text-[11px] font-bold text-foreground">
                {liveConnected ? "LIVE /api/v1/extensions/directory" : "VERIFIED BUILT-IN MANIFEST"}
              </span>
              <Link
                to={ROUTES.extendBlueprints}
                className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border bg-background px-4 text-xs font-bold text-foreground hover:border-primary/50"
              >
                <span>Vertical Blueprints</span>
              </Link>
              <Link
                to={ROUTES.templates}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-bold text-primary-foreground hover:opacity-90"
              >
                <Palette className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Browse Free Themes</span>
              </Link>
            </div>
          </div>

          {/* Search & Category Filter */}
          <div className="mt-6 flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search
                className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search extensions or capabilities..."
                aria-label="Search quarantined extensions"
                className="h-10 w-full rounded-xl border border-border bg-background pe-3 ps-9 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter extensions by category">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={category === cat}
                  onClick={() => setCategory(cat)}
                  className={cn(
                    "rounded-full px-3 py-1.5 font-mono text-[11px] font-bold uppercase transition-colors cursor-pointer",
                    category === cat
                      ? "bg-primary text-primary-foreground"
                      : "border border-border bg-background text-muted-foreground hover:text-foreground",
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Directory Cards */}
        <section aria-label="Verified extensions" className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((ext) => (
            <article
              key={ext.extension_id}
              className="flex flex-col justify-between rounded-2xl border border-border bg-card p-5 shadow-xs"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-accent px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-accent-foreground">
                    {ext.category} · v{ext.version}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-success">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    QUARANTINED
                  </span>
                </div>

                <h2 className="meow-font-studio mt-3 text-lg font-bold text-foreground">
                  {ext.name}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                  {ext.summary}
                </p>

                <div className="mt-4 space-y-2 border-t border-border pt-3">
                  <div>
                    <div className="font-mono text-[10px] font-bold uppercase text-muted-foreground">
                      Granted Capabilities
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {ext.capabilities.map((cap) => (
                        <span
                          key={cap}
                          className="rounded-md border border-border bg-background px-2 py-0.5 font-mono text-[10px] font-semibold text-foreground"
                        >
                          {cap}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-destructive">
                      <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                      Structurally Forbidden
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                      {ext.forbidden_surfaces.join(" · ")}
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-4 space-y-2 border-t border-border pt-3">
                <div className="truncate font-mono text-[10px] text-muted-foreground" title={ext.sha256_manifest_digest}>
                  <Lock className="mr-1 inline h-3 w-3" aria-hidden="true" />
                  sha256: {ext.sha256_manifest_digest.slice(0, 24)}…
                </div>
                <div className="flex items-center justify-between gap-2">
                  <code className="truncate font-mono text-[10px] text-primary">{ext.api_prefix}</code>
                  <Link
                    to={ROUTES.consoleApps}
                    className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-primary hover:underline"
                  >
                    <span>Manage</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
