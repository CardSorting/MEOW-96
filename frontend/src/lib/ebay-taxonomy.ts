// [LAYER: UI]
//! Official eBay US (`EBAY_US`, Category Tree ID `0`) category taxonomy
//! covering all major top-level departments and popular leaf categories.

interface EbayCategoryEntry {
  id: string;
  name: string;
  group: string;
  path: string;
}

export const EBAY_US_CATEGORIES: EbayCategoryEntry[] = [
  // 1. Collectibles, Trading Cards & Memorabilia
  {
    id: "183454",
    name: "CCG Individual Cards",
    group: "Collectibles & Trading Cards",
    path: "Toys & Hobbies > Collectible Card Games > CCG Individual Cards",
  },
  {
    id: "183456",
    name: "CCG Mixed Card Lots",
    group: "Collectibles & Trading Cards",
    path: "Toys & Hobbies > Collectible Card Games > CCG Mixed Card Lots",
  },
  {
    id: "261044",
    name: "CCG Sealed Boxes",
    group: "Collectibles & Trading Cards",
    path: "Toys & Hobbies > Collectible Card Games > CCG Sealed Boxes",
  },
  {
    id: "183457",
    name: "CCG Sealed Decks & Kits",
    group: "Collectibles & Trading Cards",
    path: "Toys & Hobbies > Collectible Card Games > CCG Sealed Decks & Kits",
  },
  {
    id: "183460",
    name: "CCG Card Sleeves",
    group: "Collectibles & Trading Cards",
    path: "Toys & Hobbies > Collectible Card Games > CCG Supplies & Accessories > CCG Card Sleeves",
  },
  {
    id: "183050",
    name: "Non-Sport Trading Card Singles",
    group: "Collectibles & Trading Cards",
    path: "Collectibles > Non-Sport Trading Cards > Trading Card Singles",
  },
  {
    id: "261328",
    name: "Sports Trading Card Singles",
    group: "Collectibles & Trading Cards",
    path: "Sports Mem, Cards & Fan Shop > Sports Trading Cards > Trading Card Singles",
  },
  {
    id: "1",
    name: "Collectibles",
    group: "Collectibles & Trading Cards",
    path: "Collectibles",
  },
  {
    id: "64482",
    name: "Sports Mem, Cards & Fan Shop",
    group: "Collectibles & Trading Cards",
    path: "Sports Mem, Cards & Fan Shop",
  },
  {
    id: "45100",
    name: "Entertainment Memorabilia",
    group: "Collectibles & Trading Cards",
    path: "Entertainment Memorabilia",
  },
  {
    id: "11116",
    name: "Coins & Paper Money",
    group: "Collectibles & Trading Cards",
    path: "Coins & Paper Money",
  },
  {
    id: "260",
    name: "Stamps",
    group: "Collectibles & Trading Cards",
    path: "Stamps",
  },
  {
    id: "20081",
    name: "Antiques",
    group: "Collectibles & Trading Cards",
    path: "Antiques",
  },

  // 2. Toys, Comics & Hobbies
  {
    id: "220",
    name: "Toys & Hobbies",
    group: "Toys, Comics & Hobbies",
    path: "Toys & Hobbies",
  },
  {
    id: "261068",
    name: "Action Figures",
    group: "Toys, Comics & Hobbies",
    path: "Toys & Hobbies > Action Figures & Accessories > Action Figures",
  },
  {
    id: "149372",
    name: "Funko Vinyl Figures",
    group: "Toys, Comics & Hobbies",
    path: "Collectibles > Pinbacks, Bobbles, Lunchboxes > Bobbleheads, Nodders > Funko",
  },
  {
    id: "19006",
    name: "LEGO Complete Sets & Packs",
    group: "Toys, Comics & Hobbies",
    path: "Toys & Hobbies > Building Toys > LEGO Building Toys > LEGO Complete Sets & Packs",
  },
  {
    id: "183448",
    name: "LEGO Bricks & Pieces",
    group: "Toys, Comics & Hobbies",
    path: "Toys & Hobbies > Building Toys > LEGO Building Toys > LEGO Bricks & Pieces",
  },
  {
    id: "233",
    name: "Board & Traditional Games",
    group: "Toys, Comics & Hobbies",
    path: "Toys & Hobbies > Games > Board & Traditional Games",
  },
  {
    id: "222",
    name: "Diecast & Toy Vehicles",
    group: "Toys, Comics & Hobbies",
    path: "Toys & Hobbies > Diecast & Toy Vehicles",
  },
  {
    id: "180250",
    name: "Model Railroads & Trains",
    group: "Toys, Comics & Hobbies",
    path: "Toys & Hobbies > Model Railroads & Trains",
  },
  {
    id: "237",
    name: "Dolls & Bears",
    group: "Toys, Comics & Hobbies",
    path: "Dolls & Bears",
  },
  {
    id: "259103",
    name: "Comics",
    group: "Toys, Comics & Hobbies",
    path: "Collectibles > Comic Books & Memorabilia > Comics",
  },
  {
    id: "259104",
    name: "Manga",
    group: "Toys, Comics & Hobbies",
    path: "Collectibles > Comic Books & Memorabilia > Manga & Asian Comics",
  },

  // 3. Fashion, Sneakers & Jewelry
  {
    id: "11450",
    name: "Clothing, Shoes & Accessories",
    group: "Fashion, Sneakers & Jewelry",
    path: "Clothing, Shoes & Accessories",
  },
  {
    id: "1059",
    name: "Men's Clothing",
    group: "Fashion, Sneakers & Jewelry",
    path: "Clothing, Shoes & Accessories > Men > Men's Clothing",
  },
  {
    id: "15687",
    name: "Men's T-Shirts",
    group: "Fashion, Sneakers & Jewelry",
    path: "Clothing, Shoes & Accessories > Men > Men's Clothing > Shirts > T-Shirts",
  },
  {
    id: "155183",
    name: "Men's Sweatshirts & Hoodies",
    group: "Fashion, Sneakers & Jewelry",
    path: "Clothing, Shoes & Accessories > Men > Men's Clothing > Activewear > Hoodies & Sweatshirts",
  },
  {
    id: "11483",
    name: "Men's Jeans",
    group: "Fashion, Sneakers & Jewelry",
    path: "Clothing, Shoes & Accessories > Men > Men's Clothing > Jeans",
  },
  {
    id: "15724",
    name: "Women's Clothing",
    group: "Fashion, Sneakers & Jewelry",
    path: "Clothing, Shoes & Accessories > Women > Women's Clothing",
  },
  {
    id: "63861",
    name: "Women's Dresses",
    group: "Fashion, Sneakers & Jewelry",
    path: "Clothing, Shoes & Accessories > Women > Women's Clothing > Dresses",
  },
  {
    id: "169291",
    name: "Women's Bags & Handbags",
    group: "Fashion, Sneakers & Jewelry",
    path: "Clothing, Shoes & Accessories > Women > Women's Bags & Handbags",
  },
  {
    id: "52357",
    name: "Backpacks",
    group: "Fashion, Sneakers & Jewelry",
    path: "Clothing, Shoes & Accessories > Men > Men's Accessories > Bags > Backpacks",
  },
  {
    id: "52365",
    name: "Men's Hats",
    group: "Fashion, Sneakers & Jewelry",
    path: "Clothing, Shoes & Accessories > Men > Men's Accessories > Hats",
  },
  {
    id: "15709",
    name: "Athletic Shoes & Sneakers",
    group: "Fashion, Sneakers & Jewelry",
    path: "Clothing, Shoes & Accessories > Men > Men's Shoes > Athletic Shoes",
  },
  {
    id: "3034",
    name: "Women's Shoes",
    group: "Fashion, Sneakers & Jewelry",
    path: "Clothing, Shoes & Accessories > Women > Women's Shoes",
  },
  {
    id: "179247",
    name: "Sunglasses",
    group: "Fashion, Sneakers & Jewelry",
    path: "Clothing, Shoes & Accessories > Men/Women Accessories > Sunglasses",
  },
  {
    id: "281",
    name: "Jewelry & Watches",
    group: "Fashion, Sneakers & Jewelry",
    path: "Jewelry & Watches",
  },
  {
    id: "31387",
    name: "Wristwatches",
    group: "Fashion, Sneakers & Jewelry",
    path: "Jewelry & Watches > Watches, Parts & Accessories > Wristwatches",
  },
  {
    id: "4196",
    name: "Fine Jewelry",
    group: "Fashion, Sneakers & Jewelry",
    path: "Jewelry & Watches > Fine Jewelry",
  },

  // 4. Electronics, Computers & Cameras
  {
    id: "293",
    name: "Consumer Electronics",
    group: "Electronics & Computers",
    path: "Consumer Electronics",
  },
  {
    id: "15032",
    name: "Cell Phones & Accessories",
    group: "Electronics & Computers",
    path: "Cell Phones & Accessories",
  },
  {
    id: "9355",
    name: "Cell Phones & Smartphones",
    group: "Electronics & Computers",
    path: "Cell Phones & Accessories > Cell Phones & Smartphones",
  },
  {
    id: "178893",
    name: "Smart Watches",
    group: "Electronics & Computers",
    path: "Cell Phones & Accessories > Smart Watches",
  },
  {
    id: "58058",
    name: "Computers/Tablets & Networking",
    group: "Electronics & Computers",
    path: "Computers/Tablets & Networking",
  },
  {
    id: "175672",
    name: "Laptops & Netbooks",
    group: "Electronics & Computers",
    path: "Computers/Tablets & Networking > Laptops & Netbooks",
  },
  {
    id: "171957",
    name: "Computer Processors / CPUs",
    group: "Electronics & Computers",
    path: "Computers/Tablets & Networking > Computer Components & Parts > CPUs/Processors",
  },
  {
    id: "80053",
    name: "Monitors",
    group: "Electronics & Computers",
    path: "Computers/Tablets & Networking > Monitors, Projectors & Accessories > Monitors",
  },
  {
    id: "3676",
    name: "Keyboards, Mice & Pointers",
    group: "Electronics & Computers",
    path: "Computers/Tablets & Networking > Keyboards, Mice & Pointers",
  },
  {
    id: "15052",
    name: "Portable Audio & Headphones",
    group: "Electronics & Computers",
    path: "Consumer Electronics > Portable Audio & Headphones",
  },
  {
    id: "112529",
    name: "Headphones",
    group: "Electronics & Computers",
    path: "Consumer Electronics > Portable Audio & Headphones > Headphones",
  },
  {
    id: "175677",
    name: "Record Players & Turntables",
    group: "Electronics & Computers",
    path: "Consumer Electronics > Home Audio > Record Players & Turntables",
  },
  {
    id: "625",
    name: "Cameras & Photo",
    group: "Electronics & Computers",
    path: "Cameras & Photo",
  },
  {
    id: "31388",
    name: "Digital Cameras",
    group: "Electronics & Computers",
    path: "Cameras & Photo > Digital Cameras",
  },

  // 5. Video Games & Consoles
  {
    id: "1249",
    name: "Video Games & Consoles",
    group: "Video Games & Consoles",
    path: "Video Games & Consoles",
  },
  {
    id: "139971",
    name: "Video Game Consoles",
    group: "Video Games & Consoles",
    path: "Video Games & Consoles > Video Game Consoles",
  },
  {
    id: "139973",
    name: "Video Games",
    group: "Video Games & Consoles",
    path: "Video Games & Consoles > Video Games",
  },

  // 6. Art, Books & Music
  {
    id: "550",
    name: "Art",
    group: "Art, Books & Music",
    path: "Art",
  },
  {
    id: "267",
    name: "Books & Magazines",
    group: "Art, Books & Music",
    path: "Books & Magazines",
  },
  {
    id: "11233",
    name: "Music",
    group: "Art, Books & Music",
    path: "Music",
  },
  {
    id: "176985",
    name: "Vinyl Records",
    group: "Art, Books & Music",
    path: "Music > Vinyl Records",
  },
  {
    id: "619",
    name: "Musical Instruments & Gear",
    group: "Art, Books & Music",
    path: "Musical Instruments & Gear",
  },
  {
    id: "3858",
    name: "Guitars & Basses",
    group: "Art, Books & Music",
    path: "Musical Instruments & Gear > Guitars & Basses",
  },
  {
    id: "38071",
    name: "Pro Audio Microphones",
    group: "Art, Books & Music",
    path: "Musical Instruments & Gear > Pro Audio Equipment > Microphones & Wireless Systems",
  },
  {
    id: "175673",
    name: "Synthesizers & MIDI Keyboards",
    group: "Art, Books & Music",
    path: "Musical Instruments & Gear > Pro Audio Equipment > Synthesizers",
  },

  // 7. Home, Garden & Crafts
  {
    id: "11700",
    name: "Home & Garden",
    group: "Home, Garden & Crafts",
    path: "Home & Garden",
  },
  {
    id: "25863",
    name: "Patio & Garden Furniture",
    group: "Home, Garden & Crafts",
    path: "Home & Garden > Yard, Garden & Outdoor Living > Patio & Garden Furniture",
  },
  {
    id: "20667",
    name: "Small Kitchen Appliances",
    group: "Home, Garden & Crafts",
    path: "Home & Garden > Kitchen, Dining & Bar > Small Kitchen Appliances",
  },
  {
    id: "20625",
    name: "Kitchen, Dining & Bar",
    group: "Home, Garden & Crafts",
    path: "Home & Garden > Kitchen, Dining & Bar",
  },
  {
    id: "20444",
    name: "Bedding",
    group: "Home, Garden & Crafts",
    path: "Home & Garden > Bedding",
  },
  {
    id: "20697",
    name: "Lamps, Lighting & Ceiling Fans",
    group: "Home, Garden & Crafts",
    path: "Home & Garden > Lamps, Lighting & Ceiling Fans",
  },
  {
    id: "3244",
    name: "Hand Tools",
    group: "Home, Garden & Crafts",
    path: "Home & Garden > Tools & Workshop Equipment > Hand Tools",
  },
  {
    id: "870",
    name: "Pottery & Glass",
    group: "Home, Garden & Crafts",
    path: "Pottery & Glass",
  },
  {
    id: "14339",
    name: "Crafts",
    group: "Home, Garden & Crafts",
    path: "Crafts",
  },

  // 8. Health, Baby, Pets & Sports
  {
    id: "26395",
    name: "Health & Beauty",
    group: "Lifestyle, Baby & Pets",
    path: "Health & Beauty",
  },
  {
    id: "2984",
    name: "Baby",
    group: "Lifestyle, Baby & Pets",
    path: "Baby",
  },
  {
    id: "1281",
    name: "Pet Supplies",
    group: "Lifestyle, Baby & Pets",
    path: "Pet Supplies",
  },
  {
    id: "888",
    name: "Sporting Goods",
    group: "Lifestyle, Baby & Pets",
    path: "Sporting Goods",
  },
  {
    id: "177831",
    name: "Bicycles",
    group: "Lifestyle, Baby & Pets",
    path: "Sporting Goods > Cycling > Bicycles",
  },
  {
    id: "115280",
    name: "Golf Clubs",
    group: "Lifestyle, Baby & Pets",
    path: "Sporting Goods > Golf > Golf Clubs & Equipment > Golf Clubs",
  },
  {
    id: "1492",
    name: "Fishing",
    group: "Lifestyle, Baby & Pets",
    path: "Sporting Goods > Fishing",
  },
  {
    id: "36119",
    name: "Camping Tents",
    group: "Lifestyle, Baby & Pets",
    path: "Sporting Goods > Camping & Hiking > Tents & Canopies > Camping Tents",
  },

  // 9. Business, Motors & Services
  {
    id: "12576",
    name: "Business & Industrial",
    group: "Business, Motors & Services",
    path: "Business & Industrial",
  },
  {
    id: "6028",
    name: "eBay Motors Parts & Accessories",
    group: "Business, Motors & Services",
    path: "eBay Motors > Parts & Accessories",
  },
  {
    id: "316",
    name: "Specialty Services",
    group: "Business, Motors & Services",
    path: "Specialty Services",
  },
  {
    id: "172008",
    name: "Gift Cards & Coupons",
    group: "Business, Motors & Services",
    path: "Gift Cards & Coupons",
  },
  {
    id: "99",
    name: "Everything Else",
    group: "Business, Motors & Services",
    path: "Everything Else",
  },
];

export const EBAY_US_CATEGORY_GROUPS: string[] = Array.from(
  new Set(EBAY_US_CATEGORIES.map((c) => c.group)),
);

export function findEbayCategory(categoryName: string): EbayCategoryEntry | undefined {
  const norm = categoryName.trim().toLowerCase();
  if (!norm) return undefined;
  return EBAY_US_CATEGORIES.find(
    (c) => c.name.toLowerCase() === norm || c.id === norm,
  );
}
