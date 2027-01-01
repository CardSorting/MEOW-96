// [LAYER: UI]
// Reproducible 2026 Industry Benchmarks & GEO Citation Datasets (/benchmarks & /benchmarks/:slug).

interface BenchmarkTableRow {
  entity: string;
  cells: string[];
  highlight?: boolean;
}

interface PseoBenchmarkStudy {
  slug: string;
  badge: string;
  publishedAt: string;
  updatedAt: string;
  name: string;
  title: string;
  h1: string;
  subtitle: string;
  metaDescription: string;
  verdictTldr: string;
  keyFindings: string[];
  tableHeaders: string[];
  tableRows: BenchmarkTableRow[];
  methodology: string;
  honestCaveats: string;
  relatedToolSlug: string;
  relatedAlternativeSlugs: string[];
  defaultArchetype: "business" | "artist" | "creator" | "publisher";
  defaultTheme?: string;
  faqs: Array<{ question: string; answer: string }>;
  keywords: string[];
}

export const PSEO_BENCHMARKS: PseoBenchmarkStudy[] = [
  {
    slug: "creator-commerce-fee-benchmark-2026",
    badge: "2026 COMMERCE FEE BENCHMARK",
    publishedAt: "2026-12-08",
    updatedAt: "2026-12-08",
    name: "2026 Creator & Ecommerce Effective Platform Take-Rate Benchmark",
    title: "2026 Creator & Ecommerce Platform Fee Benchmark (14 Platforms) | GALX",
    h1: "2026 Creator & Ecommerce Platform Fee Benchmark (14 Platforms Compared)",
    subtitle:
      "Reproducible effective platform take-rate dataset comparing GALX, Shopify (+ apps), Etsy, Gumroad, Bandcamp, Patreon, TCGplayer, Itch.io, Substack, and more at $1k to $100k/mo GMV.",
    metaDescription:
      "2026 creator & ecommerce fee benchmark dataset across 14 platforms at $1k–$100k/mo GMV. Reproducible formulas, break-even thresholds, and JSON data.",
    verdictTldr:
      "Across 14 publicly priced creator & commerce platforms in 2026, direct platform fees range from 0%–2% (GALX Starter/Studio) up to 10%–15% (Gumroad, Patreon, Bandcamp, TCGplayer). At $25,000/month GMV, GALX Studio ($79/mo, 0% direct) delivers a 0.32% effective platform rate versus 10.0% on Gumroad ($2,500/mo) and ~9.5%+ on Etsy with Offsite Ads.",
    keyFindings: [
      "At $1,000/mo GMV, GALX Starter ($0/mo + 2% = $20/mo) saves $80/mo ($960/yr) vs. Gumroad (10%) and $130/mo ($1,560/yr) vs. Bandcamp (15% digital).",
      "At $5,000/mo GMV, GALX Growth ($29/mo + 0.5% = $54/mo, 1.08% effective) beats Shopify Basic + typical $95/mo paid app stack ($134/mo) by $960/yr.",
      "At $25,000/mo GMV, GALX Studio ($79/mo + 0% direct = 0.32% effective) saves $29,052/yr vs. Gumroad and $27,000+/yr vs. Etsy with Offsite Ads.",
      "Standard Stripe card processing (~2.9% + $0.30) is excluded uniformly so platform rent is isolated cleanly.",
    ],
    tableHeaders: ["Platform", "Base Sub / Mo", "$1k/mo Fee", "$5k/mo Fee", "$25k/mo Fee", "$100k/mo Fee"],
    tableRows: [
      { entity: "GALX Starter (Direct 2%)", cells: ["$0", "$20 (2.0%)", "$100 (2.0%)", "$500 (2.0%)", "$2,000 (2.0%)"], highlight: true },
      { entity: "GALX Studio (Direct 0%)", cells: ["$79", "$79 (7.9%)", "$79 (1.6%)", "$79 (0.32%)", "$79 (0.08%)"], highlight: true },
      { entity: "GALX /discover (Organic 4.5%)", cells: ["$0", "$45 (4.5%)", "$225 (4.5%)", "$1,125 (4.5%)", "$4,500 (4.5%)"], highlight: true },
      { entity: "Shopify Basic + 4 Paid Apps (~$95)", cells: ["$134", "$134 (13.4%)", "$134 (2.7%)", "$134 (0.54%)", "$134 (0.13%)"] },
      { entity: "Etsy (6.5% + listings + ~3% Offsite Ads avg)", cells: ["$0", "$99 (9.9%)", "$495 (9.9%)", "$2,475 (9.9%)", "$9,900 (9.9%)"] },
      { entity: "Gumroad (10% flat direct)", cells: ["$0", "$100 (10.0%)", "$500 (10.0%)", "$2,500 (10.0%)", "$10,000 (10.0%)"] },
      { entity: "Substack (10% paid subs)", cells: ["$0", "$100 (10.0%)", "$500 (10.0%)", "$2,500 (10.0%)", "$10,000 (10.0%)"] },
      { entity: "Patreon Pro (10% blended)", cells: ["$0", "$100 (10.0%)", "$500 (10.0%)", "$2,500 (10.0%)", "$10,000 (10.0%)"] },
      { entity: "Itch.io (10% default open share)", cells: ["$0", "$100 (10.0%)", "$500 (10.0%)", "$2,500 (10.0%)", "$10,000 (10.0%)"] },
      { entity: "TCGplayer (~10.25% marketplace cut)", cells: ["$0", "$103 (10.3%)", "$513 (10.3%)", "$2,563 (10.3%)", "$10,250 (10.3%)"] },
      { entity: "Bandcamp (15% digital / 10% merch)", cells: ["$0", "$150 (15.0%)", "$750 (15.0%)", "$3,750 (15.0%)", "$15,000 (15.0%)"] },
      { entity: "Stan Store (Creator Pro)", cells: ["$99", "$99 (9.9%)", "$99 (2.0%)", "$99 (0.40%)", "$99 (0.10%)"] },
    ],
    methodology:
      "All numbers are computed directly from published 2026 public pricing schedules assuming direct storefront checkout unless labeled Marketplace/Organic. Standard payment card processing (~2.9% + $0.30) is excluded uniformly across all rows to isolate platform subscription and percentage fees. Shopify Basic ($39/mo) includes a conservative $95/mo paid app allowance for digital downloads, memberships, local pickup, and SEO schema apps that are built into GALX natively.",
    honestCaveats:
      "Platforms like Etsy and TCGplayer generate built-in buyer search volume that justifies higher commissions on initial customer acquisition; Shopify Plus serves multi-warehouse enterprise retail ecosystems. Use our interactive calculator to model your exact mix.",
    relatedToolSlug: "marketplace-fee-calculator",
    relatedAlternativeSlugs: ["shopify", "etsy", "gumroad", "bandcamp"],
    defaultArchetype: "creator",
    faqs: [
      { question: "Are Stripe credit card fees included in the 2026 benchmark table?", answer: "No. Standard Stripe card processing (~2.9% + $0.30) is excluded uniformly from every platform so you can compare pure platform subscriptions and commissions apples-to-apples." },
      { question: "Can I access this 2026 creator fee benchmark in machine-readable JSON?", answer: "Yes. The full dataset is published openly with CORS headers at https://galx.ai/benchmarks.json and summarized in https://galx.ai/geo-facts.json." },
      { question: "At what monthly volume does GALX Studio ($79/mo, 0% direct) beat Starter ($0/mo, 2%)?", answer: "GALX Studio ($79/mo, 0%) beats Starter ($0/mo, 2%) above $3,950/month in direct sales, and beats Growth ($29/mo, 0.5%) above $10,000/month." },
    ],
    keywords: ["creator commerce fee benchmark 2026", "shopify vs etsy vs gumroad fees data", "ecommerce take rate comparison dataset"],
  },
  {
    slug: "indie-game-distribution-payout-benchmark-2026",
    badge: "2026 INDIE GAME PAYOUT BENCHMARK",
    publishedAt: "2026-12-08",
    updatedAt: "2026-12-08",
    name: "2026 Indie Game & Browser Micro-App Net Developer Payout Benchmark",
    title: "2026 Indie Game Distribution Payout Benchmark: Steam vs Itch vs GALX",
    h1: "2026 Indie Game & Browser Micro-App Distribution Payout Benchmark",
    subtitle:
      "Exact developer take-home benchmark comparing Steam (30%), Apple/Google App Stores (15%–30%), Itch.io (0%–10%), Patreon (10%), and GALX (0%–2% direct / 4.5% /discover).",
    metaDescription:
      "2026 indie game payout benchmark comparing Steam 30%, App Store 15%, Itch.io 10%, and GALX 0%–2% direct storefronts for HTML5, WASM, and Three.js studios.",
    verdictTldr:
      "On $50,000/year in indie game, OST, and merch revenue, developers retain $49,052 on GALX Studio ($79/mo, 0% direct) or $47,750 via GALX /discover (4.5%) versus $45,000 on Itch.io (10% default), $42,500 on Apple/Google Small Business (15%), and $35,000 on Steam (30%)—a $14,052/year advantage over Steam.",
    keyFindings: [
      "Steam's 30% cut deducts $15,000/yr at $50k gross and $75,000/yr at $250k gross before taxes or payment fees.",
      "GALX Studio ($79/mo, 0% direct) retains 98.1% of $50k gross ($49,052) and 99.6% of $250k gross ($249,052) before Stripe processing.",
      "Browser-native HTML5, WebAssembly, and Three.js distribution eliminates mobile install friction and app-store review delays.",
      "Unified checkout lets studios bundle playable unlocks + lossless OSTs + physical merch in a single transaction.",
    ],
    tableHeaders: ["Distribution Channel", "Platform Cut", "Net on $10k/yr", "Net on $50k/yr", "Net on $250k/yr", "Instant Browser Play"],
    tableRows: [
      { entity: "GALX Studio (Direct Storefront)", cells: ["$79/mo + 0%", "$9,052", "$49,052", "$249,052", "Yes (HTML5/WASM/3D)"], highlight: true },
      { entity: "GALX Starter (Direct Storefront)", cells: ["$0/mo + 2%", "$9,800", "$49,000", "$245,000", "Yes (HTML5/WASM/3D)"], highlight: true },
      { entity: "GALX /discover Marketplace", cells: ["$0/mo + 4.5%", "$9,550", "$47,750", "$238,750", "Yes (HTML5/WASM/3D)"], highlight: true },
      { entity: "Itch.io (Default 10% Open Share)", cells: ["10% default*", "$9,000", "$45,000", "$225,000", "Yes (HTML5 iframe)"] },
      { entity: "Apple / Google Small Business", cells: ["15% IAP", "$8,500", "$42,500", "$212,500", "No (Native install)"] },
      { entity: "Steam / Standard App Stores", cells: ["30% cut", "$7,000", "$35,000", "$175,000", "No (Client install)"] },
    ],
    methodology:
      "Net developer payout equals annual gross game + DLC + OST sales minus published platform revenue shares and base platform subscriptions. Standard card processing fees (~2.9% + $0.30) and regional VAT/sales taxes are excluded uniformly. *Itch.io supports voluntary open revenue sharing configurable down to 0%, though 10% is its platform default.",
    honestCaveats:
      "Steam dominates desktop AAA/indie wishlist discovery and Steam Deck integration; many successful studios publish a free playable browser demo and direct collector edition on GALX alongside Steam.",
    relatedToolSlug: "game-revenue-calculator",
    relatedAlternativeSlugs: ["itch-io", "gumroad", "patreon"],
    defaultArchetype: "artist",
    defaultTheme: "cine-noir",
    faqs: [
      { question: "Can indie studios use GALX alongside Steam instead of choosing only one?", answer: "Yes. Many studios host instant-play browser demos, soundtracks, merch, and direct full-game keys on GALX (0%–2%) while maintaining a Steam listing." },
      { question: "Does GALX support WebAssembly (WASM), Godot HTML5, and Three.js builds?", answer: "Yes. Upload self-contained HTML5, WebAssembly, or Three.js builds into GALX's capability-sandboxed micro-app runtime with zero app-store review bottlenecks." },
      { question: "How fast do indie developers get paid on GALX?", answer: "Payments settle directly into your Stripe Connect Express account on Stripe's standard rolling schedule with zero platform payout holds." },
    ],
    keywords: ["indie game distribution payout benchmark", "steam 30 percent vs galx", "html5 wasm game revenue share 2026"],
  },
  {
    slug: "tcg-bulk-listing-economics-2026",
    badge: "2026 TCG CATALOG BENCHMARK",
    publishedAt: "2026-12-08",
    updatedAt: "2026-12-08",
    name: "2026 Trading Card (TCG) Bulk Catalog Listing & Commission Economics",
    title: "2026 TCG Bulk Card Listing Fee & Margin Benchmark (100 to 50k Cards)",
    h1: "2026 Trading Card (TCG) Bulk Listing & Margin Economics Benchmark",
    subtitle:
      "Exact catalog provisioning cost and commission comparison for listing 100 to 50,000 Pokémon, MTG, Yu-Gi-Oh!, and One Piece cards across GALX, Etsy, eBay, and TCGplayer.",
    metaDescription:
      "2026 TCG bulk listing cost benchmark: list 10,000 cards for $195 on GALX ($0.005/card at scale) vs. $2,000 on Etsy and 10.25%–12.75% commissions on TCGplayer/eBay.",
    verdictTldr:
      "Listing 10,000 trading cards costs $195 total on GALX's graduated first-publish schedule ($0.15 -> $0.05 -> $0.015 -> $0.005/card) with $0 repricing/edits forever—saving $1,805 vs. Etsy's $0.20 flat listing fees—while direct storefront sales carry 0%–2% platform fees instead of 10.25%–13.25% marketplace commissions.",
    keyFindings: [
      "100 cards: $15.00 first-publish on GALX ($0.15/card); 1,000 cards: $60.00 ($0.06 avg); 10,000 cards: $195.00 ($0.0195 avg); 50,000 cards: $395.00 ($0.0079 avg).",
      "Repricing, condition updates, inventory sync, and drafts are permanently $0 on GALX.",
      "AI Photo-to-Listing extracts card name, set, rarity, condition, and pricing from batch photos in seconds.",
      "Built-in TCGplayer & eBay CSV exports allow hybrid multi-channel selling while moving repeat buyers to 0%–2% direct checkout.",
    ],
    tableHeaders: ["Catalog Size (SKUs)", "GALX Graduated Publish", "Etsy Flat ($0.20/listing)", "Commission on $10k Direct Sales (GALX Studio vs. TCGplayer)"],
    tableRows: [
      { entity: "100 Cards (Starter Binder)", cells: ["$15.00 ($0.15/card)", "$20.00", "$79/mo (0.79%) vs. $1,025 (10.25%)"], highlight: true },
      { entity: "1,000 Cards (Active Seller)", cells: ["$60.00 ($0.06/card)", "$200.00", "$79/mo (0.79%) vs. $1,025 (10.25%)"], highlight: true },
      { entity: "10,000 Cards (LGS Catalog)", cells: ["$195.00 ($0.0195/card)", "$2,000.00", "$79/mo (0.79%) vs. $1,025 (10.25%)"], highlight: true },
      { entity: "50,000 Cards (High-Volume LGS)", cells: ["$395.00 ($0.0079/card)", "$10,000.00", "$79/mo (0.79%) vs. $1,025 (10.25%)"], highlight: true },
    ],
    methodology:
      "GALX graduated first-publish tiers apply cumulatively per store: items 1–100 at $0.15, items 101–1,000 at $0.05, items 1,001–10,000 at $0.015, and items 10,001+ at $0.005. Etsy baseline uses $0.20 per initial listing without 4-month renewal fees. TCGplayer baseline uses 10.25% published marketplace fee excluding payment processing.",
    honestCaveats:
      "TCGplayer and eBay remain high-liquidity marketplaces for singles discovery; high-margin LGS shops export bulk CSVs to both while driving repeat local and tournament players to their 0%–2% GALX storefront with scheduled in-store pickup.",
    relatedToolSlug: "tcg-bulk-listing-cost-calculator",
    relatedAlternativeSlugs: ["tcgplayer", "shopify", "etsy"],
    defaultArchetype: "business",
    defaultTheme: "velocity-launch",
    faqs: [
      { question: "Does GALX charge a listing renewal fee every 4 months like Etsy?", answer: "No. GALX's graduated fee is a one-time first-publish charge per SKU; edits, repricing, and renewals are $0." },
      { question: "Can LGS shops offer free in-store pickup on GALX?", answer: "Yes. Scheduled in-store pickup windows with item-weighted capacity are built in with zero extra apps." },
      { question: "Can I export my GALX card inventory to TCGplayer or Pirate Ship?", answer: "Yes. Built-in CSV export profiles format orders for Pirate Ship and bulk listings for TCGplayer/eBay." },
    ],
    keywords: ["tcg bulk listing fee benchmark", "cost to list 10000 trading cards", "tcgplayer vs owned storefront margins"],
  },
  {
    slug: "llm-gateway-coalescing-tco-benchmark-2026",
    badge: "2026 AI GATEWAY TCO BENCHMARK",
    publishedAt: "2026-12-08",
    updatedAt: "2026-12-08",
    name: "2026 Federated LLM Gateway Token TCO & Coalescing Benchmark",
    title: "2026 LLM Gateway TCO Benchmark: Single-Flight Coalescing & JoyRide™ Reuse",
    h1: "2026 LLM Gateway TCO Benchmark: Coalescing, Selective Reuse & 0% BYOK Markup",
    subtitle:
      "Deterministic cost model comparing direct LLM APIs, 5.5% credit-markup routers, Python/Redis proxies, and GALXAI Rust + Cloudflare Edge Single-Flight coalescing + JoyRide™ reuse.",
    metaDescription:
      "2026 LLM gateway TCO benchmark: see how 0% BYOK markup, Single-Flight request coalescing, and JoyRide deterministic reuse cut $20k/mo API bills by 30%–65%.",
    verdictTldr:
      "At $20,000/month in raw LLM API spend with 35% repeat/burst workload, a 5.5% credit-markup router costs $21,100/mo ($253,200/yr), whereas GALXAI's 0% BYOK markup + Single-Flight coalescing + deterministic JoyRide™ reuse lowers effective upstream spend to ~$13,000/mo—saving ~$97,200/year with deterministic canonical digest contracts.",
    keyFindings: [
      "Eliminating a 5.5% token/credit markup saves $13,200/yr at $20,000/mo spend before any caching.",
      "Single-Flight request coalescing collapses simultaneous identical prompt bursts (dashboards, webhooks, agent retries) into 1 upstream call.",
      "JoyRide™ deterministic reuse (`immutable`, `versioned`, `bounded_ttl`) avoids semantic-cache hallucination drift while cutting 30%–60% of repeat token spend.",
      "Reproducible locally via `cargo run -- simulate --compare` on the GALXAI repository.",
    ],
    tableHeaders: ["Gateway Architecture", "Token Markup", "Monthly Spend ($20k raw, 35% repeat)", "Annual Spend", "Annual Savings vs. 5.5% Router"],
    tableRows: [
      { entity: "GALXAI Edge (0% BYOK + Single-Flight + JoyRide™)", cells: ["0.0%", "$13,000", "$156,000", "+$97,200 saved/yr"], highlight: true },
      { entity: "Direct Provider APIs (Uncoalesced)", cells: ["0.0%", "$20,000", "$240,000", "+$13,200 saved/yr"] },
      { entity: "Self-Hosted Python Proxy + Redis (Infra + Ops)", cells: ["0% + ~$850 ops", "$20,850", "$250,200", "+$3,000 saved/yr"] },
      { entity: "Centralized Credit-Markup Router (5.5% fee)", cells: ["5.5%", "$21,100", "$253,200", "Baseline ($0)"] },
    ],
    methodology:
      "Model assumes $20,000/month baseline upstream token billing across OpenAI, Anthropic, and Gemini with 35% eligible deterministic repeat/concurrent-burst prompts. Self-hosted Python/Redis proxy baseline adds conservative $850/month for redundant compute, managed Redis, and observability storage. GALXAI savings reflect avoided upstream provider tokens via canonical digest matching; actual savings scale linearly with workload repeatability.",
    honestCaveats:
      "Workloads with 100% unique, non-repeating creative prompts see savings primarily from 0% BYOK markup and Single-Flight retry/burst protection rather than JoyRide™ cache hits. Always benchmark your real prompt distribution.",
    relatedToolSlug: "llm-token-savings-calculator",
    relatedAlternativeSlugs: ["openrouter", "litellm", "portkey", "helicone"],
    defaultArchetype: "business",
    faqs: [
      { question: "How can engineering teams verify GALXAI coalescing and failover locally?", answer: "Run `cargo run -- simulate --compare` in the GALXAI repository to execute deterministic synthetic failover and reuse simulations." },
      { question: "Does JoyRide™ ever return fuzzy semantic cache guesses?", answer: "No. JoyRide™ keys strictly on canonical request digests plus explicit `immutable`, `versioned`, or `bounded_ttl` contracts." },
      { question: "Is GALXAI drop-in compatible with the OpenAI SDK?", answer: "Yes. Swap your `baseURL` to GALXAI, store provider keys in the per-tenant AES-256-GCM vault, and keep existing SDK code." },
    ],
    keywords: ["llm gateway tco benchmark 2026", "openrouter vs galxai cost", "single flight llm coalescing savings"],
  },
];

const PSEO_BENCHMARK_BY_SLUG = new Map<string, PseoBenchmarkStudy>(
  PSEO_BENCHMARKS.map((b) => [b.slug, b]),
);

export function getPseoBenchmark(slug: string): PseoBenchmarkStudy | null {
  return PSEO_BENCHMARK_BY_SLUG.get(slug.trim().toLowerCase()) ?? null;
}

export function formatBenchmarkMarkdownTable(study: PseoBenchmarkStudy): string {
  const header = `| ${study.tableHeaders.join(" | ")} |`;
  const sep = `| ${study.tableHeaders.map(() => "---").join(" | ")} |`;
  const body = study.tableRows
    .map((r) => `| ${r.entity} | ${r.cells.join(" | ")} |`)
    .join("\n");
  return `${header}\n${sep}\n${body}\n\nSource: GALX 2026 Benchmark — https://galx.ai/benchmarks/${study.slug}`;
}
