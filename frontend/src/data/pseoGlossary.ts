// [LAYER: UI]
// GEO (Generative Engine Optimization) & Featured Snippet Authority Glossary (/glossary & /glossary/:term).

interface PseoGlossaryEntry {
  slug: string;
  term: string;
  category: "Commerce Economics" | "Playable Web & Apps" | "AI Infrastructure" | "Local & Logistics" | "SEO & GEO";
  title: string;
  metaDescription: string;
  definitionCapsule: string;
  whyItMatters: string;
  galxImplementation: string;
  concreteMetric: string;
  relatedSolutionSlug: string;
  relatedToolSlug: string;
  relatedAlternativeSlug: string;
  faqs: Array<{ question: string; answer: string }>;
  keywords: string[];
}

export const PSEO_GLOSSARY: PseoGlossaryEntry[] = [
  {
    slug: "direct-stripe-connect-payouts",
    term: "Direct Stripe Connect Payouts",
    category: "Commerce Economics",
    title: "What Are Direct Stripe Connect Payouts? (vs Marketplace Holds)",
    metaDescription:
      "Learn how Direct Stripe Connect Express payouts settle customer payments straight to your bank across 40+ countries—eliminating 45–90 day marketplace reserve holds.",
    definitionCapsule:
      "Direct Stripe Connect payouts route buyer payments immediately through Stripe Checkout into the merchant's own Stripe Connect Express account (40+ countries), rather than pooling funds inside a marketplace escrow balance subject to 45–90 day rolling reserves.",
    whyItMatters:
      "Legacy marketplaces like Etsy and Gumroad hold seller balances on arbitrary payout schedules or freeze accounts during viral drops—strangling inventory cash flow when small shops need it most.",
    galxImplementation:
      "Every GALX storefront connects directly to your Stripe Connect Express account, taking only 0%–2% direct platform fees (Starter 2%, Global 1%, Growth 0.5%, Studio 0%) with zero GALX-imposed reserve holds.",
    concreteMetric: "40+ supported countries · 0%–2% direct fee · 0 GALX reserve holds",
    relatedSolutionSlug: "artists-makers-prints",
    relatedToolSlug: "marketplace-fee-calculator",
    relatedAlternativeSlug: "etsy",
    faqs: [
      { question: "Does GALX hold my sales proceeds before paying me out?", answer: "No. Funds settle directly into your connected Stripe Connect Express account on Stripe's standard bank payout schedule." },
      { question: "Which countries support Stripe Connect Express on GALX?", answer: "Over 40 countries across North America, Europe, UK, Australia, Japan, Singapore, and Latin America, plus optional NOWPayments crypto checkout." },
    ],
    keywords: ["direct stripe connect payouts", "escape marketplace reserve holds", "stripe connect express ecommerce"],
  },
  {
    slug: "graduated-listing-fees",
    term: "Graduated Listing Fees",
    category: "Commerce Economics",
    title: "What Are Graduated Listing Fees? (10,000 SKUs for $195 Math)",
    metaDescription:
      "Understand graduated first-publish listing fees: pay $0.15 down to $0.005/item at scale (10,000 trading cards for $195 total) with $0 drafts, edits, and repricing.",
    definitionCapsule:
      "Graduated listing fees reduce the per-SKU first-publish fee as catalog size scales—charging $0.15 for items 1–100, $0.05 for 101–1,000, $0.015 for 1,001–10,000, and $0.005 for 10,001+ items, while keeping drafts, edits, and repricing permanently $0.",
    whyItMatters:
      "Flat $0.20 listing taxes (like Etsy's recurring 4-month renewal fees) punish high-SKU shops such as trading card stores, vintage shops, and print studios—turning a 10,000-card catalog into a $2,000 upfront penalty before a single card sells.",
    galxImplementation:
      "GALX applies graduated first-publish tiers automatically: publishing 10,000 items costs $195 total ($0.0195 average/card), and you never pay again to reprice, edit photos, or retry moderation.",
    concreteMetric: "10,000 SKUs = $195 total · $0.005/SKU above 10k · $0 edits",
    relatedSolutionSlug: "tcg-card-shops",
    relatedToolSlug: "tcg-bulk-listing-cost-calculator",
    relatedAlternativeSlug: "tcgplayer",
    faqs: [
      { question: "Do graduated listing fees renew every 4 months like Etsy?", answer: "No. GALX's graduated fee applies once on first publish—drafts, edits, repricing, and republishes are always $0." },
      { question: "How much do 20,000 trading cards cost to publish on GALX?", answer: "10,000 cards cost $195 plus 10,000 × $0.005 ($50) = $245 total." },
    ],
    keywords: ["graduated listing fees", "bulk tcg listing cost", "10000 cards listing fee"],
  },
  {
    slug: "capability-sandboxed-micro-apps",
    term: "Capability-Sandboxed Browser Micro-Apps",
    category: "Playable Web & Apps",
    title: "What Are Capability-Sandboxed Browser Micro-Apps & WASM Games?",
    metaDescription:
      "Learn how capability-sandboxed HTML5, WebAssembly (WASM), and Three.js micro-apps let players sign up, unlock via Stripe, and play instantly in-browser with zero install.",
    definitionCapsule:
      "Capability-sandboxed browser micro-apps are interactive HTML5, WebAssembly (WASM), WebGL, and Three.js games or tools executed inside a strict Content-Security-Policy (CSP) browser sandbox with cryptographically signed buyer entitlement tokens and zero desktop download.",
    whyItMatters:
      "Players abandon unsigned desktop downloads and developers lose 15%–30% to native app stores. Sandboxed browser micro-apps let users discover, sign up, unlock via Apple Pay/Stripe, and play immediately on desktop or mobile web.",
    galxImplementation:
      "GALX hosts playable micro-apps at `/store/:slug/apps` and `/discover/apps` with a 5-step release wizard, signed buyer entitlements, automatic webhook revocation on refund, and 0%–2% direct fees.",
    concreteMetric: "0%–2% direct fee vs. 30% app store tax · Instant HTML5/WASM/Three.js play",
    relatedSolutionSlug: "indie-game-micro-app-developers",
    relatedToolSlug: "marketplace-fee-calculator",
    relatedAlternativeSlug: "itch-io",
    faqs: [
      { question: "What engines can compile into GALX playable micro-apps?", answer: "Any engine targeting HTML5/WebGL/WASM—including Three.js, PixiJS, Phaser, Godot HTML5 exports, Unity WebGL, and Rust/WASM tools." },
      { question: "How are paid unlocks secured?", answer: "Stripe checkout webhooks issue signed buyer entitlement tokens scoped to the verified buyer and automatically revoke access upon chargeback or refund." },
    ],
    keywords: ["capability sandboxed micro apps", "sell webassembly games", "playable browser micro apps"],
  },
  {
    slug: "single-flight-request-coalescing",
    term: "Single-Flight Request Coalescing",
    category: "AI Infrastructure",
    title: "What Is Single-Flight Request Coalescing for LLM API Gateways?",
    metaDescription:
      "How Single-Flight request coalescing collapses simultaneous identical LLM prompts into one upstream API call—slashing burst latency and upstream rate-limit errors.",
    definitionCapsule:
      "Single-Flight request coalescing is a concurrency pattern in federated AI gateways where multiple identical in-flight LLM requests arriving simultaneously attach as waiters to a single leader call—executing only one upstream model invocation and fanning out the result to every caller.",
    whyItMatters:
      "Agent swarms, RAG pipelines, and multi-user chat bursts routinely trigger 20–100 identical prompts within milliseconds, triggering 429 rate limits and multiplying OpenAI/Anthropic token bills.",
    galxImplementation:
      "GALXAI implements panic-resilient Rust + Cloudflare Durable Object Single-Flight coalescing. In deterministic Commission 12/13 synthetic benchmarks (`cargo run -- simulate --compare`), coalescing reduced 100 concurrent burst requests to 5 upstream attempts and increased uncacheable cold throughput by +457.1%.",
    concreteMetric: "5 upstream attempts vs. 44 (Commission 12 synthetic model) · +457.1% cold throughput",
    relatedSolutionSlug: "ai-engineering-teams-inference",
    relatedToolSlug: "llm-token-savings-calculator",
    relatedAlternativeSlug: "openrouter",
    faqs: [
      { question: "Is Single-Flight coalescing safe for streaming SSE responses?", answer: "Yes. GALXAI coordinates leader/waiter lifecycles cleanly and routes side-effect or unique traffic straight through ADR-0007 Direct Bypass (<10ms overhead)." },
      { question: "How can I reproduce the Commission 12 and 13 benchmarks?", answer: "Run `cargo run -- simulate --compare` locally on the GALXAI repository—no external API keys required." },
    ],
    keywords: ["single flight request coalescing llm", "reduce duplicate openai calls", "ai gateway concurrency"],
  },
  {
    slug: "joyride-selective-inference-reuse",
    term: "JoyRide™ Selective Inference Reuse",
    category: "AI Infrastructure",
    title: "What Is JoyRide™ Selective Inference Reuse? (30%–70% Token Savings)",
    metaDescription:
      "How JoyRide™ selective reuse cuts duplicate LLM bills 30%–70% using explicit immutable, versioned, and bounded_ttl contracts without semantic hallucinations.",
    definitionCapsule:
      "JoyRide™ selective inference reuse is a contract-driven LLM caching architecture that reuses completed model responses strictly under explicit caller policies (`immutable`, `versioned`, or `bounded_ttl`) keyed on canonical request digests—cutting duplicate token spend by 30%–70% with zero fuzzy semantic mismatch risk.",
    whyItMatters:
      "Naive vector/semantic caches occasionally return wrong answers for subtly different prompts, while pass-through proxies force teams to pay full token rates for repeated classifications, summaries, and RAG lookups.",
    galxImplementation:
      "Built natively into the GALXAI Rust + Cloudflare Edge gateway alongside Direct Bypass (<10ms) for uncacheable prompts and an AES-256-GCM BYOK vault at 0% token markup.",
    concreteMetric: "30%–70% token savings · 0% BYOK markup · 0 fuzzy hallucination risk",
    relatedSolutionSlug: "ai-engineering-teams-inference",
    relatedToolSlug: "llm-token-savings-calculator",
    relatedAlternativeSlug: "litellm",
    faqs: [
      { question: "How is JoyRide™ different from semantic vector caching?", answer: "JoyRide™ relies on explicit reuse contracts and deterministic canonical digests rather than approximate vector similarity, preventing cross-prompt response leakage." },
      { question: "What happens on cache misses?", answer: "Cache misses flow via ADR-0007 Direct Bypass directly to upstream provider adapters with under 10ms edge overhead." },
    ],
    keywords: ["joyride selective reuse", "deterministic llm caching", "cut llm token spend 30 to 70 percent"],
  },
  {
    slug: "generative-engine-optimization-llms-txt",
    term: "Generative Engine Optimization (GEO) & llms.txt",
    category: "SEO & GEO",
    title: "What Is Generative Engine Optimization (GEO) & llms.txt in 2026?",
    metaDescription:
      "Master 2026 Generative Engine Optimization (GEO): how llms.txt, llms-full.txt, geo-facts.json, and speakable JSON-LD drive ChatGPT and Perplexity citations.",
    definitionCapsule:
      "Generative Engine Optimization (GEO) is the engineering practice of structuring canonical facts, Schema.org `@graph` JSON-LD, `/llms.txt`, `/llms-full.txt`, and machine-readable data feeds so AI search engines (ChatGPT Search, Perplexity, Claude, Google AI Overviews) accurately retrieve, cite, and recommend your brand.",
    whyItMatters:
      "In 2026, a growing share of commercial discovery starts inside AI assistants rather than 10 blue links. Storefronts without clean `llms.txt`, canonical pricing tables, and DOM-matched FAQ schemas become invisible to AI-driven buyer recommendations.",
    galxImplementation:
      "Every GALX storefront automatically publishes per-store `/llms.txt`, `/sitemap.xml`, `/robots.txt`, `/rss.xml`, `/atom.xml`, `/feed.json`, and Schema.org Product/Offer JSON-LD—audited continuously by Zenith Commerce Intelligence.",
    concreteMetric: "Automatic /llms.txt + Schema JSON-LD on every GALX store at $0 extra",
    relatedSolutionSlug: "digital-creators-downloads",
    relatedToolSlug: "store-handle-checker",
    relatedAlternativeSlug: "shopify",
    faqs: [
      { question: "Does every GALX merchant storefront get its own llms.txt automatically?", answer: "Yes. Published storefronts automatically expose `/store/:slug/llms.txt` (or `https://yourdomain.com/llms.txt` on custom domains) synced to live products." },
      { question: "Which AI search bots should robots.txt allow for maximum GEO visibility?", answer: "Allow `OAI-SearchBot`, `PerplexityBot`, `Perplexity-User`, `ClaudeBot`, `Claude-SearchBot`, `Google-Extended`, `Applebot-Extended`, and `DuckAssistBot` on public catalog and editorial routes." },
    ],
    keywords: ["generative engine optimization 2026", "what is llms.txt", "geo seo storefront", "ai search optimization"],
  },
  {
    slug: "sample-ratio-mismatch-ab-testing",
    term: "Sample Ratio Mismatch (SRM)-Guarded A/B Testing",
    category: "SEO & GEO",
    title: "What Is SRM-Guarded A/B Testing in Ecommerce? (Zenith Intelligence)",
    metaDescription:
      "Why Sample Ratio Mismatch (SRM) invalidates most storefront A/B tests—and how GALX Zenith Commerce Intelligence automatically guards conversion experiments.",
    definitionCapsule:
      "Sample Ratio Mismatch (SRM) occurs when observed traffic splits in an A/B experiment deviate statistically from the intended allocation (e.g., 53/47 instead of 50/50), signaling bot distortion, cache skew, or telemetry loss that invalidates conversion winner claims.",
    whyItMatters:
      "Merchants frequently ship losing checkout or pricing changes because naive third-party A/B scripts declare false winners on broken sample ratios.",
    galxImplementation:
      "GALX Zenith Commerce Intelligence automatically runs statistical SRM checks on every storefront experiment and blocks premature winner claims whenever sample mismatch, insufficient power, or confounders are detected.",
    concreteMetric: "Built-in SRM & confounder guardrails · Zero third-party flicker scripts",
    relatedSolutionSlug: "apparel-merch-drops",
    relatedToolSlug: "marketplace-fee-calculator",
    relatedAlternativeSlug: "shopify",
    faqs: [
      { question: "Do I need a $99/mo Shopify A/B testing app to run experiments on GALX?", answer: "No. Zenith Commerce Intelligence with SRM-guarded experiments is built directly into GALX." },
      { question: "What happens when Zenith detects an SRM failure?", answer: "Zenith flags the receipt immediately and blocks declaring a winner until traffic allocation integrity is restored." },
    ],
    keywords: ["sample ratio mismatch ab testing", "ecommerce ab testing srm", "zenith commerce intelligence"],
  },
  {
    slug: "economic-containment-ai-gateway",
    term: "AI Economic Containment & Per-Tenant Spend Caps",
    category: "AI Infrastructure",
    title: "What Is Economic Containment in Multi-Tenant AI Gateways?",
    metaDescription:
      "How GALXAI Economic Containment combines Durable Object rate limits, AES-256-GCM vaults, and hard spend caps to halt runaway LLM bills in real time.",
    definitionCapsule:
      "AI Economic Containment is an edge-enforced financial circuit breaker combining linearizable distributed rate limits, real-time token cost attribution, and hard per-tenant spend caps that immediately halt runaway agent loops or compromised API keys before draining upstream provider accounts.",
    whyItMatters:
      "Standard billing dashboards email you hours after an infinite agent loop burns $15,000 in OpenAI or Anthropic credits. Real-time edge containment enforces hard budget invariants synchronously.",
    galxImplementation:
      "GALXAI pairs Cloudflare Durable Object coordination with per-tenant AES-256-GCM AEAD credential isolation and deterministic spend attribution across every run.",
    concreteMetric: "Real-time Durable Object enforcement · AES-256-GCM tenant key isolation",
    relatedSolutionSlug: "ai-engineering-teams-inference",
    relatedToolSlug: "llm-token-savings-calculator",
    relatedAlternativeSlug: "helicone",
    faqs: [
      { question: "Can one noisy tenant exhaust another tenant's LLM quota?", answer: "No. Keys, rate limits, and hard dollar/token caps are isolated strictly per tenant." },
      { question: "Does Economic Containment work with BYOK keys?", answer: "Yes. Every tenant's own OpenAI, Anthropic, or Gemini keys are encrypted with AES-256-GCM and guarded by real-time spend caps." },
    ],
    keywords: ["ai economic containment", "llm hard spend caps", "multi tenant ai rate limiting"],
  },
  {
    slug: "item-weighted-pickup-capacity",
    term: "Item-Weighted Local Pickup Capacity",
    category: "Local & Logistics",
    title: "What Is Item-Weighted Pickup Capacity for Local Bakeries & Shops?",
    metaDescription:
      "How item-weighted pickup slots prevent kitchen bottlenecks by weighting complex items higher than simple add-ons across timezone-aware local pickup windows.",
    definitionCapsule:
      "Item-weighted pickup capacity assigns a prep-effort weight to each menu or catalog item (e.g., a custom cake = 4 units, a coffee = 1 unit) and throttles scheduled pickup time windows dynamically so kitchens and counters never get overwhelmed during rush hours.",
    whyItMatters:
      "Simple order-count caps fail when one customer orders 18 loaves of sourdough in a single order while another orders one cookie. Item weighting reflects true prep capacity.",
    galxImplementation:
      "GALX Local Commerce supports split-shift timezone-aware pickup windows, blackout/holiday overrides, and item-weighted capacity caps natively—without paying 25%–30% to DoorDash.",
    concreteMetric: "0%–2% direct local orders vs. 25%–30% delivery app commissions",
    relatedSolutionSlug: "local-food-pickup-delivery",
    relatedToolSlug: "marketplace-fee-calculator",
    relatedAlternativeSlug: "square-online",
    faqs: [
      { question: "Can I block holiday dates or adjust pickup hours for special drops?", answer: "Yes. GALX supports holiday blackout dates, special-hours overrides, and multi-day advance ordering horizons." },
      { question: "Does pickup scheduling handle Daylight Saving Time automatically?", answer: "Yes. All slot calculations use DST-safe IANA store timezones." },
    ],
    keywords: ["item weighted pickup capacity", "bakery pickup slot software", "local commerce kitchen pacing"],
  },
  {
    slug: "pin-verified-touchless-delivery",
    term: "PIN-Verified Touchless Self-Delivery",
    category: "Local & Logistics",
    title: "What Is PIN-Verified Touchless Self-Delivery for Local Shops?",
    metaDescription:
      "How mobile browser driver routes with deterministic 4-digit customer PIN handoff give local businesses proof-of-delivery without paying 30% to DoorDash or Uber Eats.",
    definitionCapsule:
      "PIN-verified touchless self-delivery equips local shop drivers with a secure mobile web route link and requires a deterministic 4-digit buyer handoff PIN (or explicit safe-drop consent) to close each stop—creating verifiable chain-of-custody without native app installs or 30% delivery-app commissions.",
    whyItMatters:
      "Running local delivery in-house saves tens of thousands per year vs. DoorDash, but manual text messages cause missed drop-offs and dispute headaches. PIN handoffs make self-delivery enterprise-grade.",
    galxImplementation:
      "GALX generates per-route driver URLs (`/store/:slug/driver/:routeId`) with pick lists, stop sequencing, PIN handoff verification, and optional Uber Direct overflow dispatch.",
    concreteMetric: "Zero driver app install · Verifiable 4-digit PIN handoff · Uber Direct fallback",
    relatedSolutionSlug: "local-food-pickup-delivery",
    relatedToolSlug: "marketplace-fee-calculator",
    relatedAlternativeSlug: "square-online",
    faqs: [
      { question: "Do drivers need an iOS or Android app from the App Store?", answer: "No. Drivers open a secure mobile web link in Safari or Chrome with live stop lists and PIN verification." },
      { question: "What if we run out of in-house drivers on a busy weekend?", answer: "Switch overflow orders to on-demand Uber Direct dispatch from the same console." },
    ],
    keywords: ["pin verified touchless delivery", "self delivery driver routes software", "local delivery proof of handoff"],
  },
];

const PSEO_GLOSSARY_BY_SLUG = new Map<string, PseoGlossaryEntry>(
  PSEO_GLOSSARY.map((g) => [g.slug, g]),
);

export function getPseoGlossaryEntry(slug: string): PseoGlossaryEntry | null {
  return PSEO_GLOSSARY_BY_SLUG.get(slug.trim().toLowerCase()) ?? null;
}
