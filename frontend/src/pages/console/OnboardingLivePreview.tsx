// [LAYER: UI]
import { BookOpen, Disc3, Globe, Package, ShieldCheck, ShoppingBag, Sparkles } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { currencyMinorExponent, formatCents } from "@/lib/format";
import {
  CURATED_STORE_THEMES,
  archetypePresetFor,
  getArchetypeLabel,
  getArchetypeTagline,
  normalizeHandleInput,
} from "@/lib/onboarding";
import type { StoreArchetype } from "@/types/galx";

interface OnboardingLivePreviewProps {
  storeName: string;
  handle: string;
  archetype: StoreArchetype;
  themeId: string;
  currency: string;
  inspiredBy?: string | null;
  compact?: boolean;
}

const SAMPLE_MAJOR_BY_CURRENCY: Record<string, number> = {
  JPY: 4200,
  KRW: 38000,
  INR: 2400,
  BRL: 149,
  MXN: 499,
  SEK: 299,
  NOK: 299,
  DKK: 199,
  PLN: 119,
  HKD: 229,
  TWD: 890,
};

function formatSamplePreviewPrice(currency: string, locale: string): string {
  const norm = (currency || "USD").trim().toUpperCase() || "USD";
  const exp = currencyMinorExponent(norm);
  const major = SAMPLE_MAJOR_BY_CURRENCY[norm] ?? 29;
  const minorUnits = Math.round(major * 10 ** exp);
  return formatCents(minorUnits, norm, locale);
}

export function OnboardingLivePreview({
  storeName,
  handle,
  archetype,
  themeId,
  currency,
  inspiredBy,
  compact = false,
}: OnboardingLivePreviewProps) {
  const { t, meta } = useI18n();
  const preset = archetypePresetFor(archetype);
  const archetypeLabel = getArchetypeLabel(preset.id, t);
  const archetypeTagline = getArchetypeTagline(preset.id, t);
  const theme =
    CURATED_STORE_THEMES.find((item) => item.theme_id === themeId) ?? CURATED_STORE_THEMES[0];
  const cleanHandle = normalizeHandleInput(handle) || "your-store";
  const displayTitle = storeName.trim() || t("console.storeName");
  const samplePrice = formatSamplePreviewPrice(currency, meta.bcp47);

  return (
    <aside
      aria-label={t("onboarding.preview.title")}
      className={`flex flex-col justify-between rounded-2xl border border-border bg-card shadow-sm ${compact ? "gap-3 p-3.5" : "gap-5 p-5"
        }`}
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            {t("onboarding.preview.title")}
          </span>
          <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            {t("store.checkout.free")}
          </span>
        </div>

        {/* Browser chrome frame */}
        <div className="overflow-hidden rounded-xl border border-border bg-background shadow-md">
          <div className="flex items-center gap-2 border-b border-border bg-muted/60 px-3 py-2">
            <div className="flex items-center gap-1" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-red-400/70" />
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400/70" />
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/70" />
            </div>
            <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md border border-border/70 bg-background px-2.5 py-1 font-mono text-[11px] text-muted-foreground">
              <Globe className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate">galx.ai/store/{cleanHandle}</span>
            </div>
          </div>

          {/* Storefront hero preview rendered using theme tokens */}
          <div
            className="space-y-4 p-5 transition-colors duration-200"
            style={{ backgroundColor: theme.bg, color: theme.text }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white shadow-xs"
                  style={{ backgroundColor: theme.accent }}
                >
                  {displayTitle.slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold leading-tight">{displayTitle}</p>
                  <p className="truncate text-[11px] opacity-70">
                    {t("onboarding.preview.archetypeSub", { archetype: archetypeLabel })}
                  </p>
                </div>
              </div>
              <span
                className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold text-white"
                style={{ backgroundColor: theme.accent }}
              >
                {t("store.footer.shop")}
              </span>
            </div>

            <div
              className="rounded-xl border p-3.5"
              style={{
                borderColor: `${theme.text}20`,
                backgroundColor: `${theme.text}08`,
              }}
            >
              <p className="text-xs font-semibold opacity-80">{archetypeTagline}</p>
              <div className="mt-3 grid grid-cols-2 gap-2.5">
                <div
                  className="rounded-lg border p-2.5"
                  style={{ borderColor: `${theme.text}18`, backgroundColor: theme.bg }}
                >
                  <div
                    className="mb-2 h-10 rounded-md opacity-20"
                    style={{ backgroundColor: theme.accent }}
                  />
                  <p className="truncate text-[11px] font-semibold">
                    {t("store.bio.featuredProducts")}
                  </p>
                  <p className="text-[11px] font-bold" style={{ color: theme.accent }}>
                    {samplePrice}
                  </p>
                </div>
                <div
                  className="rounded-lg border p-2.5"
                  style={{ borderColor: `${theme.text}18`, backgroundColor: theme.bg }}
                >
                  <div
                    className="mb-2 h-10 rounded-md opacity-15"
                    style={{ backgroundColor: theme.text }}
                  />
                  <p className="truncate text-[11px] font-semibold">
                    {preset.ebooksEnabled
                      ? t("store.nav.ebooks")
                      : preset.mediaEnabled
                        ? t("store.footer.audioVideo")
                        : t("console.nav.products")}
                  </p>
                  <p className="text-[11px] font-bold" style={{ color: theme.accent }}>
                    {samplePrice}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px] opacity-85">
              <span className="inline-flex items-center gap-1 rounded-md border border-current/15 px-2 py-0.5">
                <ShoppingBag className="h-3 w-3" aria-hidden="true" />
                {t("onboarding.preview.checkoutReady")}
              </span>
              {preset.ebooksEnabled && (
                <span className="inline-flex items-center gap-1 rounded-md border border-current/15 px-2 py-0.5">
                  <BookOpen className="h-3 w-3" aria-hidden="true" />
                  {t("store.nav.ebooks")}
                </span>
              )}
              {preset.mediaEnabled && (
                <span className="inline-flex items-center gap-1 rounded-md border border-current/15 px-2 py-0.5">
                  <Disc3 className="h-3 w-3" aria-hidden="true" />
                  {t("store.footer.audioVideo")}
                </span>
              )}
              <span className="inline-flex items-center gap-1 rounded-md border border-current/15 px-2 py-0.5">
                <Package className="h-3 w-3" aria-hidden="true" />
                {currency}
              </span>
            </div>
          </div>
        </div>

        {inspiredBy && (
          <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            {t("auth.ext.inspiredBy", { name: inspiredBy })}
          </p>
        )}
      </div>

      {!compact && (
        <ul className="space-y-1.5 border-t border-border pt-3 text-xs text-muted-foreground">
          <li className="flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            {t("onboarding.preview.benefit1")}
          </li>
          <li className="flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            {t("onboarding.preview.benefit2")}
          </li>
        </ul>
      )}
    </aside>
  );
}
