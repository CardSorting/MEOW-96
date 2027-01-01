// [LAYER: UI]
// 3-Way Incumbent-vs-Incumbent Battlegrounds (/versus & /versus/:pair) capturing non-branded "Competitor A vs Competitor B" commercial searchers.

interface VersusComparisonRow {
  dimension: string;
  compA: string;
  compB: string;
  galx: string;
}

interface PseoVersusBattle {
  slug: string;
  badge: string;
  compAName: string;
  compBName: string;
  title: string;
  h1: string;
  subtitle: string;
  metaDescription: string;
  verdictTldr: string;
  rows: VersusComparisonRow[];
  chooseA: string;
  chooseB: string;
  chooseGalx: string;
  archetype: "business" | "artist" | "creator" | "publisher";
  themeId?: string;
  relatedToolSlug: string;
  relatedAltSlugs: [string, string];
  faqs: Array<{ question: string; answer: string }>;
  keywords: string[];
}

export const PSEO_VERSUS: PseoVersusBattle[] = [
  {
    slug: "shopify-vs-etsy",
    badge: "ECOMMERCE · 3-WAY VERDICT",
    compAName: "Shopify",
    compBName: "Etsy",
    title: "Shopify vs Etsy (2026): Fees, Control & The 0%–2% Unified Alternative | GALX",
    h1: "Shopify vs. Etsy in 2026 — plus the 0%–2% alternative that gives you both",
    subtitle:
      "Choosing between Shopify's $39+/mo + paid app tax and Etsy's 6.5% + Offsite Ads? Compare both head-to-head against GALX's owned storefront + 4.5% /discover marketplace.",
    metaDescription:
      "Honest 2026 Shopify vs Etsy comparison: monthly fees, Offsite Ads, paid apps, and why makers pair an owned 0%–2% GALX storefront with 4.5% /discover reach.",
    verdictTldr:
      "Shopify gives brand ownership but stacks $39–$299/mo plus $95+/mo in paid apps; Etsy gives built-in search traffic but takes 6.5% + listing fees + 12%–15% forced Offsite Ads. GALX combines an owned 0%–2% direct storefront with an opt-in 4.5% /discover marketplace.",
    rows: [
      { dimension: "Base Monthly Price", compA: "$39–$299/mo + paid apps", compB: "$0/mo + $0.20/listing", galx: "$0 Starter – $79 Studio" },
      { dimension: "Direct Storefront Fee", compA: "0%–2% + ~$95/mo apps", compB: "6.5% + Offsite Ads (12%–15%)", galx: "2% → 0% direct ($0 app tax)" },
      { dimension: "Marketplace Discovery", compA: "None (bring 100% of traffic)", compB: "High cold craft search", galx: "Opt-in /discover at 4.5% flat" },
      { dimension: "Digital, Audio & Memberships", compA: "Paid 3rd-party apps", compB: "Basic digital files only", galx: "Built-in unified cart ($0 extra)" },
      { dimension: "Payout Custody", compA: "Direct Shopify Payments", compB: "Etsy Payments (reserve risk)", galx: "Direct Stripe Connect Express" },
    ],
    chooseA: "Choose Shopify if you run complex multi-warehouse retail POS and already invest in Shopify Plus ERP integrations.",
    chooseB: "Choose Etsy for cold handmade gift-shopper discovery when starting with zero social following.",
    chooseGalx: "Choose GALX when you want an owned custom-domain store (0%–2%) PLUS opt-in 4.5% marketplace discovery without paying $134+/mo in Shopify app subscriptions.",
    archetype: "business",
    themeId: "mercantile-vitrine",
    relatedToolSlug: "marketplace-fee-calculator",
    relatedAltSlugs: ["shopify", "etsy"],
    faqs: [
      { question: "Is Shopify or Etsy cheaper at $5,000/month in sales?", answer: "At $5,000/mo, Etsy costs ~$495/mo (6.5% + listings + avg Offsite Ads), Shopify Basic + typical apps costs ~$134/mo, while GALX Growth costs $54/mo ($29 + 0.5%)." },
      { question: "Can I keep my Etsy shop while launching a direct storefront on GALX?", answer: "Yes. Many makers keep Etsy for cold acquisition and include a QR/NFC card pointing repeat buyers to their 0%–2% GALX storefront." },
      { question: "Does GALX charge forced Offsite Ads commissions like Etsy?", answer: "Never. Direct storefront sales stay at 0%–2%, and /discover orders are capped at a transparent 4.5% flat." },
    ],
    keywords: ["shopify vs etsy 2026", "shopify vs etsy fees comparison", "best alternative to shopify and etsy"],
  },
  {
    slug: "gumroad-vs-patreon",
    badge: "CREATOR MONETIZATION · 3-WAY",
    compAName: "Gumroad",
    compBName: "Patreon",
    title: "Gumroad vs Patreon (2026): 10% Cuts, iOS Tax & The 0%–2% Unified Alternative | GALX",
    h1: "Gumroad vs. Patreon in 2026 — why pay 10%–30% on separate platforms?",
    subtitle:
      "Compare Gumroad's 10% flat fee and Patreon's 8%–12% (+ 30% iOS surcharge) against one unified GALX storefront for digital downloads, memberships, and Paid DMs at 0%–2%.",
    metaDescription:
      "2026 Gumroad vs Patreon breakdown: compare 10% direct fees, 30% iOS app-store surcharges, and how GALX unifies downloads + memberships + Paid DMs at 0%–2%.",
    verdictTldr:
      "Gumroad excels at quick digital downloads (at a steep 10% cut) while Patreon focuses on recurring clubs (at 8%–12% + 30% iOS fees). GALX unifies digital downloads, recurring memberships, and Paid DMs in one 0%–2% storefront.",
    rows: [
      { dimension: "Direct Commission", compA: "10% flat (30% Discover)", compB: "8%–12% + 30% iOS IAP", galx: "2% ($0/mo) → 0% ($79/mo)" },
      { dimension: "Annual Fee at $5k/mo", compA: "$6,000/yr", compB: "$6,000+/yr", galx: "$648/yr (Growth) or $948/yr (Studio)" },
      { dimension: "Digital Downloads & eBooks", compA: "Yes", compB: "Limited attachments", galx: "R2 downloads + interactive EPUB reader" },
      { dimension: "Memberships & Gated Feed", compA: "Basic subscriptions", compB: "Yes", galx: "Full tiers + gated feed + Paid DMs" },
      { dimension: "Custom Domain & SEO", compA: "Supported", compB: "No custom domain", galx: "Custom domain + Schema JSON-LD + llms.txt" },
    ],
    chooseA: "Choose Gumroad if you only make occasional side sales and want built-in Merchant-of-Record VAT handling despite the 10% fee.",
    chooseB: "Choose Patreon if your fans specifically expect Patreon's native podcast RSS mobile app.",
    chooseGalx: "Choose GALX to combine digital downloads, memberships, Paid DMs, and physical merch on your own domain while saving $5,000+/yr at $5k/mo.",
    archetype: "creator",
    themeId: "prism-creator",
    relatedToolSlug: "marketplace-fee-calculator",
    relatedAltSlugs: ["gumroad", "patreon"],
    faqs: [
      { question: "Does GALX replace both Gumroad and Patreon at once?", answer: "Yes. One GALX storefront handles digital file delivery, interactive eBooks, HD audio/video, recurring memberships, gated feeds, and Paid DMs." },
      { question: "Why does Patreon charge 30% on iOS signups while GALX doesn't?", answer: "Apple levies a 30% In-App Purchase fee on native iOS app subscriptions; GALX uses direct mobile web Stripe Checkout at 0%–2%." },
      { question: "How much do creators save moving $5,000/mo off Gumroad or Patreon?", answer: "Moving $5,000/mo from a 10% fee ($500/mo) to GALX Growth ($54/mo) saves $5,352/year." },
    ],
    keywords: ["gumroad vs patreon 2026", "gumroad vs patreon fees", "best alternative to gumroad and patreon"],
  },
  {
    slug: "steam-vs-itch-io",
    badge: "INDIE GAMES · 3-WAY VERDICT",
    compAName: "Steam",
    compBName: "Itch.io",
    title: "Steam vs Itch.io (2026): 30% Cut vs 10% Open Share vs Browser Play at 0%–2% | GALX",
    h1: "Steam vs. Itch.io in 2026 — plus direct 0%–2% browser play on GALX",
    subtitle:
      "Compare Steam's 30% revenue cut and Itch.io's open rev-share against GALX's capability-sandboxed HTML5/WASM/Three.js storefront with 0%–2% direct fees and 4.5% /discover.",
    metaDescription:
      "2026 Steam vs Itch.io comparison for indie game devs: 30% cut vs 10% default vs GALX 0%–2% direct browser play with Stripe unlocks, OST streaming & merch.",
    verdictTldr:
      "Steam delivers unmatched desktop wishlist reach at a steep 30% cut; Itch.io supports indie experiments and HTML5 embeds at a 10% default share. GALX lets studios ship instant-play HTML5/WASM/Three.js games, lossless OSTs, and merch on their own domain at 0%–2% direct fees.",
    rows: [
      { dimension: "Platform Revenue Cut", compA: "30% ($100 app fee)", compB: "10% default (open share)", galx: "2% → 0% direct · 4.5% /discover" },
      { dimension: "Dev Net on $50k/yr", compA: "$35,000/yr", compB: "$45,000/yr (at 10%)", galx: "$49,052/yr (Studio direct)" },
      { dimension: "Instant Browser Play", compA: "No (desktop install)", compB: "HTML5 iframe embed", galx: "CSP-sandboxed HTML5/WASM/Three.js" },
      { dimension: "OST & Merch Unified Cart", compA: "Separate DLC / no merch", compB: "Basic file bundles", galx: "Persistent HD audio dock + physical merch" },
      { dimension: "Payout Speed", compA: "Net-30 monthly", compB: "Payout queue", galx: "Direct Stripe Connect Express" },
    ],
    chooseA: "Choose Steam as your primary desktop PC distribution channel for large multi-gigabyte native Windows/SteamOS games.",
    chooseB: "Choose Itch.io for game jams and community-hosted experimental downloads.",
    chooseGalx: "Choose GALX to monetize playable browser demos, WebAssembly/Godot/Three.js releases, soundtracks, and collector editions directly at 0%–2% fees.",
    archetype: "artist",
    themeId: "cine-noir",
    relatedToolSlug: "game-revenue-calculator",
    relatedAltSlugs: ["itch-io", "gumroad"],
    faqs: [
      { question: "Should indie devs replace Steam or use GALX alongside Steam?", answer: "Most studios run both: use GALX for instant click-to-play browser demos, soundtracks, artbooks, and direct collector sales at 0%–2%, while maintaining a Steam listing for desktop wishlists." },
      { question: "Does GALX support Godot 4 HTML5, Unity WebGL, and Rust WASM?", answer: "Yes. See our dedicated export guides at /engines for Godot, Unity WebGL, Three.js, Rust WASM, PICO-8, and Phaser." },
      { question: "How do players find browser games on GALX?", answer: "Players discover and launch games immediately on /play, /play/:category, and /discover/apps." },
    ],
    keywords: ["steam vs itch io 2026", "steam 30 percent vs itch io", "best platform to sell indie browser games"],
  },
  {
    slug: "bandcamp-vs-shopify",
    badge: "MUSICIANS & LABELS · 3-WAY",
    compAName: "Bandcamp",
    compBName: "Shopify",
    title: "Bandcamp vs Shopify for Musicians (2026): 15% Cut vs Paid Apps vs 0%–2% | GALX",
    h1: "Bandcamp vs. Shopify for musicians & record labels in 2026",
    subtitle:
      "Bandcamp takes 15% of digital music; Shopify has no native HD album player and stacks paid apps. Compare both against GALX's Atelier Folio storefront at 0%–2% direct fees.",
    metaDescription:
      "2026 Bandcamp vs Shopify for musicians: compare Bandcamp's 15% cut, Shopify's app costs, and GALX's persistent HD audio dock + vinyl + tickets at 0%–2% fees.",
    verdictTldr:
      "Bandcamp offers music-native playback at a 15% digital cut; Shopify gives a custom store but lacks native album streaming and adds $95+/mo in apps. GALX gives musicians a persistent HD audio dock, vinyl shipping, show tickets, and NFC merch tables at 0%–2%.",
    rows: [
      { dimension: "Digital Music Fee", compA: "15% (10% over $5k)", compB: "$39/mo + digital/audio apps", galx: "2% ($0/mo) → 0% ($79/mo)" },
      { dimension: "Persistent HD Audio Player", compA: "Yes", compB: "Not native (paid widgets)", galx: "Built-in MusicPlayerDock" },
      { dimension: "Vinyl + Merch + Tickets Cart", compA: "Merch only (no ticketing)", compB: "Requires ticketing apps", galx: "All unified in one checkout" },
      { dimension: "NFC Live Merch-Table Bio", compA: "Not included", compB: "Separate Linktree/POS", galx: "Native /bio + ?via=nfc" },
      { dimension: "Annual Fee at $5k/mo Digital", compA: "$9,000/yr (at 15%)", compB: "~$1,608/yr (+ apps)", galx: "$648/yr (Growth) or $948/yr (Studio)" },
    ],
    chooseA: "Choose Bandcamp if your fanbase actively buys during Bandcamp Friday discovery events.",
    chooseB: "Choose Shopify if you run a high-SKU apparel brand with complex warehouse fulfillment beyond music.",
    chooseGalx: "Choose GALX to unify lossless album streaming, vinyl/merch drops, release-show tickets, and NFC merch tables on your own domain at 0%–2% fees.",
    archetype: "artist",
    themeId: "atelier-folio",
    relatedToolSlug: "marketplace-fee-calculator",
    relatedAltSlugs: ["bandcamp", "shopify"],
    faqs: [
      { question: "Does GALX keep music playing while fans shop for vinyl and hoodies?", answer: "Yes. GALX's persistent MusicPlayerDock continues playback smoothly across every page of your store." },
      { question: "How much can an indie label save moving $5,000/mo off Bandcamp?", answer: "Moving $5,000/mo from Bandcamp's 15% cut ($750/mo) to GALX Studio ($79/mo, 0%) saves $8,052/year." },
      { question: "Can fans buy vinyl records and digital albums in the same checkout?", answer: "Yes. Physical merch, vinyl records, and lossless digital albums all share one unified Stripe Checkout." },
    ],
    keywords: ["bandcamp vs shopify 2026", "best platform to sell music and merch", "bandcamp 15 percent fee alternative"],
  },
  {
    slug: "tcgplayer-vs-ebay",
    badge: "TRADING CARDS · 3-WAY VERDICT",
    compAName: "TCGplayer",
    compBName: "eBay",
    title: "TCGplayer vs eBay for Trading Cards (2026): Fees vs Owned 0%–2% Shop | GALX",
    h1: "TCGplayer vs. eBay for Pokémon, MTG & trading cards in 2026",
    subtitle:
      "Compare TCGplayer's ~10.25%–12.75% fees and eBay's ~13.25% final value fees against running an owned GALX TCG storefront ($195 for 10,000 cards; 0%–2% direct sales).",
    metaDescription:
      "2026 TCGplayer vs eBay comparison for trading card shops: fees, bulk photo listing, local tournament pickup, and how GALX lets LGS shops keep 98%–100% direct.",
    verdictTldr:
      "TCGplayer dominates bulk singles discovery (~10.25%–12.75% fees) while eBay excels for graded slabs and auctions (~13.25% fees). High-margin card shops make GALX their canonical catalog ($195 for 10,000 cards, AI Photo-to-Listing), export CSVs to both, and sell direct at 0%–2%.",
    rows: [
      { dimension: "Selling Commission", compA: "~10.25%–12.75%", compB: "~13.25% + per-order fee", galx: "2% → 0% direct · 4.5% /discover" },
      { dimension: "List 10,000 Cards Cost", compA: "Free to list, high sell cut", compB: "Insertion fees above quota", galx: "$195 total ($0 edits forever)" },
      { dimension: "AI Photo-to-Listing Batch", compA: "Manual / external tools", compB: "Single-item mobile flow", galx: "Built-in Rust batch wizard" },
      { dimension: "Tournament Pickup & Tickets", compA: "Not native", compB: "Not native", galx: "Scheduled pickup + draft tickets" },
      { dimension: "Multi-Channel CSV Export", compA: "Locked in", compB: "Limited", galx: "TCGplayer, eBay & Pirate Ship CSV" },
    ],
    chooseA: "Choose TCGplayer for instant cold-buyer liquidity on standard singles priced under $5.",
    chooseB: "Choose eBay for live-auction price discovery on rare graded PSA 10 slabs.",
    chooseGalx: "Choose GALX as your owned LGS flagship store for repeat collectors, sealed boxes, Friday Night Draft pickup, and 0%–2% direct margins.",
    archetype: "business",
    themeId: "velocity-launch",
    relatedToolSlug: "tcg-bulk-listing-cost-calculator",
    relatedAltSlugs: ["tcgplayer", "shopify"],
    faqs: [
      { question: "Can I export my GALX card catalog to TCGplayer and eBay?", answer: "Yes. GALX includes built-in CSV export profiles for TCGplayer, eBay, and Pirate Ship shipping." },
      { question: "How much does a card shop save on $10,000/mo in direct orders?", answer: "On $10,000/mo direct volume, TCGplayer/eBay take $1,025–$1,325/mo vs. $79/mo flat on GALX Studio—saving $11,352–$14,952/year." },
      { question: "Do I pay again when repricing cards after a tournament spike?", answer: "Never. Drafts, edits, and repricing are permanently $0 on GALX." },
    ],
    keywords: ["tcgplayer vs ebay fees 2026", "best place to sell pokemon cards online", "lgs online storefront platform"],
  },
  {
    slug: "stan-store-vs-gumroad",
    badge: "LINK-IN-BIO & DIGITAL · 3-WAY",
    compAName: "Stan Store",
    compBName: "Gumroad",
    title: "Stan Store vs Gumroad (2026): $29–$99/mo vs 10% Cut vs $0 Starter | MEOW96",
    h1: "Stan Store vs. Gumroad in 2026 — why pay $99/mo or 10% per sale?",
    subtitle:
      "Compare Stan Store's $29–$99/mo paywall and Gumroad's 10% flat cut against MEOW96's $0/mo Starter (2% direct) with built-in Link-in-Bio, digital files, memberships, and physical merch.",
    metaDescription:
      "2026 Stan Store vs Gumroad comparison: compare $29–$99/mo subscriptions, 10% commissions, and MEOW96's $0/mo Starter with Link-in-Bio, downloads, memberships & merch.",
    verdictTldr:
      "Stan Store charges $29–$99/mo upfront with no free tier and no physical fulfillment; Gumroad is $0/mo but takes a steep 10% forever. MEOW96 gives you Link-in-Bio, digital files, memberships, Paid DMs, and physical merch starting at $0/mo (2% direct).",
    rows: [
      { dimension: "Starting Monthly Cost", compA: "$29/mo (Pro $99/mo)", compB: "$0/mo", galx: "$0/mo Starter ($9 Global / $29 Growth)" },
      { dimension: "Transaction Cut", compA: "0% (locked behind $29–$99/mo)", compB: "10% flat forever", galx: "2% → 0.5% → 0% on Studio" },
      { dimension: "Link-in-Bio & NFC Tap", compA: "Mobile bio links", compB: "No native bio storefront", galx: "Native /bio + NFC tap-to-shop" },
      { dimension: "Physical Goods & Local Pickup", compA: "Not supported", compB: "Basic shipping only", galx: "Full physical, Pirate Ship & pickup" },
      { dimension: "Custom Domain & SEO", compA: "Limited bio page", compB: "Basic product pages", galx: "Full storefront SEO, Schema & llms.txt" },
    ],
    chooseA: "Choose Stan Store if you want an ultra-minimal TikTok-only mobile bio funnel and don't sell physical goods or browser apps.",
    chooseB: "Choose Gumroad if you need Merchant-of-Record VAT handling on occasional low-volume PDFs.",
    chooseGalx: "Choose MEOW96 to start free at $0/mo (2%), beat Stan Store on price AND features, and scale to 0% direct fees with full SEO/GEO.",
    archetype: "creator",
    themeId: "prism-creator",
    relatedToolSlug: "marketplace-fee-calculator",
    relatedAltSlugs: ["stan-store", "gumroad"],
    faqs: [
      { question: "Does MEOW96 include a mobile Link-in-Bio page like Stan Store?", answer: "Yes. Every MEOW96 storefront automatically provisions a fast mobile `/store/:slug/bio` page with NFC tap-to-shop support." },
      { question: "Can I sell digital templates, memberships, and physical merch together on MEOW96?", answer: "Yes. R2 digital downloads, recurring memberships, Paid DMs, and physical merch all share one unified Stripe Checkout." },
      { question: "Which is cheaper at $1,000/month in sales: Stan Store, Gumroad, or MEOW96?", answer: "At $1,000/mo, MEOW96 Starter costs $20/mo (2%), Stan Store starts at $29–$99/mo, and Gumroad takes $100/mo (10%)." },
    ],
    keywords: ["stan store vs gumroad 2026", "free alternative to stan store", "link in bio storefront low fees"],
  },
];

const PSEO_VERSUS_BY_SLUG = new Map<string, PseoVersusBattle>(
  PSEO_VERSUS.map((v) => [v.slug, v]),
);

export function getPseoVersus(slug: string): PseoVersusBattle | null {
  return PSEO_VERSUS_BY_SLUG.get(slug.trim().toLowerCase()) ?? null;
}
