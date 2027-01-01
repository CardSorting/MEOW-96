// [LAYER: UI]
// Free Zero-Bloat Storefront Templates pSEO showcase (/templates & /templates/:slug) mapped to real GALX curated themes.

interface PseoStoreTemplate {
  slug: string;
  themeId: string;
  themeName: string;
  archetype: "business" | "artist" | "creator" | "publisher";
  badge: string;
  name: string;
  title: string;
  h1: string;
  subtitle: string;
  metaDescription: string;
  verdictTldr: string;
  palette: { bg: string; accent: string; text: string };
  includedModules: string[];
  idealFor: string[];
  sampleProducts: Array<{ title: string; price: string; tag: string }>;
  relatedSolutionSlug: string;
  faqs: Array<{ question: string; answer: string }>;
  keywords: string[];
}

export const PSEO_TEMPLATES: PseoStoreTemplate[] = [
  {
    slug: "tcg-card-shop-template",
    themeId: "velocity-launch",
    themeName: "Velocity Launch",
    archetype: "business",
    badge: "TCG & COLLECTIBLES TEMPLATE",
    name: "TCG & Trading Card Shop Template",
    title: "Free Trading Card & TCG Storefront Website Template — Zero Bloat | GALX",
    h1: "Launch a fast TCG & trading card shop template free in 60 seconds",
    subtitle:
      "Pre-configured with Velocity Launch, bulk AI Photo-to-Listing taxonomy, Pirate Ship CSV shipping, scheduled tournament pickup windows, and 0%–2% direct fees.",
    metaDescription:
      "Free trading card & TCG storefront template on GALX. Bulk AI photo-to-listing, 10,000 cards for $195, local store pickup, TCGplayer CSV export, and 0%–2% fees.",
    verdictTldr:
      "Skip $350 Shopify themes: GALX's free TCG Card Shop template pairs the crisp Velocity Launch theme with bulk AI photo-to-listing, graduated $0.005 scale publish fees, and direct Stripe Connect payouts.",
    palette: { bg: "#f8fafc", accent: "#4f46e5", text: "#0f172a" },
    includedModules: ["AI Photo-to-Listing Batch Wizard", "Scheduled Local Pickup", "Collector Bundles & Pre-Orders", "Pirate Ship & TCGplayer CSV Exports"],
    idealFor: ["Local Game Stores (LGS)", "Pokemon, MTG, Yu-Gi-Oh! & One Piece singles sellers", "Graded slab & sealed box collectors"],
    sampleProducts: [
      { title: "NM Holo Alt-Art Single (Graded 10)", price: "$145.00", tag: "Singles" },
      { title: "Factory Sealed Booster Box (36 Packs)", price: "$118.00", tag: "Sealed" },
      { title: "Friday Night Draft Entry Seat", price: "$20.00", tag: "Event" },
    ],
    relatedSolutionSlug: "tcg-card-shops",
    faqs: [
      { question: "Is this TCG storefront template really $0 to launch?", answer: "Yes. Every GALX theme and scoped CSS overlay is included free on the $0/mo Starter plan (2% direct fee)." },
      { question: "Can I customize colors, fonts, and layout without writing code?", answer: "Yes. Switch between 8 curated themes or apply live scoped CSS overlays right in Console -> Storefront." },
    ],
    keywords: ["tcg store template", "trading card website template", "pokemon card shop theme", "free ecommerce template"],
  },
  {
    slug: "indie-game-microapp-studio-template",
    themeId: "cine-noir",
    themeName: "Ciné Noir",
    archetype: "artist",
    badge: "INDIE GAME & MICRO-APP TEMPLATE",
    name: "Indie Game & Playable Micro-App Studio Template",
    title: "Free Indie Game Studio & Playable Browser App Website Template | GALX",
    h1: "Dark high-contrast indie game studio & playable micro-app template",
    subtitle:
      "Built on Ciné Noir with instant in-browser HTML5/WASM/Three.js play, persistent OST audio streaming, PDF artbook delivery, and collector merch in one cart.",
    metaDescription:
      "Free indie game studio website template on GALX. Host playable HTML5, WASM & Three.js games directly in-browser with signed Stripe unlocks, OST streaming, and 0%–2% fees.",
    verdictTldr:
      "Turn your Ciné Noir studio storefront into a playable destination: players launch HTML5/WASM/Three.js builds right in the browser, stream your soundtrack, and unlock collector editions at 0%–2% direct fees.",
    palette: { bg: "#09090b", accent: "#f59e0b", text: "#fafafa" },
    includedModules: ["Sandboxed HTML5/WASM/Three.js Viewport", "Signed Buyer Entitlements", "Persistent OST Audio Dock", "Creator Devlog Feed"],
    idealFor: ["Solo indie game developers", "Three.js & WebAssembly interactive tool builders", "Small game studios selling OSTs & merch"],
    sampleProducts: [
      { title: "Neon Drift WASM — Full Unlock", price: "$12.00", tag: "Playable App" },
      { title: "Original Synthwave OST (FLAC + Stream)", price: "$8.00", tag: "Audio" },
      { title: "Collector Hardcover Artbook + Zine", price: "$34.00", tag: "Physical" },
    ],
    relatedSolutionSlug: "indie-game-micro-app-developers",
    faqs: [
      { question: "Can players play my WebGL or WASM demo right on my template homepage?", answer: "Yes. Publish free playable demos or paid full-game unlocks directly inside your `/apps` storefront tab." },
      { question: "Does the dark Ciné Noir theme pass WCAG contrast accessibility?", answer: "Yes. All GALX themes are audited for WCAG 2.1 AA contrast and keyboard navigation." },
    ],
    keywords: ["indie game studio website template", "sell browser games template", "html5 game storefront theme"],
  },
  {
    slug: "musician-vinyl-merch-template",
    themeId: "atelier-folio",
    themeName: "Atelier Folio",
    archetype: "artist",
    badge: "MUSICIAN & RECORD LABEL TEMPLATE",
    name: "Musician, Vinyl & Merch Storefront Template",
    title: "Free Musician Merch & Direct-to-Fan Music Store Website Template | GALX",
    h1: "Direct-to-fan musician & record label storefront template (0%–2% fees)",
    subtitle:
      "Pairs the gallery-grade Atelier Folio layout with a persistent HD audio player dock, vinyl + merch unified cart, tour ticket sales, and NFC merch-table bio checkout.",
    metaDescription:
      "Free musician & record label website template on GALX. Persistent HD audio player dock, albums, playlists, vinyl + merch cart, and 0%–2% fees vs Bandcamp's 15%.",
    verdictTldr:
      "Replace Bandcamp's 15% cut and Linktree subscriptions with one Atelier Folio artist storefront featuring continuous album playback, vinyl shipping, show tickets, and direct Stripe payouts.",
    palette: { bg: "#f5f4f0", accent: "#4338ca", text: "#18181b" },
    includedModules: ["Persistent HD MusicPlayerDock", "Albums & Playlists", "Vinyl + Merch + Tickets Cart", "NFC Merch-Table Bio Page"],
    idealFor: ["Independent musicians & bands", "Beatmakers & sample pack producers", "Boutique vinyl & tape record labels"],
    sampleProducts: [
      { title: "180g Limited Color Vinyl + Lossless Download", price: "$32.00", tag: "Vinyl + Digital" },
      { title: "Analog Tape Drum Kit (24-bit WAV)", price: "$24.00", tag: "Stems" },
      { title: "Release Show Ticket (Brooklyn)", price: "$18.00", tag: "Event" },
    ],
    relatedSolutionSlug: "independent-musicians-labels",
    faqs: [
      { question: "Does music keep playing when fans click from my album to my hoodies?", answer: "Yes. GALX's persistent MusicPlayerDock plays smoothly across every storefront page." },
      { question: "Can I connect my custom band .com domain?", answer: "Yes. Attach any custom domain with automatic SSL starting on Global ($9/mo, 1% fee)." },
    ],
    keywords: ["musician merch store template", "bandcamp alternative template", "record label website template"],
  },
  {
    slug: "bakery-local-pickup-template",
    themeId: "mercantile-vitrine",
    themeName: "Mercantile Vitrine",
    archetype: "business",
    badge: "LOCAL PICKUP & BAKERY TEMPLATE",
    name: "Bakery, Cafe & Local Pickup Storefront Template",
    title: "Free Bakery, Cafe & Local Pickup Ordering Website Template | GALX",
    h1: "Warm flagship local bakery & scheduled pickup storefront template",
    subtitle:
      "Built on Mercantile Vitrine with item-weighted pickup windows, mobile self-delivery driver routes with PIN handoff, Uber Direct dispatch, and 0%–2% direct fees.",
    metaDescription:
      "Free local bakery, coffee roaster & food pickup website template on GALX. Item-weighted pickup slots, PIN-verified self-delivery routes, and 0%–2% fees vs DoorDash 30%.",
    verdictTldr:
      "Stop giving 25%–30% of local food orders to delivery apps: launch Mercantile Vitrine with timezone pickup capacity caps, driver route links, and direct Stripe payouts in minutes.",
    palette: { bg: "#faf7f2", accent: "#92400e", text: "#1c1917" },
    includedModules: ["Item-Weighted Pickup Windows", "PIN-Verified Driver Routes", "Uber Direct Overflow", "NFC Counter Reorder Cards"],
    idealFor: ["Micro-bakeries & cottage food kitchens", "Local coffee roasters & florists", "Meal-prep & neighborhood grocery shops"],
    sampleProducts: [
      { title: "Country Sourdough Boule (Sat 9am Pickup)", price: "$11.00", tag: "Local Pickup" },
      { title: "Weekly Pastry Box Subscription", price: "$38.00", tag: "Membership" },
      { title: "House Espresso Whole Bean (12oz)", price: "$19.00", tag: "Ship or Pickup" },
    ],
    relatedSolutionSlug: "local-food-pickup-delivery",
    faqs: [
      { question: "Can I limit how many sourdough loaves can be ordered per 30-minute pickup window?", answer: "Yes. Item-weighted slot capacity caps protect your oven and prep schedule automatically." },
      { question: "Do I pay DoorDash-style 30% commissions on local pickup orders?", answer: "Never. Direct storefront fees are 2% ($0/mo Starter) down to 0% ($79/mo Studio)." },
    ],
    keywords: ["bakery ordering website template", "local pickup storefront template", "commission free food ordering template"],
  },
  {
    slug: "indie-author-ebook-template",
    themeId: "broadsheet-gazette",
    themeName: "Broadsheet Gazette",
    archetype: "publisher",
    badge: "AUTHOR & INDIE PRESS TEMPLATE",
    name: "Indie Author, eBook & Zine Press Template",
    title: "Free Indie Author, eBook & Zine Publisher Website Template | GALX",
    h1: "Editorial Broadsheet Gazette template for indie authors & zine presses",
    subtitle:
      "Unites an interactive EPUB/PDF browser reader, audiobook streaming, subscriber-gated essays, and signed print editions with automatic RSS, Atom, and llms.txt feeds.",
    metaDescription:
      "Free indie author & publisher storefront template on GALX. Interactive EPUB/PDF browser reader, recurring memberships, signed print bundles, and 0%–2% direct fees.",
    verdictTldr:
      "Keep 98%–100% of your book royalties and 100% of your reader email list with Broadsheet Gazette—complete with a sandboxed EPUB/PDF reader and zero WordPress plugin bloat.",
    palette: { bg: "#fffdf8", accent: "#9f1239", text: "#1c1917" },
    includedModules: ["Interactive EPUB/PDF Reader", "Recurring Membership Tiers", "Signed Print + Digital Bundles", "RSS, Atom & llms.txt Feeds"],
    idealFor: ["Independent fiction & technical authors", "Zine presses & literary journals", "Paid newsletter & research publishers"],
    sampleProducts: [
      { title: "Complete Technical Handbook (EPUB + PDF)", price: "$29.00", tag: "eBook" },
      { title: "Signed First-Edition Paperback + Digital", price: "$44.00", tag: "Bundle" },
      { title: "Quarterly Print & Digital Zine Club", price: "$9.00/mo", tag: "Membership" },
    ],
    relatedSolutionSlug: "indie-authors-publishers",
    faqs: [
      { question: "Can readers read my EPUB directly in the browser after paying?", answer: "Yes. GALX includes an interactive browser EPUB/PDF reader with Table of Contents navigation." },
      { question: "Does Broadsheet Gazette support Arabic RTL or multilingual publishing?", answer: "Yes. All 19 storefront languages including native Arabic RTL are included at $0 extra." },
    ],
    keywords: ["indie author website template", "sell ebooks website template", "substack alternative template"],
  },
  {
    slug: "creator-bio-downloads-template",
    themeId: "prism-creator",
    themeName: "Prism Creator",
    archetype: "creator",
    badge: "CREATOR BIO & DIGITAL DROPS TEMPLATE",
    name: "Creator Link-in-Bio & Digital Drops Template",
    title: "Free Creator Link-in-Bio, Digital Downloads & Memberships Template | GALX",
    h1: "High-converting Prism Creator bio, digital packs & memberships template",
    subtitle:
      "Replaces Stan Store ($29–$99/mo), Linktree, and Gumroad (10%) with one blazing-fast storefront at $0/mo Starter (2% direct fee).",
    metaDescription:
      "Free creator storefront & Link-in-Bio template on GALX. Sell Notion templates, presets, Paid DMs, memberships, and merch at 0%–2% direct fees.",
    verdictTldr:
      "Prism Creator turns social bio clicks into direct Stripe Checkout revenue—unifying instant digital downloads, physical merch, Paid DMs, and memberships at $0/month to start.",
    palette: { bg: "#ffffff", accent: "#db2777", text: "#09090b" },
    includedModules: ["Mobile Link-in-Bio + Short Links", "Instant Digital Downloads", "Physical Merch + NFC Tap Cards", "Paid DMs + Memberships"],
    idealFor: ["Designers selling Notion/Figma/Lightroom kits", "Educators selling templates & digital courses", "YouTube, TikTok & Instagram creators"],
    sampleProducts: [
      { title: "All-in-One Creator OS Notion Kit", price: "$39.00", tag: "Digital Download" },
      { title: "All-Access Supporter Membership", price: "$12.00/mo", tag: "Membership" },
      { title: "Priority Feedback DM Unlock", price: "$15.00", tag: "Paid DM" },
    ],
    relatedSolutionSlug: "digital-creators-downloads",
    faqs: [
      { question: "How does Prism Creator compare to Stan Store?", answer: "Prism Creator starts at $0/month (2% direct) instead of Stan Store's $29–$99/month, and adds physical merch, custom domain SEO, and 19 languages." },
      { question: "Can I offer free lead magnets to grow my email list?", answer: "Yes. Publish $0 digital downloads alongside paid templates, merch, and memberships." },
    ],
    keywords: ["stan store free template", "link in bio store template", "digital downloads website template", "creator storefront template"],
  },
];

const PSEO_TEMPLATE_BY_SLUG = new Map<string, PseoStoreTemplate>(
  PSEO_TEMPLATES.map((tpl) => [tpl.slug, tpl]),
);

export function getPseoTemplate(slug: string): PseoStoreTemplate | null {
  return PSEO_TEMPLATE_BY_SLUG.get(slug.trim().toLowerCase()) ?? null;
}
