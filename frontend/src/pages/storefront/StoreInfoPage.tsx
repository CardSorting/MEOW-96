// [LAYER: UI]
import { lazy, Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ChevronRight,
  Flag,
  Mail,
  MessageSquare,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Store,
  Truck,
} from "lucide-react";
import { Link, useParams } from "react-router-dom";
import {
  createStoreTicket,
  listCustomerTickets,
  replyStoreTicket,
} from "@/api/storefront";
import { CommandTriggerButton } from "@/components/ui/CommandTriggerButton";
import { LoadingState } from "@/components/ui/StateViews";

const StoreKnowledgeBase = lazy(() =>
  import("./StoreKnowledgeBase").then((m) => ({
    default: m.StoreKnowledgeBase,
  })),
);
import { Badge, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useStorefront } from "@/layouts/StorefrontLayout";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { ROUTES } from "@/lib/routes";
import { loadStorefrontToken } from "@/lib/storage";
import { usePageSeo } from "@/lib/seo";
import { buildDynamicPageContent } from "@/lib/storefront-policies";
import type { CmsTicketRecord } from "@/types/galx";

export function StoreInfoPage() {
  const { pageSlug = "about" } = useParams<{ pageSlug: string }>();
  const { slug, store, branding, categories, catalog, compliancePolicy, openReportModal } =
    useStorefront();
  const { toast } = useToast();
  const { t, formatDate } = useI18n();

  const storeName = branding.storeName || slug;
  const currency = branding.currency || "USD";
  const supportAddress =
    branding.supportEmail?.trim() ||
    (branding.customDomain
      ? `support@${branding.customDomain}`
      : `support+${slug}@galx.store`);

  const content = buildDynamicPageContent(
    pageSlug,
    storeName,
    slug,
    branding.tagline,
    currency,
    supportAddress,
    categories,
    {
      legalEntityName: compliancePolicy?.legalEntityName ?? branding.legalEntityName,
      copyrightNotice: compliancePolicy?.copyrightNotice ?? branding.copyrightNotice,
      dmcaContactEmail: compliancePolicy?.dmcaContactEmail ?? branding.dmcaContactEmail,
    },
    t,
  );

  usePageSeo({
    title: `${content.title} — ${storeName} | GALX`,
    description: `Store policies, support, and details for ${storeName} on GALX.`,
  });

  const [hasToken, setHasToken] = useState(() => Boolean(loadStorefrontToken(slug)));
  const [tickets, setTickets] = useState<CmsTicketRecord[]>([]);
  const [subject, setSubject] = useState("");
  const [orderId, setOrderId] = useState("");
  const [priority, setPriority] = useState<"low" | "normal" | "high">("normal");
  const [messageBody, setMessageBody] = useState("");
  const [replyByTicket, setReplyByTicket] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const loadTickets = useCallback(async () => {
    const tok = loadStorefrontToken(slug);
    setHasToken(Boolean(tok));
    if (!tok) return;
    try {
      const list = await listCustomerTickets(slug);
      setTickets(list);
    } catch {
      // ignore if session expired
    }
  }, [slug]);

  useEffect(() => {
    if (pageSlug === "contact") {
      void loadTickets();
    }
  }, [pageSlug, loadTickets]);

  async function handleCreateTicket(e: FormEvent) {
    e.preventDefault();
    if (!subject.trim() || !messageBody.trim()) return;
    setBusy(true);
    try {
      const created = await createStoreTicket(slug, {
        subject: subject.trim(),
        body: messageBody.trim(),
        priority,
        ...(orderId.trim() ? { order_id: orderId.trim() } : {}),
      });
      setTickets((prev) => [created, ...prev]);
      setSubject("");
      setOrderId("");
      setMessageBody("");
      toast({ kind: "success", title: t("store.ext.support.ticketCreated"), description: created.ticket_id });
    } catch (err) {
      toast({
        kind: "error",
        title: t("common.errorTitle"),
        description: err instanceof Error ? err.message : t("store.info.signInToView"),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleReplyTicket(ticketId: string, e: FormEvent) {
    e.preventDefault();
    const text = (replyByTicket[ticketId] ?? "").trim();
    if (!text) return;
    setBusy(true);
    try {
      const updated = await replyStoreTicket(slug, ticketId, text);
      setTickets((prev) =>
        prev.map((t) => (t.ticket_id === updated.ticket_id ? updated : t)),
      );
      setReplyByTicket((prev) => ({ ...prev, [ticketId]: "" }));
      toast({ kind: "success", title: t("store.ext.support.replySent") });
    } catch (err) {
      toast({
        kind: "error",
        title: t("common.errorTitle"),
        description: err instanceof Error ? err.message : t("common.errorTitle"),
      });
    } finally {
      setBusy(false);
    }
  }

  const policyNavItems = [
    { key: "about", label: t("store.footer.aboutUs") },
    { key: "contact", label: t("store.footer.contactSupport") },
    { key: "faq", label: t("store.footer.supportKb") },
    { key: "returns", label: t("store.footer.purchaseReturns") },
    { key: "privacy", label: t("store.footer.privacyPolicy") },
    { key: "cookies", label: t("store.footer.cookiePolicy") },
    { key: "terms", label: t("store.footer.termsOfService") },
    { key: "copyright", label: t("store.footer.copyrightDmca") },
    { key: "conduct", label: t("store.footer.conductSafety") },
    { key: "accessibility", label: t("store.footer.accessibilityStatement") },
  ];

  const storeAvatarUrl = branding.bio?.avatarUrl || branding.logoUrl;
  const storeBio =
    branding.bio?.bio?.trim() ||
    branding.tagline?.trim() ||
    store?.description?.trim() ||
    t("policy.faq.subtitle", { storeName });
  const storeInitials =
    storeName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join("") || "S";

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-background">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-3 py-2 sm:px-5">
        <nav aria-label={t("store.nav.breadcrumbAria")} className="flex min-w-0 items-center gap-1.5 text-xs">
          <Link
            to={ROUTES.storeRoot(slug)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-background px-3 font-medium text-foreground hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
            <span className="max-w-[110px] truncate sm:max-w-[200px]">{storeName}</span>
          </Link>
          <ChevronRight className="hidden h-3.5 w-3.5 shrink-0 text-muted-foreground sm:inline rtl:rotate-180" aria-hidden="true" />
          <Link
            to={ROUTES.storePage(slug, "faq")}
            className="hidden truncate font-medium text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded sm:inline"
          >
            {t("store.ext.helpPolicies")}
          </Link>
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
          <span aria-current="page" className="truncate font-semibold text-foreground">
            {content.title}
          </span>
        </nav>

        <div className="flex shrink-0 items-center gap-1.5">
          <CommandTriggerButton />
          <Link
            to={ROUTES.storeMessages(slug)}
            aria-label={t("store.nav.messages")}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MessageSquare className="h-4 w-4 text-primary" aria-hidden="true" />
            <span className="hidden sm:inline">{t("store.nav.messages")}</span>
          </Link>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 w-full overflow-hidden">
        <aside
          aria-label={t("store.ext.helpPolicies")}
          className="hidden lg:flex lg:w-80 xl:w-96 shrink-0 flex-col space-y-4 overflow-y-auto border-e border-border bg-card/40 p-4"
        >
          <div className="space-y-3 rounded-xl border border-border bg-card p-4">
            <div className="flex items-start gap-3.5">
              <div className="relative shrink-0">
                {storeAvatarUrl ? (
                  <img
                    src={resolveCdnImageUrl(storeAvatarUrl)}
                    alt={storeName}
                    className="h-14 w-14 rounded-full border border-border object-cover shadow-sm"
                  />
                ) : (
                  <div className="flex h-14 w-14 items-center justify-center rounded-full border border-primary/25 bg-primary/10 text-base font-bold text-primary shadow-sm">
                    {storeInitials}
                  </div>
                )}
                <span
                  aria-label={t("common.active")}
                  className="absolute bottom-0 end-0 h-3.5 w-3.5 rounded-full border-2 border-card bg-emerald-500"
                />
              </div>

              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-bold text-foreground">{storeName}</p>
                  <Badge tone="success" className="shrink-0">
                    {t("console.nav.support")}
                  </Badge>
                </div>
                <p className="truncate text-xs text-muted-foreground">@{slug}</p>
                <p className="line-clamp-3 pt-1 text-xs leading-relaxed text-muted-foreground">
                  {storeBio}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-border/70 pt-2.5 text-[11px] text-muted-foreground">
              <span>{supportAddress}</span>
              <Link
                to={ROUTES.storeBio(slug)}
                className="rounded font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t("store.nav.bio")}
              </Link>
            </div>
          </div>

          <nav aria-label={t("store.ext.helpPolicies")} className="space-y-1 rounded-xl border border-border bg-card p-2">
            {policyNavItems.map((item) => {
              const active = pageSlug === item.key;
              return (
                <Link
                  key={item.key}
                  to={ROUTES.storePage(slug, item.key)}
                  aria-current={active ? "page" : undefined}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active
                    ? "bg-primary text-primary-foreground"
                    : "text-foreground hover:bg-muted/70"
                    }`}
                >
                  <span>{item.label}</span>
                  <ChevronRight className="h-3.5 w-3.5 opacity-60 rtl:rotate-180" aria-hidden="true" />
                </Link>
              );
            })}
          </nav>

          <div className="space-y-2 rounded-xl border border-border bg-card p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {t("store.bio.quickLinks")}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Link
                to={ROUTES.storeRoot(slug)}
                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ShoppingBag className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {t("store.nav.home")}
              </Link>
              <Link
                to={ROUTES.storeMessages(slug)}
                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <MessageSquare className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {t("store.nav.messages")}
              </Link>
            </div>
          </div>
        </aside>

        {/* Right Full-Height Scrollable Help / FAQ / Policy Content */}
        <section
          aria-label={content.title}
          className="flex min-w-0 flex-1 flex-col overflow-y-auto bg-background"
        >
          <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
            <div className="space-y-1 border-b border-border/70 pb-4">
              <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                {content.title}
              </h1>
              <p className="text-sm text-muted-foreground">{content.subtitle}</p>
            </div>

            <nav
              aria-label="Store information & policies mobile"
              className="flex gap-2 overflow-x-auto pb-1 lg:hidden"
            >
              {policyNavItems.map((item) => {
                const active = pageSlug === item.key;
                return (
                  <Link
                    key={item.key}
                    to={ROUTES.storePage(slug, item.key)}
                    aria-current={active ? "page" : undefined}
                    className={`inline-flex min-h-11 shrink-0 items-center rounded-full border px-3.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-muted-foreground hover:text-foreground"
                      }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            {pageSlug === "about" && (
              <div className="grid gap-4 sm:grid-cols-3">
                <Card>
                  <CardBody className="flex items-start gap-3">
                    <Store className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                    <div className="text-xs">
                      <div className="font-semibold text-foreground">{t("store.catalog.count", { count: catalog.length })}</div>
                      <p className="mt-0.5 text-muted-foreground">
                        {t("store.ext.bio.collectionsCount", { count: categories.length || 1 })}
                      </p>
                    </div>
                  </CardBody>
                </Card>
                <Card>
                  <CardBody className="flex items-start gap-3">
                    <Truck className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                    <div className="text-xs">
                      <div className="font-semibold text-foreground">{t("store.product.trackedShipping")}</div>
                      <p className="mt-0.5 text-muted-foreground">
                        {t("store.ext.home.trustTrackedSub")}
                      </p>
                    </div>
                  </CardBody>
                </Card>
                <Card>
                  <CardBody className="flex items-start gap-3">
                    <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                    <div className="text-xs">
                      <div className="font-semibold text-foreground">{t("store.product.directSupport")}</div>
                      <p className="mt-0.5 text-muted-foreground">
                        <Link
                          to={ROUTES.storePage(slug, "contact")}
                          className="underline hover:text-foreground"
                        >
                          {t("store.footer.contactSupport")}
                        </Link>
                      </p>
                    </div>
                  </CardBody>
                </Card>
              </div>
            )}

            {pageSlug === "returns" && (
              <div className="grid gap-4 sm:grid-cols-3">
                <Card>
                  <CardBody className="flex items-start gap-3">
                    <Truck className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                    <div className="text-xs">
                      <div className="font-semibold text-foreground">{t("store.product.trackedShipping")}</div>
                      <p className="mt-0.5 text-muted-foreground">
                        {t("store.product.trackedShipping")}
                      </p>
                    </div>
                  </CardBody>
                </Card>
                <Card>
                  <CardBody className="flex items-start gap-3">
                    <RotateCcw className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                    <div className="text-xs">
                      <div className="font-semibold text-foreground">{t("store.product.thirtyDayReturns")}</div>
                      <p className="mt-0.5 text-muted-foreground">{currency}</p>
                    </div>
                  </CardBody>
                </Card>
                <Card>
                  <CardBody className="flex items-start gap-3">
                    <MessageSquare className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                    <div className="text-xs">
                      <div className="font-semibold text-foreground">{t("store.info.openTicketTitle")}</div>
                      <p className="mt-0.5 text-muted-foreground">
                        <Link
                          to={ROUTES.storePage(slug, "contact")}
                          className="underline hover:text-foreground"
                        >
                          {t("store.footer.contactSupport")}
                        </Link>
                      </p>
                    </div>
                  </CardBody>
                </Card>
              </div>
            )}

            {pageSlug === "contact" && (
              <div className="grid gap-6 lg:grid-cols-12">
                <Card className="lg:col-span-6">
                  <CardHeader
                    title={t("store.info.openTicketTitle")}
                    description={t("store.info.openTicketDesc")}
                    actions={<Mail className="h-4 w-4 text-primary" aria-hidden="true" />}
                  />
                  <CardBody>
                    {hasToken ? (
                      <form onSubmit={handleCreateTicket} className="space-y-4">
                        <Field label={t("store.info.subject")} htmlFor="sup-subj">
                          <Input
                            id="sup-subj"
                            required
                            placeholder={t("store.info.subject")}
                            value={subject}
                            onChange={(e) => setSubject(e.target.value)}
                            className="min-h-11 text-base sm:text-sm"
                          />
                        </Field>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Field label={t("store.info.orderIdOpt")} htmlFor="sup-order">
                            <Input
                              id="sup-order"
                              placeholder="ord_..."
                              value={orderId}
                              onChange={(e) => setOrderId(e.target.value)}
                              className="min-h-11 text-base sm:text-sm"
                            />
                          </Field>
                          <Field label={t("store.info.priority")} htmlFor="sup-prio">
                            <Select
                              id="sup-prio"
                              value={priority}
                              onChange={(e) =>
                                setPriority(e.target.value as "low" | "normal" | "high")
                              }
                              className="min-h-11 text-base sm:text-sm"
                            >
                              <option value="low">{t("store.info.prioLow")}</option>
                              <option value="normal">{t("store.info.prioNormal")}</option>
                              <option value="high">{t("store.info.prioHigh")}</option>
                            </Select>
                          </Field>
                        </div>
                        <Field label={t("store.info.message")} htmlFor="sup-msg">
                          <Textarea
                            id="sup-msg"
                            required
                            placeholder={t("store.messages.placeholder")}
                            value={messageBody}
                            onChange={(e) => setMessageBody(e.target.value)}
                            className="text-base sm:text-sm"
                          />
                        </Field>
                        <Button type="submit" loading={busy} className="min-h-11 w-full">
                          <Send className="h-4 w-4" aria-hidden="true" />
                          {t("store.info.submitTicket")}
                        </Button>
                      </form>
                    ) : (
                      <div className="space-y-4 text-xs text-muted-foreground">
                        <p className="leading-relaxed">
                          {t("store.info.signInPrompt")}
                        </p>
                        <Link
                          to={`${ROUTES.storeAccount(slug)}?returnTo=${encodeURIComponent(ROUTES.storePage(slug, "contact"))}`}
                          className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90"
                        >
                          {t("store.info.signInCta")}
                        </Link>
                      </div>
                    )}
                  </CardBody>
                </Card>

                <Card className="lg:col-span-6">
                  <CardHeader
                    title={t("store.info.yourThreads")}
                    description={t("store.info.yourThreadsDesc")}
                  />
                  <CardBody className="space-y-4">
                    {!hasToken ? (
                      <div className="text-xs text-muted-foreground">
                        {t("store.info.signInToView")}
                      </div>
                    ) : tickets.length === 0 ? (
                      <div className="text-xs text-muted-foreground">
                        {t("store.info.noTickets")}
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {tickets.map((tkt) => (
                          <div key={tkt.ticket_id} className="rounded-lg border border-border p-3.5 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <div className="text-sm font-semibold text-foreground">{tkt.subject}</div>
                                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted-foreground">
                                  <span>{tkt.ticket_id}</span>
                                  {tkt.order_id && (
                                    <Link
                                      to={`${ROUTES.storeTrack(slug)}?order_id=${encodeURIComponent(tkt.order_id)}`}
                                      className="text-primary hover:underline"
                                    >
                                      {t("store.order.title", { orderId: tkt.order_id })}
                                    </Link>
                                  )}
                                </div>
                              </div>
                              <Badge tone={statusTone(tkt.status)}>{tkt.status}</Badge>
                            </div>

                            <div className="space-y-2 border-t border-border pt-2.5">
                              {tkt.messages.map((m) => (
                                <div key={m.message_id} className="rounded bg-muted/40 p-2.5 text-xs">
                                  <div className="mb-0.5 flex justify-between text-[11px] text-muted-foreground">
                                    <span className="font-medium text-foreground">
                                      {m.author_name || m.sender_name || m.author_role || m.sender_role || t("store.info.message")}
                                    </span>
                                    <span>{formatDate(m.created_at)}</span>
                                  </div>
                                  <p className="text-foreground">{m.body}</p>
                                </div>
                              ))}
                            </div>

                            <form
                              onSubmit={(e) => void handleReplyTicket(tkt.ticket_id, e)}
                              className="flex flex-col gap-2 sm:flex-row"
                            >
                              <label htmlFor={`reply-${tkt.ticket_id}`} className="sr-only">
                                {t("store.ext.support.writeReply")}
                              </label>
                              <Input
                                id={`reply-${tkt.ticket_id}`}
                                placeholder={t("store.ext.support.writeReply")}
                                value={replyByTicket[tkt.ticket_id] ?? ""}
                                onChange={(e) =>
                                  setReplyByTicket((prev) => ({
                                    ...prev,
                                    [tkt.ticket_id]: e.target.value,
                                  }))
                                }
                                className="min-h-11 text-base sm:text-sm"
                              />
                              <Button
                                type="submit"
                                size="sm"
                                variant="outline"
                                loading={busy}
                                className="min-h-11 w-full shrink-0 sm:w-auto"
                              >
                                {t("common.send")}
                              </Button>
                            </form>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardBody>
                </Card>
              </div>
            )}

            {pageSlug === "faq" && (
              <Suspense fallback={<LoadingState label={t("common.loading")} />}>
                <StoreKnowledgeBase
                  slug={slug}
                  storeName={storeName}
                  currency={currency}
                  supportAddress={supportAddress}
                />
              </Suspense>
            )}

            {pageSlug === "copyright" && (
              <Card className="border-amber-200 bg-amber-50/40 dark:border-amber-900 dark:bg-amber-950/20">
                <CardBody className="flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1 text-xs">
                    <div className="flex items-center gap-1.5 font-semibold text-foreground">
                      <ShieldAlert className="h-4 w-4 text-amber-600" aria-hidden="true" />
                      <span>{t("report.cat.copyright_ip.label")}</span>
                    </div>
                    <p className="text-muted-foreground">
                      {t("report.cat.copyright_ip.desc")}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    className="min-h-11 w-full sm:w-auto"
                    onClick={() =>
                      openReportModal({
                        defaultCategory: "copyright_ip",
                        targetKind: "storefront",
                        targetLabel: storeName,
                      })
                    }
                  >
                    <Flag className="h-4 w-4" aria-hidden="true" />
                    {t("report.submitBtn")}
                  </Button>
                </CardBody>
              </Card>
            )}

            {pageSlug === "conduct" && (
              <Card className="border-primary/30 bg-accent/15">
                <CardBody className="flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1 text-xs">
                    <div className="flex items-center gap-1.5 font-semibold text-foreground">
                      <ShieldCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                      <span>{t("store.footer.conductSafety")}</span>
                    </div>
                    <p className="text-muted-foreground">
                      {t("policy.conduct.subtitle", { storeName })}
                    </p>
                  </div>
                  <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
                    <Link
                      to={ROUTES.storeMessages(slug)}
                      className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-card px-3.5 text-xs font-medium text-foreground hover:bg-muted/60"
                    >
                      {t("store.messages.blockStore")}
                    </Link>
                    <Button
                      type="button"
                      size="sm"
                      className="min-h-11"
                      onClick={() =>
                        openReportModal({
                          defaultCategory: "harassment_abuse",
                          targetKind: "storefront",
                          targetLabel: storeName,
                        })
                      }
                    >
                      <Flag className="h-4 w-4" aria-hidden="true" />
                      {t("store.messages.reportDm")}
                    </Button>
                  </div>
                </CardBody>
              </Card>
            )}

            {content.sections.length > 0 && (
              <Card>
                <CardBody className="space-y-6 p-4 sm:p-6">
                  {content.sections.map((sec, idx) => (
                    <section key={`${idx}-${sec.heading}`} className="space-y-2">
                      <h2 className="text-base font-semibold tracking-tight text-foreground sm:text-sm">
                        {sec.heading}
                      </h2>
                      <p className="break-words whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                        {sec.body}
                      </p>
                    </section>
                  ))}
                </CardBody>
              </Card>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
