// [LAYER: UI]
// Canonical Cloudflare Pages Edge SEO metadata maps for pSEO solutions, free tools, migration playbooks, glossary, and expanded competitors.

interface EdgeSeoEntry {
  title: string;
  description: string;
}

export const EXPANDED_ALTERNATIVE_EDGE_META: Record<string, EdgeSeoEntry> = {
  bandcamp: {
    title: "GALX vs Bandcamp — 0%–2% Direct Music, Vinyl & HD Audio Dock",
    description:
      "Compare GALX vs Bandcamp in 2026: keep 98%–100% of direct music, albums, stems, and vinyl sales with persistent HD playback and instant Stripe payouts.",
  },
  tcgplayer: {
    title: "GALX vs TCGplayer — Bulk AI Card Listings & 0%–2% Direct Fees",
    description:
      "Compare GALX vs TCGplayer in 2026: bulk AI photo-to-listing for Pokemon & MTG singles, 10,000 cards for $195, TCGplayer/eBay CSV export, and 0%–2% direct fees.",
  },
  "itch-io": {
    title: "GALX vs Itch.io — Playable Browser Games & Micro-App Storefronts",
    description:
      "Compare GALX vs Itch.io in 2026: sell and run sandboxed HTML5, WebAssembly, and Three.js browser games and micro-apps with Stripe Connect, merch, and 0%–2% fees.",
  },
  "stan-store": {
    title: "GALX vs Stan Store — $0 Starter Link-in-Bio & Full Storefront",
    description:
      "Compare GALX vs Stan Store in 2026: $0/mo Starter vs $29–$99/mo, Link-in-Bio + NFC checkout, digital downloads, physical + digital cart, and custom domain SEO.",
  },
  kofi: {
    title: "GALX vs Ko-fi — Owned Storefronts & 0%–2% Creator Commerce",
    description:
      "Compare GALX vs Ko-fi in 2026: owned custom domain storefront, 0%–2% direct fees, memberships, paid DMs, eBooks, audio streaming, and direct Stripe payouts.",
  },
  fourthwall: {
    title: "GALX vs Fourthwall — 0%–2% Direct Merch, Digital & Memberships",
    description:
      "Compare GALX vs Fourthwall in 2026: keep 98%–100% of direct merch, digital products, and memberships with Rust flash-sale checkout, custom domains, and Stripe payouts.",
  },
  "square-online": {
    title: "GALX vs Square Online — Local Pickup, Driver Routes & 0%–2% Fees",
    description:
      "Compare GALX vs Square Online in 2026: local pickup windows with item-weighted capacity, self-delivery driver routes with PIN handoff, Uber Direct, and Stripe Connect.",
  },
  helicone: {
    title: "GALXAI vs Helicone — Rust Edge Gateway With 30%–70% Token Reuse",
    description:
      "Compare GALXAI vs Helicone in 2026: active LLM cost reduction via Single-Flight coalescing and JoyRide reuse (30%–70%), Rust edge runtime, and AES-256-GCM vault.",
  },
};

