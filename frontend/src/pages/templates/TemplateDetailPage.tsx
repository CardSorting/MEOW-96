// [LAYER: UI]
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowRight, Check, ChevronDown, Palette, Sparkles } from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { InstantSignupCaptureBar } from "@/components/marketing/InstantSignupCaptureBar";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { StickyConversionBar } from "@/components/marketing/StickyConversionBar";
import { getPseoTemplate, PSEO_TEMPLATES } from "@/data/pseoTemplates";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import {
  buildFaqPageJsonLd,
  INDEX_ROBOTS,
  NOT_FOUND_SEO_META,
  usePageSeo,
} from "@/lib/seo";
import {
  buildAttributedSignupUrl,
  trackSeoConversionClick,
} from "@/lib/seo-attribution";

export function TemplateDetailPage() {
  const { slug = "" } = useParams<{ slug: string }>();
  const tpl = useMemo(() => getPseoTemplate(slug), [slug]);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  usePageSeo(
    useMemo(() => {
      if (!tpl) return NOT_FOUND_SEO_META;
      const canonicalPath = `/templates/${encodeURIComponent(tpl.slug)}`;
      const canonicalUrl = `https://galx.ai${canonicalPath}`;
      const nodes: Record<string, unknown>[] = [
        {
          "@type": "WebApplication",
          name: tpl.name,
          description: tpl.metaDescription,
          url: canonicalUrl,
          applicationCategory: "BusinessApplication",
          operatingSystem: "Web",
          offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
          speakable: {
            "@type": "SpeakableSpecification",
            cssSelector: ["h1", "[data-aeo-tldr]"],
          },
        },
      ];
      const faqLd = buildFaqPageJsonLd(tpl.faqs);
      if (faqLd) nodes.push(faqLd);

      return {
        title: tpl.title,
        description: tpl.metaDescription,
        canonicalPath,
        robots: INDEX_ROBOTS,
        ogType: "website" as const,
        keywords: tpl.keywords,
        jsonLd: nodes,
      };
    }, [tpl]),
  );

  if (!tpl) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <PublicHeader />
        <main className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
          <h1 className="text-2xl font-bold text-foreground">Template Not Found</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            We couldn&apos;t find a storefront template matching &ldquo;{slug}&rdquo;.
          </p>
          <Link
            to={ROUTES.templates}
            className="mt-6 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground"
          >
            Browse All Free Templates
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </main>
        <PublicFooter />
      </div>
    );
  }

  const useTemplateHref = buildAttributedSignupUrl({
    archetype: tpl.archetype,
    theme: tpl.themeId,
    plan: "starter",
    source: "template_detail",
    medium: "template_cta",
    campaign: tpl.slug,
  });

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="skip-links">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
      </div>

      <PublicHeader />

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
        <Breadcrumbs
          items={[
            { label: "Templates", to: ROUTES.templates },
            { label: tpl.name },
          ]}
          className="mb-6"
        />

        {/* Hero + Live Palette Preview */}
        <section className="grid gap-8 rounded-3xl border border-border bg-card p-6 shadow-xs lg:grid-cols-[1.15fr_0.85fr] sm:p-10">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-md bg-accent px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
              <Palette className="h-3 w-3" aria-hidden="true" />
              {tpl.badge}
            </span>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-foreground sm:text-4xl">
              {tpl.h1}
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
              {tpl.subtitle}
            </p>
            <p data-aeo-tldr="true" className="mt-4 rounded-2xl border border-primary/25 bg-accent/35 p-4 text-xs leading-relaxed text-foreground sm:text-sm">
              {tpl.verdictTldr}
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link
                to={useTemplateHref}
                onClick={() =>
                  trackSeoConversionClick({
                    surface: "template_detail_hero",
                    campaign: tpl.slug,
                    ctaLabel: `Use ${tpl.themeName} Free`,
                    archetype: tpl.archetype,
                    plan: "starter",
                  })
                }
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                Use {tpl.themeName} Template Free
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to={ROUTES.solutionDetail(tpl.relatedSolutionSlug)}
                className="inline-flex h-11 items-center rounded-xl border border-border bg-background px-4 text-xs font-medium text-foreground hover:bg-muted"
              >
                Read Industry Blueprint
              </Link>
            </div>
          </div>

          <div
            className="flex flex-col justify-between rounded-2xl border border-border p-6 shadow-sm"
            style={{ backgroundColor: tpl.palette.bg, color: tpl.palette.text }}
          >
            <div>
              <div className="flex items-center justify-between">
                <span
                  className="rounded-md px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-white"
                  style={{ backgroundColor: tpl.palette.accent }}
                >
                  {tpl.themeName} · LIVE PALETTE
                </span>
                <span className="font-mono text-[10px] opacity-70">$0 INCLUDED</span>
              </div>
              <div className="mt-5 space-y-2.5">
                {tpl.sampleProducts.map((prod) => (
                  <div
                    key={prod.title}
                    className="rounded-xl border p-3.5"
                    style={{ borderColor: `${tpl.palette.text}22` }}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-bold">
                      <span>{prod.title}</span>
                      <span className="font-mono" style={{ color: tpl.palette.accent }}>
                        {prod.price}
                      </span>
                    </div>
                    <div className="mt-1 font-mono text-[10px] uppercase opacity-70">{prod.tag}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-5 flex items-center gap-2 border-t pt-4 text-[11px]" style={{ borderColor: `${tpl.palette.text}20` }}>
              <span className="inline-block h-4 w-4 rounded-full border" style={{ backgroundColor: tpl.palette.bg }} />
              <span className="inline-block h-4 w-4 rounded-full" style={{ backgroundColor: tpl.palette.accent }} />
              <span className="inline-block h-4 w-4 rounded-full" style={{ backgroundColor: tpl.palette.text }} />
              <span className="font-mono opacity-75">WCAG 2.1 AA · RTL Ready</span>
            </div>
          </div>
        </section>

        {/* Modules & Ideal For */}
        <section className="mt-10 grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-primary/25 bg-card p-6 shadow-xs">
            <h2 className="text-base font-bold text-foreground">Pre-enabled modules in this template</h2>
            <ul className="mt-4 space-y-2.5 text-xs text-foreground">
              {tpl.includedModules.map((m) => (
                <li key={m} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  <span>{m}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-border bg-card p-6 shadow-xs">
            <h2 className="text-base font-bold text-foreground">Built specifically for</h2>
            <ul className="mt-4 space-y-2.5 text-xs text-muted-foreground">
              {tpl.idealFor.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <InstantSignupCaptureBar
          className="mt-10"
          eyebrow={`LAUNCH ${tpl.themeName.toUpperCase()} FREE`}
          headline={`Reserve your URL and start with ${tpl.name}`}
          subheadline="Zero theme fees, zero plugin tax—direct Stripe Connect payouts and built-in SEO/llms.txt out of the box."
          ctaLabel={`Launch ${tpl.themeName} Free`}
          defaultArchetype={tpl.archetype}
          defaultTheme={tpl.themeId}
          source="template_detail_capture"
          campaign={tpl.slug}
        />

        {/* FAQ (100% DOM parity) */}
        <section aria-labelledby="tpl-faq-heading" className="mt-12">
          <h2 id="tpl-faq-heading" className="text-xl font-bold text-foreground sm:text-2xl">
            Template FAQ
          </h2>
          <div className="mt-5 divide-y divide-border rounded-2xl border border-border bg-card">
            {tpl.faqs.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={faq.question}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-start text-sm font-semibold text-foreground hover:bg-muted/40 cursor-pointer"
                  >
                    <span>{faq.question}</span>
                    <ChevronDown
                      className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-180")}
                      aria-hidden="true"
                    />
                  </button>
                  <div hidden={!isOpen} className="px-5 pb-4 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                    {faq.answer}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Other Templates */}
        <section aria-label="More storefront templates" className="mt-12 border-t border-border pt-8">
          <h2 className="text-lg font-bold text-foreground">Explore More Free Templates</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {PSEO_TEMPLATES.filter((t) => t.slug !== tpl.slug)
              .slice(0, 3)
              .map((other) => (
                <Link
                  key={other.slug}
                  to={ROUTES.templateDetail(other.slug)}
                  className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40"
                >
                  <span className="font-mono text-[10px] font-semibold uppercase text-primary">
                    {other.themeName}
                  </span>
                  <div className="mt-1 text-sm font-semibold text-foreground">{other.name}</div>
                  <div className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary">
                    Preview <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </div>
                </Link>
              ))}
          </div>
        </section>
      </main>

      <StickyConversionBar
        headline={`Launch ${tpl.name} free ($0 theme fee · 0%–2% direct)`}
        ctaLabel="Use Template Free"
        archetype={tpl.archetype}
        theme={tpl.themeId}
        source="sticky_template"
        campaign={tpl.slug}
      />

      <PublicFooter extraBottomPadding />
    </div>
  );
}
