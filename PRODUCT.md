<!-- [LAYER: UI] -->
# Product Specification — MEOW96

## Platform
`web` (playful creme & orange multi-tenant storefront, creator studio & operations console) + Rust HTTP/CLI kernel + Cloudflare Workers & 16-shard Durable Object edge runtime.

## Users
- **Storefront Buyers**: Shoppers purchasing physical goods, digital downloads, playable browser micro-apps, and memberships across multi-tenant MEOW96 storefronts on desktop (`1440×900`) and mobile (`390×844`).
- **Independent Merchants, Artists & Operators**: Creators launching branded storefronts with direct Stripe payouts (0%–2% direct fees), zero-oversell flash drops, and playful community showcases.

## Product Purpose
Execute multi-tenant cart mutations, priority-fair checkouts, variant-aware inventory reservations, exact line-item refunds, and tamper-evident double-entry accounting with zero oversell and zero penny drift — wrapped in a warm, playful MEOW96 creme-and-orange nekomimi studio experience.

## Brand Voice & Principles
- Warm, playful, and concrete — guided by Mikan the chibi nekomimi mascot with helpful callouts, interactive easter eggs, and live activity showcasing.
- Honest fee transparency and real invariant guarantees without marketing fluff.
- Accessible by default: WCAG 2.1 AA contrast across creme/orange light mode and espresso/tangerine dark mode.

## Accessibility & Quality Bar
- WCAG 2.1 AA minimum (`>= 4.5:1` body/placeholder contrast, `>= 3:1` large text & UI controls).
- Full keyboard navigation with crisp `:focus-visible` outlines and `@media (prefers-reduced-motion: reduce)` compliance.
- Responsive layouts verified across `390×844` and `1440×900` with `100dvh` viewport height and zero horizontal overflow.