export const SOLUTION_EDGE_META: Record<string, EdgeSeoEntry> = {
  "tcg-card-shops": {
    title: "TCG & Trading Card Storefront Software (Lower Fees Than TCGplayer) | GALX",
    description:
      "Launch an independent TCG & trading card storefront on GALX. Bulk AI photo-to-listing, 10,000 cards for $195, TCGplayer/eBay CSV export, and 0%–2% direct fees.",
  },
  "indie-game-micro-app-developers": {
    title: "Host & Sell Playable Browser Games, WASM & Three.js Micro-Apps | GALX",
    description:
      "Host, monetize, and play HTML5, WebAssembly (WASM), and Three.js browser games and micro-apps on GALX. Signed buyer entitlements, 0%–2% direct fees.",
  },
  "independent-musicians-labels": {
    title: "Sell Music, Vinyl & Merch Direct to Fans (0%–2% vs Bandcamp 15%) | GALX",
    description:
      "Bandcamp alternative with 0%–2% direct fees, persistent HD audio player dock, albums, playlists, vinyl shipping, memberships, and instant Stripe Connect payouts.",
  },
  "indie-authors-publishers": {
    title: "Sell eBooks, Zines & Audiobooks Direct (EPUB/PDF Reader Included) | GALX",
    description:
      "Direct-to-reader storefront for indie authors, zine presses, and publishers. Interactive EPUB/PDF reader, recurring memberships, custom domain, and 0%–2% direct fees.",
  },
  "local-food-pickup-delivery": {
    title: "Commission-Free Local Pickup & Self-Delivery Storefront (vs DoorDash) | GALX",
    description:
      "Avoid 25%–30% delivery app commissions. Launch a local storefront on GALX with timezone pickup windows, item-weighted capacity limits, driver routes, and Uber Direct.",
  },
  "digital-creators-downloads": {
    title: "Sell Digital Downloads, Templates & Presets (0%–2% vs Gumroad 10%) | GALX",
    description:
      "Sell digital downloads, templates, LUTs, and courses on GALX for 0%–2% direct fees instead of Gumroad's 10% flat cut. Instant delivery, Stripe payouts, built-in SEO.",
  },
  "creators-memberships-paid-dms": {
    title: "Paid Memberships & Direct Buyer Messaging (vs Patreon 8%–12%) | GALX",
    description:
      "Patreon & Stan Store alternative with 0%–2% direct fees. Launch recurring memberships, paid DMs with safety controls, and NFC Link-in-Bio.",
  },
  "apparel-merch-drops": {
    title: "High-Concurrency Flash Drop Storefronts (vs Shopify + Paid Apps) | GALX",
    description:
      "Shopify alternative for streetwear brands and limited merch drops. Rust checkout admission control prevents overselling and double charges, with 0%–2% direct fees.",
  },
  "artists-makers-prints": {
    title: "Own Your Art & Handmade Storefront (Lower Fees Than Etsy) | GALX",
    description:
      "Etsy alternative for artists, illustrators, and handmade makers. Owned storefront with 0%–2% direct fees, 4.5% marketplace discovery, zero forced Offsite Ads.",
  },
  "ai-engineering-teams-inference": {
    title: "Federated Rust AI Gateway — Cut LLM Token Costs 30%–70% | GALXAI",
    description:
      "Cut OpenAI, Anthropic, and Gemini API spend 30%–70% with GALXAI. Rust + Cloudflare Edge gateway with Single-Flight coalescing, JoyRide reuse, and 0% BYOK markup.",
  },
  "global-multilingual-crypto-sellers": {
    title: "19-Language RTL Storefronts with Stripe Connect & Crypto Checkout | GALX",
    description:
      "Launch a multilingual storefront on GALX: 19 full-parity languages with Arabic RTL, Stripe Connect in 40+ countries, and crypto checkout at 0%–2% fees.",
  },
};

export const TOOL_EDGE_META: Record<string, EdgeSeoEntry> = {
  "marketplace-fee-calculator": {
    title: "Creator & Ecommerce Fee Calculator (Shopify vs Etsy vs Gumroad vs GALX)",
    description:
      "Free 2026 ecommerce & creator fee calculator. Compare Shopify, Etsy, Gumroad, Bandcamp, Patreon, and TCGplayer fees against GALX 0%–2% direct storefronts.",
  },
  "tcg-bulk-listing-cost-calculator": {
    title: "TCG Bulk Card Listing Fee & Margin Calculator (Graduated vs Flat) | GALX",
    description:
      "Calculate bulk trading card listing fees on GALX ($0.15 down to $0.005/card; 10,000 cards for $195) vs. TCGplayer, eBay, and Etsy flat fees.",
  },
  "llm-token-savings-calculator": {
    title: "LLM API Cost & JoyRide™ Cache Reuse Savings Calculator (2026) | GALXAI",
    description:
      "Estimate OpenAI, Claude, and Gemini API savings with GALXAI Single-Flight coalescing, JoyRide selective reuse, and 0% BYOK token markup vs OpenRouter and LiteLLM.",
  },
  "store-handle-checker": {
    title: "Free Storefront Handle & Branded URL Checker (galx.ai/store/) | GALX",
    description:
      "Check real-time availability for your branded galx.ai/store/ handle. Reserve your custom storefront URL free in 60 seconds with direct Stripe Connect payouts.",
  },
  "game-revenue-calculator": {
    title: "Indie Game & Browser Micro-App Revenue Split Calculator (Steam vs Itch vs GALX) | GALX",
    description:
      "Free 2026 indie game revenue split calculator. Compare Steam 30%, App Store 15%, Itch.io 10%, and GALX 0%–2% direct payouts for HTML5, WASM & Three.js games.",
  },
  "store-readiness-grader": {
    title: "Free Storefront & Game-Launch Independence & GEO Grader (0–100 Score) | GALX",
    description:
      "Free 30-second Storefront & Indie Game Readiness Grader. Score your current platform fees, payout custody, Schema JSON-LD, and llms.txt AI-search visibility (0–100).",
  },
};

