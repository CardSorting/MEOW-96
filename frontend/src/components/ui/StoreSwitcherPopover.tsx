// [LAYER: UI]
import { useEffect, useRef, useState } from "react";
import {
  Building2,
  Check,
  ChevronDown,
  Plus,
  Store,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { canCreateStore, formatPlanTierLabel } from "@/lib/tenant-access";
import { useFocusTrap } from "@/lib/use-focus-trap";

function planDisplayLabel(planTier?: string): string {
  return formatPlanTierLabel(planTier);
}

export function StoreSwitcherPopover({
  onCreateStore,
  compact = false,
}: {
  onCreateStore: () => void;
  compact?: boolean;
}) {
  const {
    principal,
    stores,
    activeStore,
    workspaces,
    selectStore,
    switchWorkspace,
  } = useAuth();
  const { toast } = useToast();
  const { t } = useI18n();

  const [open, setOpen] = useState(false);
  const [switchingTenant, setSwitchingTenant] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useFocusTrap(popoverRef, {
    active: open,
    lockScroll: false,
    onEscape: () => setOpen(false),
  });

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  const liveSlug = activeStore?.published?.slug;
  const activeTitle = activeStore?.name || t("chrome.switcher.launchFirst");
  const activeInitial = (activeStore?.name || "G").slice(0, 1).toUpperCase();

  async function handleWorkspaceSwitch(tenantId: string) {
    if (tenantId === principal?.tenant_id) {
      setOpen(false);
      return;
    }
    setSwitchingTenant(tenantId);
    try {
      await switchWorkspace(tenantId);
      setOpen(false);
      toast({
        kind: "success",
        title: t("chrome.switcher.switchedWorkspace"),
      });
    } catch (err) {
      toast({
        kind: "error",
        title: t("chrome.switcher.switchError"),
        description: err instanceof Error ? err.message : t("chrome.switcher.switchErrorDesc"),
      });
    } finally {
      setSwitchingTenant(null);
    }
  }

  return (
    <div ref={containerRef} className={compact ? "relative min-w-0 max-w-full" : "relative space-y-2"}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t("chrome.switcher.aria")}
        onClick={() => setOpen((prev) => !prev)}
        className={
          compact
            ? "inline-flex h-9 min-w-0 max-w-full items-center gap-2 rounded-full border border-border bg-card ps-1.5 pe-2.5 text-start transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:max-w-[200px] cursor-pointer"
            : "flex w-full items-center justify-between gap-2 rounded-xl border border-sidebar-border bg-background px-2.5 py-2 text-start transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
        }
      >
        {compact ? (
          <>
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[11px] font-bold text-primary">
              {activeStore ? activeInitial : <Store className="h-3.5 w-3.5" aria-hidden="true" />}
            </span>
            <span className="truncate text-xs font-semibold text-foreground">{activeTitle}</span>
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                liveSlug ? "bg-emerald-500" : activeStore ? "bg-amber-500" : "bg-muted-foreground"
              }`}
              aria-hidden="true"
            />
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform ${
                open ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            />
          </>
        ) : (
          <>
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-xs font-bold text-primary">
                {activeStore ? activeInitial : <Store className="h-3.5 w-3.5" aria-hidden="true" />}
              </span>
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-foreground">{activeTitle}</div>
                <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      liveSlug ? "bg-emerald-500" : activeStore ? "bg-amber-500" : "bg-muted-foreground"
                    }`}
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    {liveSlug
                      ? t("chrome.switcher.liveAt", { slug: liveSlug })
                      : activeStore
                        ? t("common.draft")
                        : t("chrome.switcher.noStoreYet")}
                  </span>
                </div>
              </div>
            </div>
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform ${
                open ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            />
          </>
        )}
      </button>

      {open && (
        <div
          ref={popoverRef}
          role="dialog"
          aria-modal="false"
          aria-label={t("chrome.switcher.dialogAria")}
          className={
            compact
              ? "absolute start-0 top-full z-30 mt-1.5 w-64 overflow-hidden rounded-xl border border-border bg-card shadow-xl"
              : "absolute start-0 end-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl border border-border bg-card shadow-xl"
          }
        >
          <div className="max-h-60 overflow-y-auto p-1.5 space-y-1">
            <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t("chrome.switcher.yourStores", { count: stores.length })}
            </div>
            {stores.length === 0 ? (
              <p className="px-2 py-2 text-xs text-muted-foreground">
                {t("chrome.switcher.noStoresAccount")}
              </p>
            ) : (
              stores.map((s) => {
                const value = s.published?.slug || s.app_id;
                const isSelected = activeStore?.app_id === s.app_id;
                return (
                  <button
                    key={s.app_id}
                    type="button"
                    onClick={() => {
                      selectStore(value);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-start text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer ${
                      isSelected ? "bg-primary/10 text-foreground font-semibold" : "hover:bg-muted text-foreground"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate">{s.name}</p>
                      <p className="truncate text-[10px] text-muted-foreground">
                        {s.published?.slug ? `/store/${s.published.slug}` : t("common.draft")}
                      </p>
                    </div>
                    {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />}
                  </button>
                );
              })
            )}

            {workspaces.length > 1 && (
              <div className="mt-1 border-t border-border pt-1.5">
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {t("chrome.switcher.workspaces", { count: workspaces.length })}
                </div>
                {workspaces.map((ws, idx) => {
                  const isCurrent = ws.is_active || ws.tenant_id === principal?.tenant_id;
                  return (
                    <button
                      key={ws.tenant_id}
                      type="button"
                      disabled={switchingTenant !== null}
                      onClick={() => void handleWorkspaceSwitch(ws.tenant_id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-start text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer disabled:opacity-60 ${
                        isCurrent ? "bg-accent text-accent-foreground font-semibold" : "hover:bg-muted text-foreground"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <Building2 className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" />
                        <span className="truncate font-medium">
                          {ws.name ||
                            ws.slug ||
                            (isCurrent
                              ? t("chrome.switcher.currentWorkspace")
                              : t("chrome.switcher.workspaceN", { num: idx + 1 }))}
                        </span>
                        <Badge tone="neutral" className="shrink-0">
                          {planDisplayLabel(ws.plan_tier)}
                        </Badge>
                      </span>
                      {isCurrent && <Check className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {canCreateStore(principal) && (
            <div className="border-t border-border bg-muted/30 p-1.5">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onCreateStore();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {t("console.newStore")}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
