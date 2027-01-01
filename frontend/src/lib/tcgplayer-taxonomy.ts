// [LAYER: UI]
//! Official TCGplayer (`https://www.tcgplayer.com/`) Product Line taxonomy
//! and 16-column Seller Portal CSV export format.

import { escapeCsvCell } from "./format.ts";

interface TcgplayerCategoryEntry {
  id: number;
  name: string;
  displayName: string;
  sealedLabel: string | null;
  nonSealedLabel: string | null;
}

export const TCGPLAYER_CONDITIONS = [
  "Near Mint",
  "Lightly Played",
  "Moderately Played",
  "Heavily Played",
  "Damaged",
  "Near Mint Foil",
  "Lightly Played Foil",
  "Moderately Played Foil",
  "Heavily Played Foil",
  "Damaged Foil",
] as const;

const TCGPLAYER_CSV_HEADERS = [
  "TCGplayer Id",
  "Product Line",
  "Set Name",
  "Product Name",
  "Title",
  "Number",
  "Rarity",
  "Condition",
  "TCG Market Price",
  "TCG Direct Low",
  "TCG Low Price With Shipping",
  "TCG Low Price",
  "Total Quantity",
  "Add to Quantity",
  "TCG Marketplace Price",
  "Photo URL",
] as const;

export const TCGPLAYER_CATEGORIES: TcgplayerCategoryEntry[] = [
  { id: 1, name: "Magic", displayName: "Magic: The Gathering", sealedLabel: "Sealed Products", nonSealedLabel: "Single Cards" },
  { id: 2, name: "YuGiOh", displayName: "YuGiOh", sealedLabel: "Sealed Products", nonSealedLabel: "Single Cards" },
  { id: 3, name: "Pokemon", displayName: "Pokemon", sealedLabel: "Sealed Products", nonSealedLabel: "Single Cards" },
  { id: 85, name: "Pokemon Japan", displayName: "Pokemon Japan", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 68, name: "One Piece Card Game", displayName: "One Piece Card Game", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 71, name: "Lorcana TCG", displayName: "Disney Lorcana", sealedLabel: "Sealed Products", nonSealedLabel: "Singles" },
  { id: 62, name: "Flesh & Blood TCG", displayName: "Flesh and Blood TCG", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 63, name: "Digimon Card Game", displayName: "Digimon Card Game", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 79, name: "Star Wars Unlimited", displayName: "Star Wars: Unlimited", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 16, name: "Cardfight Vanguard", displayName: "Cardfight Vanguard", sealedLabel: "Sealed Products", nonSealedLabel: "Single Cards" },
  { id: 20, name: "Weiss Schwarz", displayName: "Weiss Schwarz", sealedLabel: "Sealed Products", nonSealedLabel: "Single Card" },
  { id: 81, name: "Union Arena", displayName: "Union Arena", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 80, name: "Dragon Ball Super Fusion World", displayName: "Dragon Ball Super: Fusion World", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 27, name: "Dragon Ball Super CCG", displayName: "Dragon Ball Super: Masters", sealedLabel: "Sealed Products", nonSealedLabel: "Singles" },
  { id: 23, name: "Dragon Ball Z TCG", displayName: "Dragon Ball Z TCG", sealedLabel: "Sealed Products", nonSealedLabel: "Single Cards" },
  { id: 24, name: "Final Fantasy TCG", displayName: "Final Fantasy TCG", sealedLabel: "Sealed Products", nonSealedLabel: "Single Cards" },
  { id: 74, name: "Grand Archive", displayName: "Grand Archive TCG", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 77, name: "Sorcery Contested Realm", displayName: "Sorcery: Contested Realm", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 73, name: "Shadowverse Evolve", displayName: "Shadowverse: Evolve", sealedLabel: null, nonSealedLabel: null },
  { id: 72, name: "Battle Spirits Saga", displayName: "Battle Spirits Saga", sealedLabel: null, nonSealedLabel: null },
  { id: 25, name: "UniVersus", displayName: "UniVersus", sealedLabel: "Sealed Products", nonSealedLabel: "Single Cards" },
  { id: 17, name: "Force of Will", displayName: "Force of Will", sealedLabel: "Sealed Products", nonSealedLabel: "Single Cards" },
  { id: 19, name: "Future Card BuddyFight", displayName: "Future Card BuddyFight", sealedLabel: "Sealed Products", nonSealedLabel: "Single Cards" },
  { id: 86, name: "Gundam Card Game", displayName: "Gundam Card Game", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 87, name: "hololive OFFICIAL CARD GAME", displayName: "hololive OFFICIAL CARD GAME", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 89, name: "Riftbound League of Legends Trading Card Game", displayName: "Riftbound: League of Legends Trading Card Game", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 93, name: "Naruto Card Game", displayName: "Naruto Card Game", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 91, name: "Palworld OFFICIAL CARD GAME", displayName: "Palworld OFFICIAL CARD GAME", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 92, name: "Cyberpunk TCG", displayName: "Cyberpunk TCG", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 90, name: "CookieRun Braverse TCG", displayName: "CookieRun: Braverse TCG", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 88, name: "Godzilla Card Game", displayName: "Godzilla Card Game", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 83, name: "Elestrals", displayName: "Elestrals", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 84, name: "Neopets Battledome", displayName: "Neopets Battledome", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 66, name: "MetaZoo", displayName: "MetaZoo", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 67, name: "WIXOSS", displayName: "WIXOSS", sealedLabel: "Sealed Products", nonSealedLabel: "Singles" },
  { id: 75, name: "Akora", displayName: "Akora TCG", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 76, name: "Kryptik TCG", displayName: "Kryptik TCG", sealedLabel: "Sealed Product", nonSealedLabel: "Cards" },
  { id: 78, name: "Alpha Clash", displayName: "Alpha Clash", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 94, name: "Rush of Ikorr", displayName: "Rush of Ikorr", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 59, name: "KeyForge", displayName: "KeyForge", sealedLabel: "Sealed Products", nonSealedLabel: null },
  { id: 26, name: "Star Wars Destiny", displayName: "Star Wars: Destiny", sealedLabel: "Sealed Products", nonSealedLabel: "Singles" },
  { id: 13, name: "WoW", displayName: "WoW", sealedLabel: "Sealed Products", nonSealedLabel: "Single Cards" },
  { id: 7, name: "Epic", displayName: "Epic", sealedLabel: "Sealed Products", nonSealedLabel: "Single Cards" },
  { id: 9, name: "Monsterpocalypse", displayName: "Monsterpocalypse", sealedLabel: "Sealed Products", nonSealedLabel: "Single Cards" },
  { id: 10, name: "Redakai", displayName: "Redakai", sealedLabel: "Sealed Products", nonSealedLabel: "Single Cards" },
  { id: 18, name: "Dice Masters", displayName: "Dice Masters", sealedLabel: "Sealed Products", nonSealedLabel: "Card & Die" },
  { id: 21, name: "My Little Pony", displayName: "My Little Pony", sealedLabel: "Sealed Products", nonSealedLabel: "Single Card" },
  { id: 38, name: "My Little Pony CCG", displayName: "My Little Pony CCG", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 28, name: "Dragoborne", displayName: "Dragoborne", sealedLabel: "Sealed Products", nonSealedLabel: "Singles" },
  { id: 30, name: "MetaX TCG", displayName: "MetaX TCG", sealedLabel: "Sealed Products", nonSealedLabel: "Singles" },
  { id: 36, name: "Zombie World Order TCG", displayName: "Zombie World Order TCG", sealedLabel: "Sealed Products", nonSealedLabel: "Singles" },
  { id: 37, name: "The Caster Chronicles", displayName: "The Caster Chronicles", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 47, name: "Exodus TCG", displayName: "Exodus TCG", sealedLabel: "Sealed Products", nonSealedLabel: "Singles" },
  { id: 48, name: "Lightseekers TCG", displayName: "Lightseekers TCG", sealedLabel: "Sealed Products", nonSealedLabel: "Singles" },
  { id: 53, name: "Munchkin CCG", displayName: "Munchkin CCG", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 54, name: "Warhammer Age of Sigmar Champions TCG", displayName: "Warhammer Age of Sigmar Champions TCG", sealedLabel: "Sealed Products", nonSealedLabel: "Singles" },
  { id: 55, name: "Architect TCG", displayName: "Architect TCG", sealedLabel: "Sealed Products", nonSealedLabel: "Singles" },
  { id: 57, name: "Transformers TCG", displayName: "Transformers TCG", sealedLabel: "Sealed Products", nonSealedLabel: "Singles" },
  { id: 58, name: "Bakugan TCG", displayName: "Bakugan TCG", sealedLabel: "Sealed Products", nonSealedLabel: "Singles" },
  { id: 60, name: "Chrono Clash System", displayName: "Chrono Clash System", sealedLabel: "Sealed Products", nonSealedLabel: null },
  { id: 61, name: "Argent Saga TCG", displayName: "Argent Saga TCG", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 64, name: "Alternate Souls", displayName: "Alternate Souls", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 65, name: "Gate Ruler", displayName: "Gate Ruler", sealedLabel: "Sealed Products", nonSealedLabel: "Cards" },
  { id: 56, name: "Bulk Lots", displayName: "Bulk Lots", sealedLabel: "Bulk Lot", nonSealedLabel: null },

  // Supplies & Accessories
  { id: 14, name: "Supplies", displayName: "Supplies", sealedLabel: "Sealed Products", nonSealedLabel: "Products" },
  { id: 82, name: "TCGplayer Supplies", displayName: "TCGplayer Supplies", sealedLabel: "Sealed Products", nonSealedLabel: null },
  { id: 31, name: "Card Sleeves", displayName: "Card Sleeves", sealedLabel: "Sealed Products", nonSealedLabel: "Non-Sealed Products" },
  { id: 32, name: "Deck Boxes", displayName: "Deck Boxes", sealedLabel: "Sealed Products", nonSealedLabel: "Non-Sealed Products" },
  { id: 33, name: "Card Storage Tins", displayName: "Card Storage Tins", sealedLabel: "Sealed Products", nonSealedLabel: "Non-Sealed Products" },
  { id: 34, name: "Life Counters", displayName: "Life Counters", sealedLabel: "Sealed Products", nonSealedLabel: "Non-Sealed Products" },
  { id: 35, name: "Playmats", displayName: "Playmats", sealedLabel: "Sealed Products", nonSealedLabel: "Non-Sealed Products" },
  { id: 49, name: "Protective Pages", displayName: "Protective Pages", sealedLabel: "Sealed Products", nonSealedLabel: "Non-Sealed Products" },
  { id: 50, name: "Storage Albums", displayName: "Storage Albums", sealedLabel: "Sealed Products", nonSealedLabel: "Non-Sealed Products" },
  { id: 51, name: "Collectible Storage", displayName: "Collectible Storage", sealedLabel: "Sealed Products", nonSealedLabel: "Non-Sealed Products" },
  { id: 52, name: "Supply Bundles", displayName: "Supply Bundles", sealedLabel: "Sealed Products", nonSealedLabel: "Non-Sealed Products" },
  { id: 15, name: "Organizers & Stores", displayName: "Organizers and Stores", sealedLabel: "Sealed Products", nonSealedLabel: "Event Kits" },

  // Tabletop, Miniatures, Comics & Collectibles
  { id: 4, name: "Axis & Allies", displayName: "Axis & Allies", sealedLabel: "Sealed Products", nonSealedLabel: "Miniatures" },
  { id: 5, name: "Boardgames", displayName: "Boardgames", sealedLabel: "Sealed Products", nonSealedLabel: "Unopened Games" },
  { id: 6, name: "D & D Miniatures", displayName: "D & D Miniatures", sealedLabel: "Sealed Products", nonSealedLabel: "Miniatures" },
  { id: 8, name: "Heroclix", displayName: "Heroclix", sealedLabel: "Sealed Products", nonSealedLabel: "Figures" },
  { id: 11, name: "Star Wars Miniatures", displayName: "Star Wars Miniatures", sealedLabel: "Sealed Products", nonSealedLabel: "Miniatures" },
  { id: 12, name: "World of Warcraft Miniatures", displayName: "World of Warcraft Miniatures", sealedLabel: "Sealed Products", nonSealedLabel: "Miniatures" },
  { id: 29, name: "Funko", displayName: "Funko", sealedLabel: "Sealed Products", nonSealedLabel: "Non-Sealed Products" },
  { id: 39, name: "Warhammer Books", displayName: "Warhammer Books", sealedLabel: "Sealed Products", nonSealedLabel: "Non-Sealed Products" },
  { id: 40, name: "Warhammer Big Box Games", displayName: "Warhammer Big Box Games", sealedLabel: "Sealed Products", nonSealedLabel: "Non-Sealed Products" },
  { id: 41, name: "Warhammer Box Sets", displayName: "Warhammer Box Sets", sealedLabel: "Sealed Products", nonSealedLabel: "Non-Sealed Products" },
  { id: 42, name: "Warhammer Clampacks", displayName: "Warhammer Clampacks", sealedLabel: "Sealed Products", nonSealedLabel: "Non-Sealed Products" },
  { id: 43, name: "Citadel Paints", displayName: "Citadel Paints", sealedLabel: "Sealed Products", nonSealedLabel: "Non-Sealed Products" },
  { id: 44, name: "Citadel Tools", displayName: "Citadel Tools", sealedLabel: "Sealed Products", nonSealedLabel: "Non-Sealed Products" },
  { id: 45, name: "Warhammer Game Accessories", displayName: "Warhammer Game Accessories", sealedLabel: "Sealed Products", nonSealedLabel: "Non-Sealed Products" },
  { id: 46, name: "Books", displayName: "Books", sealedLabel: "Sealed Products", nonSealedLabel: "Non-Sealed Products" },
  { id: 69, name: "Marvel Comics", displayName: "Marvel Comics", sealedLabel: null, nonSealedLabel: null },
  { id: 70, name: "DC Comics", displayName: "DC Comics", sealedLabel: null, nonSealedLabel: null },
];