export const MIGRATE_EDGE_META: Record<string, EdgeSeoEntry> = {
  shopify: {
    title: "Migrate from Shopify to GALX: 2026 Zero-Downtime Switch Checklist | GALX",
    description:
      "Step-by-step 2026 checklist to migrate from Shopify to GALX: export products, preserve SEO canonicals, connect Stripe Connect, and cut platform + app spend up to 80%.",
  },
  etsy: {
    title: "Migrate from Etsy to GALX: Keep Repeat Buyers at 0%–2% Fees | GALX",
    description:
      "2026 Etsy migration guide: export your CSV, launch an owned GALX storefront at 0%–2% direct + 4.5% /discover, and keep repeat buyers with zero reserve holds.",
  },
  gumroad: {
    title: "Migrate from Gumroad to GALX: Drop 10% Fees to 0%–2% Today | GALX",
    description:
      "Step-by-step Gumroad migration guide: export subscribers, move digital downloads & memberships to GALX (2% Starter / 0% Studio), and enable instant Stripe Connect payouts.",
  },
  bandcamp: {
    title: "Migrate from Bandcamp to GALX: Keep 98%–100% of Music & Vinyl | GALX",
    description:
      "2026 Bandcamp migration checklist for musicians & indie labels: upload lossless albums, unify vinyl + merch + tickets in one cart, and drop fees from 15% to 0%–2%.",
  },
  patreon: {
    title: "Migrate from Patreon to GALX: Cut 8%–12% Membership Fees to 0%–2% | GALX",
    description:
      "2026 Patreon migration guide: transition recurring supporters to GALX memberships and Paid DMs with 0%–2% fees and zero iOS 30% app-store surcharge.",
  },
  tcgplayer: {
    title: "Expand Off TCGplayer to GALX: AI Photo-to-Listing & 0%–2% Direct | GALX",
    description:
      "Step-by-step TCGplayer migration & multi-channel guide: move trading card inventory to GALX ($195 for 10,000 cards), enable local pickup, and reclaim 10%+ card-shop margins.",
  },
  "itch-io": {
    title: "Migrate Browser Games & Micro-Apps from Itch.io to GALX | GALX",
    description:
      "Guide for indie game developers migrating HTML5, WASM, and Three.js games from Itch.io to GALX: instant browser play, signed buyer entitlements, memberships, and 0%–2% fees.",
  },
  openrouter: {
    title: "Migrate from OpenRouter or LiteLLM to GALXAI in 5 Minutes | GALXAI",
    description:
      "5-minute production migration guide from OpenRouter or LiteLLM to GALXAI: swap one SDK line, encrypt BYOK keys in AES-256-GCM, and verify JoyRide savings via simulation.",
  },
};

