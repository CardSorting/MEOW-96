// [LAYER: UI]
// Global 10-Market Regional & Currency pSEO Hub (/countries & /countries/:country) showcasing 40+ country Stripe Connect Express + 19 languages + Arabic RTL.

interface PseoCountryGuide {
  slug: string;
  countryName: string;
  currencyCode: string;
  languagePacks: string[];
  badge: string;
  title: string;
  h1: string;
  subtitle: string;
  metaDescription: string;
  verdictTldr: string;
  payoutNotes: string;
  localAdvantages: string[];
  incumbentContrast: string;
  honestCaveat: string;
  archetype: "business" | "artist" | "creator" | "publisher";
  relatedSolutionSlug: string;
  faqs: Array<{ question: string; answer: string }>;
  keywords: string[];
}

export const PSEO_COUNTRIES: PseoCountryGuide[] = [
  {
    slug: "united-states",
    countryName: "United States",
    currencyCode: "USD",
    languagePacks: ["English (en)", "Spanish (es-419)"],
    badge: "UNITED STATES · USD",
    title: "Sell Online in the United States With 0%–2% Fees & Direct Stripe Payouts | GALX",
    h1: "Independent US storefronts with Pirate Ship CSVs, Uber Direct & 0%–2% direct fees",
    subtitle:
      "Launch a USD storefront in 60 seconds with Stripe Connect Express payouts, Pirate Ship bulk USPS/UPS exports, scheduled local pickup, and playable browser micro-apps.",
    metaDescription:
      "Launch a US storefront on GALX (USD) with 0%–2% direct fees, Stripe Connect Express payouts, Pirate Ship CSV shipping, Uber Direct, and zero Shopify app tax.",
    verdictTldr:
      "US creators, TCG card shops, bakeries, and indie game studios launch on GALX Starter ($0/mo, 2%) down to Studio ($79/mo, 0%) with direct USD Stripe Connect payouts, Pirate Ship shipping exports, and Uber Direct local dispatch.",
    payoutNotes: "Direct USD settlement to US bank accounts via Stripe Connect Express (standard 2-day rolling schedule) + optional NOWPayments crypto checkout.",
    localAdvantages: [
      "Sanitized Pirate Ship bulk CSV shipping export for USPS & UPS commercial rates",
      "Timezone-aware US pickup windows + mobile driver routes + Uber Direct overflow",
      "AI Photo-to-Listing & TCGplayer/eBay CSV exports for US trading card shops",
      "English + Latin American Spanish (es-419) storefront localization built in free",
    ],
    incumbentContrast: "Replaces Shopify ($39/mo + $95+/mo apps), Gumroad (10%), Etsy (6.5% + Offsite Ads), and DoorDash (30%).",
    honestCaveat: "US merchants remain responsible for state sales tax nexus registration and collection settings inside Stripe Tax / Stripe Dashboard.",
    archetype: "business",
    relatedSolutionSlug: "tcg-card-shops",
    faqs: [
      { question: "Does GALX support Pirate Ship for US USPS and UPS labels?", answer: "Yes. Export formula-sanitized Pirate Ship CSV order batches directly from Console -> Orders." },
      { question: "Are US payouts held in a 30-day marketplace reserve?", answer: "No. Customer funds settle directly into your connected US Stripe Connect Express account." },
      { question: "Can US local bakeries and cafes dispatch Uber Direct couriers?", answer: "Yes. Combine item-weighted pickup windows, self-delivery driver routes, and Uber Direct overflow." },
    ],
    keywords: ["shopify alternative usa", "gumroad alternative us", "pirate ship storefront platform", "sell trading cards usa low fees"],
  },
  {
    slug: "united-kingdom",
    countryName: "United Kingdom",
    currencyCode: "GBP",
    languagePacks: ["English (en)"],
    badge: "UNITED KINGDOM · GBP",
    title: "Best Shopify, Etsy & Gumroad Alternative in the UK (GBP · 0%–2% Fees) | GALX",
    h1: "UK independent storefronts & playable game studios with GBP Stripe payouts",
    subtitle:
      "Sell physical goods, prints, vinyl, digital downloads, and HTML5/WASM browser games in GBP with direct UK Faster Payments via Stripe Connect and 0%–2% direct fees.",
    metaDescription:
      "Launch a UK storefront in GBP on GALX with direct Stripe Connect payouts, 0%–2% direct fees, 4.5% /discover reach, and zero Shopify app tax or Gumroad 10% cuts.",
    verdictTldr:
      "UK makers, indie musicians, and game studios avoid Gumroad's 10% cut, Bandcamp's 15% cut, and Etsy UK's Offsite Ads by running an owned GBP GALX storefront with direct Stripe Connect Express payouts.",
    payoutNotes: "Direct GBP bank settlement via Stripe Connect Express (UK Faster Payments) with multi-currency checkout for EU and US buyers.",
    localAdvantages: [
      "Native GBP checkout & automatic international buyer currency presentation",
      "0%–2% direct fees vs. Bandcamp 15%, Gumroad 10%, and Etsy UK 6.5%+",
      "Unified physical + vinyl + digital + ticketed gig checkout in one cart",
      "Built-in WCAG 2.1 AA accessibility & instant SEO/llms.txt discovery",
    ],
    incumbentContrast: "Saves UK creators £4,000–£8,000+/year at £5k/mo volume compared to Gumroad, Bandcamp, or Patreon.",
    honestCaveat: "UK merchants above the HMRC VAT threshold configure UK VAT settings directly in their connected Stripe account.",
    archetype: "creator",
    relatedSolutionSlug: "independent-musicians-labels",
    faqs: [
      { question: "Can UK sellers receive payouts directly in GBP to a UK bank?", answer: "Yes. Stripe Connect Express supports direct GBP settlement to UK bank accounts." },
      { question: "Can UK buyers and international EU/US buyers check out smoothly?", answer: "Yes. Stripe Checkout handles UK cards, Apple Pay, Google Pay, and international buyers across 19 storefront languages." },
      { question: "Is there any extra fee for selling digital downloads or micro-apps in the UK?", answer: "No. Digital files, music, eBooks, and micro-apps share the same 0%–2% direct fee schedule." },
    ],
    keywords: ["shopify alternative uk", "etsy alternative uk", "gumroad alternative uk", "sell online uk low fees"],
  },
  {
    slug: "canada",
    countryName: "Canada",
    currencyCode: "CAD",
    languagePacks: ["English (en)", "French (fr)"],
    badge: "CANADA · CAD · EN/FR",
    title: "Best Shopify & Etsy Alternative in Canada (CAD · Bilingual EN/FR Free) | GALX",
    h1: "Bilingual Canadian storefronts (EN/FR) in CAD with 0%–2% direct fees",
    subtitle:
      "Sell across Canada and globally in CAD with full English and French storefront packs included at $0 extra, direct Canadian Stripe Connect payouts, and local pickup windows.",
    metaDescription:
      "Launch a bilingual English/French storefront in Canada (CAD) on GALX with 0%–2% direct fees, Stripe Connect payouts, local pickup, and zero paid translation apps.",
    verdictTldr:
      "Canadian merchants and creators get native English and French (`en` + `fr`) full-parity localization at $0 extra, CAD Stripe Connect payouts, local pickup/delivery routes, and 0%–2% direct fees.",
    payoutNotes: "Direct CAD bank settlement via Stripe Connect Express across all Canadian provinces, plus seamless USD cross-border checkout.",
    localAdvantages: [
      "Full English & French (Quebec-ready) storefront localization included at $0 extra",
      "Direct CAD Stripe Connect Express payouts with zero marketplace holds",
      "Local pickup windows & PIN-verified self-delivery routes for Canadian shops",
      "Graduated bulk TCG catalog fees ($195 for 10,000 cards) for Canadian LGS stores",
    ],
    incumbentContrast: "Eliminates Shopify paid bilingual apps + $39–$299/mo base tiers and Etsy Canada 6.5%+ commissions.",
    honestCaveat: "Configure GST/HST/QST tax registration settings directly in your Stripe account according to provincial nexus rules.",
    archetype: "business",
    relatedSolutionSlug: "local-food-pickup-delivery",
    faqs: [
      { question: "Are both English and French storefront languages included free for Canadian stores?", answer: "Yes. GALX includes 19 full-parity languages including English and French at $0 extra." },
      { question: "Can Canadian TCG card shops list thousands of singles affordably?", answer: "Yes. Graduated first-publish fees drop to $0.005/card at scale ($195 for 10,000 cards) with $0 repricing." },
      { question: "Can Canadian shops sell to US buyers in USD as well as CAD?", answer: "Yes. Stripe Connect processes cross-border USD and international cards automatically." },
    ],
    keywords: ["shopify alternative canada", "bilingual online store canada", "etsy alternative canada", "sell digital products canada"],
  },
  {
    slug: "australia",
    countryName: "Australia",
    currencyCode: "AUD",
    languagePacks: ["English (en)"],
    badge: "AUSTRALIA · AUD",
    title: "Best Shopify, Bandcamp & Gumroad Alternative in Australia (AUD) | GALX",
    h1: "Australian creator storefronts, indie game studios & local shops (AUD)",
    subtitle:
      "Keep 98%–100% of direct sales in AUD with direct Australian Stripe Connect Express payouts, Cloudflare Edge fast delivery across APAC, and 0%–2% direct fees.",
    metaDescription:
      "Launch an Australian storefront in AUD on GALX with Cloudflare Edge APAC speed, Stripe Connect payouts, playable browser games, and 0%–2% direct fees.",
    verdictTldr:
      "Australian makers, musicians, coffee roasters, and indie developers get edge-cached APAC storefronts on Cloudflare, direct AUD Stripe Connect payouts, and 0%–2% direct fees.",
    payoutNotes: "Direct AUD settlement to Australian bank accounts via Stripe Connect Express with global multi-currency card acceptance.",
    localAdvantages: [
      "Cloudflare global edge delivery (Sydney, Melbourne, Perth, Brisbane PoPs)",
      "Direct AUD Stripe Connect payouts with zero marketplace reserve holds",
      "Item-weighted local pickup slots & PIN-verified self-delivery routes",
      "Playable HTML5/WASM browser games & lossless music streaming in one cart",
    ],
    incumbentContrast: "Cuts Gumroad 10%, Bandcamp 15%, and Steam 30% fees down to 0%–2% direct on GALX.",
    honestCaveat: "Australian businesses registered for GST manage GST tax settings directly through their Stripe dashboard.",
    archetype: "artist",
    relatedSolutionSlug: "indie-game-micro-app-developers",
    faqs: [
      { question: "Is GALX fast for shoppers and players in Australia and New Zealand?", answer: "Yes. GALX runs on Cloudflare's global edge network across Sydney, Melbourne, Auckland, and APAC." },
      { question: "Can Australian musicians sell vinyl, merch, and lossless downloads in AUD?", answer: "Yes. Combine lossless albums in the persistent audio dock with physical vinyl and tour tickets." },
      { question: "What is the monthly cost to start in Australia?", answer: "Start free on Starter ($0/mo, 2% direct fee) with no credit card required." },
    ],
    keywords: ["shopify alternative australia", "gumroad alternative australia", "bandcamp alternative australia", "sell indie games australia"],
  },
  {
    slug: "germany",
    countryName: "Germany",
    currencyCode: "EUR",
    languagePacks: ["German (de)", "English (en)"],
    badge: "GERMANY & DACH · EUR · DE",
    title: "Independent German Storefronts (EUR · Native Deutsch · 0%–2% Fees) | GALX",
    h1: "Fast German & DACH storefronts in EUR with native Deutsch localization",
    subtitle:
      "Sell physical goods, digital downloads, eBooks, music, and browser games across Germany, Austria, and Switzerland with full native German UI, EUR Stripe payouts, and zero plugin bloat.",
    metaDescription:
      "Launch a fast German (de) storefront in EUR on GALX with direct Stripe Connect payouts, WCAG 2.1 AA accessibility, built-in SEO/llms.txt, and 0%–2% direct fees.",
    verdictTldr:
      "DACH merchants and creators get native German (`de`) full-parity storefronts, direct EUR Stripe Connect payouts, WCAG 2.1 AA / European Accessibility Act readiness, and 0%–2% direct fees.",
    payoutNotes: "Direct EUR settlement via Stripe Connect Express across Germany, Austria, and EU SEPA accounts.",
    localAdvantages: [
      "Full-parity German (de) + English (en) + 17 more languages at $0 extra",
      "WCAG 2.1 AA contrast & keyboard navigation built in (EAA 2025/2026 ready)",
      "Zero WordPress/WooCommerce plugin maintenance or cookie-bloat scripts",
      "Direct EUR Stripe Connect payouts + optional NOWPayments crypto checkout",
    ],
    incumbentContrast: "Eliminates WooCommerce plugin maintenance, Shopify paid German/EU apps, and Gumroad 10% fees.",
    honestCaveat: "Merchants in Germany should publish their Impressum and Widerrufsbelehrung via GALX's built-in `/pages` storefront legal pages.",
    archetype: "business",
    relatedSolutionSlug: "global-multilingual-crypto-sellers",
    faqs: [
      { question: "Does GALX support native German storefront language and EUR payouts?", answer: "Yes. Full German (`de`) localization is included free alongside direct EUR Stripe Connect payouts." },
      { question: "Are GALX storefronts built for European Accessibility Act (WCAG 2.1 AA) compliance?", answer: "Yes. Every storefront theme and checkout flow is continuously audited for WCAG 2.1 AA contrast and keyboard navigation." },
      { question: "Can I publish an Impressum and privacy policy on my GALX store?", answer: "Yes. Create custom legal pages cleanly under `/store/:slug/pages` linked from your storefront footer." },
    ],
    keywords: ["shopify alternative deutschland", "gumroad alternative germany", "online shop erstellen eur", "wcag accessible ecommerce eu"],
  },
  {
    slug: "france",
    countryName: "France",
    currencyCode: "EUR",
    languagePacks: ["French (fr)", "English (en)"],
    badge: "FRANCE & FRANCOPHONIE · EUR · FR",
    title: "Independent French Storefronts (EUR · Native Français · 0%–2% Fees) | GALX",
    h1: "French creator, indie publisher & artisan storefronts in EUR (0%–2% fees)",
    subtitle:
      "Sell zines, EPUB books, art prints, vinyl, local pastries, and playable browser games in EUR with full native French localization, direct Stripe payouts, and built-in SEO.",
    metaDescription:
      "Launch a native French (fr) storefront in EUR on GALX. Interactive EPUB reader, HD audio dock, local pickup slots, Stripe Connect payouts, and 0%–2% direct fees.",
    verdictTldr:
      "French authors, illustrators, musicians, and local artisans launch full native French (`fr`) storefronts on GALX with EUR Stripe payouts, EPUB/PDF browser reading, and 0%–2% direct fees.",
    payoutNotes: "Direct EUR bank payouts via Stripe Connect Express across France and the SEPA zone.",
    localAdvantages: [
      "Native French (fr) full-parity storefront UI included at $0 extra",
      "Interactive EPUB/PDF browser reader for indie French presses & bande dessinée",
      "Scheduled local pickup windows for bakeries, florists & neighborhood ateliers",
      "Direct EUR Stripe Connect payouts with 0%–2% platform fees",
    ],
    incumbentContrast: "Replaces Shopify + paid French translation apps, Gumroad (10%), and Etsy (6.5%+).",
    honestCaveat: "Publish your French Mentions Légales and CGV inside your store's custom legal pages and configure EU VAT in Stripe.",
    archetype: "publisher",
    relatedSolutionSlug: "indie-authors-publishers",
    faqs: [
      { question: "Is native French localization included on the $0/mo Starter plan?", answer: "Yes. All 19 languages including French (`fr`) are included on every plan from Starter ($0/mo) upward." },
      { question: "Can French authors sell digital EPUB/PDF books and signed print copies together?", answer: "Yes. Unified checkout combines digital downloads, browser eBook reading, and physical shipping in one cart." },
      { question: "How do EUR payouts work in France?", answer: "Funds settle directly to your French IBAN through Stripe Connect Express." },
    ],
    keywords: ["alternative shopify france", "vendre produits numeriques france", "alternative gumroad france", "boutique independante eur"],
  },
  {
    slug: "japan",
    countryName: "Japan",
    currencyCode: "JPY",
    languagePacks: ["Japanese (ja-JP)", "English (en)"],
    badge: "JAPAN · JPY · 日本語",
    title: "Sell Trading Cards, Indie Games & Art in Japan (JPY · 日本語 · 0%–2%) | GALX",
    h1: "Japanese & cross-border TCG, doujin, music & indie game storefronts (JPY)",
    subtitle:
      "Launch a native Japanese (`ja-JP`) storefront with JPY Stripe Connect payouts, 19-language cross-border checkout for global collectors, AI Photo-to-Listing TCG tools, and playable browser games.",
    metaDescription:
      "Launch a native Japanese (ja-JP) storefront in JPY on GALX. Ideal for Pokémon/TCG sellers, indie game studios, music circles & artists selling locally and globally at 0%–2% fees.",
    verdictTldr:
      "Japanese TCG shops, indie game studios, and art/music creators sell in JPY domestically while automatically serving global collectors in 19 languages—with 0%–2% direct fees and $195 for 10,000 TCG listings.",
    payoutNotes: "Direct JPY settlement to Japanese bank accounts via Stripe Connect Express + seamless international buyer checkout.",
    localAdvantages: [
      "Native Japanese (ja-JP) full-parity storefront & checkout included free",
      "Cross-border reach: global fans browse in English, Chinese, Korean & 15+ other languages",
      "AI Photo-to-Listing bulk TCG tools ($195 for 10,000 cards) for Pokémon & One Piece shops",
      "Playable HTML5/WASM/Three.js browser games + FLAC soundtracks + artbooks in one store",
    ],
    incumbentContrast: "Lower direct fees (0%–2%) and stronger global 19-language SEO than domestic walled marketplaces.",
    honestCaveat: "Merchants selling in Japan should publish their Tokushoho (Specified Commercial Transactions Act) notice via GALX storefront `/pages`.",
    archetype: "artist",
    relatedSolutionSlug: "tcg-card-shops",
    faqs: [
      { question: "Does GALX support native Japanese UI and JPY payouts?", answer: "Yes. Full Japanese (`ja-JP`) localization is included free with direct JPY Stripe Connect payouts." },
      { question: "Can Japanese TCG shops sell to both domestic and international English-speaking collectors?", answer: "Yes. Shoppers automatically see your store in their browser language across 19 supported locales." },
      { question: "Can indie game circles host playable browser demos alongside soundtracks?", answer: "Yes. Upload HTML5/WASM demos and lossless albums in the same unified storefront." },
    ],
    keywords: ["sell pokemon cards japan globally", "indie game storefront japan jpy", "japanese multilingual ecommerce", "booth alternative global"],
  },
  {
    slug: "brazil",
    countryName: "Brazil",
    currencyCode: "BRL",
    languagePacks: ["Portuguese (pt-BR)", "English (en)", "Spanish (es-419)"],
    badge: "BRAZIL & LATAM · BRL · PT-BR",
    title: "Independent Storefronts in Brazil (BRL · Português · 0%–2% Fees) | GALX",
    h1: "Brazilian creator storefronts, indie game studios & digital shops (PT-BR)",
    subtitle:
      "Launch in Brazilian Portuguese (`pt-BR`) with direct Stripe Connect Brazil payouts, optional multi-tenant crypto checkout, playable browser games, and 0%–2% direct fees.",
    metaDescription:
      "Launch a native Brazilian Portuguese (pt-BR) storefront on GALX with BRL Stripe Connect payouts, optional crypto checkout, playable micro-apps, and 0%–2% direct fees.",
    verdictTldr:
      "Brazilian creators, indie game devs, and digital educators avoid 10%–30% global marketplace fees by running a native `pt-BR` GALX storefront with Stripe Connect Brazil and optional NOWPayments crypto checkout.",
    payoutNotes: "Direct BRL payouts via Stripe Connect Express in Brazil + optional NOWPayments crypto checkout for borderless global sales.",
    localAdvantages: [
      "Native Brazilian Portuguese (pt-BR) + Spanish (es-419) + English included free",
      "Direct Stripe Connect payouts + optional NOWPayments crypto checkout",
      "Fast Cloudflare edge delivery across São Paulo & South America",
      "Sell digital downloads, playable browser games, memberships & coaching in one store",
    ],
    incumbentContrast: "Cuts Gumroad 10%, Hotmart/marketplace commissions, and Steam 30% down to 0%–2% direct.",
    honestCaveat: "Confirm local nota fiscal / tax invoicing workflows alongside your connected Stripe Brazil account.",
    archetype: "creator",
    relatedSolutionSlug: "digital-creators-downloads",
    faqs: [
      { question: "Is Brazilian Portuguese (pt-BR) fully supported across checkout and storefront?", answer: "Yes. GALX ships a complete 2,187-key native `pt-BR` localization pack at $0 extra." },
      { question: "Can Brazilian indie developers sell browser games to global USD/EUR players?", answer: "Yes. Accept international cards via Stripe Connect or borderless crypto via NOWPayments." },
      { question: "How much does it cost to launch a GALX store in Brazil?", answer: "Starter is $0/month (2% direct fee) with no credit card required." },
    ],
    keywords: ["alternativa gumroad brasil", "vender jogos html5 brasil", "loja virtual independente pt-br", "shopify alternative brazil"],
  },
  {
    slug: "india",
    countryName: "India",
    currencyCode: "INR / USD",
    languagePacks: ["Hindi (hi)", "English (en)"],
    badge: "INDIA & GLOBAL EXPORTS · HI / EN",
    title: "Sell Digital Products, Micro-Apps & SaaS Templates Globally From India | GALX",
    h1: "Global creator storefronts & browser micro-apps for Indian developers & studios",
    subtitle:
      "Launch a fast storefront in English and Hindi (`hi`) to sell digital templates, eBooks, playable HTML5/WASM apps, coaching, and AI tools globally with 0%–2% direct fees.",
    metaDescription:
      "Indian creators, indie devs & educators: sell digital downloads, playable micro-apps, eBooks & coaching globally on GALX with Hindi/English UI and 0%–2% direct fees.",
    verdictTldr:
      "Indian indie developers, designers, and technical authors sell digital downloads, browser micro-apps, and EPUB guides globally at 0%–2% direct fees—with native Hindi (`hi`) + English UI and zero $149/mo SaaS bloat.",
    payoutNotes: "Stripe Connect Express (subject to Stripe India onboarding eligibility) + optional NOWPayments global crypto checkout.",
    localAdvantages: [
      "Native Hindi (hi) + English (en) + 17 global languages included free",
      "Sell interactive coding sandboxes, WASM tools, eBooks & 1-on-1 mentoring in one store",
      "Built-in SEO, Schema.org JSON-LD, and llms.txt to capture US/EU organic search traffic",
      "0%–2% direct platform fees vs. Gumroad's 10% flat cut",
    ],
    incumbentContrast: "Eliminates Gumroad 10% fees and expensive $99–$199/mo course/coaching SaaS stacks.",
    honestCaveat: "Verify Stripe India export onboarding requirements (IEC/GST as applicable) or enable supported alternative payout configurations.",
    archetype: "creator",
    relatedSolutionSlug: "indie-game-micro-app-developers",
    faqs: [
      { question: "Can Indian developers sell interactive browser micro-apps and technical eBooks to US/EU buyers?", answer: "Yes. GALX serves storefronts from Cloudflare's global edge with automatic SEO/GEO discovery across 19 languages." },
      { question: "Is Hindi storefront localization included free?", answer: "Yes. Full Hindi (`hi`) and English packs are included on $0/mo Starter." },
      { question: "Can I also use the GALXAI federated LLM gateway from India?", answer: "Yes. GALXAI routes OpenAI, Anthropic, and Gemini calls from Cloudflare's global edge with 0% BYOK markup." },
    ],
    keywords: ["gumroad alternative india", "sell digital products globally from india", "sell ebooks and templates india", "indie dev store india"],
  },
  {
    slug: "uae-mena",
    countryName: "UAE & MENA",
    currencyCode: "AED / USD",
    languagePacks: ["Arabic RTL (ar)", "English (en)"],
    badge: "UAE & MENA · ARABIC RTL · AED",
    title: "Native Arabic RTL Storefronts in UAE & MENA (0%–2% Fees · Stripe + Crypto) | GALX",
    h1: "True native Arabic RTL (`dir=\"rtl\"`) storefronts in UAE & MENA at $0 extra",
    subtitle:
      "Skip broken RTL plugins and $350 themes: every GALX storefront ships full mirrored Arabic right-to-left typography, UAE Stripe Connect Express payouts, and optional crypto checkout.",
    metaDescription:
      "Launch a native Arabic RTL storefront in UAE & MENA on GALX with mirrored RTL layout, UAE Stripe Connect payouts, optional crypto checkout, and 0%–2% direct fees.",
    verdictTldr:
      "UAE and MENA brands, boutiques, and digital creators get true mirrored Arabic RTL (`ar`) + English storefronts at $0 extra, direct UAE Stripe Connect payouts, scheduled local delivery routes, and optional NOWPayments crypto checkout.",
    payoutNotes: "Direct AED/USD payouts via Stripe Connect Express in UAE + optional NOWPayments multi-tenant crypto checkout across MENA.",
    localAdvantages: [
      "True mirrored Arabic RTL (`dir=\"rtl\"`) across storefront, cart, checkout & account pages at $0 extra",
      "Direct UAE Stripe Connect Express payouts + optional NOWPayments crypto checkout",
      "PIN-verified self-delivery driver routes & scheduled local pickup windows",
      "WCAG 2.1 AA contrast & Core Web Vitals optimization out of the box",
    ],
    incumbentContrast: "Eliminates broken Shopify RTL themes/apps ($150–$350+) and high marketplace commissions.",
    honestCaveat: "Confirm local UAE/GCC trade license and VAT compliance requirements with your Stripe UAE onboarding profile.",
    archetype: "business",
    relatedSolutionSlug: "global-multilingual-crypto-sellers",
    faqs: [
      { question: "Is native Arabic RTL (`dir=\"rtl\"`) really included free on Starter ($0/mo)?", answer: "Yes. Full Arabic RTL layout mirroring and translations are built into GALX core at $0 extra." },
      { question: "Can UAE storefronts offer same-day driver delivery with customer PIN handoff?", answer: "Yes. Use GALX's mobile browser self-delivery driver routes with 4-digit touchless PIN confirmation." },
      { question: "Can MENA digital creators accept crypto alongside cards?", answer: "Yes. Enable optional NOWPayments multi-tenant crypto checkout in Console -> Settings." },
    ],
    keywords: ["arabic rtl ecommerce platform", "shopify alternative uae", "online store builder dubai arabic", "rtl storefront stripe uae"],
  },
];

const PSEO_COUNTRY_BY_SLUG = new Map<string, PseoCountryGuide>(
  PSEO_COUNTRIES.map((c) => [c.slug, c]),
);

export function getPseoCountry(slug: string): PseoCountryGuide | null {
  return PSEO_COUNTRY_BY_SLUG.get(slug.trim().toLowerCase()) ?? null;
}
