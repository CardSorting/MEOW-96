// [LAYER: UI]
import { useEffect, useMemo, useState } from "react";
import {
  BellRing,
  Car,
  Check,
  CheckCircle2,
  Clock,
  Flame,
  PauseCircle,
  Sparkles,
  Store,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import {
  KITCHEN_PACING_PRESETS,
  computeAsapPickupEta,
  getBusinessProfileCopy,
  loadKitchenPacing,
  loadLocalPickupConfig,
  saveKitchenPacing,
  type ArrivalCheckinRecord,
  type KitchenPacingMode,
  type KitchenPacingState,
} from "@/lib/local-commerce-ops";
import { ROUTES } from "@/lib/routes";
import { syncLocalCommercePacingToServer } from "@/lib/zenith-ops-sync";

interface KitchenPacingBarProps {
  activeSlug: string;
}

function pacingToneClasses(mode: KitchenPacingMode, active: boolean): string {
  if (!active) {
    return "border-border bg-background text-foreground hover:bg-muted/60";
  }
  if (mode === "normal") {
    return "border-emerald-600 bg-emerald-600 text-white shadow-sm dark:border-emerald-500 dark:bg-emerald-600";
  }
  if (mode === "paused") {
    return "border-destructive bg-destructive text-destructive-foreground shadow-sm";
  }
  return "border-amber-600 bg-amber-600 text-white shadow-sm dark:border-amber-500 dark:bg-amber-600";
}

function formatWaitLabel(checkedInAtIso: string): string {
  const ts = Date.parse(checkedInAtIso);
  if (Number.isNaN(ts)) return "Just arrived";
  const mins = Math.max(0, Math.floor((Date.now() - ts) / 60_000));
  return mins === 0 ? "Just arrived" : `Waiting ${mins}m`;
}

export function KitchenPacingBar({ activeSlug }: KitchenPacingBarProps) {
  const { toast } = useToast();
  const [pacing, setPacing] = useState<KitchenPacingState>(() => loadKitchenPacing(activeSlug));

  useEffect(() => {
    setPacing(loadKitchenPacing(activeSlug));
  }, [activeSlug]);

  const config = useMemo(() => loadLocalPickupConfig(activeSlug), [activeSlug]);
  const profileCopy = useMemo(
    () => getBusinessProfileCopy(config.businessProfile),
    [config.businessProfile],
  );
  const asapEta = useMemo(() => computeAsapPickupEta(config, pacing), [config, pacing]);

  function handleSelectMode(mode: KitchenPacingMode) {
    const next = saveKitchenPacing(activeSlug, { mode });
    setPacing(next);
    void syncLocalCommercePacingToServer(activeSlug, config, next);
    const preset = KITCHEN_PACING_PRESETS.find((p) => p.mode === mode);
    toast({
      kind: mode === "paused" ? "info" : "success",
      title: `${profileCopy.pacingTitle} set to ${preset?.label ?? mode}`,
      description: preset?.description,
    });
  }

  return (
    <section
      aria-label={`1-tap ${profileCopy.pacingTitle.toLowerCase()} controls`}
      className="rounded-2xl border border-border bg-card p-3.5 shadow-sm sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Flame className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-foreground">
            {profileCopy.pacingTitle}
          </h2>
          <Badge tone="neutral">{profileCopy.shortLabel}</Badge>
          <Badge
            tone={
              pacing.mode === "normal"
                ? "success"
                : pacing.mode === "paused"
                  ? "destructive"
                  : "warning"
            }
          >
            {KITCHEN_PACING_PRESETS.find((p) => p.mode === pacing.mode)?.shortLabel ?? pacing.mode}
          </Badge>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Clock className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span className="font-medium text-foreground">{asapEta.label}</span>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {KITCHEN_PACING_PRESETS.map((preset) => {
          const active = pacing.mode === preset.mode;
          return (
            <button
              key={preset.mode}
              type="button"
              aria-pressed={active}
              onClick={() => handleSelectMode(preset.mode)}
              className={`inline-flex min-h-11 sm:min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${pacingToneClasses(
                preset.mode,
                active,
              )}`}
            >
              {preset.mode === "paused" ? (
                <PauseCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : preset.mode === "normal" ? (
                <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">{preset.label}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

interface CurbsideArrivalQueueProps {
  arrivals: ArrivalCheckinRecord[];
  onAcknowledge: (orderId: string) => void;
  onHandOff: (orderId: string) => void;
}

export function CurbsideArrivalQueue({
  arrivals,
  onAcknowledge,
  onHandOff,
}: CurbsideArrivalQueueProps) {
  const { t } = useI18n();
  const activeArrivals = useMemo(
    () => arrivals.filter((item) => !item.handedOffAtIso),
    [arrivals],
  );

  if (activeArrivals.length === 0) return null;

  return (
    <section
      aria-label={t("console.ext.orders.localOps")}
      className="space-y-3 rounded-2xl border-2 border-amber-500/60 bg-amber-500/10 p-3.5 shadow-sm sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BellRing className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
          <h2 className="text-sm font-bold text-foreground">
            I&apos;m Here! Arrivals ({activeArrivals.length} waiting)
          </h2>
        </div>
        <Badge tone="warning">Live Curbside Queue</Badge>
      </div>

      <ul className="space-y-2.5">
        {activeArrivals.map((item) => {
          const isAcknowledged = Boolean(item.acknowledgedAtIso);
          return (
            <li
              key={item.orderId}
              className="flex flex-col gap-2.5 rounded-xl border border-border bg-card p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center rounded-md border border-primary/40 bg-primary/10 px-2 py-0.5 font-mono text-xs font-bold text-primary">
                    {item.pickupCode}
                  </span>
                  <Link
                    to={ROUTES.consoleOrderDetail(item.orderId)}
                    className="truncate text-sm font-semibold text-foreground hover:text-primary hover:underline"
                  >
                    {item.customerName || item.orderId}
                  </Link>
                  <Badge tone={item.method === "curbside" ? "primary" : "neutral"}>
                    {item.method === "curbside" ? (
                      <span className="inline-flex items-center gap-1">
                        <Car className="h-3 w-3" aria-hidden="true" />
                        Curbside
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <Store className="h-3 w-3" aria-hidden="true" />
                        Counter
                      </span>
                    )}
                  </Badge>
                  {item.spotNumber && <Badge tone="warning">Spot {item.spotNumber}</Badge>}
                  {isAcknowledged && <Badge tone="success">Acknowledged</Badge>}
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                  <span className="font-mono">{item.orderId}</span>
                  <span>· {formatWaitLabel(item.checkedInAtIso)}</span>
                  {item.vehicleNote && (
                    <span className="font-medium text-foreground">· {item.vehicleNote}</span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isAcknowledged}
                  className="min-h-11 flex-1 sm:flex-none"
                  onClick={() => onAcknowledge(item.orderId)}
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  {isAcknowledged ? "Acknowledged" : "Acknowledge"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="min-h-11 flex-1 sm:flex-none"
                  onClick={() => onHandOff(item.orderId)}
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {t("console.ext.common.completed")}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