export const GLOSSARY_EDGE_META: Record<string, EdgeSeoEntry> = {
  "direct-stripe-connect-payouts": {
    title: "What Are Direct Stripe Connect Payouts? (vs Marketplace Holds) | GALX Glossary",
    description:
      "Learn how Direct Stripe Connect Express payouts settle customer payments straight to your bank across 40+ countries—eliminating 45–90 day marketplace reserve holds.",
  },
  "graduated-listing-fees": {
    title: "What Are Graduated Listing Fees? (10,000 SKUs for $195 Math) | GALX Glossary",
    description:
      "Understand graduated first-publish listing fees: pay $0.15 down to $0.005/item at scale (10,000 trading cards for $195 total) with $0 drafts, edits, and repricing.",
  },
  "capability-sandboxed-micro-apps": {
    title: "What Are Capability-Sandboxed Browser Micro-Apps & WASM Games? | GALX Glossary",
    description:
      "Learn how capability-sandboxed HTML5, WebAssembly (WASM), and Three.js micro-apps let players sign up, unlock via Stripe, and play instantly in-browser with zero install.",
  },
  "single-flight-request-coalescing": {
    title: "What Is Single-Flight Request Coalescing for LLM API Gateways? | GALX Glossary",
    description:
      "How Single-Flight request coalescing collapses simultaneous identical LLM prompts into one upstream API call—slashing burst latency and upstream rate-limit errors.",
  },
  "joyride-selective-inference-reuse": {
    title: "What Is JoyRide™ Selective Inference Reuse? (30%–70% Token Savings) | GALX Glossary",
    description:
      "Learn how JoyRide™ selective reuse cuts duplicate LLM API bills by 30%–70% using explicit immutable, versioned, and bounded_ttl contracts without semantic cache hallucinations.",
  },
  "generative-engine-optimization-llms-txt": {
    title: "What Is Generative Engine Optimization (GEO) & llms.txt in 2026? | GALX Glossary",
    description:
      "Master 2026 Generative Engine Optimization (GEO): how llms.txt, llms-full.txt, geo-facts.json, speakable Schema.org JSON-LD, and AI crawler rules drive ChatGPT & Perplexity traffic.",
  },
  "sample-ratio-mismatch-ab-testing": {
    title: "What Is SRM-Guarded A/B Testing in Ecommerce? (Zenith Intelligence) | GALX Glossary",
    description:
      "Why Sample Ratio Mismatch (SRM) invalidates most storefront A/B tests—and how GALX Zenith Commerce Intelligence automatically guards conversion experiments.",
  },
  "economic-containment-ai-gateway": {
    title: "What Is Economic Containment in Multi-Tenant AI Gateways? | GALX Glossary",
    description:
      "How GALXAI Economic Containment combines Cloudflare Durable Object distributed rate limits, AES-256-GCM vaults, and hard spend caps to halt runaway LLM bills in real time.",
  },
  "item-weighted-pickup-capacity": {
    title: "What Is Item-Weighted Pickup Capacity for Local Bakeries & Shops? | GALX Glossary",
    description:
      "How item-weighted pickup slots prevent kitchen bottlenecks by weighting complex items higher than simple add-ons across timezone-aware local pickup windows.",
  },
  "pin-verified-touchless-delivery": {
    title: "What Is PIN-Verified Touchless Self-Delivery for Local Shops? | GALX Glossary",
    description:
      "How mobile browser driver routes with deterministic 4-digit customer PIN handoff give local businesses proof-of-delivery without paying 30% to DoorDash or Uber Eats.",
  },
};

