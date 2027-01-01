// [LAYER: UI]
import { useMemo, useState } from "react";
import { ArrowRight, Check, LayoutGrid, Search } from "lucide-react";
import { Link } from "react-router-dom";
import {
  publishStorefront,
  saveStorefrontConfig,
} from "@/api/console";
import { updateEbookSettings } from "@/api/ebooks";
import { updateMediaSettings } from "@/api/media";
import { ConsoleAppIcon } from "@/components/console/ConsoleAppIcon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/lib/auth-context";
import {
  CONSOLE_APP_BUNDLES,
  CORE_CONSOLE_FEATURES_SUMMARY,
  applyBundleToggleToConfig,
  isBundleEnabled,
  resolveEnabledAppIds,
  type ConsoleAppBundle,
} from "@/lib/console-apps";
import { cn } from "@/lib/format";
import { parseStorefrontConfig } from "@/lib/storefront-config";
import { NoStoreState } from "./NoStoreState";

export function ConsoleAppsPage() {
  const { activeStore, upsertStore } = useAuth();
  const { toast } = useToast();

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "enabled" | "available">("all");
  const [busyBundleId, setBusyBundleId] = useState<string | null>(null);

  const cfg = useMemo(() => parseStorefrontConfig(activeStore ?? null), [activeStore]);
  const enabledSet = useMemo(() => resolveEnabledAppIds(cfg), [cfg]);

  const filteredBundles = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CONSOLE_APP_BUNDLES.filter((bundle) => {
      const enabled = isBundleEnabled(bundle, enabledSet);
      if (statusFilter === "enabled" && !enabled) return false;
      if (statusFilter === "available" && enabled) return false;
      if (!q) return true;
      return (
        bundle.title.toLowerCase().includes(q) ||
        bundle.shortDesc.toLowerCase().includes(q) ||
        (bundle.includesText?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [query, statusFilter, enabledSet]);

  if (!activeStore) {
    return <NoStoreState heading="Apps & Add-Ons" />;
  }

  async function persistNextConfig(
    nextCfg: ReturnType<typeof parseStorefrontConfig>,
    successTitle: string,
    successDesc: string,
  ) {
    if (!activeStore) return;
    const updatedApp = activeStore.published
      ? await publishStorefront(activeStore.app_id, {
          slug: activeStore.published.slug,
          visibility: activeStore.published.visibility,
          custom_domain: nextCfg.customDomain.trim() || undefined,
          config: nextCfg,
        })
      : await saveStorefrontConfig(activeStore.app_id, nextCfg);

    upsertStore(updatedApp);
    toast({
      kind: "success",
      title: successTitle,
      description: successDesc,
    });
  }

  async function handleToggleBundle(bundle: ConsoleAppBundle, nextEnabled: boolean) {
    if (!activeStore || busyBundleId) return;
    setBusyBundleId(bundle.id);
    try {
      const nextCfg = applyBundleToggleToConfig(cfg, bundle, nextEnabled);
      await persistNextConfig(
        nextCfg,
        nextEnabled ? `${bundle.title} enabled` : `${bundle.title} disabled`,
        nextEnabled
          ? `${bundle.title} is now active in your console sidebar.`
          : `${bundle.title} was tucked away from your console sidebar.`,
      );
      if (bundle.appIds.includes("ebooks")) {
        await updateEbookSettings(activeStore.app_id, { enabled: nextEnabled }).catch(() => undefined);
      }
      if (bundle.appIds.includes("media")) {
        await updateMediaSettings(activeStore.app_id, { enabled: nextEnabled }).catch(() => undefined);
      }
    } catch (err) {
      toast({
        kind: "error",
        title: "Failed to update app",
        description: err instanceof Error ? err.message : "Could not save app settings.",
      });
    } finally {
      setBusyBundleId(null);
    }
  }

  const enabledCount = CONSOLE_APP_BUNDLES.filter((b) => isBundleEnabled(b, enabledSet)).length;
  const availableCount = CONSOLE_APP_BUNDLES.length - enabledCount;

  const sellBundles = filteredBundles.filter((b) => b.section === "sell");
  const growBundles = filteredBundles.filter((b) => b.section === "grow");

  function renderBundleCard(bundle: ConsoleAppBundle) {
    const enabled = isBundleEnabled(bundle, enabledSet);
    const isBusy = busyBundleId !== null;
    return (
      <Card
        key={bundle.id}
        className={cn(
          "flex flex-col justify-between transition-colors",
          enabled ? "border-primary/40 bg-card" : "bg-card/80",
        )}
      >
        <CardBody className="flex flex-1 flex-col justify-between gap-4 p-4">
          <div className="space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <ConsoleAppIcon appId={bundle.iconAppId} active={enabled} size="lg" />
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-semibold text-foreground">
                    {bundle.title}
                  </h3>
                  <span className="block text-[11px] text-muted-foreground">
                    {bundle.section === "sell" ? "Ways to sell" : "Marketing, fulfillment & AI"}
                  </span>
                </div>
              </div>
              <Badge tone={enabled ? "success" : "neutral"}>
                {enabled ? "Enabled" : "Available"}
              </Badge>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {bundle.shortDesc}
            </p>
            {bundle.includesText && (
              <div className="text-[11px] font-medium text-muted-foreground">
                Includes: <span className="text-foreground">{bundle.includesText}</span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
            {enabled ? (
              <Link
                to={bundle.primaryRoute}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
              >
                Open
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            ) : (
              <span className="text-[11px] text-muted-foreground">
                Hidden from sidebar
              </span>
            )}

            <Button
              type="button"
              size="sm"
              variant={enabled ? "secondary" : "primary"}
              loading={busyBundleId === bundle.id}
              disabled={isBusy}
              onClick={() => void handleToggleBundle(bundle, !enabled)}
            >
              {enabled ? "Disable" : "Enable"}
            </Button>
          </div>
        </CardBody>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Apps & Add-Ons"
        description="Keep your store console clean and focused. Enable only the sales channels and tools you use — everything else stays tucked away here."
        actions={
          <Badge tone="primary">
            {enabledCount} enabled · {availableCount} available
          </Badge>
        }
      />

      <Card>
        <CardHeader
          title="Built-In Store Essentials (Always On)"
          description="Core commerce, customer support, and store safety tools are always active in your sidebar."
        />
        <CardBody>
          <div className="flex flex-wrap gap-2">
            {CORE_CONSOLE_FEATURES_SUMMARY.map((core) => (
              <Link
                key={core.route}
                to={core.route}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/30 px-2.5 py-1.5 text-xs font-medium text-foreground hover:border-primary/40 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                {core.label}
              </Link>
            ))}
          </div>
        </CardBody>
      </Card>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            id="console-apps-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search apps (e.g. digital, ebooks, AI)..."
            aria-label="Search console apps"
            className="w-full rounded-lg border border-border bg-background py-2 pe-3 ps-9 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>

        <div
          className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/30 p-1"
          role="group"
          aria-label="Filter by status"
        >
          {(
            [
              { id: "all", label: `All (${CONSOLE_APP_BUNDLES.length})` },
              { id: "enabled", label: `Enabled (${enabledCount})` },
              { id: "available", label: `Available (${availableCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={statusFilter === tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                statusFilter === tab.id
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {filteredBundles.length === 0 ? (
        <Card>
          <CardBody className="flex flex-col items-center justify-center py-10 text-center">
            <LayoutGrid className="h-8 w-8 text-muted-foreground/60" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-foreground">No matching apps found</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Try clearing your search or switching the status filter.
            </p>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="mt-3"
              onClick={() => {
                setQuery("");
                setStatusFilter("all");
              }}
            >
              Reset filters
            </Button>
          </CardBody>
        </Card>
      ) : (
        <div className="space-y-6">
          {sellBundles.length > 0 && (
            <section aria-label="Ways to sell" className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Ways to sell
              </h2>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {sellBundles.map(renderBundleCard)}
              </div>
            </section>
          )}
          {growBundles.length > 0 && (
            <section aria-label="Marketing, fulfillment and AI" className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Marketing, fulfillment &amp; AI
              </h2>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {growBundles.map(renderBundleCard)}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
