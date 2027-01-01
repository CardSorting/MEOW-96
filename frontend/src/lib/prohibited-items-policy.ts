// [LAYER: UI]
export const GALX_PROHIBITED_POLICY_VERSION = "2026.11-galx-4207";

interface ProhibitedPolicySection {
  heading: string;
  body: string;
}

interface GalxProhibitedCategory {
  code: string;
  title: string;
  tier: "prohibited" | "restricted";
  summary: string;
}

export const GALX_PROHIBITED_CATEGORIES: GalxProhibitedCategory[] = [
  { code: "adult_items", title: "Adult Items", tier: "restricted", summary: "Explicit adult merchandise requires GALX storefront R18 age-gate disclosure and regional legality compliance; non-consensual content is banned." },
  { code: "airsoft_bb_guns", title: "Airsoft, Air Rifles & BB Guns", tier: "restricted", summary: "Replica, airsoft, air rifle, and BB devices must comply with velocity, marking, and regional shipping restrictions on GALX." },
  { code: "alcohol", title: "Alcohol", tier: "restricted", summary: "Alcoholic beverages are prohibited on GALX except for verified, licensed merchant storefronts operating under applicable permits." },
  { code: "animal_products", title: "Animal Products", tier: "prohibited", summary: "Ivory, endangered or CITES-protected wildlife parts, bear bile, shark fins, and domestic pet pelts are prohibited on GALX." },
  { code: "animal_traps", title: "Animal Traps", tier: "restricted", summary: "Steel-jaw leghold traps, body-gripping snares, and inhumane trapping devices are restricted or prohibited on GALX." },
  { code: "art_authenticity", title: "Art", tier: "restricted", summary: "Fine art listings on GALX must accurately state provenance, artist attribution, reproduction status, and authenticity records." },
  { code: "artifacts_cave_formations", title: "Artifacts & Cave Formations", tier: "prohibited", summary: "Protected archaeological artifacts, grave goods, cultural patrimony, stalactites, and stalagmites are prohibited on GALX." },
  { code: "beta_oem_software", title: "Beta & OEM Software", tier: "restricted", summary: "Pre-release beta software, hardware-locked OEM bundles, and unauthorized volume-license keys are restricted on GALX." },
  { code: "chance_listings", title: "Chance Listings", tier: "prohibited", summary: "Raffles, sweepstakes, pay-to-enter prize draws, and undisclosed mystery grab-bags are prohibited on GALX." },
  { code: "charity_listings", title: "Charity Listings", tier: "restricted", summary: "Charity and fundraising listings on GALX must represent registered nonprofits with verifiable disbursement authorization." },
  { code: "collectible_currency", title: "Collectible Currency", tier: "restricted", summary: "Counterfeit coins, altered banknotes, and unverified bullion are prohibited on GALX; numismatic collectibles require accurate grading." },
  { code: "compilations_of_information", title: "Compilations of Information", tier: "prohibited", summary: "Scraped contact directories, email/phone lead dumps, breached databases, and unauthorized PII compilations are prohibited on GALX." },
  { code: "cosmetics_perfume", title: "Cosmetics & Perfume", tier: "restricted", summary: "Used cosmetics, opened testers, unsealed decants, and expired skincare products are restricted on GALX." },
  { code: "counterfeit_items", title: "Counterfeit Items", tier: "prohibited", summary: "Zero-tolerance ban on counterfeit goods, knockoffs, bootlegs, 1:1 replicas, and unauthorized trademarked items on GALX." },
  { code: "coupons", title: "Coupons", tier: "restricted", summary: "Expired coupons, manufacturer-restricted vouchers, and bulk coupon resale violating issuer terms are restricted on GALX." },
  { code: "credit_debit_cards", title: "Credit & Debit Cards", tier: "prohibited", summary: "Active or inactive payment cards, cloned cards, CVV/fullz dumps, and prepaid bank account credentials are prohibited on GALX." },
  { code: "custom_printed_products", title: "Custom Printed Products", tier: "restricted", summary: "Custom-printed and print-on-demand merchandise on GALX must not infringe third-party trademarks or copyrights." },
  { code: "disaster_tragedy", title: "Disaster & Tragedy", tier: "prohibited", summary: "Listings exploiting human tragedies, mass-casualty events, natural disasters, or crisis price-gouging are prohibited on GALX." },
  { code: "electronic_surveillance_equipment", title: "Electronic Equipment", tier: "prohibited", summary: "Signal jammers, hidden wiretaps, IMSI catchers, illegal descramblers, and unauthorized RF transmitters are prohibited on GALX." },
  { code: "electronically_delivered_items", title: "Electronically Delivered Items", tier: "restricted", summary: "Digital goods on GALX must use authorized delivery channels; stolen logins and cracked keys are banned." },
  { code: "embargoed_goods", title: "Embargoed Goods", tier: "prohibited", summary: "Items from sanctioned jurisdictions or subject to international trade embargoes and export controls are prohibited on GALX." },
  { code: "emissions_defeat_devices", title: "Emissions Control Defeat Devices", tier: "prohibited", summary: "Automotive DPF deletes, EGR bypass kits, catalytic converter delete pipes, and emissions defeat tuners are prohibited on GALX." },
  { code: "encouraging_illegal_activity", title: "Encouraging Illegal Activity", tier: "prohibited", summary: "Manuals, kits, malware, or listings that promote, instruct, or facilitate criminal acts or fraud are prohibited on GALX." },
  { code: "event_tickets", title: "Event Tickets", tier: "restricted", summary: "Event ticket listings on GALX must comply with anti-scalping statutes, transferability rules, and delivery verification." },
  { code: "fertilizer_pesticides", title: "Fertilizer & Pesticides", tier: "restricted", summary: "Unregistered pesticides, restricted-use agricultural chemicals, and explosive precursors are prohibited on GALX." },
  { code: "firearms_accessories", title: "Firearms & Accessories", tier: "prohibited", summary: "Firearms, ammunition, ghost-gun lower receivers, suppressors, bump stocks, and high-capacity magazines are prohibited on GALX." },
  { code: "food_safety", title: "Food", tier: "restricted", summary: "Food listings on GALX must disclose expiration dates, meet food-safety packaging codes, and exclude raw milk or recalled food." },
  { code: "funeral_items", title: "Funeral Items", tier: "restricted", summary: "Empty memorial urns or caskets are permitted on GALX; urns containing human remains or looted markers are prohibited." },
  { code: "gift_cards", title: "Gift Cards", tier: "restricted", summary: "Unverified store credits, scraped gift card codes, and high-value bulk gift card laundering are restricted on GALX." },
  { code: "government_items", title: "Government Items", tier: "prohibited", summary: "Government IDs, passports, driver's licenses, transit uniforms, mailbags, and official agency credentials are prohibited on GALX." },
  { code: "hazardous_materials", title: "Hazardous Materials", tier: "prohibited", summary: "Explosives, fireworks, radioactive sources, toxic/corrosive chemicals, mercury, asbestos, and restricted refrigerants are prohibited on GALX." },
  { code: "human_body_parts", title: "Human Body Parts", tier: "prohibited", summary: "Human organs, bones, skulls, blood, and bodily fluids are strictly prohibited on GALX." },
  { code: "illegal_drugs_paraphernalia", title: "Illegal Drugs & Drug Paraphernalia", tier: "prohibited", summary: "Narcotics, controlled substances, unprescribed pharmaceuticals, and illicit drug paraphernalia are prohibited on GALX." },
  { code: "illegal_explicit_content", title: "Illegal Explicit Content", tier: "prohibited", summary: "Zero-tolerance prohibition on CSAM, non-consensual intimate imagery, sexual exploitation, and unlawful explicit material on GALX." },
  { code: "intangible_items", title: "Intangible Items", tier: "restricted", summary: "Unverifiable promises, follower bots, or non-deliverable intangible claims are restricted on GALX." },
  { code: "international_trading", title: "International Trading", tier: "restricted", summary: "Cross-border storefronts on GALX must comply with destination customs declarations and restricted-goods laws." },
  { code: "jewelry_disclosure", title: "Jewelry", tier: "restricted", summary: "Fine jewelry, precious metals, and gemstones on GALX must accurately disclose plating, lab-grown origin, and carat weight." },
  { code: "knives_restricted_blades", title: "Knives", tier: "restricted", summary: "Switchblades, automatic knives, gravity knives, butterfly knives, brass-knuckle blades, and concealed cane blades are prohibited on GALX." },
  { code: "live_animals", title: "Live Animals", tier: "prohibited", summary: "Live pets, wildlife, mammals, birds, and exotic animals cannot be sold or shipped through GALX storefronts." },
  { code: "lockpicking_devices", title: "Lockpicking Devices", tier: "restricted", summary: "Bump keys, master car-opening tools, and concealed lock-bypass kits are restricted on GALX." },
  { code: "lottery_tickets", title: "Lottery Tickets", tier: "prohibited", summary: "Active or unscratched state, national, and instant scratch-off lottery tickets are prohibited on GALX." },
  { code: "medical_devices", title: "Medical Devices", tier: "restricted", summary: "Prescription-only medical devices, diagnostic kits, and Rx contact lenses requiring a prescription are restricted on GALX." },
  { code: "plants_seeds", title: "Plants & Seeds", tier: "restricted", summary: "Noxious weeds, invasive plant species, and uncertified agricultural seeds under quarantine are restricted on GALX." },
  { code: "police_related_items", title: "Police-Related Items", tier: "prohibited", summary: "Active law enforcement badges, police uniforms, emergency lightbars, and official tactical IDs are prohibited on GALX." },
  { code: "real_estate", title: "Real Estate", tier: "restricted", summary: "Real property transfers and timeshare deeds are not standard checkout goods and require verified regulatory compliance on GALX." },
  { code: "stamps_postage", title: "Stamps", tier: "restricted", summary: "Counterfeit forever stamps, washed/reused uncanceled postage, and active postal meter indicia are prohibited on GALX." },
  { code: "stocks_securities", title: "Stocks & Other Securities", tier: "prohibited", summary: "Registered or unregistered equities, bonds, investment contracts, and fractionalized securities cannot be sold on GALX." },
  { code: "stolen_property", title: "Stolen Property", tier: "prohibited", summary: "Stolen merchandise, items with altered serial numbers, and goods obtained through theft or fraud are strictly prohibited on GALX." },
  { code: "tobacco_ecigarettes", title: "Tobacco & E-Cigarettes", tier: "prohibited", summary: "Cigarettes, loose tobacco, cigars, nicotine e-liquids, disposable vapes, and electronic nicotine devices are prohibited on GALX." },
];

