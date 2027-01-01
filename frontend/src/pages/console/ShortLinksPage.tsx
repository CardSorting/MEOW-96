// [LAYER: UI]
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  BarChart3,
  Download,
  Globe,
  MousePointerClick,
  Plus,
  Scissors,
} from "lucide-react";
import { Link } from "react-router-dom";
import {
  getStoreAnalytics,
  parseStorefrontConfig,
  publishStorefront,
  saveStorefrontConfig,
} from "@/api/console";
import { resolveBackendPath } from "@/api/http";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { FilterToolbar } from "@/components/ui/FilterToolbar";
import { Field, Input, Select } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { copyTextToClipboard } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import {
  PARENT_SHORT_DOMAIN,
  buildBrandedShortUrl,
  buildDestinationWithUtm,
  buildTrackedRedirectPath,
  generateShortCode,
  normalizeShortCode,
} from "@/lib/short-links";
import { sanitizeExternalUrl } from "@/lib/socials";
import type { CmsSiteAnalyticsRecord, ShortLinkRecord } from "@/types/galx";
import { DraftStoreBanner, NoStoreState } from "./NoStoreState";
import { ShortLinksListCard } from "./ShortLinksListCard";

const CHANNELS = [
  { id: "social", label: "Social Media" },
  { id: "sms", label: "SMS / Messaging" },
  { id: "email", label: "Email Campaign" },
  { id: "qr-print", label: "QR / Print Flyer" },
  { id: "ads", label: "Paid Ads" },
];

