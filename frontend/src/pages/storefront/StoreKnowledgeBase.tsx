// [LAYER: UI]
import { useMemo, useState, type FormEvent } from "react";
import {
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  CreditCard,
  HelpCircle,
  MessageSquare,
  PackageSearch,
  RotateCcw,
  Search,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  Truck,
  UserCheck,
  X,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { useI18n } from "@/i18n/context";
import { ROUTES } from "@/lib/routes";

interface KbArticle {
  id: string;
  category: string;
  q: string;
  a: string;
  actionLabel?: string;
  actionTo?: string;
}

export function StoreKnowledgeBase({
  slug,
  storeName,
  currency,
  supportAddress,
}: {
  slug: string;
  storeName: string;
  currency: string;
  supportAddress: string;
}) {
  const navigate = useNavigate();
  const { t, formatMoney } = useI18n();
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState("all");
  const [openId, setOpenId] = useState<string | null>("shipping-options");
  const [helpfulMap, setHelpfulMap] = useState<Record<string, "yes" | "no">>({});
  const [lookupOrderId, setLookupOrderId] = useState("");
  const [lookupToken, setLookupToken] = useState("");
  const [announcement, setAnnouncement] = useState("");

  const catLabels = useMemo<Record<string, string>>(
    () => ({
      shipping: t("store.cart.shipping"),
      payments: t("store.ext.kb.catPayments"),
      returns: t("store.footer.purchaseReturns"),
      account: t("store.nav.account"),
      privacy: t("store.footer.legalPrivacy"),
    }),
    [t],
  );

  const articles = useMemo<KbArticle[]>(
    () => [
      {
        id: "shipping-options",
        category: "shipping",
        q: t("store.ext.kb.qShipping"),
        a: t("store.ext.kb.aShipping", {
          storeName,
          expressPrice: formatMoney(1200, currency),
          overnightPrice: formatMoney(2500, currency),
        }),
        actionLabel: t("store.footer.shoppingCart"),
        actionTo: ROUTES.storeCart(slug),
      },
      {
        id: "track-order",
        category: "shipping",
        q: t("store.ext.kb.qTrack"),
        a: t("store.ext.kb.aTrack"),
        actionLabel: t("store.kb.orderLookupBtn"),
        actionTo: ROUTES.storeAccount(slug),
      },
      {
        id: "payment-methods",
        category: "payments",
        q: t("store.ext.kb.qPayments", { storeName }),
        a: t("store.ext.kb.aPayments", { storeName, currency }),
        actionLabel: t("store.cart.browseCatalog"),
        actionTo: ROUTES.storeProducts(slug),
      },
      {
        id: "promo-codes",
        category: "payments",
        q: t("store.ext.kb.qPromo"),
        a: t("store.ext.kb.aPromo"),
        actionLabel: t("store.footer.shoppingCart"),
        actionTo: ROUTES.storeCart(slug),
      },
      {
        id: "return-policy",
        category: "returns",
        q: t("store.ext.kb.qReturns"),
        a: t("policy.returns.s2.b", { currency }),
        actionLabel: t("store.footer.purchaseReturns"),
        actionTo: ROUTES.storePage(slug, "returns"),
      },
      {
        id: "damaged-item",
        category: "returns",
        q: t("store.ext.kb.qDamaged"),
        a: t("store.ext.kb.aDamaged"),
        actionLabel: t("store.info.openTicketTitle"),
        actionTo: ROUTES.storePage(slug, "contact"),
      },
      {
        id: "guest-vs-account",
        category: "account",
        q: t("store.ext.kb.qAccount"),
        a: t("store.ext.kb.aAccount"),
        actionLabel: t("store.info.signInCta"),
        actionTo: ROUTES.storeAccount(slug),
      },
      {
        id: "contact-support",
        category: "account",
        q: t("store.ext.kb.qContact", { storeName }),
        a: t("policy.contact.s1.b", { supportEmail: supportAddress }),
        actionLabel: t("store.footer.contactSupport"),
        actionTo: ROUTES.storePage(slug, "contact"),
      },
      {
        id: "privacy-cookies",
        category: "privacy",
        q: t("store.ext.kb.qPrivacy"),
        a: t("policy.privacy.s3.b", { supportEmail: supportAddress }),
        actionLabel: t("store.footer.privacyPolicy"),
        actionTo: ROUTES.storePage(slug, "privacy"),
      },
    ],
    [slug, storeName, currency, supportAddress, t, formatMoney],
  );

  const topicCards = useMemo(
    () => [
      { id: "shipping", name: catLabels.shipping, desc: t("store.product.trackedShipping"), icon: Truck },
      { id: "payments", name: catLabels.payments, desc: t("store.cart.secureNote"), icon: CreditCard },
      { id: "returns", name: catLabels.returns, desc: t("store.product.thirtyDayReturns"), icon: RotateCcw },
      { id: "account", name: catLabels.account, desc: t("store.account.pageDesc"), icon: UserCheck },
      { id: "privacy", name: catLabels.privacy, desc: t("store.footer.privacyChoices"), icon: ShieldCheck },
    ],
    [catLabels, t],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return articles.filter((a) => {
      const matchCat = activeCategory === "all" || a.category === activeCategory;
      const catLabel = (catLabels[a.category] ?? a.category).toLowerCase();
      const matchQuery =
        !q ||
        a.q.toLowerCase().includes(q) ||
        a.a.toLowerCase().includes(q) ||
        catLabel.includes(q);
      return matchCat && matchQuery;
    });
  }, [articles, activeCategory, search, catLabels]);

  function handleQuickOrderLookup(e: FormEvent) {
    e.preventDefault();
    if (!lookupOrderId.trim()) return;
    const qs = lookupToken.trim()
      ? `?token=${encodeURIComponent(lookupToken.trim())}`
      : "";
    navigate(`${ROUTES.storeOrderConfirmation(slug, lookupOrderId.trim())}${qs}`);
  }

  function handleVote(articleId: string, vote: "yes" | "no") {
    setHelpfulMap((prev) => ({ ...prev, [articleId]: vote }));
    setAnnouncement(t("store.ext.kb.thanksFeedback"));
  }

  return (
    <div className="space-y-8">
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      <Card className="bg-muted/20">
        <CardBody className="space-y-5 p-4 sm:p-8">
          <div className="max-w-2xl space-y-1.5">
            <h2 className="text-xl font-bold tracking-tight text-foreground">
              {t("store.ext.kb.heroTitle", { storeName })}
            </h2>
            <p className="text-xs text-muted-foreground">
              {t("policy.faq.subtitle", { storeName })}
            </p>
          </div>

          <div className="relative max-w-2xl">
            <Search
              className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <label htmlFor="kb-hero-search" className="sr-only">
              {t("store.kb.searchLabel")}
            </label>
            <input
              id="kb-hero-search"
              type="search"
              placeholder={t("store.kb.searchPlaceholder")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="min-h-11 w-full rounded-xl border border-input bg-card ps-10 pe-12 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
            />
            {search && (
              <button
                type="button"
                aria-label={t("store.kb.clearSearch")}
                onClick={() => setSearch("")}
                className="absolute inset-y-0 end-0 flex min-w-11 items-center justify-center rounded-e-xl text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-0.5 text-xs">
            <span className="shrink-0 text-muted-foreground">{t("store.kb.popularTopics")}</span>
            {topicCards.map((topic) => (
              <button
                key={topic.id}
                type="button"
                onClick={() => {
                  setActiveCategory(topic.id);
                  setSearch("");
                }}
                className="inline-flex min-h-11 shrink-0 items-center rounded-full border border-border bg-card px-3.5 text-muted-foreground hover:border-primary/40 hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {topic.name}
              </button>
            ))}
          </div>
        </CardBody>
      </Card>

      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader
            headingLevel="h3"
            title={t("store.kb.orderLookupTitle")}
            description={t("store.ext.track.lookupDesc")}
            actions={<PackageSearch className="h-4 w-4 text-primary" aria-hidden="true" />}
          />
          <CardBody>
            <form onSubmit={handleQuickOrderLookup} className="flex flex-col gap-2.5 sm:flex-row">
              <label htmlFor="kb-order-id" className="sr-only">
                {t("store.account.orderId")}
              </label>
              <Input
                id="kb-order-id"
                required
                placeholder={t("store.account.orderId")}
                value={lookupOrderId}
                onChange={(e) => setLookupOrderId(e.target.value)}
                className="min-h-11 text-base sm:text-sm"
              />
              <label htmlFor="kb-order-tok" className="sr-only">
                {t("store.account.trackingToken")}
              </label>
              <Input
                id="kb-order-tok"
                placeholder={t("store.account.trackingToken")}
                value={lookupToken}
                onChange={(e) => setLookupToken(e.target.value)}
                className="min-h-11 text-base sm:text-sm"
              />
              <Button type="submit" size="md" className="min-h-11 w-full shrink-0 sm:w-auto">
                {t("store.kb.orderLookupBtn")}
              </Button>
            </form>
          </CardBody>
        </Card>

        <div className="grid grid-cols-2 gap-3 lg:col-span-5">
          <Link
            to={ROUTES.storePage(slug, "returns")}
            className="flex min-h-[88px] flex-col justify-between rounded-xl border border-border bg-card p-3.5 transition-colors hover:border-primary/40 hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-4"
          >
            <RotateCcw className="h-5 w-5 text-primary" aria-hidden="true" />
            <div className="mt-2.5">
              <div className="text-sm font-semibold text-foreground">{t("store.footer.purchaseReturns")}</div>
              <p className="mt-0.5 text-xs text-muted-foreground">{t("store.product.thirtyDayReturns")}</p>
            </div>
          </Link>
          <Link
            to={ROUTES.storePage(slug, "contact")}
            className="flex min-h-[88px] flex-col justify-between rounded-xl border border-border bg-card p-3.5 transition-colors hover:border-primary/40 hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-4"
          >
            <MessageSquare className="h-5 w-5 text-primary" aria-hidden="true" />
            <div className="mt-2.5">
              <div className="text-sm font-semibold text-foreground">{t("store.info.openTicketTitle")}</div>
              <p className="mt-0.5 text-xs text-muted-foreground">{t("store.product.directSupport")}</p>
            </div>
          </Link>
        </div>
      </div>

      <section className="space-y-3" aria-labelledby="kb-topics-heading">
        <div className="flex items-center justify-between gap-2">
          <h3 id="kb-topics-heading" className="text-sm font-semibold text-foreground">
            {t("store.kb.popularTopics")}
          </h3>
          {activeCategory !== "all" && (
            <button
              type="button"
              onClick={() => setActiveCategory("all")}
              className="inline-flex min-h-11 items-center rounded-md px-2 text-xs font-medium text-primary hover:underline cursor-pointer"
            >
              {t("store.kb.allCategories")}
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-5">
          {topicCards.map((topic) => {
            const Icon = topic.icon;
            const count = articles.filter((a) => a.category === topic.id).length;
            const selected = activeCategory === topic.id;
            return (
              <button
                key={topic.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setActiveCategory(selected ? "all" : topic.id)}
                className={`min-h-[88px] rounded-xl border p-3.5 text-start transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-4 ${
                  selected
                    ? "border-primary bg-accent/30"
                    : "border-border bg-card hover:border-primary/40"
                }`}
              >
                <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
                <div className="mt-2 text-xs font-semibold text-foreground">{topic.name}</div>
                <div className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{topic.desc}</div>
                <div className="mt-2 text-[11px] font-medium text-primary">
                  {t("store.ext.kb.articlesCount", { count })}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <Card>
        <CardHeader
          headingLevel="h3"
          title={activeCategory === "all" ? t("store.footer.supportKb") : (catLabels[activeCategory] ?? activeCategory)}
          description={t("store.ext.kb.articlesCount", { count: filtered.length })}
          actions={<BookOpen className="h-4 w-4 text-primary" aria-hidden="true" />}
        />
        <CardBody className="divide-y divide-border p-0">
          {filtered.length === 0 ? (
            <div className="space-y-3 p-8 text-center">
              <div className="text-sm font-semibold text-foreground">
                {t("store.kb.noResults")}
              </div>
              <div className="flex flex-col justify-center gap-2 sm:flex-row">
                <Button
                  size="sm"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => {
                    setSearch("");
                    setActiveCategory("all");
                  }}
                >
                  {t("store.ext.catalog.clearFilters")}
                </Button>
                <Link
                  to={ROUTES.storePage(slug, "contact")}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground"
                >
                  {t("store.info.openTicketTitle")}
                </Link>
              </div>
            </div>
          ) : (
            filtered.map((item) => {
              const isOpen = openId === item.id;
              const vote = helpfulMap[item.id];
              return (
                <div key={item.id}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`kb-panel-${item.id}`}
                    onClick={() => setOpenId(isOpen ? null : item.id)}
                    className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3.5 text-start transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer sm:px-5 sm:py-4"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium uppercase tracking-wider text-primary">
                        {catLabels[item.category] ?? item.category}
                      </div>
                      <div className="mt-0.5 break-words text-sm font-semibold text-foreground">{item.q}</div>
                    </div>
                    {isOpen ? (
                      <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    )}
                  </button>

                  {isOpen && (
                    <div
                      id={`kb-panel-${item.id}`}
                      className="space-y-4 border-t border-border/60 bg-muted/20 px-4 py-4 sm:px-5"
                    >
                      <p className="break-words text-sm leading-relaxed text-muted-foreground">{item.a}</p>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        {item.actionLabel && item.actionTo && (
                          <Link
                            to={item.actionTo}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-md text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {item.actionLabel}
                            <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
                          </Link>
                        )}

                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span>{t("store.kb.helpfulQuestion")}</span>
                          <button
                            type="button"
                            aria-label={t("common.yes")}
                            aria-pressed={vote === "yes"}
                            onClick={() => handleVote(item.id, "yes")}
                            className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3 cursor-pointer ${
                              vote === "yes"
                                ? "border-primary bg-accent text-accent-foreground"
                                : "border-border bg-card hover:text-foreground"
                            }`}
                          >
                            <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                            {t("common.yes")}
                          </button>
                          <button
                            type="button"
                            aria-label={t("common.no")}
                            aria-pressed={vote === "no"}
                            onClick={() => handleVote(item.id, "no")}
                            className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3 cursor-pointer ${
                              vote === "no"
                                ? "border-destructive bg-red-50 text-destructive dark:bg-red-950/30"
                                : "border-border bg-card hover:text-foreground"
                            }`}
                          >
                            <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
                            {t("common.no")}
                          </button>
                        </div>
                      </div>

                      {vote === "no" && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5 text-xs">
                          <span className="text-muted-foreground">
                            {t("store.ext.kb.stillNeedHelpDesc", { supportEmail: supportAddress })}
                          </span>
                          <Link
                            to={ROUTES.storePage(slug, "contact")}
                            className="inline-flex min-h-11 items-center font-semibold text-primary hover:underline"
                          >
                            {t("store.info.openTicketTitle")} →
                          </Link>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </CardBody>
      </Card>

      <Card>
        <CardBody className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <HelpCircle className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <div className="min-w-0 text-xs">
              <div className="font-semibold text-foreground">{t("store.ext.kb.stillNeedHelp")}</div>
              <p className="mt-0.5 break-words text-muted-foreground">
                {t("store.ext.kb.stillNeedHelpDesc", { supportEmail: supportAddress })}
              </p>
            </div>
          </div>
          <Link
            to={ROUTES.storePage(slug, "contact")}
            className="inline-flex min-h-11 w-full shrink-0 items-center justify-center rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90 sm:w-auto"
          >
            {t("store.footer.contactSupport")}
          </Link>
        </CardBody>
      </Card>
    </div>
  );
}