export const PLAY_EDGE_META: Record<string, EdgeSeoEntry> = {
  "3d-webgl-games": {
    title: "Play 3D Three.js & WebGL Browser Games Instantly — No Download | GALX",
    description:
      "Play instant 3D Three.js & WebGL browser games on GALX with zero download. Sign up free to save unlocks, support indie devs directly, or publish your own 3D game at 0%–2% fees.",
  },
  "arcade-wasm-games": {
    title: "Play Fast Arcade & WebAssembly (WASM) Browser Games Online | GALX",
    description:
      "Play 60fps indie arcade & WebAssembly (WASM) browser games on GALX with zero ad spam. Sign up free to unlock full editions or publish your own HTML5/WASM game at 0%–2% fees.",
  },
  "strategy-tcg-games": {
    title: "Play Strategy, Deckbuilder & TCG Browser Games Online — No Install | GALX",
    description:
      "Play indie strategy, puzzle, and deckbuilder browser games on GALX with zero downloads. Plus browse independent TCG shops and tabletop companion micro-apps.",
  },
  "audio-music-tools": {
    title: "Play Interactive Browser Synths, Drum Machines & Audio Micro-Apps | GALX",
    description:
      "Launch interactive WebAudio synthesizers, drum machines, and audio micro-apps on GALX. Sign up free to unlock indie synth tools, stems, and lossless sample packs at 0%–2% fees.",
  },
  "creative-ai-micro-apps": {
    title: "Use & Sell Interactive Creative, Shader & AI Browser Micro-Apps | GALX",
    description:
      "Run and monetize interactive design tools, GLSL shaders, and AI browser micro-apps on GALX. Instant Stripe unlocks, signed entitlements, and 0%–2% direct fees.",
  },
  "community-interactive-apps": {
    title: "Interactive Fan Experiences, Drops & Playable Creator Worlds | GALX",
    description:
      "Discover interactive fan worlds, playable album experiences, and member-gated micro-apps on GALX. Sign up free to join creator communities or launch your own hub.",
  },
  "puzzle-logic-browser-games": {
    title: "Play Free Puzzle, Logic & Daily Brain-Teaser Browser Games | GALX",
    description:
      "Play free indie puzzle, daily word, nonogram, and roguelike logic games in your browser with zero ads or downloads on GALX. Sign up free to play or publish.",
  },
  "multiplayer-party-browser-games": {
    title: "Play Instant Multiplayer & Party Browser Games With Friends | GALX",
    description:
      "Play instant-join multiplayer, co-op, trivia, and tabletop party games in your browser on GALX. Zero downloads—share a link and play, or publish your studio game.",
  },
  "retro-pixel-indie-games": {
    title: "Play Retro Pixel-Art, PICO-8 & Chiptune Indie Browser Games | GALX",
    description:
      "Play retro pixel-art, fantasy-console, and chiptune indie games directly in your browser on GALX. Zero install, gamepad support, and 0%–2% fees for indie devs.",
  },
  "educational-coding-sandboxes": {
    title: "Interactive Coding, Math & Visual Learning Sandboxes in Browser | GALX",
    description:
      "Explore interactive coding, math, shader, and visual STEM sandboxes running live in your browser on GALX. Pair interactive labs with EPUB/PDF guides at 0%–2% fees.",
  },
};

export const TEMPLATE_EDGE_META: Record<string, EdgeSeoEntry> = {
  "tcg-card-shop-template": {
    title: "Free Trading Card & TCG Storefront Website Template — Zero Bloat | GALX",
    description:
      "Free trading card & TCG storefront template on GALX. Bulk AI photo-to-listing, 10,000 cards for $195, local store pickup, TCGplayer CSV export, and 0%–2% fees.",
  },
  "indie-game-microapp-studio-template": {
    title: "Free Indie Game Studio & Playable Browser App Website Template | GALX",
    description:
      "Free indie game studio website template on GALX. Host playable HTML5, WASM & Three.js games directly in-browser with signed Stripe unlocks, OST streaming, and 0%–2% fees.",
  },
  "musician-vinyl-merch-template": {
    title: "Free Musician Merch & Direct-to-Fan Music Store Website Template | GALX",
    description:
      "Free musician & record label website template on GALX. Persistent HD audio player dock, albums, playlists, vinyl + merch cart, and 0%–2% fees vs Bandcamp's 15%.",
  },
  "bakery-local-pickup-template": {
    title: "Free Bakery, Cafe & Local Pickup Ordering Website Template | GALX",
    description:
      "Free local bakery, coffee roaster & food pickup website template on GALX. Item-weighted pickup slots, PIN-verified self-delivery routes, and 0%–2% fees vs DoorDash 30%.",
  },
  "indie-author-ebook-template": {
    title: "Free Indie Author, eBook & Zine Publisher Website Template | GALX",
    description:
      "Free indie author & publisher storefront template on GALX. Interactive EPUB/PDF browser reader, recurring memberships, signed print bundles, and 0%–2% direct fees.",
  },
  "creator-bio-downloads-template": {
    title: "Free Creator Link-in-Bio, Digital Downloads & Memberships Template | GALX",
    description:
      "Free creator storefront & Link-in-Bio template on GALX. Sell Notion templates, presets, Paid DMs, memberships, and merch at 0%–2% direct fees.",
  },
};