export function ShortLinksPage() {
  const { activeStore, activeSlug, upsertStore } = useAuth();
  const { t } = useI18n();
  const { toast } = useToast();

  const [links, setLinks] = useState<ShortLinkRecord[]>([]);
  const [analytics, setAnalytics] = useState<CmsSiteAnalyticsRecord | null>(null);
  const [destination, setDestination] = useState("");
  const [customCode, setCustomCode] = useState("");
  const [title, setTitle] = useState("");
  const [channel, setChannel] = useState("social");
  const [utmCampaign, setUtmCampaign] = useState("");
  const [search, setSearch] = useState("");
  const [channelFilter, setChannelFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"newest" | "clicks">("newest");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<ShortLinkRecord | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDest, setEditDest] = useState("");
  const [editChannel, setEditChannel] = useState("social");
  const [qrTarget, setQrTarget] = useState<ShortLinkRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ShortLinkRecord | null>(null);
  const [busy, setBusy] = useState(false);

  const cfg = useMemo(() => parseStorefrontConfig(activeStore), [activeStore]);
  const liveSlug = activeStore?.published?.slug || activeSlug || "";
  const activeAppIdRef = useRef<string | null>(activeStore?.app_id ?? null);
  activeAppIdRef.current = activeStore?.app_id ?? null;

  useEffect(() => {
    setDestination("");
    setCustomCode("");
    setTitle("");
    setUtmCampaign("");
    setSearch("");
    setChannelFilter("all");
    setCopiedId(null);
    setEditing(null);
    setQrTarget(null);

    if (!activeStore) {
      setLinks([]);
      return;
    }

    setLinks(parseStorefrontConfig(activeStore).shortLinks ?? []);
  }, [activeStore]);

  useEffect(() => {
    const appId = activeStore?.app_id;
    if (!appId) {
      setAnalytics(null);
      return;
    }

    let cancelled = false;
    void getStoreAnalytics(appId)
      .then((res) => {
        if (!cancelled) setAnalytics(res);
      })
      .catch(() => {
        if (!cancelled) setAnalytics(null);
      });

    return () => {
      cancelled = true;
    };
  }, [activeStore?.app_id]);

  const filteredLinks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = links.filter((l) => {
      const matchChan = channelFilter === "all" || l.channel === channelFilter;
      const matchQuery =
        !q ||
        l.title.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q) ||
        l.destinationUrl.toLowerCase().includes(q);
      return matchChan && matchQuery;
    });
    if (sortBy === "clicks") {
      return [...list].sort(
        (a, b) => (analytics?.link_clicks?.[b.id] ?? 0) - (analytics?.link_clicks?.[a.id] ?? 0),
      );
    }
    return list;
  }, [links, search, channelFilter, sortBy, analytics]);

  async function persistLinks(nextLinks: ShortLinkRecord[]) {
    if (!activeStore) return;
    const targetAppId = activeStore.app_id;
    setBusy(true);
    try {
      const nextCfg = { ...cfg, shortLinks: nextLinks };
      const updatedApp = activeStore.published
        ? await publishStorefront(targetAppId, {
            slug: activeStore.published.slug,
            visibility: activeStore.published.visibility,
            custom_domain: cfg.customDomain.trim() || undefined,
            config: nextCfg,
          })
        : await saveStorefrontConfig(targetAppId, nextCfg);
      if (activeAppIdRef.current !== targetAppId) return;
      setLinks(nextLinks);
      upsertStore(updatedApp);
    } finally {
      if (activeAppIdRef.current === targetAppId) setBusy(false);
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    const resolvedUrl = buildDestinationWithUtm(destination, channel, utmCampaign);
    if (!resolvedUrl) {
      toast({
        kind: "error",
        title: "Invalid destination URL",
        description: "Enter a valid https:// destination URL.",
      });
      return;
    }
    const code = normalizeShortCode(customCode) || generateShortCode();
    if (links.some((l) => l.code === code)) {
      toast({
        kind: "error",
        title: "Short code already exists",
        description: `Code "${code}" is already in use.`,
      });
      return;
    }

    const record: ShortLinkRecord = {
      id: code,
      code,
      title: title.trim() || code,
      destinationUrl: resolvedUrl,
      channel,
      utmCampaign: utmCampaign.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    try {
      await persistLinks([record, ...links]);
      setDestination("");
      setCustomCode("");
      setTitle("");
      setUtmCampaign("");
      toast({
        kind: "success",
        title: "Short link created",
        description: buildBrandedShortUrl(code, liveSlug, cfg.customDomain),
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Could not save short link",
        description: err instanceof Error ? err.message : "Error",
      });
    }
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const cleanDest = sanitizeExternalUrl(editDest);
    if (!cleanDest) {
      toast({ kind: "error", title: "Invalid destination URL" });
      return;
    }
    try {
      const next = links.map((l) =>
        l.id === editing.id
          ? {
            ...l,
            title: editTitle.trim() || l.code,
            destinationUrl: cleanDest,
            channel: editChannel,
          }
          : l,
      );
      await persistLinks(next);
      setEditing(null);
      toast({ kind: "success", title: "Short link updated" });
    } catch (err) {
      toast({
        kind: "error",
        title: "Update failed",
        description: err instanceof Error ? err.message : "Error",
      });
    }
  }

  async function handleCopy(id: string, shortUrl: string) {
    const ok = await copyTextToClipboard(shortUrl);
    if (!ok) {
      toast({ kind: "error", title: "Could not copy short link", description: shortUrl });
      return;
    }
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
    toast({ kind: "success", title: "Copied short link", description: shortUrl });
  }

  function applyQuickTarget(path: string, label: string) {
    const origin =
      typeof window !== "undefined" ? window.location.origin : `https://${PARENT_SHORT_DOMAIN}`;
    setDestination(`${origin}${path}`);
    if (!title.trim()) setTitle(label);
  }

  if (!activeStore) {
    return (
      <NoStoreState description="Select a store to create branded galx.ai short links and track clicks." />
    );
  }

  const activeDomain = cfg.customDomain.trim() || PARENT_SHORT_DOMAIN;
  const channelEntries = Object.entries(analytics?.channel_counts ?? {}).sort(
    ([, a], [, b]) => b - a,
  );
  const topChannel = channelEntries[0];
  const publishedSlug = activeStore.published?.slug;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("console.page.links")}
        description={t("console.ext.creator.linksSubtitle")}
        actions={
          <>
            <Link
              to={ROUTES.consoleBio}
              className="inline-flex min-h-11 items-center rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:h-8"
            >
              {t("console.nav.bio")}
            </Link>
            <Link
              to={ROUTES.consoleAnalytics}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:h-8"
            >
              <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.nav.analytics")}
            </Link>
          </>
        }
      />

      <DraftStoreBanner store={activeStore} />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardBody className="flex items-start justify-between">
            <div>
              <div className="text-xs text-muted-foreground">Active Short Links</div>
              <div className="mt-1.5 text-2xl font-bold">{links.length}</div>
            </div>
            <Scissors className="h-4 w-4 text-primary" aria-hidden="true" />
          </CardBody>
        </Card>
        <Card>
          <CardBody className="flex items-start justify-between">
            <div>
              <div className="text-xs text-muted-foreground">Tracked Link Clicks</div>
              <div className="mt-1.5 text-2xl font-bold">
                {analytics?.total_link_clicks ?? 0}
              </div>
              {topChannel && (
                <div className="mt-1 text-[11px] text-muted-foreground">
                  Top channel: {topChannel[0]} ({topChannel[1]})
                </div>
              )}
            </div>
            <MousePointerClick className="h-4 w-4 text-primary" aria-hidden="true" />
          </CardBody>
        </Card>
        <Card>
          <CardBody className="flex items-start justify-between">
            <div>
              <div className="text-xs text-muted-foreground">Branded Domain</div>
              <div className="mt-1.5 font-mono text-base font-semibold">{activeDomain}</div>
              <div className="mt-1 text-[11px] text-muted-foreground">
                {cfg.customDomain.trim() ? "Custom domain active" : `Default ${PARENT_SHORT_DOMAIN}`}
              </div>
            </div>
            <Globe className="h-4 w-4 text-primary" aria-hidden="true" />
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Shorten a URL"
          description={`Links route under ${activeDomain} with tracked /go/:link_id redirects.`}
          actions={
            publishedSlug && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-muted-foreground">Quick target:</span>
                <button
                  type="button"
                  onClick={() => applyQuickTarget(ROUTES.storeRoot(publishedSlug), "Storefront Home")}
                  className="min-h-10 rounded border border-border px-2.5 py-1 hover:bg-muted cursor-pointer sm:min-h-0 sm:px-2 sm:py-0.5"
                >
                  Home
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickTarget(ROUTES.storeProducts(publishedSlug), "Full Catalog")}
                  className="min-h-10 rounded border border-border px-2.5 py-1 hover:bg-muted cursor-pointer sm:min-h-0 sm:px-2 sm:py-0.5"
                >
                  Catalog
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickTarget(ROUTES.storeBio(publishedSlug), "Link in Bio")}
                  className="min-h-10 rounded border border-border px-2.5 py-1 hover:bg-muted cursor-pointer sm:min-h-0 sm:px-2 sm:py-0.5"
                >
                  Bio
                </button>
              </div>
            )
          }
        />
        <CardBody>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("console.ext.creator.destinationUrl")} htmlFor="sl-dest" required>
                <Input
                  id="sl-dest"
                  required
                  placeholder="https://yourstore.com/products/summer-collection"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
                />
              </Field>
              <Field label={t("console.ext.common.title")} htmlFor="sl-title">
                <Input
                  id="sl-title"
                  placeholder="Instagram Bio Drop"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
                />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="sl-code"
                  className="block text-xs font-medium text-foreground"
                >
                  Custom Back-Half (optional)
                </label>
                <div className="flex min-w-0 items-center overflow-hidden rounded-lg border border-input bg-background-lightest focus-within:ring-2 focus-within:ring-ring">
                  <span className="max-w-[45%] shrink-0 truncate border-e border-border bg-muted/50 px-2.5 py-2.5 font-mono text-[11px] text-muted-foreground sm:py-2">
                    {activeDomain}/
                  </span>
                  <input
                    id="sl-code"
                    placeholder="summer-drop"
                    value={customCode}
                    onChange={(e) => setCustomCode(e.target.value)}
                    className="min-h-11 min-w-0 flex-1 bg-transparent px-2.5 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:min-h-0 sm:h-9 sm:text-sm"
                  />
                </div>
              </div>
              <Field label="Channel" htmlFor="sl-channel">
                <Select
                  id="sl-channel"
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                  className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
                >
                  {CHANNELS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="UTM Campaign (optional)" htmlFor="sl-utm">
                <Input
                  id="sl-utm"
                  placeholder="holiday_2026"
                  value={utmCampaign}
                  onChange={(e) => setUtmCampaign(e.target.value)}
                  className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
                />
              </Field>
            </div>

            <Button type="submit" size="sm" loading={busy} className="min-h-11 w-full sm:min-h-0 sm:w-auto">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.quickCreate.shortLink")}
            </Button>
          </form>
        </CardBody>
      </Card>

      {links.length > 0 && (
        <FilterToolbar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Filter short links by title, code, or destination…"
          searchAriaLabel="Search short links"
          totalCount={links.length}
          filteredCount={filteredLinks.length}
          hasActiveFilters={Boolean(search.trim()) || channelFilter !== "all"}
          onResetFilters={() => {
            setSearch("");
            setChannelFilter("all");
          }}
        >
          <Select
            aria-label="Filter by channel"
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            className="min-h-11 w-full text-base sm:min-h-0 sm:h-9 sm:w-40 sm:text-sm"
          >
            <option value="all">All channels</option>
            {CHANNELS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Sort short links"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "newest" | "clicks")}
            className="min-h-11 w-full text-base sm:min-h-0 sm:h-9 sm:w-36 sm:text-sm"
          >
            <option value="newest">Newest first</option>
            <option value="clicks">Most clicks</option>
          </Select>
        </FilterToolbar>
      )}

      <ShortLinksListCard
        links={links}
        filteredLinks={filteredLinks}
        analytics={analytics}
        liveSlug={liveSlug}
        activeSlug={activeSlug}
        publishedSlug={publishedSlug}
        customDomain={cfg.customDomain}
        copiedId={copiedId}
        onResetFilters={() => {
          setSearch("");
          setChannelFilter("all");
        }}
        onCopy={(id, url) => void handleCopy(id, url)}
        onEdit={(lnk) => {
          setEditing(lnk);
          setEditTitle(lnk.title);
          setEditDest(lnk.destinationUrl);
          setEditChannel(lnk.channel);
        }}
        onOpenQr={setQrTarget}
        onDelete={setDeleteTarget}
      />

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={`Edit Short Link · ${editing?.code ?? ""}`}
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <Field label="Title" htmlFor="edit-sl-title" required>
            <Input
              id="edit-sl-title"
              required
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
            />
          </Field>
          <Field label="Destination URL" htmlFor="edit-sl-dest" required>
            <Input
              id="edit-sl-dest"
              required
              value={editDest}
              onChange={(e) => setEditDest(e.target.value)}
              className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
            />
          </Field>
          <Field label="Channel" htmlFor="edit-sl-chan">
            <Select
              id="edit-sl-chan"
              value={editChannel}
              onChange={(e) => setEditChannel(e.target.value)}
              className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
            >
              {CHANNELS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditing(null)}
              className="min-h-11 sm:min-h-0"
            >
              Cancel
            </Button>
            <Button type="submit" loading={busy} className="min-h-11 sm:min-h-0">
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(qrTarget)}
        onClose={() => setQrTarget(null)}
        title={`QR & Tracking · ${qrTarget?.title ?? ""}`}
      >
        {qrTarget && (
          <div className="space-y-4 text-xs">
            <div className="space-y-1 rounded-lg border border-border bg-muted/30 p-3">
              <div className="text-muted-foreground">Branded Short URL</div>
              <div className="font-mono font-semibold text-primary">
                {buildBrandedShortUrl(qrTarget.code, liveSlug, cfg.customDomain)}
              </div>
            </div>
            <div className="space-y-1 rounded-lg border border-border bg-muted/30 p-3">
              <div className="text-muted-foreground">Tracked Backend Redirect</div>
              <div className="break-all font-mono text-foreground">
                {resolveBackendPath(
                  buildTrackedRedirectPath(activeSlug || liveSlug, qrTarget.id, qrTarget.channel),
                )}
              </div>
            </div>
            {publishedSlug && (
              <div className="flex items-center justify-between rounded-lg border border-border p-3">
                <span>Short Link QR Code (SVG)</span>
                <a
                  href={resolveBackendPath(
                    `/v1/cms/sites/${encodeURIComponent(publishedSlug)}/qr.svg?short=${encodeURIComponent(qrTarget.code)}`,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Open / Download SVG
                </a>
              </div>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        tone="destructive"
        title={`Delete short link "${deleteTarget?.title ?? ""}"?`}
        description={`Removing /${deleteTarget?.code ?? ""} stops this short URL and printed QR redirects from resolving.`}
        confirmLabel="Delete Short Link"
        loading={busy}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          setDeleteTarget(null);
          try {
            await persistLinks(links.filter((l) => l.id !== target.id));
            toast({ kind: "info", title: `Removed short link "${target.title}"` });
          } catch (err) {
            toast({
              kind: "error",
              title: "Failed to remove link",
              description: err instanceof Error ? err.message : "Error",
            });
          }
        }}
      />
    </div>
  );
}
