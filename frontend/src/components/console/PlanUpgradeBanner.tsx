// [LAYER: UI]
import { Link } from "react-router-dom";
import { ArrowUpRight, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { useI18n } from "@/i18n/context";
import { ROUTES } from "@/lib/routes";

function formatTierLabel(tier?: string | null): string {
  switch ((tier ?? "free").toLowerCase()) {
    case "global":
    case "creator":
    case "international":
      return "Global";
    case "standard":
    case "growth":
      return "Growth";
    case "pro":
    case "studio":
      return "Studio";
    case "enterprise":
      return "Enterprise";
    default:
      return "Starter";
  }
}

interface PlanUpgradeBannerProps {
  title: string;
  description: string;
  currentTier?: string | null;
  targetPlan?: "global" | "growth" | "studio" | "enterprise";
  ctaLabel?: string;
  compact?: boolean;
}

export function PlanUpgradeBanner({
  title,
  description,
  currentTier,
  targetPlan = "growth",
  ctaLabel,
  compact = false,
}: PlanUpgradeBannerProps) {
  const { t } = useI18n();
  const href = `${ROUTES.consoleBilling}?upgrade=${encodeURIComponent(targetPlan)}`;
  const targetName =
    targetPlan === "enterprise"
      ? "Enterprise"
      : targetPlan === "studio"
        ? "Studio"
        : targetPlan === "global"
          ? "Global"
          : "Growth";

  return (
    <div
      role="status"
      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/35 bg-primary/5 ${
        compact ? "px-3 py-2 text-xs" : "px-4 py-3 text-xs"
      }`}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-foreground">{title}</span>
            {currentTier && (
              <Badge tone="neutral" className="text-[10px]">
                {t("console.ext.billing.current")}: {formatTierLabel(currentTier)}
              </Badge>
            )}
          </div>
          <p className="text-muted-foreground">{description}</p>
        </div>
      </div>
      <Link
        to={href}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
      >
        <span>{ctaLabel ?? t("console.ext.billing.upgradeTo", { plan: targetName })}</span>
        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    </div>
  );
}