export const BENCHMARK_EDGE_META: Record<string, EdgeSeoEntry> = {
  "creator-commerce-fee-benchmark-2026": {
    title: "2026 Creator & Ecommerce Platform Fee Benchmark (14 Platforms) | GALX",
    description:
      "2026 creator & ecommerce fee benchmark dataset across 14 platforms at $1k–$100k/mo GMV. Reproducible formulas, break-even thresholds, and JSON data.",
  },
  "indie-game-distribution-payout-benchmark-2026": {
    title: "2026 Indie Game Distribution Payout Benchmark: Steam vs Itch vs GALX",
    description:
      "2026 indie game payout benchmark comparing Steam 30%, App Store 15%, Itch.io 10%, and GALX 0%–2% direct storefronts for HTML5, WASM, and Three.js studios.",
  },
  "tcg-bulk-listing-economics-2026": {
    title: "2026 TCG Bulk Card Listing Fee & Margin Benchmark (100 to 50k Cards)",
    description:
      "2026 TCG bulk listing cost benchmark: list 10,000 cards for $195 on GALX ($0.005/card at scale) vs. $2,000 on Etsy and 10.25%–12.75% commissions on TCGplayer/eBay.",
  },
  "llm-gateway-coalescing-tco-benchmark-2026": {
    title: "2026 LLM Gateway TCO Benchmark: Single-Flight Coalescing & JoyRide™ Reuse",
    description:
      "2026 LLM gateway TCO benchmark: see how 0% BYOK markup, Single-Flight request coalescing, and JoyRide deterministic reuse cut $20k/mo API bills by 30%–65%.",
  },
};

export const SELL_EDGE_META: Record<string, EdgeSeoEntry> = {
  "browser-games": {
    title: "How to Sell HTML5, WebAssembly & Browser Games Online (0%–2% Fees) | GALX",
    description:
      "Learn how to sell HTML5, WASM, and Three.js browser games online with instant play, signed Stripe entitlements, OST bundles, and 0%–2% direct fees on GALX.",
  },
  "trading-cards": {
    title: "How to Sell Pokémon, MTG & Trading Cards Online Without 13% Fees | GALX",
    description:
      "Sell Pokémon, MTG, Yu-Gi-Oh! & One Piece trading cards online with AI Photo-to-Listing, $195 for 10,000 cards, local store pickup, and 0%–2% direct fees on GALX.",
  },
  "digital-downloads": {
    title: "How to Sell Digital Downloads, Templates & Presets (0%–2% vs Gumroad 10%)",
    description:
      "Sell digital downloads, Notion templates, fonts, presets, and PDFs online with 0%–2% direct fees on GALX vs Gumroad's 10% flat cut. Instant R2 delivery & Stripe payouts.",
  },
  "music-and-vinyl": {
    title: "How to Sell Music, Beats & Vinyl Online Direct to Fans (0%–2% vs Bandcamp 15%)",
    description:
      "Sell lossless music, beats, sample packs, vinyl, and merch direct to fans with GALX's persistent HD audio dock and 0%–2% fees vs Bandcamp's 15% cut.",
  },
  "ebooks-and-zines": {
    title: "How to Sell eBooks, PDFs & Indie Zines Direct With Browser Reader | GALX",
    description:
      "Sell eBooks, EPUB/PDF technical guides, and indie zines direct to readers on GALX with an interactive browser reader, print bundles, and 0%–2% fees vs Amazon KDP.",
  },
  "memberships-and-paid-dms": {
    title: "How to Sell Memberships, Gated Content & Paid DMs (0%–2% vs Patreon 10%)",
    description:
      "Sell recurring fan memberships, subscriber-only posts, and Paid DMs on GALX at 0%–2% direct fees—avoiding Patreon's 8%–12% cut and 30% iOS app-store surcharges.",
  },
  "local-baked-goods": {
    title: "How to Sell Baked Goods & Local Pickup Food Online (0%–2% vs DoorDash 30%)",
    description:
      "Sell sourdough, pastries, coffee, and local food online with item-weighted pickup slots, PIN-verified self-delivery routes, and 0%–2% fees vs DoorDash's 30% cut.",
  },
};

