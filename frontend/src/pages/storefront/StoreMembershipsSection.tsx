// [LAYER: UI]
import { useCallback, useEffect, useState } from "react";
import { Check, Crown } from "lucide-react";
import { getPublicCreatorMemberships, unsubscribeCreatorTier } from "@/api/compliance";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import {
  computeBundlePricing,
  saveTenantEntitlement,
  type TenantViewerEntitlement,
} from "@/lib/creator-commerce";
import type { SubscriptionTierRecord } from "@/types/galx";

export function StoreMembershipsSection({
  slug,
  fallbackTiers,
  entitlement,
  refreshNonce = 0,
  onEntitlementSync,
  onSubscribe,
}: {
  slug: string;
  fallbackTiers?: SubscriptionTierRecord[];
  entitlement: TenantViewerEntitlement;
  refreshNonce?: number;
  onEntitlementSync: (next: TenantViewerEntitlement) => void;
  onSubscribe: (tier: SubscriptionTierRecord, months: 1 | 3 | 6 | 12) => void;
}) {
  const { t, formatMoney } = useI18n();
  const { toast } = useToast();
  const [tiers, setTiers] = useState<SubscriptionTierRecord[]>(() =>
    (fallbackTiers ?? []).filter((item) => item.active),
  );
  const [cancelOpen, setCancelOpen] = useState(false);
  const [canceling, setCanceling] = useState(false);

  const loadMemberships = useCallback(async () => {
    if (!slug) return;
    try {
      const res = await getPublicCreatorMemberships(slug);
      setTiers((res.tiers ?? []).filter((item) => item.active));
      if (res.entitlement) {
        const synced: TenantViewerEntitlement = {
          activeTierId: res.entitlement.activeTierId ?? null,
          activeMonths: res.entitlement.activeMonths ?? 1,
          unlockedMessageIds: Array.from(
            new Set([
              ...entitlement.unlockedMessageIds,
              ...(res.entitlement.unlockedMessageIds ?? []),
            ]),
          ),
          tipTotalCents: res.entitlement.tipTotalCents ?? entitlement.tipTotalCents,
        };
        saveTenantEntitlement(slug, synced);
        onEntitlementSync(synced);
      }
    } catch {
      // Keep fallback tiers if memberships endpoint is temporarily unavailable
    }
  }, [slug]);

  useEffect(() => {
    void loadMemberships();
  }, [loadMemberships, refreshNonce]);

  if (tiers.length === 0) return null;
  const activeTierObj = tiers.find((item) => item.id === entitlement.activeTierId) ?? null;

  return (
    <>
      <section aria-label={t("store.ext.feed.tiersHeading")} className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <Crown className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            {t("store.ext.feed.tiersHeading")}
          </h2>
          {activeTierObj && (
            <Button type="button" size="sm" variant="outline" onClick={() => setCancelOpen(true)}>
              {t("store.ext.feed.cancelSubBtn")}
            </Button>
          )}
        </div>

        <div className="space-y-2.5">
          {tiers.map((tier) => {
            const isSubscribed = entitlement.activeTierId === tier.id;
            const bundle3 = computeBundlePricing(tier, 3);
            const bundle6 = computeBundlePricing(tier, 6);
            const bundle12 = computeBundlePricing(tier, 12);

            return (
              <Card
                key={tier.id}
                className={isSubscribed ? "border-primary ring-1 ring-primary/30" : undefined}
              >
                <CardBody className="space-y-2.5 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-foreground">{tier.name}</span>
                        {tier.badge && <Badge tone="primary">{tier.badge}</Badge>}
                      </div>
                      <div className="mt-0.5 text-sm font-bold text-primary">
                        {formatMoney(tier.priceCents, tier.currency)}
                        <span className="text-[11px] font-normal text-muted-foreground">
                          {" "}
                          / {t("store.ext.feed.monthsShort", { count: 1 })}
                        </span>
                      </div>
                    </div>
                    {isSubscribed && (
                      <Badge tone="success">
                        <Check className="mr-1 h-3 w-3" aria-hidden="true" />
                        {t("common.active")}
                      </Badge>
                    )}
                  </div>

                  <p className="text-[11px] text-muted-foreground">{tier.description}</p>

                  {tier.perks.length > 0 && (
                    <ul className="space-y-1 text-[11px] text-foreground">
                      {tier.perks.map((perk) => (
                        <li key={perk} className="flex items-center gap-1.5">
                          <Check className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
                          <span>{perk}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {!isSubscribed && (
                    <div className="space-y-1.5 pt-1">
                      <Button
                        type="button"
                        size="sm"
                        className="w-full justify-between"
                        onClick={() => onSubscribe(tier, 1)}
                      >
                        <span>
                          {t("store.feed.subscribeTier", {
                            price: formatMoney(tier.priceCents, tier.currency),
                          })}
                        </span>
                        <span>{t("store.ext.feed.monthsShort", { count: 1 })}</span>
                      </Button>
                      <div className="grid grid-cols-3 gap-1">
                        {[bundle3, bundle6, bundle12].map((b) => (
                          <button
                            key={b.months}
                            type="button"
                            onClick={() => onSubscribe(tier, b.months as 3 | 6 | 12)}
                            className="rounded-lg border border-border bg-muted/40 px-1.5 py-1 text-[10px] font-medium text-foreground hover:border-primary/40 hover:bg-accent/20 cursor-pointer"
                          >
                            <div>{t("store.ext.feed.monthsShort", { count: b.months })}</div>
                            <div className="text-primary">
                              {formatMoney(b.effectiveMonthlyCents, tier.currency)}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </CardBody>
              </Card>
            );
          })}
        </div>
      </section>

      <ConfirmDialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        tone="destructive"
        title={t("store.ext.feed.cancelSubBtn")}
        description={activeTierObj ? `${activeTierObj.name}` : t("store.ext.feed.tiersHeading")}
        confirmLabel={t("store.ext.feed.cancelSubBtn")}
        loading={canceling}
        onConfirm={async () => {
          setCanceling(true);
          try {
            await unsubscribeCreatorTier(slug);
            setCancelOpen(false);
            const nextEnt: TenantViewerEntitlement = {
              ...entitlement,
              activeTierId: null,
              activeMonths: 1,
            };
            saveTenantEntitlement(slug, nextEnt);
            onEntitlementSync(nextEnt);
            toast({ kind: "info", title: t("store.ext.feed.cancelSubBtn") });
          } catch (err) {
            toast({
              kind: "error",
              title: t("common.errorTitle"),
              description: err instanceof Error ? err.message : "Error",
            });
          } finally {
            setCanceling(false);
          }
        }}
      />
    </>
  );
}