export function findTcgplayerCategory(categoryName: string): TcgplayerCategoryEntry | undefined {
  const norm = categoryName.trim().toLowerCase();
  if (!norm) return undefined;
  return TCGPLAYER_CATEGORIES.find(
    (c) =>
      c.displayName.toLowerCase() === norm ||
      c.name.toLowerCase() === norm ||
      `tcg:${c.id}` === norm,
  );
}

function inferTcgplayerProductLine(title: string, category: string, tags: string[] = []): string {
  const direct = findTcgplayerCategory(category);
  if (direct) return direct.displayName;
  const hay = `${title} ${tags.join(" ")}`.toLowerCase();
  if (hay.includes("yugioh") || hay.includes("yu-gi-oh")) return "YuGiOh";
  if (hay.includes("pokemon") || hay.includes("pokémon")) return "Pokemon";
  if (hay.includes("magic") || hay.includes("mtg")) return "Magic: The Gathering";
  if (hay.includes("one piece")) return "One Piece Card Game";
  if (hay.includes("lorcana")) return "Disney Lorcana";
  if (hay.includes("digimon")) return "Digimon Card Game";
  if (hay.includes("flesh and blood")) return "Flesh and Blood TCG";
  if (hay.includes("star wars") && hay.includes("unlimited")) return "Star Wars: Unlimited";
  return category || "YuGiOh";
}

export function buildTcgplayerCsv(
  items: Array<{
    sku: string;
    title: string;
    category: string;
    tags?: string[];
    price_cents: number;
    quantity: number;
    photo_url?: string;
    condition?: string;
    product_line?: string;
    set_name?: string;
    card_number?: string;
    rarity?: string;
  }>,
): string {
  const rows: string[] = [TCGPLAYER_CSV_HEADERS.map(escapeCsvCell).join(",")];
  for (const item of items) {
    const productLine =
      item.product_line || inferTcgplayerProductLine(item.title, item.category, item.tags);
    const price = (item.price_cents / 100).toFixed(2);
    const row = [
      "",
      productLine,
      item.set_name || "",
      item.title,
      item.title,
      item.card_number || item.sku,
      item.rarity || "",
      item.condition || "Near Mint",
      price,
      "",
      "",
      price,
      item.quantity,
      0,
      price,
      item.photo_url || "",
    ];
    rows.push(row.map(escapeCsvCell).join(","));
  }
  return rows.join("\n");
}