export const COUNTRY_EDGE_META: Record<string, EdgeSeoEntry> = {
  "united-states": {
    title: "Sell Online in the United States With 0%–2% Fees & Direct Stripe Payouts | GALX",
    description:
      "Launch a US storefront on GALX (USD) with 0%–2% direct fees, Stripe Connect Express payouts, Pirate Ship CSV shipping, Uber Direct, and zero Shopify app tax.",
  },
  "united-kingdom": {
    title: "Best Shopify, Etsy & Gumroad Alternative in the UK (GBP · 0%–2% Fees) | GALX",
    description:
      "Launch a UK storefront in GBP on GALX with direct Stripe Connect payouts, 0%–2% direct fees, 4.5% /discover reach, and zero Shopify app tax or Gumroad 10% cuts.",
  },
  canada: {
    title: "Best Shopify & Etsy Alternative in Canada (CAD · Bilingual EN/FR Free) | GALX",
    description:
      "Launch a bilingual English/French storefront in Canada (CAD) on GALX with 0%–2% direct fees, Stripe Connect payouts, local pickup, and zero paid translation apps.",
  },
  australia: {
    title: "Best Shopify, Bandcamp & Gumroad Alternative in Australia (AUD) | GALX",
    description:
      "Launch an Australian storefront in AUD on GALX with Cloudflare Edge APAC speed, Stripe Connect payouts, playable browser games, and 0%–2% direct fees.",
  },
  germany: {
    title: "Independent German Storefronts (EUR · Native Deutsch · 0%–2% Fees) | GALX",
    description:
      "Launch a fast German (de) storefront in EUR on GALX with direct Stripe Connect payouts, WCAG 2.1 AA accessibility, built-in SEO/llms.txt, and 0%–2% direct fees.",
  },
  france: {
    title: "Independent French Storefronts (EUR · Native Français · 0%–2% Fees) | GALX",
    description:
      "Launch a native French (fr) storefront in EUR on GALX. Interactive EPUB reader, HD audio dock, local pickup slots, Stripe Connect payouts, and 0%–2% direct fees.",
  },
  japan: {
    title: "Sell Trading Cards, Indie Games & Art in Japan (JPY · 日本語 · 0%–2%) | GALX",
    description:
      "Launch a native Japanese (ja-JP) storefront in JPY on GALX. Ideal for Pokémon/TCG sellers, indie game studios, music circles & artists selling locally and globally at 0%–2% fees.",
  },
  brazil: {
    title: "Independent Storefronts in Brazil (BRL · Português · 0%–2% Fees) | GALX",
    description:
      "Launch a native Brazilian Portuguese (pt-BR) storefront on GALX with BRL Stripe Connect payouts, optional crypto checkout, playable micro-apps, and 0%–2% direct fees.",
  },
  india: {
    title: "Sell Digital Products, Micro-Apps & SaaS Templates Globally From India | GALX",
    description:
      "Indian creators, indie devs & educators: sell digital downloads, playable micro-apps, eBooks & coaching globally on GALX with Hindi/English UI and 0%–2% direct fees.",
  },
  "uae-mena": {
    title: "Native Arabic RTL Storefronts in UAE & MENA (0%–2% Fees · Stripe + Crypto) | GALX",
    description:
      "Launch a native Arabic RTL storefront in UAE & MENA on GALX with mirrored RTL layout, UAE Stripe Connect payouts, optional crypto checkout, and 0%–2% direct fees.",
  },
};

