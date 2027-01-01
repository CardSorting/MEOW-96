// [LAYER: UI]
// Commercial "How to Sell [Format] Online Without High Fees" pSEO engine (/sell & /sell/:item) with HowTo JSON-LD and direct theme/archetype conversion capture.

interface PseoSellGuide {
  slug: string;
  badge: string;
  name: string;
  title: string;
  h1: string;
  subtitle: string;
  metaDescription: string;
  verdictTldr: string;
  incumbentSummary: string;
  galxAdvantage: string;
  steps: Array<{ title: string; detail: string }>;
  formatFeatures: string[];
  whenToUseIncumbent: string;
  archetype: "business" | "artist" | "creator" | "publisher";
  themeId: string;
  relatedTemplateSlug: string;
  relatedToolSlug: string;
  relatedBenchmarkSlug: string;
  faqs: Array<{ question: string; answer: string }>;
  keywords: string[];
}

export const PSEO_SELL_GUIDES: PseoSellGuide[] = [
  {
    slug: "browser-games",
    badge: "SELL BROWSER GAMES & WASM",
    name: "Sell HTML5, WebAssembly & Browser Games Online",
    title: "How to Sell HTML5, WebAssembly & Browser Games Online (0%–2% Fees) | GALX",
    h1: "How to sell HTML5, WebAssembly & Three.js browser games online",
    subtitle:
      "Host playable demos and paid full-game unlocks directly inside a capability-sandboxed browser viewport—keeping 98%–100% of direct sales instead of paying Steam's 30% cut.",
    metaDescription:
      "Learn how to sell HTML5, WASM, and Three.js browser games online with instant play, signed Stripe entitlements, OST bundles, and 0%–2% direct fees on GALX.",
    verdictTldr:
      "Upload self-contained HTML5, Godot, WebAssembly, or Three.js builds to your GALX storefront (/store/your-studio/apps) and /discover/apps: players launch in 1 click, unlock full editions via Stripe Connect at 0%–2% direct fees, and buy your soundtrack or merch in the same cart.",
    incumbentSummary: "Steam & App Stores take 30% (15% SMB) and require native installs; Itch.io defaults to 10%.",
    galxAdvantage: "0%–2% direct fees ($0/mo Starter to $79/mo Studio), 4.5% /discover organic traffic, instant browser play.",
    steps: [
      { title: "Export your web build (HTML5 / WASM / Three.js)", detail: "Export from Godot, Unity WebGL, Rust/WASM, PICO-8, or custom JS into a self-contained web bundle." },
      { title: "Claim your Ciné Noir indie studio storefront free", detail: "Sign up on Starter ($0/mo) and connect Stripe Connect Express for direct bank payouts across 40+ countries." },
      { title: "Upload via the Micro-Apps Release Wizard", detail: "Attach a free playable demo or paid unlock with automatic CSP sandboxing and signed buyer entitlements." },
      { title: "Bundle OSTs, artbooks & collector merch", detail: "Add lossless soundtracks to the persistent audio dock and publish to /discover/apps for organic players." },
    ],
    formatFeatures: [
      "Capability-scoped CSP sandboxed HTML5/WASM/Three.js player",
      "Signed buyer entitlement tokens with automatic refund revocation",
      "Unified cart combining playable games + FLAC OST + PDF artbook + physical merch",
      "Optional 4.5% /discover/apps & /play marketplace player discovery",
    ],
    whenToUseIncumbent:
      "Keep a Steam page if your title relies on native 20 GB desktop binaries, Steam Workshop, or Steam Deck wishlist discovery—and use GALX for instant browser demos, OSTs, and direct collector sales.",
    archetype: "artist",
    themeId: "cine-noir",
    relatedTemplateSlug: "indie-game-microapp-studio-template",
    relatedToolSlug: "game-revenue-calculator",
    relatedBenchmarkSlug: "indie-game-distribution-payout-benchmark-2026",
    faqs: [
      { question: "Can players test my browser game free before paying for the full unlock?", answer: "Yes. Publish a free playable demo build alongside your paid full edition or supporter membership." },
      { question: "Do I pay Steam's 30% fee or Apple's 30% IAP tax on GALX?", answer: "No. Direct storefront sales carry 2% ($0/mo Starter) down to 0% ($79/mo Studio), routed directly through Stripe Connect." },
      { question: "Are HTML5/WASM games safe for players to launch?", answer: "Yes. Every micro-app runs inside strict capability-scoped CSP sandboxing with zero access to host credentials." },
    ],
    keywords: ["how to sell html5 games online", "sell browser games stripe", "sell webassembly game", "indie game storefront 0 percent fee"],
  },
  {
    slug: "trading-cards",
    badge: "SELL TRADING CARDS & TCG",
    name: "Sell Pokémon, MTG & Trading Cards Online",
    title: "How to Sell Pokémon, MTG & Trading Cards Online Without 13% Fees | GALX",
    h1: "How to sell trading cards & TCG singles online without 13% marketplace fees",
    subtitle:
      "Turn stacks of Pokémon, Magic: The Gathering, Yu-Gi-Oh!, and One Piece card photos into live listings with AI Photo-to-Listing ($195 for 10,000 cards) and 0%–2% direct checkout.",
    metaDescription:
      "Sell Pokémon, MTG, Yu-Gi-Oh! & One Piece trading cards online with AI Photo-to-Listing, $195 for 10,000 cards, local store pickup, and 0%–2% direct fees on GALX.",
    verdictTldr:
      "Batch-upload trading card photos into GALX's Rust AI Photo-to-Listing wizard, pay graduated first-publish fees down to $0.005/card ($195 for 10,000 cards; $0 repricing forever), export TCGplayer/eBay CSVs anytime, and convert repeat buyers to 0%–2% direct checkout.",
    incumbentSummary: "TCGplayer & eBay take ~10.25%–13.25% commissions; Etsy charges $0.20/listing ($2,000 for 10k cards).",
    galxAdvantage: "$195 total to publish 10,000 cards, $0 edits/repricing forever, 0%–2% direct sales, Pirate Ship CSVs.",
    steps: [
      { title: "Launch your Velocity Launch TCG storefront free", detail: "Claim galx.ai/store/your-card-shop on $0/mo Starter and connect direct Stripe Connect payouts." },
      { title: "Batch-ingest inventory via AI Photo-to-Listing", detail: "Upload binder or slab photos to auto-extract titles, sets, conditions, and pricing in bulk." },
      { title: "Enable Pirate Ship CSVs & tournament local pickup", detail: "Ship singles cleanly with sanitized Pirate Ship exports or let local players pick up Friday Night Draft orders." },
      { title: "Cross-list or convert repeat collectors directly", detail: "Export TCGplayer/eBay CSVs when needed while capturing repeat buyers on your 0%–2% owned URL." },
    ],
    formatFeatures: [
      "Rust AI Photo-to-Listing batch card taxonomy extraction",
      "Graduated publish schedule ($0.15 -> $0.005/card; 10,000 cards = $195)",
      "Scheduled local game store pickup windows & collector drop bundles",
      "Pirate Ship shipping CSV + TCGplayer & eBay bulk catalog exports",
    ],
    whenToUseIncumbent:
      "Use TCGplayer Direct or eBay alongside GALX if you need instant cold-buyer liquidity for high-supply bulk commons while keeping high-value slabs, sealed boxes, and repeat LGS orders at 0%–2%.",
    archetype: "business",
    themeId: "velocity-launch",
    relatedTemplateSlug: "tcg-card-shop-template",
    relatedToolSlug: "tcg-bulk-listing-cost-calculator",
    relatedBenchmarkSlug: "tcg-bulk-listing-economics-2026",
    faqs: [
      { question: "How much does it cost to list 10,000 trading cards on GALX?", answer: "Exactly $195 total ($15 for cards 1–100, $45 for 101–1,000, $135 for 1,001–10,000), and edits or repricing are permanently $0." },
      { question: "Can I sell both singles and sealed boxes with local in-store pickup on one site?", answer: "Yes. Unified checkout handles singles, sealed boxes, carrier shipping, and scheduled local store pickup together." },
      { question: "Does GALX hold my card sale payouts for 14–30 days?", answer: "No. Payments route straight to your connected Stripe Connect Express account with zero arbitrary marketplace reserves." },
    ],
    keywords: ["how to sell trading cards online", "sell pokemon cards low fees", "tcgplayer alternative storefront", "bulk trading card store"],
  },
  {
    slug: "digital-downloads",
    badge: "SELL DIGITAL DOWNLOADS",
    name: "Sell Digital Downloads, Templates & Presets Online",
    title: "How to Sell Digital Downloads, Templates & Presets (0%–2% vs Gumroad 10%)",
    h1: "How to sell digital downloads, Notion templates & presets at 0%–2% fees",
    subtitle:
      "Deliver ZIPs, LUTs, fonts, UI kits, 3D models, and PDFs globally from Cloudflare R2 with instant Stripe Connect payouts—saving 8%–10% on every sale vs. Gumroad.",
    metaDescription:
      "Sell digital downloads, Notion templates, fonts, presets, and PDFs online with 0%–2% direct fees on GALX vs Gumroad's 10% flat cut. Instant R2 delivery & Stripe payouts.",
    verdictTldr:
      "Upload digital files to your GALX storefront on $0/mo Starter (2% direct fee) or Studio ($79/mo, 0% direct fee)—keeping up to $5,000+ more per year at $5,000/mo sales compared to Gumroad's 10% cut, with automatic refund entitlement revocation.",
    incumbentSummary: "Gumroad charges 10% flat on direct sales and 30% on Discover; Stan Store starts at $29–$99/mo.",
    galxAdvantage: "2% on $0/mo Starter down to 0% on $79/mo Studio, R2 edge delivery, Link-in-Bio included free.",
    steps: [
      { title: "Reserve your branded Prism Creator URL", detail: "Claim galx.ai/store/your-name free with built-in /bio link-in-bio page and SEO schema." },
      { title: "Upload your files or product bundles", detail: "Attach ZIPs, PDFs, brushes, LUTs, or templates backed by fast Cloudflare R2 delivery." },
      { title: "Connect direct Stripe Connect payouts", detail: "Enable Apple Pay, Google Pay, cards, and optional NOWPayments crypto checkout in 40+ countries." },
      { title: "Share your /bio link or enable /discover", detail: "Route social traffic to 0%–2% direct checkout and optionally list on /discover at a flat 4.5%." },
    ],
    formatFeatures: [
      "Cloudflare R2 signed instant file downloads",
      "Automatic download revocation on Stripe refund or chargeback webhooks",
      "Built-in Link-in-Bio (/bio) + branded short links replacing Linktree & Stan Store",
      "19 storefront languages including Arabic RTL at $0 extra",
    ],
    whenToUseIncumbent:
      "If you want zero-configuration Merchant-of-Record VAT/sales-tax remittance bundled into a 10% fee on occasional small side sales, Gumroad handles MoR taxes out of the box.",
    archetype: "creator",
    themeId: "prism-creator",
    relatedTemplateSlug: "creator-bio-downloads-template",
    relatedToolSlug: "marketplace-fee-calculator",
    relatedBenchmarkSlug: "creator-commerce-fee-benchmark-2026",
    faqs: [
      { question: "At what sales volume does GALX beat Gumroad's 10% fee?", answer: "From dollar one: Starter ($0/mo, 2%) saves 8% immediately, and Studio ($79/mo, 0%) beats Gumroad at just $790/month in sales." },
      { question: "What happens if a buyer disputes or refunds a digital download?", answer: "HMAC-verified Stripe webhooks automatically revoke download and library access in real time." },
      { question: "Can I also sell physical merch or paid memberships on the same page?", answer: "Yes. Combine digital downloads, memberships, Paid DMs, and physical merch in one storefront." },
    ],
    keywords: ["how to sell digital downloads online", "sell notion templates low fees", "gumroad alternative 2026", "sell presets online"],
  },
  {
    slug: "music-and-vinyl",
    badge: "SELL MUSIC, BEATS & VINYL",
    name: "Sell Music, Lossless Albums, Beats & Vinyl Direct",
    title: "How to Sell Music, Beats & Vinyl Online Direct to Fans (0%–2% vs Bandcamp 15%)",
    h1: "How to sell lossless music, beats, sample packs & vinyl direct to fans",
    subtitle:
      "Stream albums continuously in GALX's persistent HD audio player dock while fans add vinyl records, hoodies, and tour tickets to one unified cart at 0%–2% direct fees.",
    metaDescription:
      "Sell lossless music, beats, sample packs, vinyl, and show tickets direct to fans with GALX's persistent HD audio dock and 0%–2% fees vs Bandcamp's 15% cut.",
    verdictTldr:
      "Replace Bandcamp's 15% digital cut and fragmented merch/ticket tools with an Atelier Folio GALX storefront featuring continuous HD album playback, lossless downloads, vinyl shipping, show tickets, and direct Stripe payouts at 0%–2% fees.",
    incumbentSummary: "Bandcamp takes 15% on digital music and 10% on merch; streaming platforms pay ~$0.003–$0.005/stream.",
    galxAdvantage: "0%–2% direct fees, persistent MusicPlayerDock across all store pages, NFC merch-table checkout.",
    steps: [
      { title: "Launch your Atelier Folio artist store free", detail: "Claim galx.ai/store/your-band on Starter ($0/mo) or attach yourband.com on Global ($9/mo)." },
      { title: "Upload lossless albums, stems & sample packs", detail: "Publish tracks and playlists into the persistent HD audio dock so music never stops while fans browse." },
      { title: "Add vinyl, tees & release-show tickets", detail: "Bundle 180g vinyl + lossless download + show tickets in a single Stripe checkout." },
      { title: "Tap-to-sell at live shows with NFC bio cards", detail: "Print QR/NFC merch-table links (?via=nfc) so fans buy digital albums and vinyl in 10 seconds." },
    ],
    formatFeatures: [
      "Persistent HD MusicPlayerDock with albums, tracks, and playlists",
      "Unified cart for lossless downloads, beat licenses, vinyl shipping, and show tickets",
      "NFC / QR merch-table Link-in-Bio checkout",
      "Zero Bandcamp 15% revenue share—keep 98%–100% direct",
    ],
    whenToUseIncumbent:
      "Keep Bandcamp live for Bandcamp Friday discovery if you already have a follower base there, while driving tour merch tables, social bios, and new releases to your 0%–2% GALX storefront.",
    archetype: "artist",
    themeId: "atelier-folio",
    relatedTemplateSlug: "musician-vinyl-merch-template",
    relatedToolSlug: "marketplace-fee-calculator",
    relatedBenchmarkSlug: "creator-commerce-fee-benchmark-2026",
    faqs: [
      { question: "Does music keep playing when fans click from my album to my vinyl merch?", answer: "Yes. GALX's persistent MusicPlayerDock plays continuously while shoppers browse your entire storefront." },
      { question: "How much do musicians save switching from Bandcamp to GALX?", answer: "On $5,000/month of digital music and sample packs, Bandcamp takes $750/mo (15%) whereas GALX Growth takes $54/mo—saving $8,352/year." },
      { question: "Can record labels manage multiple albums, artists, and vinyl pre-orders?", answer: "Yes. Group releases by collection, run limited vinyl drops with Rust oversell guards, and export Pirate Ship labels." },
    ],
    keywords: ["how to sell music direct to fans", "bandcamp alternative 2026", "sell beats and sample packs low fees", "sell vinyl and merch online"],
  },
  {
    slug: "ebooks-and-zines",
    badge: "SELL EBOOKS & INDIE ZINES",
    name: "Sell eBooks, Technical Guides & Indie Zines Direct",
    title: "How to Sell eBooks, PDFs & Indie Zines Direct With Browser Reader | GALX",
    h1: "How to sell eBooks, technical handbooks & indie zines direct (keep 98%–100%)",
    subtitle:
      "Give readers an instant interactive EPUB/PDF browser reader alongside signed print bundles, paid essays, and native RSS, Atom, and llms.txt discovery—without Amazon's 30%–65% cut.",
    metaDescription:
      "Sell eBooks, EPUB/PDF technical guides, and indie zines direct to readers on GALX with an interactive browser reader, print bundles, and 0%–2% fees vs Amazon KDP.",
    verdictTldr:
      "Publish EPUB and PDF titles on a Broadsheet Gazette GALX storefront with an interactive browser reader, subscriber-gated essays, signed paperback shipping, and direct Stripe payouts—keeping 98%–100% of sales and 100% of reader emails.",
    incumbentSummary: "Amazon KDP takes 30%–65% and hides reader emails; Substack takes 10% of paid subscriptions.",
    galxAdvantage: "0%–2% direct fees, built-in interactive EPUB/PDF browser reader, full reader ownership, zero plugins.",
    steps: [
      { title: "Start with the Broadsheet Gazette template", detail: "Launch free on Starter ($0/mo) with editorial typography, dark mode, and WCAG 2.1 AA contrast." },
      { title: "Upload EPUB & PDF editions + preview chapters", detail: "Readers inspect previews and unlock full interactive browser reading + downloads immediately after checkout." },
      { title: "Bundle signed print editions & zine clubs", detail: "Combine physical print shipping with instant digital access and recurring supporter tiers." },
      { title: "Grow organically with built-in RSS, Atom & llms.txt", detail: "Every storefront and essay ships clean canonical SEO and AI-search feeds out of the box." },
    ],
    formatFeatures: [
      "Sandboxed interactive EPUB & PDF browser reader with Table of Contents",
      "Subscriber-gated eBooks & paid supporter membership tiers",
      "Signed paperback / zine physical + digital unified cart",
      "Automatic RSS, Atom, JSON Feed, sitemap.xml, and llms.txt",
    ],
    whenToUseIncumbent:
      "Use Amazon KDP for Kindle Unlimited discovery if your genre depends heavily on KU borrows, while selling deluxe, signed, early-access, and technical direct editions at 0%–2% on GALX.",
    archetype: "publisher",
    themeId: "broadsheet-gazette",
    relatedTemplateSlug: "indie-author-ebook-template",
    relatedToolSlug: "marketplace-fee-calculator",
    relatedBenchmarkSlug: "creator-commerce-fee-benchmark-2026",
    faqs: [
      { question: "Can readers read my eBook inside the browser without installing Kindle?", answer: "Yes. GALX includes an interactive browser EPUB and PDF reader alongside downloadable files." },
      { question: "Do I own my reader email list on GALX?", answer: "Yes. Export your full customer and subscriber list anytime with zero platform lock-in." },
      { question: "Can I sell multilingual books including Arabic RTL editions?", answer: "Yes. All 19 languages including full native Arabic RTL layout support are included free." },
    ],
    keywords: ["how to sell ebooks direct to readers", "sell pdf guides online low fees", "amazon kdp alternative direct sales", "sell indie zines online"],
  },
  {
    slug: "memberships-and-paid-dms",
    badge: "SELL MEMBERSHIPS & PAID DMS",
    name: "Sell Fan Memberships, Gated Posts & Paid DMs",
    title: "How to Sell Memberships, Gated Content & Paid DMs (0%–2% vs Patreon 10%)",
    h1: "How to sell recurring memberships, digital drops & Paid DMs without 10%–30% cuts",
    subtitle:
      "Unite recurring supporter tiers, Paid Direct Messages, digital drops, and full merch storefronts on your own URL—avoiding Patreon's 8%–12% fee and iOS 30% tax.",
    metaDescription:
      "Sell recurring fan memberships, digital drops, and Paid DMs on GALX at 0%–2% direct fees—avoiding Patreon's 8%–12% cut and 30% iOS app-store surcharges.",
    verdictTldr:
      "Move paid fans to direct web checkout on GALX: run recurring membership tiers, Paid DMs with mutual blocking/safety controls, digital drops, and merch at 0%–2% direct fees with zero 30% iOS app-store tax.",
    incumbentSummary: "Patreon takes 8%–12% plus 30% on iOS in-app signups; Substack takes 10% with no physical store.",
    galxAdvantage: "0%–2% direct fees, direct web Stripe Checkout (zero 30% iOS tax), built-in Paid DMs + full store.",
    steps: [
      { title: "Create recurring membership tiers in minutes", detail: "Set monthly or annual supporter perks with instant Stripe Connect subscription billing." },
      { title: "Deliver member-only media & digital drops", detail: "Share exclusive audio, video, eBooks, and playable micro-app drops for your supporters." },
      { title: "Turn on Paid Direct Messages with safety controls", detail: "Monetize priority fan questions or critiques with built-in mutual blocking and anti-impersonation guards." },
      { title: "Offer member-exclusive physical & digital drops", detail: "Reward subscribers with early-access merch, tickets, and downloads in one unified account." },
    ],
    formatFeatures: [
      "Recurring Stripe Connect memberships with zero 30% iOS in-app surcharge",
      "Recurring membership tiers + member-only micro-apps & digital drops",
      "Paid Direct Messages with mutual blocking and viewer-scoped session isolation",
      "Full physical + digital storefront on the same custom domain",
    ],
    whenToUseIncumbent:
      "Stay on Patreon if your audience specifically relies on Patreon's native mobile podcast RSS app ecosystem, or run GALX alongside it for merch, downloads, and lower-fee annual memberships.",
    archetype: "creator",
    themeId: "prism-creator",
    relatedTemplateSlug: "creator-bio-downloads-template",
    relatedToolSlug: "marketplace-fee-calculator",
    relatedBenchmarkSlug: "creator-commerce-fee-benchmark-2026",
    faqs: [
      { question: "Why does GALX avoid Apple's 30% iOS membership fee?", answer: "Because GALX storefronts run cleanly in the mobile web browser with direct Stripe Checkout instead of native iOS In-App Purchases." },
      { question: "Can I gate playable browser apps or audio streams for paying members only?", answer: "Yes. Tie storefront micro-apps, media releases, and digital drops directly to active membership tiers." },
      { question: "How much do creators save moving $5,000/mo in memberships off Patreon?", answer: "Patreon's ~10% fee costs $500/mo ($6,000/yr) compared to $54/mo on GALX Growth or $79/mo on Studio—saving $5,052–$5,352/year." },
    ],
    keywords: ["how to sell paid memberships online", "patreon alternative lower fees", "paid dm platform for creators", "sell gated content direct"],
  },
  {
    slug: "local-baked-goods",
    badge: "SELL LOCAL BAKED GOODS & FOOD",
    name: "Sell Baked Goods, Coffee & Local Pickup Food Online",
    title: "How to Sell Baked Goods & Local Pickup Food Online (0%–2% vs DoorDash 30%)",
    h1: "How to sell baked goods, coffee & local food online without 30% delivery fees",
    subtitle:
      "Accept neighborhood pre-orders with item-weighted pickup windows, mobile self-delivery driver routes with 4-digit PIN handoff, and optional Uber Direct dispatch—keeping 98%–100%.",
    metaDescription:
      "Sell sourdough, pastries, coffee, and local food online with item-weighted pickup slots, PIN-verified self-delivery routes, and 0%–2% fees vs DoorDash's 30% cut.",
    verdictTldr:
      "Launch a Mercantile Vitrine storefront with timezone-aware pickup windows, item-weighted oven capacity caps, touchless PIN-verified self-delivery routes, and Uber Direct overflow—saving up to $15,000+/yr vs. 25%–30% delivery apps.",
    incumbentSummary: "DoorDash & Uber Eats charge 25%–30% commissions; Shopify local pickup/delivery requires $60–$120/mo in apps.",
    galxAdvantage: "Item-weighted pickup capacity, mobile browser driver routes + PIN handoff, 0%–2% direct fees.",
    steps: [
      { title: "Launch Mercantile Vitrine for your neighborhood shop", detail: "Claim your local shop URL free on Starter ($0/mo) and connect Stripe payouts." },
      { title: "Configure timezone pickup windows & item weights", detail: "Cap complex items (like sourdough loaves or cakes) per 30-minute window so your kitchen never gets slammed." },
      { title: "Enable self-delivery routes or Uber Direct overflow", detail: "Dispatch your own driver via mobile browser route links with 4-digit buyer PIN confirmation, or call Uber Direct on demand." },
      { title: "Add NFC counter reorder cards & weekly subscriptions", detail: "Turn walk-in customers into weekly pastry box subscribers and commission-free repeat pickup orders." },
    ],
    formatFeatures: [
      "Timezone-aware pickup windows with item-weighted prep capacity caps",
      "Mobile browser self-delivery driver routes + deterministic 4-digit PIN handoff",
      "Curbside 'I'm Here!' arrival check-in & Uber Direct courier overflow",
      "Weekly bread/coffee box subscriptions + NFC counter reorder cards",
    ],
    whenToUseIncumbent:
      "Keep a DoorDash or Uber Eats menu solely as a top-of-funnel neighborhood billboard while placing a QR/NFC card in every bag inviting repeat regulars to order direct at 0%–2% on GALX.",
    archetype: "business",
    themeId: "mercantile-vitrine",
    relatedTemplateSlug: "bakery-local-pickup-template",
    relatedToolSlug: "marketplace-fee-calculator",
    relatedBenchmarkSlug: "creator-commerce-fee-benchmark-2026",
    faqs: [
      { question: "Can I cap how many loaves or cakes can be picked up every 30 minutes?", answer: "Yes. GALX's item-weighted pickup capacity engine lets you weight complex items higher than simple drinks or cookies." },
      { question: "Do my delivery drivers need to download a paid fleet app?", answer: "No. Drivers open a secure mobile browser route URL (/store/:slug/driver/:routeId) with turn-by-turn navigation and 4-digit customer PIN handoff." },
      { question: "What does GALX charge on local pickup orders?", answer: "Just 2% on Starter ($0/mo) down to 0% on Studio ($79/mo), plus standard Stripe card processing." },
    ],
    keywords: ["how to sell baked goods online local pickup", "commission free bakery ordering website", "doordash alternative for local shops", "cottage bakery online store"],
  },
];

const PSEO_SELL_BY_SLUG = new Map<string, PseoSellGuide>(
  PSEO_SELL_GUIDES.map((g) => [g.slug, g]),
);

export function getPseoSellGuide(slug: string): PseoSellGuide | null {
  return PSEO_SELL_BY_SLUG.get(slug.trim().toLowerCase()) ?? null;
}
