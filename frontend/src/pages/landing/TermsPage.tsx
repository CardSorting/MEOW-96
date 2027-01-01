// [LAYER: UI]
import { useMemo } from "react";
import { ArrowLeft, Layers, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { Card, CardBody } from "@/components/ui/Card";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import { useI18n } from "@/i18n/context";
import { ROUTES } from "@/lib/routes";
import { INDEX_ROBOTS, usePageSeo } from "@/lib/seo";
import {
  GALX_SERVICE_AGREEMENTS,
  GALX_SERVICE_AGREEMENT_META,
} from "@/lib/service-agreements";

export function TermsPage() {
  const { t } = useI18n();
  const seoTitle = t("terms.seoTitle");
  const seoDesc = t("terms.seoDesc");

  usePageSeo(
    useMemo(
      () => ({
        title: seoTitle,
        description: seoDesc,
        canonicalPath: "/terms",
        robots: INDEX_ROBOTS,
        ogType: "website" as const,
        jsonLd: {
          "@type": "WebPage",
          name: seoTitle,
          description: seoDesc,
          url: "https://galx.ai/terms",
        },
      }),
      [seoTitle, seoDesc],
    ),
  );
  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="skip-links">
        <a href="#main-content" className="skip-link">
          {t("a11y.skipToMain")}
        </a>
      </div>

      <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link
            to={ROUTES.home}
            className="inline-flex items-center gap-2 text-sm font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span>GALX.ai</span>
          </Link>
          <div className="flex items-center gap-3 sm:gap-4">
            <nav aria-label={t("terms.navAria")} className="flex items-center gap-3 text-xs sm:gap-4">
              <Link
                to={ROUTES.home}
                className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                {t("store.nav.home")}
              </Link>
              <Link
                to={ROUTES.consoleAuth}
                className="text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
              >
                {t("landing.nav.openConsole")}
              </Link>
            </nav>
            <LanguageSwitcher compact />
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>
              {GALX_SERVICE_AGREEMENT_META.platform} · {GALX_SERVICE_AGREEMENT_META.operator}
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {GALX_SERVICE_AGREEMENT_META.title}
          </h1>
          <p className="text-xs text-muted-foreground">
            {GALX_SERVICE_AGREEMENT_META.updated} · {t("terms.supportContact")}{" "}
            <a
              href={`mailto:${GALX_SERVICE_AGREEMENT_META.contactEmail}`}
              className="underline hover:text-foreground"
            >
              {GALX_SERVICE_AGREEMENT_META.contactEmail}
            </a>
          </p>
        </div>

        <Card>
          <CardBody className="space-y-6">
            {GALX_SERVICE_AGREEMENTS.map((sec, idx) => (
              <section key={`${idx}-${sec.heading}`} className="space-y-1.5">
                <h2 className="text-sm font-semibold text-foreground">{sec.heading}</h2>
                <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                  {sec.body}
                </p>
              </section>
            ))}
          </CardBody>
        </Card>
      </main>
    </div>
  );
}
