// [LAYER: UI]
import { Check } from "lucide-react";
import { ConsoleAppIcon } from "@/components/console/ConsoleAppIcon";
import {
  CONSOLE_APP_BUNDLES,
  defaultAppsForArchetype,
  isBundleEnabled,
  toggleBundleInAppList,
  type ConsoleAppBundle,
  type ConsoleAppId,
} from "@/lib/console-apps";
import { cn } from "@/lib/format";
import type { StoreArchetype } from "@/types/galx";

interface OnboardingAppPickerProps {
  archetype: StoreArchetype;
  selectedApps: ConsoleAppId[];
  onChange: (nextApps: ConsoleAppId[]) => void;
  compact?: boolean;
}

const SELL_BUNDLES = CONSOLE_APP_BUNDLES.filter((b) => b.section === "sell");
const GROW_BUNDLES = CONSOLE_APP_BUNDLES.filter((b) => b.section === "grow");

export function OnboardingAppPicker({
  archetype,
  selectedApps,
  onChange,
  compact = false,
}: OnboardingAppPickerProps) {
  const selectedSet = new Set(selectedApps);
  const recommendedApps = defaultAppsForArchetype(archetype);
  const enabledBundleCount = CONSOLE_APP_BUNDLES.filter((b) =>
    isBundleEnabled(b, selectedSet),
  ).length;

  function renderBundleCard(bundle: ConsoleAppBundle) {
    const active = isBundleEnabled(bundle, selectedSet);
    const isSuggested = bundle.recommendedFor.includes(archetype);
    return (
      <button
        key={bundle.id}
        type="button"
        aria-pressed={active}
        onClick={() => onChange(toggleBundleInAppList(bundle, selectedApps))}
        className={cn(
          "flex items-start gap-2.5 rounded-xl border p-2.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
          active
            ? "border-primary bg-primary/8 ring-1 ring-primary"
            : "border-border bg-background hover:bg-muted/60",
        )}
      >
        <ConsoleAppIcon appId={bundle.iconAppId} active={active} size="sm" className="mt-0.5" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-1">
            <span className="truncate text-xs font-semibold text-foreground">
              {bundle.title}
            </span>
            {active ? (
              <Check className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            ) : isSuggested ? (
              <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[9px] font-medium text-muted-foreground">
                Suggested
              </span>
            ) : null}
          </span>
          <span className="mt-0.5 line-clamp-2 block text-[11px] leading-snug text-muted-foreground">
            {bundle.shortDesc}
          </span>
        </span>
      </button>
    );
  }

  return (
    <div className="space-y-3.5 rounded-xl border border-border bg-muted/20 p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-foreground">
              Pick extra features for your store
            </span>
            <span className="rounded-full bg-primary/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-primary">
              {enabledBundleCount} selected
            </span>
          </div>
          <p className="text-[11px] leading-snug text-muted-foreground">
            Always included: Products, Orders, Customers, Analytics, Customer Support &amp; Store Safety. Add or remove extras anytime in Console &rarr; Apps.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChange([...recommendedApps])}
            className="rounded-md border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
          >
            Recommended
          </button>
          <button
            type="button"
            onClick={() => onChange([])}
            className="rounded-md border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
          >
            Essentials only
          </button>
        </div>
      </div>

      <div className="space-y-2">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Ways to sell
        </div>
        <div
          className={cn(
            "grid gap-2",
            compact ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
          )}
        >
          {SELL_BUNDLES.map(renderBundleCard)}
        </div>
      </div>

      <div className="space-y-2">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Marketing, fulfillment &amp; AI
        </div>
        <div
          className={cn(
            "grid gap-2",
            compact ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 sm:grid-cols-2",
          )}
        >
          {GROW_BUNDLES.map(renderBundleCard)}
        </div>
      </div>
    </div>
  );
}
