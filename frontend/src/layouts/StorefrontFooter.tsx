// [LAYER: UI]
import { Flag, Store } from "lucide-react";
import { Link } from "react-router-dom";
import { AccessibilityMenu } from "@/components/ui/AccessibilityMenu";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import { useI18n } from "@/i18n/context";
import { ROUTES } from "@/lib/routes";
import { getFooterSocials } from "@/lib/socials";
import type { PublicComplianceState, StorefrontBrandingConfig } from "@/types/galx";

const LINK_CLS =
  "rounded hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function StorefrontFooter({
  slug,
  branding,
  complianceState,
  showEbooksNav,
  showMediaNav,
  onReportStorefront,
  onOpenCookiePrefs,
}: {
  slug: string;
  branding: StorefrontBrandingConfig;
  complianceState: PublicComplianceState | null;
  showEbooksNav: boolean;
  showMediaNav: boolean;
  onReportStorefront: () => void;
  onOpenCookiePrefs: () => void;
}) {
  const { t } = useI18n();
  const footerSocials = getFooterSocials(branding.socials);

  return (
    <footer id="store-footer" className="border-t border-border bg-card">
      <div className="mx-auto max-w-7xl px-4 pt-10 pb-[calc(2.5rem+env(safe-area-inset-bottom))] sm:px-6 lg:pb-10">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-foreground">
              <Store className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>{branding.storeName || slug}</span>
            </div>
            {branding.tagline && (
              <p className="text-xs leading-relaxed text-muted-foreground">
                {branding.tagline}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <LanguageSwitcher align="start" />
              <AccessibilityMenu statementHref={ROUTES.storePage(slug, "accessibility")} />
            </div>
            {footerSocials.length > 0 && (
              <nav aria-label={t("store.nav.socialLinksAria")} className="flex flex-wrap gap-2 pt-1">
                {footerSocials.map((s) => (
                  <a
                    key={s.platform}
                    href={s.href}
                    target={s.href.startsWith("mailto:") ? undefined : "_blank"}
                    rel={s.href.startsWith("mailto:") ? undefined : "noopener noreferrer"}
                    className="rounded-md border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:border-primary/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {s.label}
                  </a>
                ))}
              </nav>
            )}
            <div className="flex flex-wrap items-center gap-3 pt-0.5">
              <Link
                to={ROUTES.storeBio(slug)}
                className="text-[11px] font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
              >
                {t("store.nav.linkInBio")} →
              </Link>
            </div>
          </div>

          <nav aria-label={t("store.footer.shop")} className="space-y-2 text-xs">
            <div className="font-semibold text-foreground">{t("store.footer.shop")}</div>
            <ul className="space-y-1.5 text-muted-foreground">
              <li>
                <Link to={ROUTES.storeProducts(slug)} className={LINK_CLS}>
                  {t("store.footer.allProducts")}
                </Link>
              </li>
              <li>
                <Link to={ROUTES.storeCollections(slug)} className={LINK_CLS}>
                  {t("store.footer.collections")}
                </Link>
              </li>
              {showEbooksNav && (
                <li>
                  <Link to={ROUTES.storeEbooks(slug)} className={LINK_CLS}>
                    {t("store.footer.ebooksReader")}
                  </Link>
                </li>
              )}
              {showMediaNav && (
                <li>
                  <Link to={ROUTES.storeMedia(slug)} className={LINK_CLS}>
                    {t("store.footer.audioVideo")}
                  </Link>
                </li>
              )}
              <li>
                <Link to={ROUTES.storeCart(slug)} className={LINK_CLS}>
                  {t("store.footer.shoppingCart")}
                </Link>
              </li>
              <li>
                <Link to={ROUTES.storeTrack(slug)} className={LINK_CLS}>
                  {t("store.kb.orderLookupBtn")}
                </Link>
              </li>
              <li>
                <Link to={ROUTES.storeAccount(slug)} className={LINK_CLS}>
                  {t("store.footer.accountTracking")}
                </Link>
              </li>
            </ul>
          </nav>

          <nav aria-label={t("store.footer.company")} className="space-y-2 text-xs">
            <div className="font-semibold text-foreground">{t("store.footer.company")}</div>
            <ul className="space-y-1.5 text-muted-foreground">
              <li>
                <Link to={ROUTES.storePage(slug, "about")} className={LINK_CLS}>
                  {t("store.footer.aboutUs")}
                </Link>
              </li>
              <li>
                <Link to={ROUTES.storePage(slug, "contact")} className={LINK_CLS}>
                  {t("store.footer.contactSupport")}
                </Link>
              </li>
              <li>
                <Link to={ROUTES.storePage(slug, "returns")} className={LINK_CLS}>
                  {t("store.footer.purchaseReturns")}
                </Link>
              </li>
              <li>
                <Link to={ROUTES.storePage(slug, "faq")} className={LINK_CLS}>
                  {t("store.footer.supportKb")}
                </Link>
              </li>
            </ul>
          </nav>

          <nav aria-label={t("store.footer.legalPrivacy")} className="space-y-2 text-xs">
            <div className="font-semibold text-foreground">{t("store.footer.legalPrivacy")}</div>
            <ul className="space-y-1.5 text-muted-foreground">
              <li>
                <Link to={ROUTES.storePage(slug, "privacy")} className={LINK_CLS}>
                  {t("store.footer.privacyPolicy")}
                </Link>
              </li>
              <li>
                <Link to={ROUTES.storePage(slug, "cookies")} className={LINK_CLS}>
                  {t("store.footer.cookiePolicy")}
                </Link>
              </li>
              <li>
                <Link to={ROUTES.storePage(slug, "terms")} className={LINK_CLS}>
                  {t("store.footer.termsOfService")}
                </Link>
              </li>
              <li>
                <Link to={ROUTES.storePage(slug, "copyright")} className={LINK_CLS}>
                  {t("store.footer.copyrightDmca")}
                </Link>
              </li>
              <li>
                <Link to={ROUTES.storePage(slug, "conduct")} className={LINK_CLS}>
                  {t("store.footer.conductSafety")}
                </Link>
              </li>
              <li>
                <Link to={ROUTES.storePage(slug, "accessibility")} className={LINK_CLS}>
                  {t("store.footer.accessibilityStatement")}
                </Link>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onReportStorefront}
                  className="inline-flex cursor-pointer items-center gap-1 rounded text-start font-medium text-foreground underline underline-offset-2 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Flag className="h-3 w-3" aria-hidden="true" />
                  {t("store.footer.reportAbuse")}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenCookiePrefs}
                  className="cursor-pointer rounded text-start underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {t("store.footer.privacyChoices")}
                </button>
              </li>
            </ul>
          </nav>
        </div>

        <div className="mt-8 space-y-2 border-t border-border pt-6 text-[11px] text-muted-foreground">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {t("store.footer.rightsReserved", {
                year: String(new Date().getFullYear()),
                entity:
                  complianceState?.policy?.legalEntityName ||
                  branding.legalEntityName ||
                  branding.storeName ||
                  slug,
              })}
            </span>
            <span>{t("store.footer.complianceBadges")}</span>
          </div>
          <p className="leading-relaxed">
            {complianceState?.policy?.copyrightNotice ||
              branding.copyrightNotice ||
              t("store.footer.disclaimer", {
                storeName: branding.storeName || slug,
              })}
          </p>
        </div>
      </div>
    </footer>
  );
}
