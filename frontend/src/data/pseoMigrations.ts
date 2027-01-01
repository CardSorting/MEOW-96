// [LAYER: UI]
// Interactive Migration Playbooks pSEO engine (/migrate & /migrate/:platform) targeting bottom-of-funnel switchers.

interface MigrationChecklistItem {
  id: string;
  phase: "Export" | "Import" | "Cutover";
  title: string;
  detail: string;
  estMinutes: number;
}

interface PseoMigrationGuide {
  slug: string;
  platformName: string;
  badge: string;
  title: string;
  h1: string;
  subtitle: string;
  metaDescription: string;
  verdictTldr: string;
  archetype: "business" | "artist" | "creator" | "publisher";
  recommendedPlan: "starter" | "global" | "growth" | "studio";
  estimatedTotalTime: string;
  zeroDowntimeNote: string;
  savingsHeadline: string;
  relatedAlternativeSlug: string;
  relatedSolutionSlug: string;
  relatedToolSlug: string;
  whatTransfers: string[];
  whatUpgrades: string[];
  checklist: MigrationChecklistItem[];
  faqs: Array<{ question: string; answer: string }>;
  keywords: string[];
}

export const PSEO_MIGRATIONS: PseoMigrationGuide[] = [
  {
    slug: "shopify",
    platformName: "Shopify",
    badge: "ZERO-DOWNTIME STORE MIGRATION",
    title: "Migrate from Shopify to MEOW96: 2026 Zero-Downtime Switch Checklist",
    h1: "Migrate from Shopify to MEOW96 without losing SEO rankings or orders",
    subtitle:
      "Export your Shopify catalog, drop $150+/mo in paid third-party apps, connect Stripe direct payouts, and cut over your custom domain with zero downtime.",
    metaDescription:
      "Step-by-step 2026 checklist to migrate from Shopify to MEOW96: export products, preserve SEO canonicals, connect Stripe payouts, and cut platform + app spend up to 80%.",
    verdictTldr:
      "Most Shopify merchants complete the switch to MEOW96 in under 45 minutes: export product CSVs from Shopify Admin, import into MEOW96 Console, connect direct Stripe payouts, verify your custom domain SSL, and flip DNS with zero order downtime—eliminating $120–$250/month in digital, membership, SEO, and bio apps.",
    archetype: "business",
    recommendedPlan: "growth",
    estimatedTotalTime: "35–45 minutes",
    zeroDowntimeNote: "Keep Shopify live until your MEOW96 catalog, Stripe payouts, and custom domain SSL are 100% verified.",
    savingsHeadline: "Save $1,200–$3,000/yr in Shopify plan + paid app bloat",
    relatedAlternativeSlug: "shopify",
    relatedSolutionSlug: "apparel-merch-drops",
    relatedToolSlug: "marketplace-fee-calculator",
    whatTransfers: [
      "Product titles, SKUs, descriptions, pricing, compare-at prices, variants, and inventory counts",
      "Customer email lists and order history records (CSV export/import)",
      "Your existing custom .com domain and brand styling (via zero-bloat CSS overlays)",
    ],
    whatUpgrades: [
      "Digital downloads, eBooks, HD audio/video, memberships, and micro-apps built-in ($0 app tax)",
      "Rust checkout admission control + stable Stripe idempotency for flash drops",
      "Native 19 languages (incl. Arabic RTL), Schema.org JSON-LD, sitemap.xml, and per-storefront llms.txt",
    ],
    checklist: [
      { id: "sh-1", phase: "Export", title: "Export Shopify Products & Customers CSV", detail: "In Shopify Admin -> Products -> Export (All products, CSV) and Customers -> Export.", estMinutes: 5 },
      { id: "sh-2", phase: "Import", title: "Claim MEOW96 Storefront & Connect Stripe", detail: "Sign up free, pick your theme, and complete 3-minute direct Stripe onboarding.", estMinutes: 10 },
      { id: "sh-3", phase: "Import", title: "Upload Catalog, Collections & Fulfillment Rules", detail: "Load products, set Pirate Ship CSV or scheduled local pickup windows, and verify digital attachments.", estMinutes: 15 },
      { id: "sh-4", phase: "Cutover", title: "Attach Custom Domain & Verify SSL", detail: "Point your CNAME/A record to MEOW96 (Global $9/mo+ includes automatic edge SSL).", estMinutes: 10 },
      { id: "sh-5", phase: "Cutover", title: "Run Test Order & Cancel Paid Shopify Apps", detail: "Complete a $1 test checkout, confirm webhook & email receipts, then pause Shopify.", estMinutes: 5 },
    ],
    faqs: [
      { question: "Will switching from Shopify hurt my Google SEO rankings?", answer: "No—when you keep your custom domain, match key product titles/descriptions, and let MEOW96 emit clean canonicals, Schema.org Product JSON-LD, sitemap.xml, and llms.txt, mobile Core Web Vitals typically improve immediately due to removing bloated third-party JS apps." },
      { question: "Can I keep using Pirate Ship for USPS and UPS shipping labels?", answer: "Yes. MEOW96 includes one-click formula-sanitized Pirate Ship bulk shipping CSV exports." },
      { question: "Do I have to pay $39/mo while staging my migration?", answer: "No. Build and test your entire MEOW96 storefront on $0/mo Starter, and upgrade to Global ($9/mo) or Growth ($29/mo) only when ready to attach your custom domain." },
    ],
    keywords: ["migrate from shopify to meow96", "leave shopify checklist", "shopify migration guide 2026", "export shopify store"],
  },
  {
    slug: "etsy",
    platformName: "Etsy",
    badge: "OWNED STOREFRONT MIGRATION",
    title: "Migrate from Etsy to MEOW96: Keep Repeat Buyers at 0%–2% Fees",
    h1: "Move your Etsy shop to an owned MEOW96 storefront & escape Offsite Ads",
    subtitle:
      "Import your Etsy listings, keep 98%–100% on direct social & repeat orders, and still capture organic marketplace buyers on MEOW96 /discover for a flat 4.5%.",
    metaDescription:
      "2026 Etsy migration guide: export your CSV, launch an owned MEOW96 storefront at 0%–2% direct + 4.5% /discover, and keep repeat buyers with zero reserve holds.",
    verdictTldr:
      "You don't need to delete Etsy overnight: export your Etsy listing CSV into MEOW96, launch your owned custom-domain storefront at 0%–2% direct fees (zero competitor ads on your pages), opt into /discover at 4.5%, and include QR/NFC thank-you cards in Etsy packages so repeat orders stay 100% yours.",
    archetype: "artist",
    recommendedPlan: "global",
    estimatedTotalTime: "25–30 minutes",
    zeroDowntimeNote: "Run MEOW96 alongside Etsy during transition so cold Etsy search never dips while repeat & social traffic shifts to 0%–2%.",
    savingsHeadline: "Cut 6.5% + 12%–15% Offsite Ads down to 0%–2% direct",
    relatedAlternativeSlug: "etsy",
    relatedSolutionSlug: "artists-makers-prints",
    relatedToolSlug: "marketplace-fee-calculator",
    whatTransfers: [
      "Full Etsy listing titles, descriptions, tags, prices, quantities, and product photography",
      "Digital download files (prints, SVGs, patterns, planners) with instant R2 delivery",
      "Your maker brand story, policies, and FAQ pages",
    ],
    whatUpgrades: [
      "Zero competitor ads shown on your product pages",
      "Zero arbitrary 45–90 day payment reserve holds (direct Stripe payouts)",
      "Graduated listing fees ($0 edits/relists) + built-in NFC/QR Link-in-Bio checkout",
    ],
    checklist: [
      { id: "et-1", phase: "Export", title: "Download Etsy Listings CSV", detail: "In Etsy Shop Manager -> Settings -> Options -> Download Data -> Download CSV.", estMinutes: 5 },
      { id: "et-2", phase: "Import", title: "Launch Owned MEOW96 Storefront & Theme", detail: "Claim meow96.shop/store/your-shop and pick Atelier Folio or Mercantile Vitrine.", estMinutes: 8 },
      { id: "et-3", phase: "Import", title: "Import Catalog or Batch-Scan with AI Photo Wizard", detail: "Upload your top sellers and enable MEOW96 /discover (4.5% flat marketplace discovery).", estMinutes: 10 },
      { id: "et-4", phase: "Cutover", title: "Swap Instagram/TikTok/Pinterest Bio Links", detail: "Point every social bio link to your 0%–2% storefront instead of feeding Etsy Offsite Ads.", estMinutes: 4 },
      { id: "et-5", phase: "Cutover", title: "Add QR/NFC Reorder Cards to Shipments", detail: "Include a branded thank-you card linking to your owned store for 10% off repeat direct orders.", estMinutes: 3 },
    ],
    faqs: [
      { question: "Does MEOW96 ever charge forced Offsite Ads fees like Etsy?", answer: "Never. Direct storefront sales are 0%–2% depending on plan, and organic /discover marketplace sales are a transparent flat 4.5%." },
      { question: "Can I run MEOW96 and Etsy side-by-side while migrating?", answer: "Yes. Most makers route social and repeat traffic to MEOW96 immediately while keeping a curated discovery set on Etsy." },
      { question: "Will MEOW96 hold my funds in a 45–90 day payment reserve?", answer: "No. Customer funds settle directly into your connected Stripe merchant account." },
    ],
    keywords: ["migrate from etsy", "leave etsy to own website", "etsy to meow96 guide", "escape etsy offsite ads"],
  },
  {
    slug: "gumroad",
    platformName: "Gumroad",
    badge: "ESCAPE 10% DIGITAL FEES",
    title: "Migrate from Gumroad to MEOW96: Drop 10% Fees to 0%–2% Today",
    h1: "Switch from Gumroad's 10% flat cut to 0%–2% direct digital payouts",
    subtitle:
      "Move your PDFs, Notion templates, Lightroom presets, 3D assets, code kits, and memberships to MEOW96 in 20 minutes—and save 80%–100% on platform fees from day one.",
    metaDescription:
      "Step-by-step Gumroad migration: export subscribers, move digital downloads & memberships to MEOW96 (2% Starter / 0% Studio), and get direct Stripe payouts.",
    verdictTldr:
      "Moving off Gumroad takes ~20 minutes: export your customer email CSV, upload digital files to MEOW96 R2 delivery with automatic webhook refund revocation, connect direct Stripe payouts, and swap your checkout links—immediately cutting your fee from 10% to 2% ($0/mo Starter) or 0% ($79/mo Studio).",
    archetype: "creator",
    recommendedPlan: "starter",
    estimatedTotalTime: "15–20 minutes",
    zeroDowntimeNote: "Existing Gumroad buyers retain historical download links while all new sales immediately save 8%–10%.",
    savingsHeadline: "Save $4,800–$5,350/yr at $5k/mo vs. Gumroad's 10% fee",
    relatedAlternativeSlug: "gumroad",
    relatedSolutionSlug: "digital-creators-downloads",
    relatedToolSlug: "marketplace-fee-calculator",
    whatTransfers: [
      "All ZIPs, PDFs, EPUBs, Figma/Notion files, LUTs, audio packs, and license tiers",
      "Customer and newsletter subscriber email lists (CSV export from Gumroad Audience)",
      "Free lead magnets and paid upsell bundles",
    ],
    whatUpgrades: [
      "2% direct fee on $0 Starter (5x cheaper than Gumroad) down to 0% on Studio ($79/mo)",
      "4.5% flat /discover marketplace fee (vs. Gumroad Discover's 30% cut)",
      "Built-in Zenith SEO/GEO audits, SRM A/B testing, custom domains, and direct Stripe payouts",
    ],
    checklist: [
      { id: "gm-1", phase: "Export", title: "Export Gumroad Audience & Sales CSV", detail: "In Gumroad -> Audience -> Export subscribers and buyers to preserve your customer list.", estMinutes: 4 },
      { id: "gm-2", phase: "Import", title: "Create Free MEOW96 Storefront ($0/mo Starter)", detail: "Claim meow96.shop/store/your-name and connect direct Stripe payouts.", estMinutes: 5 },
      { id: "gm-3", phase: "Import", title: "Upload Digital Products & Free Lead Magnets", detail: "Attach files with signed download delivery and automatic refund entitlement revocation.", estMinutes: 7 },
      { id: "gm-4", phase: "Cutover", title: "Swap Buy Buttons Across Landing Pages & Socials", detail: "Replace gumroad.com/l/... links with your branded meow96.shop/store/... product URLs.", estMinutes: 4 },
    ],
    faqs: [
      { question: "How much do I save on day one switching from Gumroad to MEOW96 Starter?", answer: "Both plans cost $0/month, but MEOW96 Starter charges 2% instead of Gumroad's 10%—an instant 80% fee reduction on every single sale." },
      { question: "Does MEOW96 support free $0 lead magnets to grow my email list?", answer: "Yes. Publish $0 digital downloads alongside paid packs, memberships, and physical merch." },
      { question: "Are digital downloads protected if a buyer files a chargeback?", answer: "Yes. HMAC-verified Stripe webhooks automatically revoke download and micro-app entitlements on refund or dispute." },
    ],
    keywords: ["migrate from gumroad", "leave gumroad 10 percent fee", "gumroad to meow96", "best gumroad alternative migration"],
  },
  {
    slug: "bandcamp",
    platformName: "Bandcamp",
    badge: "DIRECT-TO-FAN MUSIC SWITCH",
    title: "Migrate from Bandcamp to MEOW96: Keep 98%–100% of Music & Vinyl",
    h1: "Move your albums, stems & vinyl from Bandcamp's 15% cut to 0%–2%",
    subtitle:
      "Give fans a persistent HD audio player dock that keeps playing while they shop vinyl, tees, and live show tickets—with direct Stripe payouts.",
    metaDescription:
      "2026 Bandcamp migration checklist for musicians & indie labels: upload lossless albums, unify vinyl + merch + tickets in one cart, and drop fees from 15% to 0%–2%.",
    verdictTldr:
      "Musicians and record labels switch to MEOW96 in ~30 minutes: export your Bandcamp fan email list, upload lossless tracks into MEOW96 Media Studio albums & playlists, add vinyl/merch SKUs, and route socials + NFC merch tables to your 0%–2% storefront.",
    archetype: "artist",
    recommendedPlan: "growth",
    estimatedTotalTime: "25–30 minutes",
    zeroDowntimeNote: "Keep older catalog releases live on Bandcamp for legacy discovery while launching all new drops & merch on MEOW96.",
    savingsHeadline: "Save $5,700+/yr at $3.5k/mo vs. Bandcamp's 15% digital cut",
    relatedAlternativeSlug: "bandcamp",
    relatedSolutionSlug: "independent-musicians-labels",
    relatedToolSlug: "marketplace-fee-calculator",
    whatTransfers: [
      "High-resolution audio masters, album artwork, liner notes, and tracklists",
      "Bandcamp fan mailing list CSV exports",
      "Physical vinyl, cassette, CD, and apparel inventory SKUs",
    ],
    whatUpgrades: [
      "Persistent MusicPlayerDock keeps albums playing while fans browse merch and events",
      "Direct Stripe payouts instead of PayPal batch delays",
      "Built-in live show ticketing (.ics invites), Paid DMs, and NFC merch-table checkout",
    ],
    checklist: [
      { id: "bc-1", phase: "Export", title: "Export Bandcamp Mailing List & Masters", detail: "Download your fan email CSV from Bandcamp Tools and gather lossless WAV/FLAC masters.", estMinutes: 5 },
      { id: "bc-2", phase: "Import", title: "Claim Artist Storefront & Enable Media Studio", detail: "Sign up with the Artist preset (Media + Feed + Bio + Links pre-enabled).", estMinutes: 5 },
      { id: "bc-3", phase: "Import", title: "Build Albums, Playlists & Vinyl/Merch SKUs", detail: "Publish streaming tracks and physical merch into one unified checkout cart.", estMinutes: 15 },
      { id: "bc-4", phase: "Cutover", title: "Point Spotify/Instagram Bio & Merch Table NFC Cards", detail: "Direct listeners straight to your 0%–2% storefront on release day.", estMinutes: 5 },
    ],
    faqs: [
      { question: "Does audio keep playing when fans navigate to my merch page?", answer: "Yes. MEOW96's persistent MusicPlayerDock plays continuously across every page of your storefront." },
      { question: "Can fans buy vinyl and digital downloads in one Stripe checkout?", answer: "Yes. Physical fulfillment (with Pirate Ship CSV export) and instant digital audio delivery share one cart." },
      { question: "How fast do music payouts arrive?", answer: "Direct through your connected Stripe account (40+ countries) with zero platform payout holding thresholds." },
    ],
    keywords: ["migrate from bandcamp", "leave bandcamp 15 percent", "bandcamp to meow96", "direct to fan music migration"],
  },
  {
    slug: "patreon",
    platformName: "Patreon",
    badge: "MEMBERSHIP & FAN CLUB MIGRATION",
    title: "Migrate from Patreon to MEOW96: Cut 8%–12% Membership Fees to 0%–2%",
    h1: "Move your Patreon members to an owned storefront with Paid DMs & 0%–2% fees",
    subtitle:
      "Stop losing 8%–12% of every recurring renewal (plus Apple's 30% iOS tax). Own your Stripe subscriptions, digital drops, and fan inbox on your own domain.",
    metaDescription:
      "2026 Patreon migration guide: transition recurring supporters to MEOW96 memberships, digital drops, and Paid DMs with 0%–2% fees and zero iOS 30% app-store surcharge.",
    verdictTldr:
      "Creators migrate from Patreon without churn by launching new membership tiers, digital drops, and Paid DMs on MEOW96 first, incentivizing annual/monthly members to switch with a founding-member perk, and avoiding both Patreon's 8%–12% fee and Apple's 30% iOS surcharge.",
    archetype: "creator",
    recommendedPlan: "growth",
    estimatedTotalTime: "30 minutes",
    zeroDowntimeNote: "Overlap Patreon and MEOW96 for 30 days while offering founding members a bonus drop to switch their renewal.",
    savingsHeadline: "Save $4,700+/yr at $4.5k/mo MRR vs. Patreon 10%",
    relatedAlternativeSlug: "patreon",
    relatedSolutionSlug: "creators-memberships-paid-dms",
    relatedToolSlug: "marketplace-fee-calculator",
    whatTransfers: [
      "Patron email list, tier structure, and benefit descriptions (CSV export)",
      "Back-catalog posts, audio/video drops, eBooks, and downloadable rewards",
      "Your community brand identity under your own custom domain",
    ],
    whatUpgrades: [
      "0%–2% direct membership fee vs. Patreon's 8%–12% recurring cut",
      "Zero 30% Apple iOS in-app purchase markup (fast web Stripe Checkout with Apple Pay)",
      "Built-in Paid Direct Messages with mutual blocking & anti-impersonation safety + full merch store",
    ],
    checklist: [
      { id: "pt-1", phase: "Export", title: "Export Patreon Audience CSV & Tier List", detail: "In Patreon -> Audience -> Relationship Manager -> Export CSV.", estMinutes: 5 },
      { id: "pt-2", phase: "Import", title: "Configure MEOW96 Memberships & Paid DMs", detail: "Sign up with the Creator preset and mirror your supporter tiers in Console.", estMinutes: 10 },
      { id: "pt-3", phase: "Import", title: "Upload Flagship Bonus Drop for Switchers", detail: "Add an exclusive post, video, or digital pack waiting for members who move over.", estMinutes: 10 },
      { id: "pt-4", phase: "Cutover", title: "Send 2-Step Member Migration Announcement", detail: "Post your direct MEOW96 link on Patreon and email your list before the next billing cycle.", estMinutes: 5 },
    ],
    faqs: [
      { question: "Why do mobile subscribers save 30% switching from Patreon's iOS app to MEOW96?", answer: "MEOW96 uses instant mobile web Stripe Checkout (supporting Apple Pay and Google Pay) so neither you nor your fans pay Apple's 30% in-app purchase commission." },
      { question: "Can I keep my subscriber emails if I ever leave MEOW96?", answer: "Yes. All Stripe customer records and subscriber CSVs belong 100% to you." },
      { question: "Does MEOW96 support one-off paid unlocks alongside monthly memberships?", answer: "Yes. Combine recurring membership tiers with one-off PPV direct messages, digital downloads, eBooks, and media releases." },
    ],
    keywords: ["migrate from patreon", "leave patreon lower fees", "patreon to meow96", "avoid patreon ios fee"],
  },
  {
    slug: "tcgplayer",
    platformName: "TCGplayer",
    badge: "TCG & CARD SHOP MIGRATION",
    title: "Expand Off TCGplayer to MEOW96: AI Photo-to-Listing & 0%–2% Direct",
    h1: "Turn 12.75% TCGplayer sales into 0%–2% direct repeat card-shop revenue",
    subtitle:
      "Import your singles & sealed inventory, bulk-scan new collections with our Rust AI Photo-to-Listing wizard, and keep TCGplayer/eBay CSV exports synchronized.",
    metaDescription:
      "TCGplayer migration guide: move trading card inventory to MEOW96 ($195 for 10,000 cards), enable local pickup, export CSVs, and reclaim 10%+ card margins.",
    verdictTldr:
      "Card shops keep TCGplayer for commodity liquidity while making MEOW96 their canonical inventory hub: upload or batch-photograph singles (10,000 cards for $195 graduated), export clean TCGplayer/eBay CSVs anytime, and convert local & repeat collectors to 0%–2% direct checkout.",
    archetype: "business",
    recommendedPlan: "growth",
    estimatedTotalTime: "30 minutes",
    zeroDowntimeNote: "Keep TCGplayer active for cold singles while moving sealed pre-orders, slabs, and repeat buyers to MEOW96.",
    savingsHeadline: "Reclaim $11,000+/yr at $8k/mo vs. 12.75% marketplace cuts",
    relatedAlternativeSlug: "tcgplayer",
    relatedSolutionSlug: "tcg-card-shops",
    relatedToolSlug: "tcg-bulk-listing-cost-calculator",
    whatTransfers: [
      "Existing TCGplayer pricing & inventory CSVs (set, card name, finish, condition, quantity)",
      "Sealed booster boxes, slabs, accessories, and local tournament event schedules",
      "Bulk shipping workflow via Pirate Ship CSV export",
    ],
    whatUpgrades: [
      "Rust AI Photo-to-Listing batch wizard extracts titles, sets, conditions & market pricing from photos",
      "Graduated publish pricing drops to $0.005/card at scale ($0 for edits/repricing)",
      "Scheduled in-store pickup windows + bulk card scanning in one storefront",
    ],
    checklist: [
      { id: "tcg-1", phase: "Export", title: "Export Current Inventory CSV from TCGplayer", detail: "Download your active pricing/quantity sheet from TCGplayer Seller Portal.", estMinutes: 5 },
      { id: "tcg-2", phase: "Import", title: "Launch Your Card Shop on MEOW96", detail: "Claim meow96.shop/store/your-lgs and connect direct Stripe payouts.", estMinutes: 5 },
      { id: "tcg-3", phase: "Import", title: "Load Catalog or Batch-Scan with AI Photo Wizard", detail: "Publish singles & sealed product under graduated tiers ($0.15 down to $0.005).", estMinutes: 15 },
      { id: "tcg-4", phase: "Cutover", title: "Drop Direct Store QR Cards in Every Toploader Order", detail: "Convert marketplace buyers into repeat direct customers paying 0%–2% platform fees.", estMinutes: 5 },
    ],
    faqs: [
      { question: "Can I export my MEOW96 inventory back out to TCGplayer and eBay?", answer: "Yes. MEOW96 generates sanitized TCGplayer, eBay, and Pirate Ship CSV exports natively." },
      { question: "How much does publishing 10,000 cards cost on MEOW96?", answer: "$195 total under graduated first-publish tiers; repricing, editing, and drafting are always $0." },
      { question: "Can local players reserve singles online and pick them up at Friday Night Magic?", answer: "Yes. Enable scheduled local pickup windows with slot capacity caps alongside nationwide shipping." },
    ],
    keywords: ["migrate from tcgplayer", "tcgplayer alternative store", "own trading card website", "pokemon card shop migration"],
  },
  {
    slug: "itch-io",
    platformName: "Itch.io",
    badge: "PLAYABLE GAMES & MICRO-APPS",
    title: "Migrate Browser Games & Micro-Apps from Itch.io to MEOW96",
    h1: "Launch your own playable browser game & micro-app storefront on MEOW96",
    subtitle:
      "Host capability-sandboxed HTML5, WebAssembly (WASM), and Three.js builds where players sign up, unlock via Stripe, and play instantly—bundled with OSTs, artbooks & merch.",
    metaDescription:
      "Migrate HTML5, WASM, and Three.js browser games from Itch.io to MEOW96: instant browser play, signed Stripe entitlements, memberships, and 0%–2% direct fees.",
    verdictTldr:
      "Indie studios pair Itch.io jam discovery with an owned MEOW96 storefront: upload your HTML5/WASM/Three.js bundle via the 5-step Micro-App wizard, publish free playable demos on /discover/apps, gate full builds behind signed Stripe entitlements, and bundle soundtracks, lore eBooks, and merch in one cart.",
    archetype: "artist",
    recommendedPlan: "starter",
    estimatedTotalTime: "20 minutes",
    zeroDowntimeNote: "Keep your Itch.io page live for community discovery while hosting flagship playable editions, passes, and merch on MEOW96.",
    savingsHeadline: "Keep 98%–100% direct + unlock OST, membership & merch bundles",
    relatedAlternativeSlug: "itch-io",
    relatedSolutionSlug: "indie-game-micro-app-developers",
    relatedToolSlug: "marketplace-fee-calculator",
    whatTransfers: [
      "HTML5, Canvas, WebGL, WebAssembly (WASM), and Three.js web builds",
      "Game soundtracks (MP3/FLAC/WAV), PDF/EPUB artbooks, devlogs, and patch notes",
      "Your studio branding on your own custom domain",
    ],
    whatUpgrades: [
      "Native CSP-sandboxed browser viewport with zero-install instant play on /discover/apps",
      "Cryptographically signed buyer entitlement tokens with real-time webhook refund revocation",
      "Unified cart combining playable game unlocks, persistent OST streaming, memberships, and physical merch",
    ],
    checklist: [
      { id: "it-1", phase: "Export", title: "Package Your HTML5 / WASM / Three.js Web Build", detail: "Ensure relative asset paths and gather soundtrack/artbook bonus files.", estMinutes: 5 },
      { id: "it-2", phase: "Import", title: "Create Studio Storefront & Open Micro-Apps Wizard", detail: "Claim meow96.shop/store/your-studio and launch /console/microapps/new.", estMinutes: 5 },
      { id: "it-3", phase: "Import", title: "Publish Free Playable Demo + Paid Full Unlock", detail: "Configure data-safety, content rating, and Stripe unlock or studio membership pass.", estMinutes: 7 },
      { id: "it-4", phase: "Cutover", title: "Share Direct Play Link Across Discord, Reddit & X", detail: "Players sign up and launch right in their browser with zero download friction.", estMinutes: 3 },
    ],
    faqs: [
      { question: "Can players jump in and play immediately in their browser?", answer: "Yes. MEOW96 executes sandboxed HTML5, WASM, and Three.js micro-apps right inside `/store/:slug/apps` and `/discover/apps`." },
      { question: "Can I offer a free demo that upgrades into a paid full game?", answer: "Yes. Publish free playable demos alongside paid unlocks, DLC bundles, and recurring studio memberships." },
      { question: "Do I keep 98%–100% of direct game sales?", answer: "Yes—MEOW96 Starter ($0/mo) charges 2% direct and Studio ($79/mo) charges 0% direct." },
    ],
    keywords: ["migrate from itch io", "host html5 webassembly game", "sell browser games direct", "indie game storefront migration"],
  },
];

const PSEO_MIGRATION_BY_SLUG = new Map<string, PseoMigrationGuide>(
  PSEO_MIGRATIONS.map((m) => [m.slug, m]),
);

export function getPseoMigration(slug: string): PseoMigrationGuide | null {
  return PSEO_MIGRATION_BY_SLUG.get(slug.trim().toLowerCase()) ?? null;
}