export const ENGINE_EDGE_META: Record<string, EdgeSeoEntry> = {
  "godot-html5": {
    title: "Host & Monetize Godot 4 HTML5 / WASM Games Online (0%–2% Fees) | GALX",
    description:
      "Host and monetize Godot 4 HTML5 & WebAssembly games in-browser on GALX with signed Stripe unlocks, OST streaming, /discover/apps traffic, and 0%–2% direct fees.",
  },
  "unity-webgl": {
    title: "Host & Sell Unity WebGL Browser Games Directly (Zero 30% Store Cut) | GALX",
    description:
      "Host and sell Unity WebGL browser games on GALX with Cloudflare edge delivery, signed Stripe unlocks, zero 30% app-store fees, and built-in /discover/apps player traffic.",
  },
  "threejs-webgl": {
    title: "Monetize Three.js, React Three Fiber & 3D WebGL Experiences | GALX",
    description:
      "Publish and monetize Three.js, React Three Fiber, and 3D WebGL browser games and creative tools on GALX with instant play, signed unlocks, and 0%–2% direct fees.",
  },
  "rust-wasm": {
    title: "Host & Monetize Rust, Bevy & WebAssembly (WASM) Browser Apps | GALX",
    description:
      "Deploy and sell Rust, Bevy, Macroquad, and WebAssembly (WASM) browser games and tools on GALX with instant play, signed Stripe entitlements, and 0%–2% direct fees.",
  },
  "pico8-fantasy-console": {
    title: "Sell PICO-8, GB Studio & Retro Pixel Browser Games Online | GALX",
    description:
      "Host and sell PICO-8, TIC-80, and GB Studio HTML5 exports directly in-browser on GALX with chiptune audio streaming, PDF manuals, and 0%–2% direct fees.",
  },
  "phaser-html5": {
    title: "Host & Monetize Phaser, PixiJS & HTML5 Canvas Games (0%–2% Fees) | GALX",
    description:
      "Host and monetize Phaser, PixiJS, and HTML5 Canvas browser games directly on GALX with signed Stripe unlocks, ad-free play, and 0%–2% direct fees.",
  },
};

export const VERSUS_EDGE_META: Record<string, EdgeSeoEntry> = {
  "shopify-vs-etsy": {
    title: "Shopify vs Etsy (2026): Fees, Control & The 0%–2% Unified Alternative | GALX",
    description:
      "Honest 2026 Shopify vs Etsy comparison: monthly fees, Offsite Ads, paid apps, and why makers pair an owned 0%–2% GALX storefront with 4.5% /discover reach.",
  },
  "gumroad-vs-patreon": {
    title: "Gumroad vs Patreon (2026): 10% Cuts, iOS Tax & The 0%–2% Unified Alternative | GALX",
    description:
      "2026 Gumroad vs Patreon breakdown: compare 10% direct fees, 30% iOS app-store surcharges, and how GALX unifies downloads + memberships + Paid DMs at 0%–2%.",
  },
  "steam-vs-itch-io": {
    title: "Steam vs Itch.io (2026): 30% Cut vs 10% Open Share vs Browser Play at 0%–2% | GALX",
    description:
      "2026 Steam vs Itch.io comparison for indie game devs: 30% cut vs 10% default vs GALX 0%–2% direct browser play with Stripe unlocks, OST streaming & merch.",
  },
  "bandcamp-vs-shopify": {
    title: "Bandcamp vs Shopify for Musicians (2026): 15% Cut vs Paid Apps vs 0%–2% | GALX",
    description:
      "2026 Bandcamp vs Shopify for musicians: compare Bandcamp's 15% cut, Shopify's app costs, and GALX's persistent HD audio dock + vinyl + merch at 0%–2% fees.",
  },
  "tcgplayer-vs-ebay": {
    title: "TCGplayer vs eBay for Trading Cards (2026): Fees vs Owned 0%–2% Shop | GALX",
    description:
      "2026 TCGplayer vs eBay comparison for trading card shops: fees, bulk photo listing, local in-store pickup, and how GALX lets LGS shops keep 98%–100% direct.",
  },
  "stan-store-vs-gumroad": {
    title: "Stan Store vs Gumroad (2026): $29–$99/mo vs 10% Cut vs $0 Starter | GALX",
    description:
      "2026 Stan Store vs Gumroad comparison: compare $29–$99/mo subscriptions, 10% commissions, and GALX's $0/mo Starter with Link-in-Bio, downloads, memberships & merch.",
  },
  "openrouter-vs-litellm": {
    title: "OpenRouter vs LiteLLM (2026): 5.5% Markup vs Python Ops vs Rust Edge | GALXAI",
    description:
      "2026 OpenRouter vs LiteLLM engineering comparison: 5.5% token markup, Python proxy ops, and how GALXAI cuts LLM spend 30%–70% with Single-Flight & JoyRide reuse.",
  },
};
