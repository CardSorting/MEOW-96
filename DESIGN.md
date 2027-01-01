<!-- [LAYER: UI] -->
# Design System — MEOW96

Governed by the **MEOW96** Creme & Tangerine visual system — warm studio warmth paired with crisp espresso contrast plates.

## Surface Mode
Playful Creme Studio Wall + Crisp Espresso Contrast Plates

## Palette
- Ground (Creme): `#fff6e8` (`--meow-creme-100`) with dotted tangerine studio wall texture
- Surface (Warm Cream Card): `#fffdf9` (`--meow-creme-50`)
- Surface Raised (Apricot Creme): `#ffebd2` (`--meow-creme-200`)
- Ink Primary (Espresso): `#2b1608` (`--meow-cocoa-900` — `15.4:1` over Creme)
- Ink Muted (Chestnut): `#6e4226` (`--meow-cocoa-700` — `7.3:1` over Creme)
- Border (Apricot): `#f0cfa9` (`--border`)
- Primary CTA (Deep Tangerine): `#c94600` (`5.0:1` with `#ffffff` ink — WCAG AA compliant)
- Playful Accent (Tangerine / Citrus): `#ff6b1a` (`--meow-orange-500`) & Honey Amber `#ffb340`
- Dark Contrast Plate (Roasted Espresso): `#140d08` with `#fff7ed` cream ink and `#ff8533` tangerine highlights
- Signal Healthy: `#0b7a4b` (light) / `#34d399` (dark)
- Signal Fault: `#c8231a` (light) / `#f87171` (dark)

## Typography (Self-Hosted Variable Fonts from MEOW/ACC)
- Studio Display Font: `Fredoka`, `Nunito`, ui-rounded, sans-serif
- Body Font: `Nunito`, ui-rounded, system-ui, sans-serif
- Kinetic Release Font: `Archivo`, system-ui, sans-serif
- Mono Font: `Red Hat Mono`, ui-monospace, SFMono-Regular, monospace
- Tabular Numerals: `font-variant-numeric: tabular-nums` on all prices, counters, and metrics

## Mascot & Playful Studio Primitives
- **Mikan (MEOW96 Chibi Nekomimi Mascot)**: Warm cream & orange-tabby chibi nekomimi in Welcome, Builder, and Guardian poses (`/mascots/meow96-welcome.jpg`, `/mascots/meow96-builder.jpg`, `/mascots/meow96-guardian.jpg`).
- **Cat-Eared Brand Mark (`Meow96Mark`)**: Rounded tangerine tile wearing cat ears with `96` emblem and playful hover ear-wiggle.
- **Kawaii Stickers & Callouts**: Cat-eared circular stickers (`.meow-sticker`), speech-bubble mascot callouts with clickable headpat easter eggs, and a live activity showcasing ticker.
- **Motion & Accessibility**: Explicit `::selection`, `caret-color`, `accent-color`, `:focus-visible`, `scrollbar-color`, and full `@media (prefers-reduced-motion: reduce)` compliance.