export function buildGalxProhibitedItemsSections(storeName: string): ProhibitedPolicySection[] {
  const prohibitedList = GALX_PROHIBITED_CATEGORIES.filter((c) => c.tier === "prohibited")
    .map((c) => `• ${c.title}: ${c.summary}`)
    .join("\n");
  const restrictedList = GALX_PROHIBITED_CATEGORIES.filter((c) => c.tier === "restricted")
    .map((c) => `• ${c.title}: ${c.summary}`)
    .join("\n");

  return [
    {
      heading: "GALX Prohibited & Restricted Items Governance",
      body: `All listings published on ${storeName} and across the GALX platform must comply with the GALX Prohibited and Restricted Items Policy (${GALX_PROHIBITED_POLICY_VERSION}). Listings are screened automatically from draft creation through publication (` +
        "`user list -> screen -> publish or reject`" +
        `) using GALX's edge cache and Traditional ML moderation pipeline.`,
    },
    {
      heading: "Strictly Prohibited Categories (Zero-Tolerance Rejection)",
      body: prohibitedList,
    },
    {
      heading: "Restricted Categories (Compliance Review & Conditional Publication)",
      body: restrictedList,
    },
    {
      heading: "Automated Pre-Screening, Appeals & Enforcement",
      body: `GALX evaluates titles, descriptions, categories, tags, and pricing signals against obfuscation-resistant tokenizers and calibrated Traditional ML classifiers at both the Cloudflare Edge and Origin. Prohibited items are blocked immediately, while restricted items require compliance verification before publication.`,
    },
  ];
}
