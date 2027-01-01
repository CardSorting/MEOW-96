// [LAYER: UI]
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  BookOpen,
  ExternalLink,
  Globe,
  Store,
  Trash2,
} from "lucide-react";
import { Link, useParams } from "react-router-dom";
import {
  parseStorefrontConfig,
  publishStorefront,
  saveStorefrontConfig,
  unpublishStorefront,
} from "@/api/console";
import { updateEbookSettings } from "@/api/ebooks";
import { updateMediaSettings } from "@/api/media";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ConsoleSectionNav } from "@/components/ui/ConsoleSectionNav";
import { ContextualSaveBar } from "@/components/ui/ContextualSaveBar";
import { Field, Input, Select } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/PageHeader";
import { PlanUpgradeBanner } from "@/components/console/PlanUpgradeBanner";
import { R2MediaPicker } from "@/components/ui/R2MediaPicker";
import { SlugAvailabilityInput } from "@/components/ui/SlugAvailabilityInput";
import { TagInput } from "@/components/ui/TagInput";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { slugify } from "@/lib/format";
import { SUPPORTED_STORE_CURRENCIES } from "@/lib/onboarding";
import { ROUTES } from "@/lib/routes";
import { MAX_STORE_TAGS } from "@/lib/tags";
import type { StorefrontBrandingConfig } from "@/types/galx";
import { ConsoleMobileSaveBar } from "./ConsoleMobileSaveBar";
import { NoStoreState } from "./NoStoreState";
import { StorefrontLocalizationCard } from "./StorefrontLocalizationCard";
import { StorefrontModulesCard } from "./StorefrontModulesCard";

type StorefrontSection = "overview" | "modules" | "localization" | "danger";

const STOREFRONT_SECTIONS: StorefrontSection[] = [
  "overview",
  "modules",
  "localization",
  "danger",
];

