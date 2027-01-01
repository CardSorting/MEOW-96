// [LAYER: UI]
// Indie Game Engine & Web Runtime Publishing pSEO Hub (/engines & /engines/:engine) driving developer supply -> player signup flywheel.

interface PseoEngineGuide {
  slug: string;
  engineName: string;
  badge: string;
  title: string;
  h1: string;
  subtitle: string;
  metaDescription: string;
  verdictTldr: string;
  exportTarget: string;
  exportSteps: Array<{ title: string; detail: string }>;
  runtimeNotes: string[];
  relatedPlayCategorySlug: string;
  faqs: Array<{ question: string; answer: string }>;
  keywords: string[];
}

export const PSEO_ENGINES: PseoEngineGuide[] = [
  {
    slug: "godot-html5",
    engineName: "Godot 4 HTML5 / WASM",
    badge: "GODOT 4 · WEB EXPORT",
    title: "Host & Monetize Godot 4 HTML5 / WASM Games Online (0%–2% Fees) | GALX",
    h1: "Publish & sell Godot 4 HTML5/WASM browser games directly with Stripe",
    subtitle:
      "Export your Godot 4 web build, upload to GALX's capability-sandboxed micro-app runtime, and keep 98%–100% of direct game unlocks, OSTs, and collector editions.",
    metaDescription:
      "Host and monetize Godot 4 HTML5 & WebAssembly games in-browser on GALX with signed Stripe unlocks, OST streaming, /discover/apps traffic, and 0%–2% direct fees.",
    verdictTldr:
      "Export Godot 4 with Single-Threaded WebAssembly enabled, upload your bundle to `/store/:slug/apps`, and sell full unlocks + soundtracks at 0%–2% direct fees instead of Steam's 30% cut.",
    exportTarget: "Godot 4.3+ Web Export (Single-Thread WASM recommended for universal Safari/Chrome compatibility)",
    exportSteps: [
      { title: "Configure Godot Web Export Preset", detail: "Select the Web export preset and disable Thread Support unless SharedArrayBuffer is strictly needed so your game launches smoothly on iOS Safari and every desktop browser." },
      { title: "Package index.html + .wasm + .pck", detail: "Verify relative asset paths so the self-contained export boots cleanly inside an isolated sandbox." },
      { title: "Upload in Console -> Micro-Apps Wizard", detail: "Set free playable demo mode or paid Stripe entitlement pricing and attach cover art + gameplay tags." },
      { title: "Opt into /discover/apps & bundle your OST", detail: "Players discover and launch your game directly in-browser while buying your lossless OST and zines in the same cart." },
    ],
    runtimeNotes: [
      "Single-thread Godot 4.3+ WASM boots cleanly across Chrome, Firefox, Edge, and mobile Safari",
      "Gamepad API works inside GALX's playable viewport for controller-friendly platformers & shmups",
      "Signed buyer entitlement tokens automatically revoke on Stripe refund or dispute webhooks",
    ],
    relatedPlayCategorySlug: "arcade-wasm-games",
    faqs: [
      { question: "Should I use Godot 4 single-threaded Web export on GALX?", answer: "Yes. Godot 4.3+'s single-threaded WASM export avoids cross-origin isolation quirks on embedded mobile browsers while delivering fast 60fps gameplay." },
      { question: "How much more revenue do Godot developers keep on GALX vs. Steam?", answer: "Direct sales carry 0%–2% on GALX versus Steam's 30% cut—saving up to $14,000+ per year on $50,000 in sales." },
      { question: "Can players try a free Godot demo before unlocking the full game?", answer: "Yes. Publish a free demo micro-app alongside your paid full edition or supporter membership tier." },
    ],
    keywords: ["host godot html5 game", "sell godot web game stripe", "godot 4 wasm hosting", "itch io alternative for godot"],
  },
  {
    slug: "unity-webgl",
    engineName: "Unity WebGL",
    badge: "UNITY · WEBGL",
    title: "Host & Sell Unity WebGL Browser Games Directly (Zero 30% Store Cut) | GALX",
    h1: "Host & monetize Unity WebGL builds directly in your own game storefront",
    subtitle:
      "Distribute Brotli/Gzip-compressed Unity WebGL games from Cloudflare's edge with instant browser play, Stripe Connect payouts, and 0%–2% direct fees.",
    metaDescription:
      "Host and sell Unity WebGL browser games on GALX with Cloudflare edge delivery, signed Stripe unlocks, zero 30% app-store fees, and built-in /discover/apps player traffic.",
    verdictTldr:
      "Build your Unity WebGL bundle with Decompression Fallback enabled, publish straight to your Ciné Noir GALX studio storefront, and monetize full unlocks, DLC, and OSTs at 0%–2% direct fees.",
    exportTarget: "Unity WebGL Build (Brotli / Gzip with Decompression Fallback enabled)",
    exportSteps: [
      { title: "Enable WebGL Compression + Decompression Fallback", detail: "In Unity Player Settings -> Publishing Settings, enable Brotli or Gzip with Decompression Fallback for fast loading across all browsers." },
      { title: "Verify Responsive Canvas Template", detail: "Use a full-viewport responsive canvas template so your Unity game scales cleanly inside desktop and tablet viewports." },
      { title: "Upload to GALX Micro-Apps Studio", detail: "Publish as a free playable demo or paid Stripe unlock with zero platform review queue." },
      { title: "Capture Players & Sell Merch Together", detail: "Combine game unlocks, supporter tiers, artbooks, and merch inside one unified cart." },
    ],
    runtimeNotes: [
      "Cloudflare R2 + edge caching accelerates large WebGL `.data` and `.wasm` asset downloads worldwide",
      "Strict CSP capability sandboxing protects players—no unsigned desktop `.exe` warnings",
      "4.5% flat discovery fee if players find your Unity build organically via `/discover/apps`",
    ],
    relatedPlayCategorySlug: "3d-webgl-games",
    faqs: [
      { question: "Does GALX charge a runtime install fee or 30% platform cut on Unity WebGL games?", answer: "No. GALX charges 2% on $0/mo Starter down to 0% on $79/mo Studio for direct storefront sales." },
      { question: "Can Unity studios gate full WebGL builds behind a paid membership?", answer: "Yes. Connect recurring membership tiers directly to your playable micro-apps and devlog feed." },
      { question: "How fast are Unity WebGL builds delivered globally?", answer: "Builds are stored on Cloudflare R2 and served across Cloudflare's global edge network." },
    ],
    keywords: ["host unity webgl game", "sell unity webgl game online", "monetize unity browser game", "unity webgl storefront stripe"],
  },
  {
    slug: "threejs-webgl",
    engineName: "Three.js & WebGL / WebGPU",
    badge: "THREE.JS · 3D WEB",
    title: "Monetize Three.js, React Three Fiber & 3D WebGL Experiences | GALX",
    h1: "Sell interactive Three.js, React Three Fiber & 3D WebGL games & tools",
    subtitle:
      "Turn Three.js worlds, 3D configurators, interactive art exhibitions, and WebGL mini-games into direct Stripe revenue with zero download friction and 0%–2% fees.",
    metaDescription:
      "Publish and monetize Three.js, React Three Fiber, and 3D WebGL browser games and creative tools on GALX with instant play, signed unlocks, and 0%–2% direct fees.",
    verdictTldr:
      "Bundle your Vite + Three.js or React Three Fiber build into a self-contained static export, upload to GALX Micro-Apps, and monetize interactive 3D worlds, shader tools, and downloadable 3D assets in one store.",
    exportTarget: "Vite / esbuild static HTML5 + Three.js / React Three Fiber / WebGPU bundle",
    exportSteps: [
      { title: "Build with Relative Asset Base (`base: './'`)", detail: "Configure Vite or esbuild with `base: './'` so textures, `.glb`/`.gltf` models, and shaders resolve cleanly inside the sandbox." },
      { title: "Optimize GLB Meshes & Draco Compression", detail: "Keep initial scene payloads lean for sub-2-second interactive first paint on mobile and desktop." },
      { title: "Upload to Your Ciné Noir GALX Storefront", detail: "Publish free interactive 3D previews or paid full unlocks backed by Stripe Connect." },
      { title: "Cross-Sell 3D Models, Shaders & Source Packs", detail: "Sell downloadable `.blend`/`.glb` asset packs alongside your live playable 3D experience." },
    ],
    runtimeNotes: [
      "Full WebGL2 / GPU acceleration inside capability-sandboxed browser iframes",
      "Ideal for interactive album worlds, 3D browser games, GLSL shader labs, and architectural showcases",
      "Pair live 3D apps with downloadable GLB packs or paid source-code licenses in one cart",
    ],
    relatedPlayCategorySlug: "3d-webgl-games",
    faqs: [
      { question: "Can I sell both a playable Three.js app and downloadable 3D model files?", answer: "Yes. Sell interactive browser micro-apps alongside ZIP/GLB digital downloads in one unified checkout." },
      { question: "Does Three.js run smoothly on mobile browsers on GALX?", answer: "Yes. Responsive viewports support touch orbit/joystick controls on iOS and Android browsers." },
      { question: "How do I get players to discover my Three.js project?", answer: "Opt into GALX `/discover/apps` and `/play/3d-webgl-games` for organic player discovery at a flat 4.5% fee." },
    ],
    keywords: ["monetize threejs game", "sell react three fiber app", "host threejs webgl game", "3d browser game store"],
  },
  {
    slug: "rust-wasm",
    engineName: "Rust, Bevy & Macroquad WASM",
    badge: "RUST · WEBASSEMBLY",
    title: "Host & Monetize Rust, Bevy & WebAssembly (WASM) Browser Apps | GALX",
    h1: "Publish & sell Rust, Bevy & WebAssembly (WASM) games & tools online",
    subtitle:
      "Ship blazing-fast `wasm-bindgen`, Bevy, Macroquad, or egui browser builds directly to players and users on GALX's Rust-powered platform at 0%–2% direct fees.",
    metaDescription:
      "Deploy and sell Rust, Bevy, Macroquad, and WebAssembly (WASM) browser games and tools on GALX with instant play, signed Stripe entitlements, and 0%–2% direct fees.",
    verdictTldr:
      "Compile your Rust/Bevy/egui app with `wasm-pack` or `trunk build --release`, upload the bundle to GALX Micro-Apps, and monetize native-speed browser software and games with Stripe Connect at 0%–2% fees.",
    exportTarget: "Rust `wasm32-unknown-unknown` (`trunk` / `wasm-bindgen` / `wasm-opt -Oz`)",
    exportSteps: [
      { title: "Compile Optimized Release WASM", detail: "Build for `wasm32-unknown-unknown` using `trunk build --release` or `wasm-pack` and shrink binaries with `wasm-opt -Oz`." },
      { title: "Bundle Loader HTML + JS + `.wasm`", detail: "Keep relative paths cleanly self-contained with zero external CDN dependencies." },
      { title: "Upload & Gate With Signed Stripe Entitlements", detail: "Offer free trials or paid full unlocks backed by HMAC-verified Stripe webhook reconciliation." },
      { title: "Publish Devlogs & Source Editions", detail: "Sell supporter source-access memberships, technical eBooks, and direct updates via Paid DMs." },
    ],
    runtimeNotes: [
      "Native-speed 60fps execution for Bevy games, audio DSP synths, CAD/graphics utilities, and compilers",
      "Zero native code-signing certificates (macOS notarization / Windows SmartScreen) needed to reach users",
      "Pairs naturally with GALXAI's Rust edge inference gateway for AI-assisted WASM apps",
    ],
    relatedPlayCategorySlug: "arcade-wasm-games",
    faqs: [
      { question: "Can I monetize non-game Rust WASM developer tools or audio synths on GALX?", answer: "Yes. GALX Micro-Apps supports both games and interactive creative/DSP/developer WASM utilities." },
      { question: "Do players have to trust an unsigned binary to try my Rust game?", answer: "No. WebAssembly executes inside the browser sandbox + GALX CSP isolation—zero OS security prompts." },
      { question: "What are GALX's platform fees for selling Rust WASM builds?", answer: "2% on $0/mo Starter, 1% on Global ($9/mo), 0.5% on Growth ($29/mo), and 0% on Studio ($79/mo)." },
    ],
    keywords: ["sell rust wasm game", "host bevy webassembly game", "monetize webassembly app stripe", "publish rust browser game"],
  },
  {
    slug: "pico8-fantasy-console",
    engineName: "PICO-8, GB Studio & Pixel Engines",
    badge: "PICO-8 · RETRO PIXEL",
    title: "Sell PICO-8, GB Studio & Retro Pixel Browser Games Online | GALX",
    h1: "Publish & sell PICO-8, GB Studio & retro pixel-art browser games direct",
    subtitle:
      "Turn your fantasy-console HTML exports into playable direct-to-fan storefronts complete with chiptune OST streaming, PDF manuals, and physical zines at 0%–2% fees.",
    metaDescription:
      "Host and sell PICO-8, TIC-80, and GB Studio HTML5 exports directly in-browser on GALX with chiptune audio streaming, PDF manuals, and 0%–2% direct fees.",
    verdictTldr:
      "Export your PICO-8 (`export game.html`) or GB Studio web build, upload to GALX Micro-Apps, and bundle playable cartridges with lossless chiptune soundtracks and printed zines—keeping 98%–100% direct.",
    exportTarget: "PICO-8 Web Export (`export index.html`), TIC-80 HTML, or GB Studio Web Build",
    exportSteps: [
      { title: "Export Self-Contained HTML Cartridge", detail: "Run `export index.html` in PICO-8 or export your GB Studio web build with crisp pixel-scaling CSS." },
      { title: "Upload to Your Indie Studio Storefront", detail: "Create a free Starter ($0/mo) storefront using the Ciné Noir theme and publish your playable build." },
      { title: "Attach Chiptune OST & Digital Instruction Manual", detail: "Upload lossless soundtrack tracks to the persistent audio dock and PDF manuals to the eBook reader." },
      { title: "Share Instant Play Links Across Socials", detail: "Fans play immediately on desktop or mobile via `/store/:slug/apps` and unlock collector bundles in one click." },
    ],
    runtimeNotes: [
      "Tiny kilobyte-scale bundles load instantaneously even on slow mobile connections",
      "Built-in touch/gamepad compatibility works smoothly inside GALX's sandboxed viewport",
      "Sell physical cartridge boxes, printed instruction booklets, and digital builds in one cart",
    ],
    relatedPlayCategorySlug: "retro-pixel-indie-games",
    faqs: [
      { question: "Can I sell a PICO-8 browser game plus its chiptune album and PDF zine together?", answer: "Yes. GALX unifies playable micro-apps, lossless audio streaming, eBooks/PDFs, and physical zines in one cart." },
      { question: "Does GALX put pre-roll ads in front of my retro browser games?", answer: "Never. GALX is 100% ad-free for both players and creators." },
      { question: "Can fans play on phones with virtual controls?", answer: "Yes. PICO-8 and GB Studio touch overlays work right inside GALX's mobile browser viewport." },
    ],
    keywords: ["sell pico-8 games online", "host gb studio web game", "monetize pixel art browser game", "retro indie game store"],
  },
  {
    slug: "phaser-html5",
    engineName: "Phaser, PixiJS & Canvas HTML5",
    badge: "PHASER · PIXIJS · HTML5",
    title: "Host & Monetize Phaser, PixiJS & HTML5 Canvas Games (0%–2% Fees) | GALX",
    h1: "Monetize Phaser, PixiJS & pure HTML5 Canvas games without ad networks",
    subtitle:
      "Escape penny-per-thousand ad portals: publish your Phaser or Canvas 2D game directly to players with Stripe unlocks, daily puzzle passes, and 0%–2% direct fees.",
    metaDescription:
      "Host and monetize Phaser, PixiJS, and HTML5 Canvas browser games directly on GALX with signed Stripe unlocks, ad-free play, and 0%–2% direct fees.",
    verdictTldr:
      "Stop relying on intrusive ad portals paying pennies per play: host your Phaser, PixiJS, or Canvas HTML5 game on GALX, offer free playable levels, and sell full unlocks or supporter passes at 0%–2% direct fees.",
    exportTarget: "Vite / Webpack static HTML5 Canvas / Phaser 3 / PixiJS 8 bundle",
    exportSteps: [
      { title: "Bundle Your Phaser or PixiJS Build", detail: "Build a self-contained static dist directory with relative asset URLs (`base: './'`)." },
      { title: "Set Up Free Demo + Paid Unlock Tiers", detail: "Let players hook into your core loop free in-browser, then unlock full worlds or archive packs via Stripe." },
      { title: "Opt Into /discover/apps & /play Categories", detail: "Appear in GALX's curated browser game directory for organic players at a flat 4.5% discovery fee." },
      { title: "Turn Players Into Direct Subscribers", detail: "Offer recurring membership tiers and behind-the-scenes digital drops to build recurring studio income." },
    ],
    runtimeNotes: [
      "Zero third-party ad SDKs or portal exclusivity lock-in—keep 100% ownership of your game and player list",
      "Fast cold startup (<1s) maximizes player conversion from social links and Google Search",
      "Supports desktop keyboard/mouse, touch gestures, and Gamepad API controllers",
    ],
    relatedPlayCategorySlug: "puzzle-logic-browser-games",
    faqs: [
      { question: "Why monetize Phaser/HTML5 games directly on GALX instead of ad-supported portals?", answer: "Direct unlocks and memberships earn dramatically more per player than banner/pre-roll ad CPMs while giving players an ad-free experience." },
      { question: "Do I give up exclusivity when publishing my HTML5 game on GALX?", answer: "Never. You retain 100% IP ownership and can publish anywhere else simultaneously." },
      { question: "How quickly can I launch a Phaser game storefront?", answer: "Under 5 minutes on Starter ($0/mo, 2% direct fee) with direct Stripe Connect payouts." },
    ],
    keywords: ["monetize phaser html5 game", "sell pixijs browser game", "html5 game direct monetization", "ad free html5 game store"],
  },
];

const PSEO_ENGINE_BY_SLUG = new Map<string, PseoEngineGuide>(
  PSEO_ENGINES.map((e) => [e.slug, e]),
);

export function getPseoEngine(slug: string): PseoEngineGuide | null {
  return PSEO_ENGINE_BY_SLUG.get(slug.trim().toLowerCase()) ?? null;
}
