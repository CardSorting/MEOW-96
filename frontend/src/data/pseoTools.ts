// [LAYER: UI]
// Free interactive acquisition tools (Engineering-as-Marketing pSEO) designed for backlinks, GEO citations, and instant signup conversion.

export type PseoToolSlug =
  | "marketplace-fee-calculator"
  | "tcg-bulk-listing-cost-calculator"
  | "store-handle-checker"
  | "game-revenue-calculator"
  | "store-readiness-grader";

interface PseoToolSpec {
  slug: PseoToolSlug;
  badge: string;
  title: string;
  h1: string;
  subtitle: string;
  metaDescription: string;
  verdictTldr: string;
  keywords: string[];
  faqs: Array<{ question: string; answer: string }>;
  relatedSolutions: string[];
  relatedAlternatives: string[];
}

export const PSEO_TOOLS: PseoToolSpec[] = [
  {
    slug: "marketplace-fee-calculator",
    badge: "FEE & PROFIT CALCULATOR",
    title: "Creator & Ecommerce Fee Calculator (Shopify vs Etsy vs Gumroad vs GALX)",
    h1: "Marketplace & Storefront Fee Calculator (2026)",
    subtitle:
      "Compare exact monthly and annual platform fees across Shopify (+ apps), Etsy, Gumroad, Bandcamp, Patreon, TCGplayer, and GALX Starter/Global/Growth/Studio.",
    metaDescription:
      "Free 2026 ecommerce & creator fee calculator. Compare Shopify, Etsy, Gumroad, Bandcamp, Patreon, and TCGplayer fees against GALX 0%–2% direct storefronts.",
    verdictTldr:
      "Enter your monthly gross sales and average order value to compare exact net take-home across 7 platforms. GALX Starter ($0/mo, 2%) beats Gumroad (10%) and Etsy (6.5%+) from dollar one, while GALX Studio ($79/mo, 0%) caps your platform fees forever at high volume.",
    keywords: [
      "shopify fee calculator",
      "etsy fee calculator 2026",
      "gumroad vs galx calculator",
      "bandcamp fee calculator",
      "creator storefront profit calculator",
    ],
    faqs: [
      {
        question: "Does this calculator include standard Stripe card processing?",
        answer: "Standard card processing (~2.9% + $0.30) applies across Stripe-based platforms; this calculator isolates platform subscription and commission fees so you see the exact platform savings.",
      },
      {
        question: "When does upgrading to GALX Studio ($79/mo, 0% direct fee) pay for itself?",
        answer: "Compared to GALX Growth ($29/mo + 0.5%), Studio breaks even at $10,000/month in direct sales. Compared to Gumroad (10%), Studio pays for itself at just $790/month.",
      },
      {
        question: "How does GALX Marketplace (/discover) pricing differ from direct storefront sales?",
        answer: "Direct storefront orders carry 0%–2% depending on your plan, while orders discovered organically via GALX /discover carry a flat 4.5% fee with zero forced Offsite Ads.",
      },
    ],
    relatedSolutions: ["digital-creators-downloads", "artists-makers-prints", "independent-musicians-labels"],
    relatedAlternatives: ["shopify", "etsy", "gumroad", "bandcamp"],
  },
  {
    slug: "tcg-bulk-listing-cost-calculator",
    badge: "TCG & BULK SKU CALCULATOR",
    title: "TCG Bulk Card Listing Fee & Margin Calculator (Graduated vs Flat)",
    h1: "TCG & Bulk Catalog Listing Cost Calculator",
    subtitle:
      "Model exact first-publish catalog costs and annual selling margins for 100 to 50,000 trading cards or collectibles on GALX vs. flat-fee marketplaces.",
    metaDescription:
      "Calculate bulk trading card listing fees on GALX ($0.15 down to $0.005/card; 10,000 cards for $195) vs. TCGplayer, eBay, and Etsy flat fees.",
    verdictTldr:
      "GALX uses graduated first-publish listing tiers: $0.15 (1–100), $0.05 (101–1,000), $0.015 (1,001–10,000), and $0.005 (10,001+). Listing 10,000 trading cards costs $195 total (versus $1,500–$2,000 flat elsewhere), and drafts, edits, and repricing are always $0.",
    keywords: [
      "tcgplayer fee calculator",
      "bulk trading card listing cost",
      "pokemon card selling fee calculator",
      "ebay vs galx tcg fees",
    ],
    faqs: [
      {
        question: "How is GALX's graduated first-publish fee calculated?",
        answer: "Items 1–100 cost $0.15 each ($15), items 101–1,000 cost $0.05 each ($45), items 1,001–10,000 cost $0.015 each ($135), and every item above 10,000 costs $0.005.",
      },
      {
        question: "Do I pay listing fees again when repricing or editing a card?",
        answer: "No. Drafts, edits, price adjustments, moderation retries, and republishes are always $0.",
      },
      {
        question: "Can I bulk-import cards from photos instead of typing them manually?",
        answer: "Yes. GALX includes a Rust AI Photo-to-Listing batch wizard that extracts titles, sets, conditions, and pricing directly from photos.",
      },
    ],
    relatedSolutions: ["tcg-card-shops", "artists-makers-prints"],
    relatedAlternatives: ["tcgplayer", "etsy", "shopify"],
  },
  {
    slug: "store-handle-checker",
    badge: "INSTANT HANDLE CHECKER",
    title: "Free Storefront Handle & Branded URL Checker (meow96.shop/store/)",
    h1: "Check & Claim Your Branded MEOW96 Storefront Handle",
    subtitle:
      "Test availability for your `meow96.shop/store/your-name` URL in real time and lock it in free on $0/mo Starter before someone else takes your brand handle.",
    metaDescription:
      "Check real-time availability for your branded meow96.shop/store/ handle. Reserve your custom storefront URL free in 60 seconds with direct Stripe payouts.",
    verdictTldr:
      "Enter your desired brand, shop, studio, or creator name to normalize it into a clean SEO-friendly slug, check live handle availability, preview your storefront URLs (/bio, /apps, /products), and claim it free in one click.",
    keywords: [
      "storefront handle checker",
      "claim meow96 store name",
      "creator store url generator",
      "free storefront url",
    ],
    faqs: [
      {
        question: "Is reserving a meow96.shop/store/ handle free?",
        answer: "Yes. You can claim your handle and publish your storefront on the $0/mo Starter plan with no credit card required.",
      },
      {
        question: "Can I connect my own .com custom domain later?",
        answer: "Yes. Upgrade anytime to Global ($9/mo) or higher to attach your custom domain with automatic SSL while keeping all your existing store links intact.",
      },
      {
        question: "What sub-pages are automatically created with my handle?",
        answer: "Every storefront handle automatically provisions `/products`, `/bio`, `/ebooks`, `/media`, `/apps`, `/sitemap.xml`, and `/llms.txt`.",
      },
    ],
    relatedSolutions: ["digital-creators-downloads", "indie-game-micro-app-developers", "tcg-card-shops"],
    relatedAlternatives: ["shopify", "gumroad", "stan-store"],
  },
  {
    slug: "game-revenue-calculator",
    badge: "INDIE GAME PAYOUT CALCULATOR",
    title: "Indie Game & Browser Micro-App Revenue Split Calculator (Steam vs Itch vs GALX)",
    h1: "Indie Game & Micro-App Revenue Split Calculator (2026)",
    subtitle:
      "Compare your exact annual net take-home across Steam (30%), Apple/Google App Stores (15%–30%), Itch.io (10% default), Patreon (10%), and GALX (0%–2% direct / 4.5% /discover).",
    metaDescription:
      "Free 2026 indie game revenue split calculator. Compare Steam 30%, App Store 15%, Itch.io 10%, and GALX 0%–2% direct payouts for HTML5, WASM & Three.js games.",
    verdictTldr:
      "Selling 400 copies/month of a $12 indie browser game plus $800/mo in OST & merch keeps up to $17,000+ more per year on GALX Studio ($79/mo, 0% direct) than Steam's 30% revenue cut—with instant in-browser HTML5/WASM play.",
    keywords: [
      "steam 30 percent fee calculator",
      "indie game revenue split calculator",
      "itch io vs steam vs galx payouts",
      "html5 game monetization calculator",
    ],
    faqs: [
      {
        question: "Why does GALX keep so much more revenue than Steam or mobile app stores?",
        answer: "Steam and standard mobile app stores take a 30% cut (15% under small-business thresholds). GALX routes direct storefront purchases through your Stripe Connect Express account at 0%–2% platform fees.",
      },
      {
        question: "Can I sell both playable browser games and soundtracks/merch in one cart?",
        answer: "Yes. Bundle HTML5/WASM/Three.js unlocks, lossless OSTs in the persistent audio dock, PDF artbooks, and physical collector merch in one checkout.",
      },
      {
        question: "How does GALX /discover help players find my indie game?",
        answer: "Opt your playable builds into GALX Marketplace (/discover/apps) and /play categories for organic player discovery at a flat 4.5% discovery fee—still 6x lower than Steam's 30%.",
      },
    ],
    relatedSolutions: ["indie-game-micro-app-developers", "independent-musicians-labels"],
    relatedAlternatives: ["itch-io", "gumroad", "patreon"],
  },
  {
    slug: "store-readiness-grader",
    badge: "INDEPENDENCE & GEO GRADER",
    title: "Free Storefront & Game-Launch Independence & GEO Grader (0–100 Score)",
    h1: "Grade Your Storefront Margin, Payout & AI-Search (GEO) Readiness",
    subtitle:
      "Answer 6 quick questions in 30 seconds to get a 0–100 Independence & GEO Score, pinpoint platform fee leaks, and unlock an exact fix checklist.",
    metaDescription:
      "Free 30-second Storefront & Indie Game Readiness Grader. Score your current platform fees, payout custody, Schema JSON-LD, and llms.txt AI-search visibility (0–100).",
    verdictTldr:
      "Most creator stores lose 10%–30% to commissions and miss AI-search traffic due to missing llms.txt and Schema JSON-LD. Score your stack in 30 seconds and fix every gap free on GALX Starter ($0/mo).",
    keywords: [
      "ecommerce fee audit tool",
      "storefront seo geo grader",
      "creator platform independence score",
      "llms txt readiness check",
    ],
    faqs: [
      {
        question: "Does this readiness grader require signing in or connecting my store?",
        answer: "No. Toggle 6 checkboxes right in your browser to receive an instant 0–100 score and personalized fix list with zero email gate.",
      },
      {
        question: "Why does the grader check for /llms.txt and Schema.org JSON-LD?",
        answer: "In 2026, ChatGPT Search, Perplexity, Claude, and Google AI Overviews rely on structured JSON-LD and llms.txt to verify pricing, products, and recommend storefronts.",
      },
      {
        question: "How quickly can I fix every gap identified by the grader?",
        answer: "Every item on the checklist—0%–2% direct fees, direct Stripe Connect payouts, unified cart, playable browser apps, and built-in SEO/llms.txt—is active automatically on GALX Starter ($0/mo).",
      },
    ],
    relatedSolutions: ["digital-creators-downloads", "indie-game-micro-app-developers", "tcg-card-shops"],
    relatedAlternatives: ["shopify", "gumroad", "etsy", "itch-io"],
  },
];

const PSEO_TOOL_BY_SLUG = new Map<string, PseoToolSpec>(
  PSEO_TOOLS.map((t) => [t.slug, t]),
);

export function getPseoTool(slug: string): PseoToolSpec | null {
  return PSEO_TOOL_BY_SLUG.get(slug.trim().toLowerCase()) ?? null;
}

export function calculateGraduatedPublishCost(itemCount: number): number {
  const n = Math.max(0, Math.floor(itemCount));
  const tier1 = Math.min(n, 100);
  const tier2 = Math.min(Math.max(n - 100, 0), 900);
  const tier3 = Math.min(Math.max(n - 1000, 0), 9000);
  const tier4 = Math.max(n - 10000, 0);
  return tier1 * 0.15 + tier2 * 0.05 + tier3 * 0.015 + tier4 * 0.005;
}