export function StorefrontConfigPage() {
  const { section: rawSection } = useParams<{ section?: string }>();
  const activeSection: StorefrontSection = STOREFRONT_SECTIONS.includes(
    (rawSection || "overview") as StorefrontSection,
  )
    ? ((rawSection || "overview") as StorefrontSection)
    : "overview";

  const { activeStore, principal, upsertStore, removeStore } = useAuth();
  const isStarterTier = (principal?.plan_tier ?? "free") === "free";
  const { toast } = useToast();
  const { t } = useI18n();
  const [config, setConfig] = useState<StorefrontBrandingConfig>(() =>
    parseStorefrontConfig(activeStore),
  );
  const [slug, setSlug] = useState(
    activeStore?.published?.slug || slugify(activeStore?.name || ""),
  );
  const [visibility, setVisibility] = useState<"public" | "workspace" | "private">(
    (activeStore?.published?.visibility as "public" | "workspace" | "private" | undefined) ??
      (activeStore?.published ? "public" : "private"),
  );
  const [savedSnapshot, setSavedSnapshot] = useState("");
  const [unpublishOpen, setUnpublishOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!activeStore) return;
    const parsed = parseStorefrontConfig(activeStore);
    const nextSlug =
      activeStore.published?.slug || slugify(activeStore.name || activeStore.app_id);
    const nextVis =
      (activeStore.published?.visibility as "public" | "workspace" | "private" | undefined) ??
      (activeStore.published ? "public" : "private");
    setConfig(parsed);
    setSlug(nextSlug);
    setVisibility(nextVis);
    setSavedSnapshot(JSON.stringify({ slug: nextSlug, visibility: nextVis, config: parsed }));
  }, [activeStore]);

  const currentSnapshot = useMemo(
    () => JSON.stringify({ slug, visibility, config }),
    [slug, visibility, config],
  );
  const dirty = Boolean(savedSnapshot && currentSnapshot !== savedSnapshot);

  function handleDiscard() {
    if (!savedSnapshot) return;
    try {
      const parsed = JSON.parse(savedSnapshot) as {
        slug: string;
        visibility?: "public" | "workspace" | "private";
        config: StorefrontBrandingConfig;
      };
      setConfig(parsed.config);
      setSlug(parsed.slug);
      if (parsed.visibility) setVisibility(parsed.visibility);
    } catch {
      // ignore parse fallback
    }
  }

  async function syncDigitalModuleFlags(
    siteRef: string,
    cfg: StorefrontBrandingConfig,
    prevCfg?: StorefrontBrandingConfig,
  ): Promise<string[]> {
    const warnings: string[] = [];
    const ebookChanged = !prevCfg || Boolean(cfg.ebooksEnabled) !== Boolean(prevCfg.ebooksEnabled);
    const mediaChanged = !prevCfg || Boolean(cfg.mediaEnabled) !== Boolean(prevCfg.mediaEnabled);
    if (!ebookChanged && !mediaChanged) {
      return warnings;
    }
    const [ebookRes, mediaRes] = await Promise.allSettled([
      ebookChanged
        ? updateEbookSettings(siteRef, { enabled: Boolean(cfg.ebooksEnabled) })
        : Promise.resolve(),
      mediaChanged
        ? updateMediaSettings(siteRef, { enabled: Boolean(cfg.mediaEnabled) })
        : Promise.resolve(),
    ]);
    if (ebookRes.status === "rejected") {
      warnings.push(
        ebookRes.reason instanceof Error
          ? `eBooks: ${ebookRes.reason.message}`
          : "eBooks sync failed",
      );
    }
    if (mediaRes.status === "rejected") {
      warnings.push(
        mediaRes.reason instanceof Error
          ? `Media: ${mediaRes.reason.message}`
          : "Media sync failed",
      );
    }
    return warnings;
  }

  async function saveChanges() {
    if (!activeStore || !slug.trim()) return;
    setBusy(true);
    try {
      const targetSlug = slugify(slug);
      const nextBioText = config.bio?.bio?.trim() ?? "";
      const isAutoDefaultBio =
        !nextBioText || /^Curated storefront and direct commerce by /i.test(nextBioText);
      const syncedConfig: StorefrontBrandingConfig =
        config.tagline.trim() && isAutoDefaultBio && config.bio
          ? {
              ...config,
              bio: {
                ...config.bio,
                bio: config.tagline.trim(),
              },
            }
          : config;
      const [updatedApp, warnings] = await Promise.all([
        activeStore.published
          ? publishStorefront(activeStore.app_id, {
              slug: targetSlug,
              visibility,
              custom_domain: syncedConfig.customDomain.trim() || undefined,
              config: syncedConfig,
            })
          : saveStorefrontConfig(activeStore.app_id, syncedConfig),
        syncDigitalModuleFlags(
          activeStore.app_id,
          syncedConfig,
          parseStorefrontConfig(activeStore),
        ),
      ]);
      setConfig(syncedConfig);
      setSavedSnapshot(JSON.stringify({ slug, visibility, config: syncedConfig }));
      upsertStore(updatedApp);
      if (warnings.length > 0) {
        toast({
          kind: "info",
          title: "Storefront saved with module warning",
          description: warnings.join("; "),
        });
      } else {
        toast({ kind: "success", title: "Storefront settings saved" });
      }
    } catch (err) {
      toast({
        kind: "error",
        title: "Save failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    await saveChanges();
  }

  async function executeTogglePublish() {
    if (!activeStore || !slug.trim()) return;
    setBusy(true);
    try {
      if (activeStore.published) {
        const updatedApp = await unpublishStorefront(activeStore.app_id);
        setUnpublishOpen(false);
        upsertStore(updatedApp);
        toast({ kind: "info", title: "Storefront unpublished" });
      } else {
        const publishVisibility = visibility === "private" ? "public" : visibility;
        const updatedApp = await publishStorefront(activeStore.app_id, {
          slug: slugify(slug),
          visibility: publishVisibility,
          custom_domain: config.customDomain.trim() || undefined,
          config,
        });
        setVisibility(publishVisibility);
        await syncDigitalModuleFlags(activeStore.app_id, config);
        upsertStore(updatedApp);
        toast({ kind: "success", title: "Storefront published" });
      }
    } catch (err) {
      toast({
        kind: "error",
        title: activeStore.published ? "Unpublish failed" : "Publish failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function executeDeleteStore() {
    if (!activeStore) return;
    setBusy(true);
    try {
      const deletedName = activeStore.name;
      await removeStore(activeStore.app_id);
      setDeleteOpen(false);
      toast({ kind: "info", title: `Deleted store "${deletedName}"` });
    } catch (err) {
      toast({
        kind: "error",
        title: "Delete failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  if (!activeStore) {
    return (
      <NoStoreState description="Create or select a store to configure its storefront." />
    );
  }

  const normalizedSlug = slugify(slug || activeStore.name || activeStore.app_id);

  const showMobileSaveBar = dirty && activeSection !== "danger";

  return (
    <>
      <form
        onSubmit={handleSave}
        className={showMobileSaveBar ? "space-y-6 pb-24 lg:pb-0" : "space-y-6"}
      >
        <PageHeader
          title={t("console.page.storefront")}
          description={t("console.page.storefrontDesc")}
          badge={
            <Badge tone={activeStore.published ? "success" : "warning"}>
              {activeStore.published ? t("common.published") : t("common.draft")}
            </Badge>
          }
          actions={
            <>
              {activeStore.published?.slug && (
                <Link
                  to={ROUTES.storeRoot(activeStore.published.slug)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:h-8"
                >
                  {t("console.openStorefront")}
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </Link>
              )}
              <Button
                type="button"
                variant={activeStore.published ? "outline" : "primary"}
                size="sm"
                loading={busy}
                className="min-h-11 sm:min-h-0"
                onClick={() => {
                  if (activeStore.published) {
                    setUnpublishOpen(true);
                  } else {
                    void executeTogglePublish();
                  }
                }}
              >
                {activeStore.published ? t("console.ext.common.unpublish") : t("console.ext.common.publish")}
              </Button>
            </>
          }
        />

        <ConsoleSectionNav
          ariaLabel={t("console.page.storefront")}
          activeId={activeSection}
          className="lg:hidden no-scrollbar [&>div]:flex-nowrap"
          items={[
            {
              id: "overview",
              label: t("console.nav.overview"),
              to: ROUTES.consoleStorefront,
              end: true,
              icon: Store,
            },
            {
              id: "modules",
              label: t("console.ext.storefront.modules"),
              to: ROUTES.consoleStorefrontSection("modules"),
              icon: BookOpen,
            },
            {
              id: "localization",
              label: `${t("lang.switcherLabel")} & ${t("a11y.accessibilityButton")}`,
              to: ROUTES.consoleStorefrontSection("localization"),
              icon: Globe,
            },
            {
              id: "danger",
              label: t("common.delete"),
              to: ROUTES.consoleStorefrontSection("danger"),
              icon: Trash2,
            },
          ]}
        />

        <div className="hidden lg:block">
          <ContextualSaveBar
            dirty={dirty}
            saving={busy}
            onSave={() => void saveChanges()}
            onDiscard={handleDiscard}
            message="You have unsaved storefront configuration changes."
            saveLabel={t("common.save")}
          />
        </div>

      {activeSection === "overview" && (
        <div className="space-y-6">
          <section className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-1 lg:col-span-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Store className="h-4 w-4 text-primary" aria-hidden="true" />
                <h2>Identity &amp; Messaging</h2>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Displayed in your storefront header, browser title, and customer announcements.
              </p>
            </div>

            <Card className="lg:col-span-8">
              <CardBody className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <Field label={t("console.storeName")} htmlFor="sf-name" required>
                      <Input
                        id="sf-name"
                        required
                        value={config.storeName}
                        onChange={(e) => setConfig({ ...config, storeName: e.target.value })}
                        className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
                      />
                    </Field>
                  </div>
                  <Field label="Currency" htmlFor="sf-currency">
                    <Select
                      id="sf-currency"
                      value={config.currency}
                      onChange={(e) => setConfig({ ...config, currency: e.target.value })}
                      className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
                    >
                      {SUPPORTED_STORE_CURRENCIES.map((code) => (
                        <option key={code} value={code}>
                          {code}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t("console.storeTagline")} htmlFor="sf-tagline">
                    <Input
                      id="sf-tagline"
                      placeholder="Curated goods delivered directly to your door"
                      value={config.tagline}
                      onChange={(e) => setConfig({ ...config, tagline: e.target.value })}
                      className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
                    />
                  </Field>
                  <Field label="Support Email" htmlFor="sf-support-email">
                    <Input
                      id="sf-support-email"
                      type="email"
                      placeholder="support@yourstore.com"
                      value={config.supportEmail}
                      onChange={(e) => setConfig({ ...config, supportEmail: e.target.value })}
                      className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
                    />
                  </Field>
                </div>

                <TagInput
                  id="sf-store-tags"
                  label="Storefront Discovery Tags"
                  hint="Help shoppers find your store across Discover search, store directories, and recommendations."
                  value={config.storeTags ?? []}
                  onChange={(next) => setConfig({ ...config, storeTags: next })}
                  autoSuggestSource={{ text: `${config.storeName} ${config.tagline}` }}
                  maxTags={MAX_STORE_TAGS}
                  placeholder="e.g. indie-music, handmade, procreate, gift-shop…"
                />

                <Field
                  label="Announcement Banner"
                  htmlFor="sf-announce"
                  hint="Optional top bar message shown across all storefront pages."
                >
                  <Input
                    id="sf-announce"
                    placeholder="Free shipping on orders over $75"
                    value={config.announcementText}
                    onChange={(e) => setConfig({ ...config, announcementText: e.target.value })}
                    className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
                  />
                </Field>

                {normalizedSlug && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <R2MediaPicker
                      slug={normalizedSlug}
                      scope="site-media"
                      label="Store Logo (GALX)"
                      value={config.logoUrl ?? ""}
                      onChange={(logoUrl) => setConfig({ ...config, logoUrl })}
                    />
                    <R2MediaPicker
                      slug={normalizedSlug}
                      scope="site-media"
                      label="Hero Banner (GALX)"
                      value={config.heroImageUrl ?? ""}
                      onChange={(heroImageUrl) => setConfig({ ...config, heroImageUrl })}
                    />
                  </div>
                )}
              </CardBody>
            </Card>
          </section>

          <section className="grid gap-6 border-t border-border pt-6 lg:grid-cols-12">
            <div className="space-y-1 lg:col-span-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Globe className="h-4 w-4 text-primary" aria-hidden="true" />
                <h2>Web Address &amp; Domain</h2>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Storefront pages are generated automatically from your active product catalog.
              </p>
              <div className="rounded-lg border border-border bg-muted/35 p-2.5 text-[11px] leading-relaxed text-muted-foreground">
                Saving updates your store settings immediately. If your store is currently a{" "}
                <strong className="text-foreground">Draft</strong>, click{" "}
                <strong className="text-foreground">{t("console.ext.common.publish")}</strong> above so shoppers
                can visit your live web address.
              </div>
            </div>

            <Card className="lg:col-span-8">
              <CardBody className="space-y-4">
                <SlugAvailabilityInput
                  id="pub-slug"
                  label="Storefront Handle"
                  value={slug}
                  onChange={setSlug}
                  excludeAppId={activeStore.app_id}
                  currentOwnedSlug={activeStore.published?.slug}
                  hint={`Live route: /store/${normalizedSlug || "your-store"}`}
                  required
                />

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t("console.ext.common.visibility")} htmlFor="pub-visibility">
                    <Select
                      id="pub-visibility"
                      value={visibility}
                      onChange={(e) =>
                        setVisibility(e.target.value as "public" | "workspace" | "private")
                      }
                      className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
                    >
                      <option value="public">Public directory &amp; URL</option>
                      <option value="workspace">Workspace members only</option>
                      <option value="private">Private (owner preview)</option>
                    </Select>
                  </Field>
                  <Field
                    label="Custom Domain (optional)"
                    htmlFor="pub-domain"
                    hint="Point a CNAME record to your GALX edge endpoint (Global $9/mo plan or higher)."
                  >
                    <Input
                      id="pub-domain"
                      placeholder="shop.yourdomain.com"
                      value={config.customDomain}
                      onChange={(e) => setConfig({ ...config, customDomain: e.target.value })}
                      className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
                    />
                  </Field>
                </div>
                {isStarterTier && (
                  <PlanUpgradeBanner
                    compact
                    title="Custom domains &amp; multi-currency pricing unlock on Global ($9/mo)"
                    description="Starter includes free galx.ai/handle URLs and single base currency. Upgrade to connect a custom domain or add multi-currency price books."
                    currentTier={principal?.plan_tier ?? "free"}
                    targetPlan="global"
                  />
                )}
              </CardBody>
            </Card>
          </section>

          <div className="flex justify-end border-t border-border pt-4">
            <Button type="submit" size="md" loading={busy} className="min-h-11 w-full sm:min-h-0 sm:w-auto">
              {t("common.save")}
            </Button>
          </div>
        </div>
      )}

      {activeSection === "modules" && (
        <div className="space-y-4">
          <StorefrontModulesCard
            config={config}
            onChange={(patch) => setConfig((prev) => ({ ...prev, ...patch }))}
          />
          <div className="flex justify-end">
            <Button type="submit" size="md" loading={busy} className="min-h-11 w-full sm:min-h-0 sm:w-auto">
              {t("common.save")}
            </Button>
          </div>
        </div>
      )}

      {activeSection === "localization" && (
        <div className="space-y-4">
          <StorefrontLocalizationCard config={config} onChange={setConfig} />
          <div className="flex justify-end">
            <Button type="submit" size="md" loading={busy} className="min-h-11 w-full sm:min-h-0 sm:w-auto">
              {t("common.save")}
            </Button>
          </div>
        </div>
      )}

      {activeSection === "danger" && (
        <Card className="border-red-200 dark:border-red-950">
          <CardBody className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-destructive">
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <h2>Delete &ldquo;{activeStore.name}&rdquo;</h2>
              </div>
              <p className="text-xs text-muted-foreground">
                This unpublishes the storefront, deletes its app configuration, and releases its public slug.
              </p>
            </div>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={busy}
              onClick={() => setDeleteOpen(true)}
              className="min-h-11 w-full sm:min-h-0 sm:w-auto"
            >
              Delete Storefront
            </Button>
          </CardBody>
        </Card>
      )}

      <ConfirmDialog
        open={unpublishOpen}
        onClose={() => setUnpublishOpen(false)}
        onConfirm={executeTogglePublish}
        tone="warning"
        title={`Unpublish "${activeStore.name}"?`}
        description={`Taking this storefront offline makes /store/${activeStore.published?.slug ?? normalizedSlug} unavailable to customers until published again.`}
        confirmLabel="Unpublish Storefront"
        loading={busy}
      />

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={executeDeleteStore}
        tone="destructive"
        title={`Delete "${activeStore.name}"?`}
        description="This permanently deletes the storefront configuration and releases its public slug."
        confirmTextMatch={activeStore.published?.slug || activeStore.app_id}
        confirmLabel="Delete Storefront"
        loading={busy}
      />
      </form>

      <ConsoleMobileSaveBar
        visible={showMobileSaveBar}
        saving={busy}
        message="Unsaved storefront changes"
        saveLabel={t("common.save")}
        onSave={() => void saveChanges()}
        onDiscard={handleDiscard}
      />
    </>
  );
}
