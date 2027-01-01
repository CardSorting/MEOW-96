// [LAYER: UI]
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Edit3, Plus, Trash2 } from "lucide-react";
import { getMerchantCreatorOverview, updateMerchantCreatorConfig } from "@/api/compliance";
import { publishStorefront, saveStorefrontConfig } from "@/api/console";
import { PlanUpgradeBanner } from "@/components/console/PlanUpgradeBanner";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Field, Input, Textarea } from "@/components/ui/Input";
import { EmptyState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { cn } from "@/lib/format";
import type {
  CmsAppRecord,
  StorefrontBrandingConfig,
  SubscriptionTierRecord,
} from "@/types/galx";

const TIER_PRICE_PRESETS = [500, 1200, 2500, 5000] as const;

export function MessagesTiersPanel({
  activeStore,
  storeKey,
  cfg,
  planTier = "standard",
  upsertStore,
}: {
  activeStore: CmsAppRecord;
  storeKey: string;
  cfg: StorefrontBrandingConfig;
  planTier?: string;
  upsertStore: (updated: CmsAppRecord) => void;
}) {
  const { toast } = useToast();
  const { t, formatMoney } = useI18n();
  const currency = (cfg.currency || "USD").toUpperCase();
  const isStarterTier = planTier === "free";

  const [tiers, setTiers] = useState<SubscriptionTierRecord[]>(() => cfg.subscriptionTiers ?? []);
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SubscriptionTierRecord | null>(null);
  const activeAppIdRef = useRef<string | undefined>(activeStore.app_id);
  activeAppIdRef.current = activeStore.app_id;

  const [editingId, setEditingId] = useState<string | null>(null);
  const [tierName, setTierName] = useState("");
  const [tierDollars, setTierDollars] = useState("12.00");
  const [tierBadge, setTierBadge] = useState("VIP");
  const [tierDescription, setTierDescription] = useState("");
  const [tierPerks, setTierPerks] = useState(
    "Early drop access\nDirect messaging priority\nMember-only store perks",
  );
  const [disc3, setDisc3] = useState("10");
  const [disc6, setDisc6] = useState("15");
  const [disc12, setDisc12] = useState("25");

  useEffect(() => {
    setTiers(cfg.subscriptionTiers ?? []);
  }, [cfg.subscriptionTiers]);

  useEffect(() => {
    if (!storeKey) return;
    let active = true;
    void getMerchantCreatorOverview(storeKey)
      .then((ov) => {
        if (!active) return;
        if (ov.tiers && ov.tiers.length > 0 && (cfg.subscriptionTiers ?? []).length === 0) {
          setTiers(ov.tiers);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [storeKey, cfg.subscriptionTiers]);

  async function persistTiers(nextTiers: SubscriptionTierRecord[], successTitle: string) {
    const targetAppId = activeStore.app_id;
    setBusy(true);
    try {
      await updateMerchantCreatorConfig(storeKey, { tiers: nextTiers });
      const nextCfg = { ...cfg, subscriptionTiers: nextTiers };
      const updatedApp = activeStore.published
        ? await publishStorefront(targetAppId, {
            slug: activeStore.published.slug,
            visibility: activeStore.published.visibility,
            custom_domain: cfg.customDomain.trim() || undefined,
            config: nextCfg,
          })
        : await saveStorefrontConfig(targetAppId, nextCfg);
      if (activeAppIdRef.current !== targetAppId) return;
      setTiers(nextTiers);
      upsertStore(updatedApp);
      toast({ kind: "success", title: successTitle });
    } catch (err) {
      if (activeAppIdRef.current !== targetAppId) return;
      toast({
        kind: "error",
        title: "Could not save membership tiers",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      if (activeAppIdRef.current === targetAppId) {
        setBusy(false);
      }
    }
  }

  function resetForm() {
    setEditingId(null);
    setTierName("");
    setTierDollars("12.00");
    setTierBadge("VIP");
    setTierDescription("");
    setTierPerks("Early drop access\nDirect messaging priority\nMember-only store perks");
    setDisc3("10");
    setDisc6("15");
    setDisc12("25");
  }

  function startEdit(tier: SubscriptionTierRecord) {
    setEditingId(tier.id);
    setTierName(tier.name);
    setTierDollars((tier.priceCents / 100).toFixed(2));
    setTierBadge(tier.badge ?? "");
    setTierDescription(tier.description);
    setTierPerks(tier.perks.join("\n"));
    setDisc3(String(tier.discount3MoPct ?? 0));
    setDisc6(String(tier.discount6MoPct ?? 0));
    setDisc12(String(tier.discount12MoPct ?? 0));
  }

  const priceCents = Math.max(0, Math.round(Number.parseFloat(tierDollars || "0") * 100) || 0);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!tierName.trim()) {
      toast({ kind: "error", title: "Membership tier name is required" });
      return;
    }
    if (priceCents < 100) {
      toast({ kind: "error", title: "Membership price must be at least $1.00 (100 cents)" });
      return;
    }
    const existing = tiers.find((tier) => tier.id === editingId);
    const record: SubscriptionTierRecord = {
      id: editingId || `tier_${Date.now().toString(36)}`,
      name: tierName.trim(),
      description:
        tierDescription.trim() || `${tierName.trim()} membership perks and priority messaging`,
      priceCents,
      currency,
      perks: tierPerks.split("\n").map((l) => l.trim()).filter(Boolean),
      discount3MoPct: Math.min(90, Math.max(0, Number.parseInt(disc3 || "0", 10) || 0)),
      discount6MoPct: Math.min(90, Math.max(0, Number.parseInt(disc6 || "0", 10) || 0)),
      discount12MoPct: Math.min(90, Math.max(0, Number.parseInt(disc12 || "0", 10) || 0)),
      badge: tierBadge.trim() || undefined,
      active: existing ? existing.active : true,
    };
    const nextTiers = editingId
      ? tiers.map((tier) => (tier.id === record.id ? record : tier))
      : [...tiers, record];
    await persistTiers(nextTiers, editingId ? "Membership tier updated" : "Membership tier created");
    resetForm();
  }

  return (
    <>
      <div className="grid gap-6 lg:grid-cols-[440px_1fr]">
        <Card>
          <CardHeader
            title={
              editingId
                ? `${t("common.edit")} ${t("console.ext.creator.membershipTiers")}`
                : t("console.ext.creator.membershipTiers")
            }
            description="Set monthly recurring pricing with optional 3, 6, and 12-month bundle discounts."
          />
          <CardBody>
            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              {isStarterTier && (
                <PlanUpgradeBanner
                  compact
                  title="Paid memberships require Global ($9/mo) or higher"
                  description="Upgrade to publish paid membership tiers and subscriber-only direct messaging perks."
                  currentTier={planTier}
                  targetPlan="global"
                />
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("console.ext.common.name")} htmlFor="tier-name">
                  <Input
                    id="tier-name"
                    value={tierName}
                    onChange={(e) => setTierName(e.target.value)}
                    placeholder="Inner Circle VIP"
                    required
                  />
                </Field>
                <Field label={`Monthly Price (${currency})`} htmlFor="tier-price">
                  <Input
                    id="tier-price"
                    type="number"
                    step="0.01"
                    min="1.00"
                    value={tierDollars}
                    onChange={(e) => setTierDollars(e.target.value)}
                    required
                  />
                </Field>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-muted-foreground">Popular:</span>
                {TIER_PRICE_PRESETS.map((cents) => (
                  <button
                    key={cents}
                    type="button"
                    onClick={() => setTierDollars((cents / 100).toFixed(2))}
                    className={cn(
                      "rounded-md border px-2 py-0.5 text-[11px] font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      priceCents === cents
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-card text-foreground hover:bg-muted",
                    )}
                  >
                    {formatMoney(cents, currency)}/mo
                  </button>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Highlight Badge" htmlFor="tier-badge">
                  <Input
                    id="tier-badge"
                    value={tierBadge}
                    onChange={(e) => setTierBadge(e.target.value)}
                    placeholder="Most Popular"
                  />
                </Field>
                <Field label="Short Summary" htmlFor="tier-desc">
                  <Input
                    id="tier-desc"
                    value={tierDescription}
                    onChange={(e) => setTierDescription(e.target.value)}
                    placeholder="VIP perks & direct messaging"
                  />
                </Field>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <Field label="3-Mo Disc %" htmlFor="tier-d3">
                  <Input id="tier-d3" type="number" min="0" max="90" value={disc3} onChange={(e) => setDisc3(e.target.value)} />
                </Field>
                <Field label="6-Mo Disc %" htmlFor="tier-d6">
                  <Input id="tier-d6" type="number" min="0" max="90" value={disc6} onChange={(e) => setDisc6(e.target.value)} />
                </Field>
                <Field label="12-Mo Disc %" htmlFor="tier-d12">
                  <Input id="tier-d12" type="number" min="0" max="90" value={disc12} onChange={(e) => setDisc12(e.target.value)} />
                </Field>
              </div>

              {priceCents >= 100 && (
                <div className="rounded-lg border border-border bg-muted/25 p-2.5 text-[11px] text-muted-foreground">
                  Buyers see:{" "}
                  {formatMoney(Math.round(priceCents * 3 * (1 - (Number(disc3) || 0) / 100)), currency)} / 3 mo ·{" "}
                  {formatMoney(Math.round(priceCents * 12 * (1 - (Number(disc12) || 0) / 100)), currency)} / yr
                </div>
              )}

              <Field label="Perks (one per line)" htmlFor="tier-perks">
                <Textarea id="tier-perks" rows={3} value={tierPerks} onChange={(e) => setTierPerks(e.target.value)} />
              </Field>

              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={busy || isStarterTier} className="flex-1">
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {editingId ? t("console.ext.common.saveChanges") : t("console.ext.creator.membershipTiers")}
                </Button>
                {editingId && (
                  <Button type="button" variant="outline" onClick={resetForm}>
                    {t("common.cancel")}
                  </Button>
                )}
              </div>
            </form>
          </CardBody>
        </Card>

        <div className="space-y-3">
          {tiers.length === 0 ? (
            <EmptyState
              title="No membership tiers yet"
              description="Create a monthly tier to offer recurring memberships and VIP direct messaging access."
            />
          ) : (
            tiers.map((tier) => (
              <Card key={tier.id}>
                <CardBody className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-foreground">{tier.name}</span>
                      {tier.badge && <Badge tone="primary">{tier.badge}</Badge>}
                      <Badge tone={tier.active ? "success" : "neutral"}>
                        {tier.active ? t("common.active") : "Paused"}
                      </Badge>
                    </div>
                    <div className="text-xs font-semibold text-primary">
                      {formatMoney(tier.priceCents, tier.currency || currency)}/mo
                      {(tier.discount3MoPct || tier.discount6MoPct || tier.discount12MoPct) ? (
                        <span className="ms-2 font-normal text-muted-foreground">
                          Bundles: {tier.discount3MoPct ?? 0}% (3m) · {tier.discount6MoPct ?? 0}% (6m) ·{" "}
                          {tier.discount12MoPct ?? 0}% (12m)
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-muted-foreground">{tier.description}</p>
                    {tier.perks.length > 0 && (
                      <ul className="list-disc space-y-0.5 ps-4 text-[11px] text-muted-foreground">
                        {tier.perks.map((p, i) => (
                          <li key={i}>{p}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => startEdit(tier)} disabled={busy}>
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("common.edit")}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void persistTiers(
                          tiers.map((item) =>
                            item.id === tier.id ? { ...item, active: !item.active } : item,
                          ),
                          tier.active ? "Membership tier paused" : "Membership tier resumed",
                        )
                      }
                      disabled={busy}
                    >
                      {tier.active ? "Pause" : "Resume"}
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      aria-label={`${t("common.delete")} ${tier.name}`}
                      onClick={() => setDeleteTarget(tier)}
                      disabled={busy}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </CardBody>
              </Card>
            ))
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        tone="destructive"
        title={`Delete ${deleteTarget?.name ?? "membership tier"}?`}
        description="This removes the tier from your storefront checkout options."
        confirmLabel={t("common.delete")}
        loading={busy}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const targetId = deleteTarget.id;
          setDeleteTarget(null);
          await persistTiers(
            tiers.filter((item) => item.id !== targetId),
            "Membership tier deleted",
          );
        }}
      />
    </>
  );
}
