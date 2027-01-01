// [LAYER: UI]
// Playable Browser Games & Interactive Micro-Apps pSEO engine (/play & /play/:category) for player & indie developer acquisition.

interface PseoPlayCategory {
  slug: string;
  badge: string;
  name: string;
  title: string;
  h1: string;
  subtitle: string;
  metaDescription: string;
  verdictTldr: string;
  discoverQuery: string;
  techStack: string[];
  playerPerks: string[];
  developerPerks: string[];
  faqs: Array<{ question: string; answer: string }>;
  keywords: string[];
}

export const PSEO_PLAY_CATEGORIES: PseoPlayCategory[] = [
  {
    slug: "3d-webgl-games",
    badge: "3D & THREE.JS BROWSER GAMES",
    name: "3D & WebGL Browser Games",
    title: "Play 3D Three.js & WebGL Browser Games Instantly — No Download | GALX",
    h1: "Play 3D Three.js & WebGL browser games right now — zero install",
    subtitle:
      "Jump straight into indie 3D worlds, WebGL sandboxes, and interactive Three.js experiences running natively inside GALX's capability-sandboxed browser viewport.",
    metaDescription:
      "Play instant 3D Three.js & WebGL browser games on GALX with zero download. Sign up free to save unlocks, support indie devs directly, or publish your own 3D game at 0%–2% fees.",
    verdictTldr:
      "GALX lets players launch capability-sandboxed 3D Three.js and WebGL games directly in any modern browser with zero installer bloat—while indie developers keep 98%–100% of direct Stripe unlocks instead of 30% app-store cuts.",
    discoverQuery: "3d",
    techStack: ["Three.js", "WebGL 2", "WebGPU", "WebAssembly (WASM)", "CSP Sandbox"],
    playerPerks: [
      "Zero desktop installers, zero sketchy executables—every build runs inside strict browser CSP isolation",
      "Try free playable builds immediately or unlock full supporter editions via Apple Pay / Stripe",
      "Access game soundtracks, lore eBooks, and studio merch under one player account",
    ],
    developerPerks: [
      "Keep 98% ($0 Starter) to 100% ($79 Studio) of direct player unlocks",
      "Signed buyer entitlement tokens with automatic Stripe webhook verification",
      "Organic player discovery on /discover/apps + custom domain SEO & llms.txt",
    ],
    faqs: [
      { question: "Do I need to download or install software to play 3D games on GALX?", answer: "No. Every 3D Three.js and WebGL micro-app runs directly inside your desktop or mobile browser with zero download." },
      { question: "Are browser games on GALX safe to run?", answer: "Yes. GALX executes every micro-app inside a capability-scoped Content Security Policy (CSP) sandbox with strict origin isolation." },
      { question: "How do indie developers publish a Three.js or Unity WebGL game?", answer: "Sign up free on GALX, open `/console/microapps/new`, upload your HTML5/WASM/Three.js bundle, and set free demo or paid unlock tiers." },
    ],
    keywords: ["play 3d browser games", "threejs games online free", "webgl browser games no download", "host threejs game"],
  },
  {
    slug: "arcade-wasm-games",
    badge: "ARCADE & WEBASSEMBLY GAMES",
    name: "Arcade & WASM Browser Games",
    title: "Play Fast Arcade & WebAssembly (WASM) Browser Games Online | GALX",
    h1: "Instant-load arcade & WebAssembly browser games you can play in seconds",
    subtitle:
      "Near-native 60fps Rust, C++, Godot HTML5, and WebAssembly arcade games—click play in your browser with zero ads, zero trackers, and direct indie studio support.",
    metaDescription:
      "Play 60fps indie arcade & WebAssembly (WASM) browser games on GALX with zero ad spam. Sign up free to unlock full editions or publish your own HTML5/WASM game at 0%–2% fees.",
    verdictTldr:
      "GALX delivers fast-loading Rust/WASM, Canvas, and Godot HTML5 arcade games directly from Cloudflare's edge with zero intrusive ad overlays—connecting players directly to indie studios.",
    discoverQuery: "arcade",
    techStack: ["WebAssembly (WASM)", "Rust / macroquad", "Godot HTML5", "HTML5 Canvas", "Edge CDN"],
    playerPerks: [
      "60fps WebAssembly performance directly in Chrome, Safari, Firefox, and mobile browsers",
      "Zero popup ad farms or pay-to-win loot boxes—buy once or support creators directly",
      "Instant access across devices with your GALX buyer account",
    ],
    developerPerks: [
      "Upload Rust/WASM, Phaser, or Godot web exports in under 5 minutes",
      "Bundle full-game unlocks with lossless chiptune OSTs and physical collector cartridges",
      "0%–2% direct fee vs. 15%–30% native app-store commissions",
    ],
    faqs: [
      { question: "Can I play WebAssembly games on mobile Safari and Chrome?", answer: "Yes. All GALX browser micro-apps run on standard mobile and desktop WebAssembly/HTML5 runtimes." },
      { question: "Are there free-to-play arcade games on GALX?", answer: "Yes. Creators publish both free-to-play games/demos and paid supporter editions on `/discover/apps`." },
      { question: "Can developers bundle chiptune soundtracks with their arcade game?", answer: "Yes. GALX's unified cart bundles playable browser games, persistent HD audio streaming, and physical merch." },
    ],
    keywords: ["play wasm games online", "indie arcade browser games", "godot html5 games", "ad free browser games"],
  },
  {
    slug: "strategy-tcg-games",
    badge: "STRATEGY, PUZZLE & CARD GAMES",
    name: "Strategy, Puzzle & Card Games",
    title: "Play Strategy, Deckbuilder & TCG Browser Games Online — No Install | GALX",
    h1: "Strategy, puzzle, deckbuilder & tabletop companion apps in your browser",
    subtitle:
      "Play indie deckbuilders, tactical puzzles, and interactive TCG deck utilities directly online—and shop physical singles from independent card shops in the same ecosystem.",
    metaDescription:
      "Play indie strategy, puzzle, and deckbuilder browser games on GALX with zero downloads. Plus browse independent TCG shops and tabletop companion micro-apps.",
    verdictTldr:
      "GALX unites browser-playable strategy games, deckbuilders, and tabletop RPG utilities with independent TCG card storefronts—giving strategy players one home to play, collect, and support indie designers.",
    discoverQuery: "strategy",
    techStack: ["TypeScript", "WebAssembly", "Canvas / SVG", "Signed Entitlements"],
    playerPerks: [
      "Play deep strategy, puzzle, and card games in short sessions from any browser",
      "Discover companion deck trackers, dice rollers, and tabletop campaign tools",
      "Shop verified independent TCG shops on GALX /discover with zero markup",
    ],
    developerPerks: [
      "Sell digital deckbuilders alongside printed playmats, physical cards, and PDF rulebooks",
      "Sell digital DLC packs, physical collector merch, and member perks in the same storefront",
      "Keep 98%–100% of direct sales with Stripe Connect Express payouts",
    ],
    faqs: [
      { question: "Can tabletop designers sell both a playable browser companion app and physical cards?", answer: "Yes. GALX supports unified carts combining playable browser micro-apps, PDF rulebooks, and physical tabletop boxes or TCG singles." },
      { question: "Do players need an account to browse strategy micro-apps?", answer: "Anyone can browse `/discover/apps` freely; signing up free lets you unlock paid titles, save library access, and follow indie studios." },
      { question: "Can studios sell digital DLC bundles and physical merch alongside browser games?", answer: "Yes. Playable browser games, downloadable DLC packs, and physical merch all share one unified cart at $0 extra." },
    ],
    keywords: ["browser strategy games no download", "indie deckbuilder browser game", "tcg companion web app", "play puzzle games online"],
  },
  {
    slug: "audio-music-tools",
    badge: "BROWSER SYNTHS & AUDIO TOOLS",
    name: "Browser Synths & Music Micro-Apps",
    title: "Play Interactive Browser Synths, Drum Machines & Audio Micro-Apps | GALX",
    h1: "Play WebAudio synths, sequencers & beat tools right in your browser",
    subtitle:
      "Launch indie WebAudio synthesizers, loop sequencers, and MIDI tools instantly—paired with lossless sample packs, stems, and persistent HD album streaming.",
    metaDescription:
      "Launch interactive WebAudio synthesizers, drum machines, and audio micro-apps on GALX. Sign up free to unlock indie synth tools, stems, and lossless sample packs at 0%–2% fees.",
    verdictTldr:
      "Audio developers and musicians publish zero-install WebAudio/WASM synthesizers and drum machines on GALX alongside lossless sample packs and vinyl—keeping 98%–100% of direct revenue.",
    discoverQuery: "audio",
    techStack: ["WebAudio API", "AudioWorklet", "WebMIDI", "WASM DSP"],
    playerPerks: [
      "Jam on browser-based synthesizers and drum machines with zero VST installer hassle",
      "Unlock full preset banks, WAV stems, and lossless albums from the same creator",
      "Continuous playback with GALX's persistent HD MusicPlayerDock",
    ],
    developerPerks: [
      "Monetize WebAudio/WASM DSP tools without 15%–30% plugin marketplace cuts",
      "Bundle interactive browser tools with sample packs, DAW templates, and paid feedback DMs",
      "Direct Stripe Connect payouts across 40+ countries",
    ],
    faqs: [
      { question: "Do WebAudio synths on GALX work without installing a VST plugin?", answer: "Yes. WebAudio and WASM DSP micro-apps run directly inside your browser sandbox with low-latency audio output." },
      { question: "Can musicians sell sample packs and browser tools in the same cart?", answer: "Yes. Interactive micro-apps, ZIP sample packs, lossless albums, and merch check out together." },
      { question: "What fee does GALX take on audio micro-app sales?", answer: "2% on $0/mo Starter down to 0% on $79/mo Studio for direct storefront sales." },
    ],
    keywords: ["browser synthesizer online", "webaudio micro apps", "sell audio tools online", "interactive drum machine web"],
  },
  {
    slug: "creative-ai-micro-apps",
    badge: "CREATIVE & AI MICRO-APPS",
    name: "Creative, Design & AI Micro-Apps",
    title: "Use & Sell Interactive Creative, Shader & AI Browser Micro-Apps | GALX",
    h1: "Run generative art, shader toys & AI-powered micro-apps in your browser",
    subtitle:
      "Explore indie design utilities, GLSL shader playgrounds, and lightweight AI workflow tools—built by independent creators and powered by zero-bloat web runtimes.",
    metaDescription:
      "Run and monetize interactive design tools, GLSL shaders, and AI browser micro-apps on GALX. Instant Stripe unlocks, signed entitlements, and 0%–2% direct fees.",
    verdictTldr:
      "GALX turns single-purpose creative utilities, shader playgrounds, and AI micro-apps into instant-checkout web products—giving makers Stripe monetization, buyer entitlements, and GALXAI edge inference.",
    discoverQuery: "creative",
    techStack: ["GLSL Shaders", "Canvas / WebGL", "TypeScript", "GALXAI Edge API"],
    playerPerks: [
      "Use focused creative utilities without bloated $60/month SaaS subscriptions",
      "Unlock pro export modes or lifetime access via one-click Stripe Checkout",
      "Safe sandboxed execution with transparent data-safety disclosures",
    ],
    developerPerks: [
      "Skip building auth, billing, webhook revocation, and storefronts from scratch",
      "Combine paid browser tools with Figma/Blender asset packs and tutorials",
      "Pair with GALXAI federated inference (30%–70% JoyRide™ reuse savings)",
    ],
    faqs: [
      { question: "Can solo developers monetize a single HTML5/React utility tool on GALX?", answer: "Yes. Package your interactive web tool, upload via the Micro-Apps wizard, and start collecting direct Stripe payments in minutes." },
      { question: "Does GALX handle subscription access and refund revocation automatically?", answer: "Yes. Verified Stripe webhooks grant signed entitlements on checkout and revoke access automatically on refund or dispute." },
      { question: "Can creative micro-apps pair with digital asset downloads?", answer: "Yes. Sell interactive generators alongside downloadable presets, fonts, brushes, or 3D meshes in one storefront." },
    ],
    keywords: ["sell web micro apps", "browser creative tools", "monetize ai micro app", "glsl shader playground"],
  },
  {
    slug: "community-interactive-apps",
    badge: "COMMUNITY & CREATOR EXPERIENCES",
    name: "Community & Interactive Creator Apps",
    title: "Interactive Fan Experiences, Drops & Playable Creator Worlds | GALX",
    h1: "Interactive fan experiences, playable album worlds & member-only apps",
    subtitle:
      "Step inside interactive creator hubs combining playable browser rooms, gated supporter feeds, digital releases, and direct collector drops.",
    metaDescription:
      "Discover interactive fan worlds, playable album experiences, and member-gated micro-apps on GALX. Sign up free to join creator communities or launch your own hub.",
    verdictTldr:
      "Creators go beyond static link-in-bio pages by publishing playable browser experiences gated for members, paired with live events, Paid DMs, and physical merch drops on GALX.",
    discoverQuery: "interactive",
    techStack: ["HTML5 / Three.js", "Subscriber Gating", "NFC Bio Links", "Stripe Connect"],
    playerPerks: [
      "Explore interactive artist worlds, album listening rooms, and fan challenges in-browser",
      "Unlock member-only drops, digital releases, and direct creator messages in one account",
      "Zero algorithmic feed throttling—direct access to your favorite creators",
    ],
    developerPerks: [
      "Gate playable micro-apps exclusively for recurring storefront subscribers",
      "Pair interactive web drops with NFC tap-to-shop cards at live events",
      "Keep 98%–100% of membership and drop revenue",
    ],
    faqs: [
      { question: "Can I gate a playable interactive experience behind a fan membership?", answer: "Yes. Combine GALX Micro-Apps with recurring membership tiers and direct subscriber messaging." },
      { question: "Does GALX work smoothly on mobile phones via NFC or QR codes?", answer: "Yes. Every storefront includes mobile-first `/bio` and `/apps` routes optimized for instant NFC/QR tap-to-play." },
      { question: "How do I sign up to play and follow creators?", answer: "Create a free GALX account in 30 seconds to play, follow storefronts, save favorites, or launch your own hub." },
    ],
    keywords: ["interactive creator experiences", "playable fan club website", "member only browser apps", "indie creator worlds"],
  },
  {
    slug: "puzzle-logic-browser-games",
    badge: "PUZZLE & DAILY LOGIC",
    name: "Puzzle, Daily Word & Logic Browser Games",
    title: "Play Free Puzzle, Logic & Daily Brain-Teaser Browser Games | GALX",
    h1: "Play indie puzzle, roguelike logic & daily brain-teaser browser games",
    subtitle:
      "Jump straight into handcrafted daily puzzles, grid logic challenges, nonograms, and minimalist roguelikes—instant play in any desktop or mobile browser.",
    metaDescription:
      "Play free indie puzzle, daily word, nonogram, and roguelike logic games in your browser with zero ads or downloads on GALX. Sign up free to play or publish.",
    verdictTldr:
      "Players enjoy ad-free daily logic and indie puzzle games directly in a sandboxed browser tab, while puzzle creators monetize hint packs, archive unlocks, and supporter clubs at 0%–2% direct fees.",
    discoverQuery: "puzzle",
    techStack: ["HTML5 Canvas", "SVG / React", "Local Progress", "Signed Unlocks"],
    playerPerks: [
      "Zero pop-up video ads or sketchy app-store trackers between puzzles",
      "Instant mobile and desktop play with keyboard & touch controls",
      "Support indie puzzle designers directly with one-click full-archive unlocks",
    ],
    developerPerks: [
      "Ship daily puzzles or full puzzle packs without Apple/Google 30% fees",
      "Sell physical puzzle books, zines, and digital archives in one cart",
      "Deliver subscriber-only bonus puzzles via recurring Memberships + Micro-Apps",
    ],
    faqs: [
      { question: "Can I play puzzle games on GALX on my phone without installing an app?", answer: "Yes. All GALX puzzle micro-apps run directly in Safari, Chrome, and Firefox with touch-friendly controls." },
      { question: "How do indie puzzle creators monetize free daily games on GALX?", answer: "Offer today's puzzle free and sell full archive unlocks, level packs, or recurring supporter memberships at 0%–2% direct fees." },
      { question: "Are GALX puzzle games ad-free?", answer: "Yes. GALX does not inject third-party ad networks around creator micro-apps." },
    ],
    keywords: ["play puzzle games in browser", "daily logic browser games", "ad free indie puzzle games", "sell html5 puzzle game"],
  },
  {
    slug: "multiplayer-party-browser-games",
    badge: "MULTIPLAYER & PARTY",
    name: "Multiplayer, Co-Op & Party Browser Games",
    title: "Play Instant Multiplayer & Party Browser Games With Friends | GALX",
    h1: "Instant-join multiplayer, trivia & tabletop party browser games",
    subtitle:
      "Share one link and start playing party trivia, social deduction, co-op board games, and tabletop VTT sessions right in the browser—no installs required.",
    metaDescription:
      "Play instant-join multiplayer, co-op, trivia, and tabletop party games in your browser on GALX. Zero downloads—share a link and play, or publish your studio game.",
    verdictTldr:
      "Friends join party and tabletop games with a single browser URL instead of asking everyone to download a 2 GB client—while studios sell expansion decks and host passes at 0%–2% direct fees.",
    discoverQuery: "multiplayer",
    techStack: ["WebSockets / WebRTC", "HTML5 / Canvas", "Mobile Friendly", "Host Passes"],
    playerPerks: [
      "Everyone joins from laptop or phone with one link—zero account friction for guests",
      "Play trivia, social deduction, and tabletop sessions anywhere",
      "Unlock expansion packs directly from the studio that built the game",
    ],
    developerPerks: [
      "Monetize host-only passes, cosmetic packs, or custom deck expansions",
      "Bundle physical tabletop card decks with digital companion apps",
      "Keep 98%–100% of direct sales with instant Stripe Connect payouts",
    ],
    faqs: [
      { question: "Do all friends need to install software to play browser party games on GALX?", answer: "No. GALX micro-apps launch directly inside standard desktop and mobile browsers via a single URL." },
      { question: "Can studios sell host passes or expansion packs for party games?", answer: "Yes. Sell one-time host unlocks, DLC packs, or recurring game-night memberships with Stripe Connect." },
      { question: "Can tabletop creators bundle physical board games with digital companions?", answer: "Yes. GALX unifies physical shipping, local pickup, and digital micro-app access in a single cart." },
    ],
    keywords: ["multiplayer browser games with friends", "party browser games no download", "tabletop web games", "sell browser party game"],
  },
  {
    slug: "retro-pixel-indie-games",
    badge: "RETRO PIXEL & CHIPTUNE",
    name: "Retro Pixel-Art & Chiptune Indie Games",
    title: "Play Retro Pixel-Art, PICO-8 & Chiptune Indie Browser Games | GALX",
    h1: "Play crisp retro pixel-art, fantasy-console & chiptune indie games",
    subtitle:
      "Discover pixel-perfect platformers, shmups, dungeon crawlers, and fantasy-console exports running smoothly at 60fps in your browser with lossless OSTs.",
    metaDescription:
      "Play retro pixel-art, fantasy-console, and chiptune indie games directly in your browser on GALX. Zero install, gamepad support, and 0%–2% fees for indie devs.",
    verdictTldr:
      "Retro indie developers publish pixel-art HTML5/WASM exports alongside lossless chiptune soundtracks and physical manuals/zines—keeping 98%–100% of direct revenue.",
    discoverQuery: "pixel",
    techStack: ["Pixel Canvas", "WebAssembly", "Gamepad API", "Chiptune Audio"],
    playerPerks: [
      "Crisp nearest-neighbor pixel rendering with keyboard and controller support",
      "Stream official chiptune soundtracks in the persistent GALX audio player",
      "Collect digital manuals, zines, and limited physical merch straight from the dev",
    ],
    developerPerks: [
      "Export from Godot, PICO-8, GB Studio, Pico/WASM, or custom JS directly to GALX",
      "Bundle game + FLAC OST + PDF instruction manual in one storefront",
      "Escape 30% console/app-store cuts and pay 0%–2% direct fees",
    ],
    faqs: [
      { question: "Can I publish Godot, GB Studio, or fantasy-console HTML5 exports on GALX?", answer: "Yes. Any self-contained HTML5/WASM game bundle can be uploaded and played directly inside the GALX sandbox." },
      { question: "Do retro browser games on GALX support USB/Bluetooth controllers?", answer: "Yes. Games utilizing the browser Gamepad API work seamlessly inside GALX's playable viewport." },
      { question: "Can I sell my chiptune soundtrack alongside my pixel game?", answer: "Yes. Upload lossless albums to the persistent MusicPlayerDock and bundle them with your game." },
    ],
    keywords: ["retro pixel browser games", "play pixel art indie games online", "chiptune indie games", "godot html5 game store"],
  },
  {
    slug: "educational-coding-sandboxes",
    badge: "LEARNING & CODE SANDBOXES",
    name: "Interactive Learning, Math & Coding Sandboxes",
    title: "Interactive Coding, Math & Visual Learning Sandboxes in Browser | GALX",
    h1: "Interactive coding, shader, SQL & visual STEM sandboxes in-browser",
    subtitle:
      "Learn by doing inside live interactive browser playgrounds—coding challenges, visual math labs, language drills, and technical eBook companions.",
    metaDescription:
      "Explore interactive coding, math, shader, and visual STEM sandboxes running live in your browser on GALX. Pair interactive labs with EPUB/PDF guides at 0%–2% fees.",
    verdictTldr:
      "Technical educators combine interactive browser sandboxes with GALX's built-in EPUB/PDF reader and memberships—replacing fragmented course SaaS stacks at 0%–2% direct fees.",
    discoverQuery: "sandbox",
    techStack: ["WebAssembly", "HTML5 / Canvas", "EPUB/PDF Reader", "Memberships"],
    playerPerks: [
      "Run code, tweak parameters, and solve visual exercises instantly with zero local setup",
      "Read companion technical handbooks directly in the GALX EPUB/PDF browser reader",
      "Unlock lifetime access or cohort memberships directly from independent educators",
    ],
    developerPerks: [
      "Bundle interactive playgrounds + EPUB handbooks + live workshop tickets in one store",
      "Replace $99–$299/mo course platforms with $0–$79/mo all-in-one pricing",
      "Built-in SEO, Schema JSON-LD, and llms.txt attract organic learners",
    ],
    faqs: [
      { question: "Can technical authors pair an interactive coding sandbox with an EPUB book?", answer: "Yes. Sell interactive micro-apps alongside EPUB/PDF books and video walkthroughs inside one unified GALX storefront." },
      { question: "Is it safe to run student coding sandboxes in the browser?", answer: "Yes. GALX executes micro-apps inside strict capability-scoped CSP sandboxes with zero access to host session cookies." },
      { question: "How do GALX fees compare to Teachable, Kajabi, or Gumroad?", answer: "GALX starts at $0/mo (2% direct fee) down to 0% on Studio ($79/mo)—eliminating Gumroad's 10% cut and $149+/mo course SaaS markups." },
    ],
    keywords: ["interactive coding sandbox browser", "visual math browser playground", "sell interactive coding course", "stem micro apps"],
  },
];

const PSEO_PLAY_BY_SLUG = new Map<string, PseoPlayCategory>(
  PSEO_PLAY_CATEGORIES.map((c) => [c.slug, c]),
);

export function getPseoPlayCategory(slug: string): PseoPlayCategory | null {
  return PSEO_PLAY_BY_SLUG.get(slug.trim().toLowerCase()) ?? null;
}
