// [LAYER: UI]
import { useEffect, useId, useRef, useState } from "react";
import { ShieldCheck, X } from "lucide-react";
import { Link } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import { useAccessibility } from "@/lib/a11y-context";
import { ROUTES } from "@/lib/routes";
import { syncGaConsent } from "@/lib/analytics";
import {
  loadCookieConsent,
  saveCookieConsent,
  type CookieConsentPreferences,
} from "@/lib/cookie-consent";
import { useFocusTrap } from "@/lib/use-focus-trap";
import { Button } from "./Button";

export {
  loadCookieConsent,
  saveCookieConsent,
  type CookieConsentPreferences,
};

export function CookieConsentBanner({
  slug,
  storeName,
  preferencesOpen,
  onOpenPreferences,
  onClosePreferences,
  onConsentSaved,
}: {
  slug: string;
  storeName: string;
  preferencesOpen: boolean;
  onOpenPreferences: () => void;
  onClosePreferences: () => void;
  onConsentSaved?: () => void;
}) {
  const [saved, setSaved] = useState<CookieConsentPreferences | null>(() =>
    loadCookieConsent(slug),
  );
  const [analytics, setAnalytics] = useState(saved?.analytics ?? false);
  const [marketing, setMarketing] = useState(saved?.marketing ?? false);
  const [doNotSellOrShare, setDoNotSellOrShare] = useState(
    saved?.doNotSellOrShare ?? true,
  );
  const { t } = useI18n();
  const { announce } = useAccessibility();
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const existing = loadCookieConsent(slug);
    setSaved(existing);
    setAnalytics(existing?.analytics ?? false);
    setMarketing(existing?.marketing ?? false);
    setDoNotSellOrShare(existing?.doNotSellOrShare ?? true);
  }, [slug]);

  useFocusTrap(dialogRef, {
    active: preferencesOpen,
    onEscape: onClosePreferences,
  });

  function commit(next: Omit<CookieConsentPreferences, "essential" | "updatedAt">) {
    const prefs: CookieConsentPreferences = {
      essential: true,
      ...next,
      updatedAt: new Date().toISOString(),
    };
    saveCookieConsent(slug, prefs);
    syncGaConsent(prefs);
    setSaved(prefs);
    setAnalytics(prefs.analytics);
    setMarketing(prefs.marketing);
    setDoNotSellOrShare(prefs.doNotSellOrShare);
    announce(t("cookie.savedAnnouncement"));
    onConsentSaved?.();
    onClosePreferences();
  }

  return (
    <>
      {!saved && !preferencesOpen && (
        <aside
          role="region"
          aria-label={t("cookie.bannerAria")}
          className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card p-4 shadow-2xl"
        >
          <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 lg:flex-row lg:items-center">
            <div className="max-w-3xl space-y-1 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-foreground">
                <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>{t("cookie.bannerTitle", { storeName })}</span>
              </div>
              <p className="leading-relaxed text-muted-foreground">
                {t("cookie.bannerBody")}{" "}
                <Link
                  to={ROUTES.storePage(slug, "privacy")}
                  className="underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {t("store.footer.privacyPolicy")}
                </Link>{" "}
                &middot;{" "}
                <Link
                  to={ROUTES.storePage(slug, "cookies")}
                  className="underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {t("store.footer.cookiePolicy")}
                </Link>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={onOpenPreferences}
              >
                {t("cookie.managePreferences")}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() =>
                  commit({ analytics: false, marketing: false, doNotSellOrShare: true })
                }
              >
                {t("cookie.rejectNonEssential")}
              </Button>
              <Button
                type="button"
                size="md"
                onClick={() =>
                  commit({ analytics: true, marketing: true, doNotSellOrShare: false })
                }
              >
                {t("cookie.acceptAll")}
              </Button>
            </div>
          </div>
        </aside>
      )}

      {preferencesOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={descId}
        >
          <div
            ref={dialogRef}
            tabIndex={-1}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-border bg-card shadow-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
              <div>
                <h2 id={titleId} className="text-base font-semibold text-foreground">
                  {t("cookie.modalTitle")}
                </h2>
                <p id={descId} className="mt-0.5 text-xs text-muted-foreground">
                  {t("cookie.modalDesc", { storeName })}
                </p>
              </div>
              <button
                type="button"
                aria-label={t("cookie.closeAria")}
                onClick={onClosePreferences}
                className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="divide-y divide-border px-5 py-2 text-xs">
              <div className="flex items-center justify-between gap-4 py-3.5">
                <div>
                  <div className="font-semibold text-foreground">
                    {t("cookie.essentialTitle")}
                  </div>
                  <p className="mt-0.5 text-muted-foreground">
                    {t("cookie.essentialDesc")}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 font-medium text-foreground">
                  {t("cookie.alwaysActive")}
                </span>
              </div>

              <div className="flex items-center justify-between gap-4 py-3.5">
                <div>
                  <div id="lbl-analytics" className="font-semibold text-foreground">
                    {t("cookie.analyticsTitle")}
                  </div>
                  <p id="desc-analytics" className="mt-0.5 text-muted-foreground">
                    {t("cookie.analyticsDesc")}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={analytics}
                  aria-labelledby="lbl-analytics"
                  aria-describedby="desc-analytics"
                  onClick={() => setAnalytics((v) => !v)}
                  className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                    analytics ? "border-primary bg-primary" : "border-input bg-muted"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                      analytics ? "translate-x-6 rtl:-translate-x-6" : "translate-x-1 rtl:-translate-x-1"
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between gap-4 py-3.5">
                <div>
                  <div id="lbl-marketing" className="font-semibold text-foreground">
                    {t("cookie.marketingTitle")}
                  </div>
                  <p id="desc-marketing" className="mt-0.5 text-muted-foreground">
                    {t("cookie.marketingDesc")}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={marketing}
                  aria-labelledby="lbl-marketing"
                  aria-describedby="desc-marketing"
                  onClick={() => setMarketing((v) => !v)}
                  className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                    marketing ? "border-primary bg-primary" : "border-input bg-muted"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                      marketing ? "translate-x-6 rtl:-translate-x-6" : "translate-x-1 rtl:-translate-x-1"
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between gap-4 py-3.5">
                <div>
                  <div id="lbl-ccpa" className="font-semibold text-foreground">
                    {t("cookie.ccpaTitle")}
                  </div>
                  <p id="desc-ccpa" className="mt-0.5 text-muted-foreground">
                    {t("cookie.ccpaDesc")}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={doNotSellOrShare}
                  aria-labelledby="lbl-ccpa"
                  aria-describedby="desc-ccpa"
                  onClick={() => setDoNotSellOrShare((v) => !v)}
                  className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                    doNotSellOrShare ? "border-primary bg-primary" : "border-input bg-muted"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                      doNotSellOrShare ? "translate-x-6 rtl:-translate-x-6" : "translate-x-1 rtl:-translate-x-1"
                    }`}
                  />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-border px-5 py-4">
              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={() =>
                  commit({ analytics: false, marketing: false, doNotSellOrShare: true })
                }
              >
                {t("cookie.rejectNonEssential")}
              </Button>
              <Button
                type="button"
                size="md"
                onClick={() =>
                  commit({ analytics, marketing, doNotSellOrShare })
                }
              >
                {t("cookie.savePreferences")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
