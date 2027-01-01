// [LAYER: UI]
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Lock,
  MessageSquare,
  Package,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import {
  appendCustodyEvent,
  canTransitionCustodyStage,
  createLastMileContract,
  listLastMileContracts,
  saveLastMileContract,
  type FulfillmentChannel,
  type LastMileServiceContract,
  type TemperatureClass,
} from "@/lib/last-mile-contracts";
import { loadLocalPickupConfig } from "@/lib/local-commerce-ops";
import {
  PICK_ZONE_LABELS,
  assignStagingLocation,
  buildSubstitutionSmsDraft,
  computePickProgress,
  createPickSession,
  loadPickSession,
  planPickPath,
  recordItemPick,
  recordItemShortPick,
  recordItemSubstitution,
  resolveSubstitutionApproval,
  savePickSession,
  type PickLineItem,
  type PickLineItemInput,
  type PickSession,
  type PickZone,
  type ShortPickReason,
} from "@/lib/picking-fulfillment";
import type { CmsCustomerRecord, CmsOrderItemRecord, CmsOrderRecord } from "@/types/galx";

interface AssociatePickingPanelProps {
  activeSlug: string;
  order: CmsOrderRecord;
  customer: CmsCustomerRecord | null;
  onContractUpdated?: (contract: LastMileServiceContract) => void;
}

const STAGING_ZONES: readonly PickZone[] = [
  "front_counter",
  "ambient_aisle",
  "chilled",
  "frozen",
  "hot_expo",
  "backroom",
];

const SHORT_PICK_REASONS: readonly { value: ShortPickReason; label: string }[] = [
  { value: "out_of_stock", label: "Out of stock" },
  { value: "damaged", label: "Damaged on shelf" },
  { value: "expired", label: "Expired / quality hold" },
];

function inferPickItemAttributes(item: CmsOrderItemRecord): PickLineItemInput {
  const hay = `${item.title} ${item.sku}`.toLowerCase();
  let zone: PickZone = "ambient_aisle";
  if (/(frozen|ice cream|gelato|sorbet|popsicle)/.test(hay)) zone = "frozen";
  else if (/(chilled|milk|dairy|yogurt|cheese|salad|cold|juice|produce|fresh)/.test(hay)) zone = "chilled";
  else if (/(hot|soup|pizza|burger|latte|espresso|ramen|taco|baked|freshly)/.test(hay)) zone = "hot_expo";
  else if (/(bulk|case|backroom|pallet|reserve)/.test(hay)) zone = "backroom";
  else if (/(gift card|counter|flowers|bouquet)/.test(hay)) zone = "front_counter";

  const fragile = /(glass|ceramic|egg|bottle|vase|fragile|pastry|cake|wine)/.test(hay);
  const heavy = !fragile && /(case|gallon|pack|bag of|sack|12-pack|24-pack|heavy|kettlebell)/.test(hay);

  return {
    id: `${item.product_id}-${item.variant_id || item.sku}`,
    sku: item.sku || item.product_id,
    title: item.title,
    qtyRequested: Math.max(1, item.quantity),
    unitPriceCents: item.unit_price_cents,
    zone,
    fragile,
    heavy,
    substitutionPolicy: "contact_customer",
  };
}

function resolveChannelFromOrder(order: CmsOrderRecord): FulfillmentChannel {
  if (order.delivery_method === "local_pickup") return "customer_pickup";
  if (order.delivery_method === "local_delivery_self") return "merchant_fleet";
  if (order.delivery_method === "local_courier_uber") return "uber_direct";
  return "customer_pickup";
}

function inferTempClass(items: readonly PickLineItem[]): TemperatureClass {
  if (items.some((i) => i.zone === "frozen")) return "frozen";
  if (items.some((i) => i.zone === "hot_expo")) return "hot";
  if (items.some((i) => i.zone === "chilled")) return "chilled";
  return "ambient";
}

function itemStatusTone(status: PickLineItem["status"]): "success" | "warning" | "destructive" | "neutral" {
  if (status === "picked") return "success";
  if (status === "substituted") return "warning";
  if (status === "short_picked") return "destructive";
  return "neutral";
}

function initOrLoadSession(activeSlug: string, order: CmsOrderRecord): PickSession {
  const existing = loadPickSession(activeSlug, order.order_id);
  if (existing) return existing;
  const created = createPickSession({
    orderId: order.order_id,
    storeSlug: activeSlug,
    items: order.items.map(inferPickItemAttributes),
    strategy: "single_order",
    defaultSubstitutionPolicy: "contact_customer",
  });
  savePickSession(created);
  return created;
}

export function AssociatePickingPanel({
  activeSlug,
  order,
  customer,
  onContractUpdated,
}: AssociatePickingPanelProps) {
  const { toast } = useToast();
  const { t, formatMoney } = useI18n();
  const [session, setSession] = useState<PickSession>(() => initOrLoadSession(activeSlug, order));
  const [activeEditor, setActiveEditor] = useState<{ itemId: string; mode: "substitute" | "short" } | null>(null);
  const [subTitle, setSubTitle] = useState("");
  const [subSku, setSubSku] = useState("");
  const [subDeltaDollars, setSubDeltaDollars] = useState("0.00");
  const [shortReason, setShortReason] = useState<ShortPickReason>("out_of_stock");
  const [shortNote, setShortNote] = useState("");

  const [binCode, setBinCode] = useState(() => session.staging?.binCode ?? "Shelf A1");
  const [stagingZone, setStagingZone] = useState<PickZone>(() => session.staging?.zone ?? "front_counter");
  const [bagCount, setBagCount] = useState(() => String(session.staging?.bagCount ?? 1));
  const [associateName, setAssociateName] = useState(() => session.staging?.associateName ?? "Store Associate");
  const [sealed, setSealed] = useState(() => session.staging?.sealed ?? true);

  useEffect(() => {
    const loaded = initOrLoadSession(activeSlug, order);
    setSession(loaded);
    setActiveEditor(null);
    if (loaded.staging) {
      setBinCode(loaded.staging.binCode);
      setStagingZone(loaded.staging.zone);
      setBagCount(String(loaded.staging.bagCount));
      setAssociateName(loaded.staging.associateName);
      setSealed(loaded.staging.sealed);
    }
  }, [activeSlug, order]);

  const plannedStops = useMemo(() => planPickPath(session.items), [session.items]);
  const progress = useMemo(() => computePickProgress(session), [session]);
  const customerPhone = order.shipping_address?.phone || customer?.phone || "";
  const isCancelled = order.status.toLowerCase() === "cancelled";

  function commitSession(next: PickSession) {
    savePickSession(next);
    setSession(next);
  }

  function handleTogglePick(item: PickLineItem) {
    try {
      const nextQty = item.status === "picked" ? 0 : item.qtyRequested;
      const next = recordItemPick(session, item.id, {
        qtyPicked: nextQty,
        associateName: associateName.trim() || "Store Associate",
      });
      commitSession(next);
      if (activeEditor?.itemId === item.id) setActiveEditor(null);
    } catch (err) {
      toast({ kind: "error", title: "Pick update failed", description: err instanceof Error ? err.message : "Error" });
    }
  }

  function openSubstituteEditor(item: PickLineItem) {
    setActiveEditor({ itemId: item.id, mode: "substitute" });
    setSubTitle(item.substitution?.replacementTitle ?? "");
    setSubSku(item.substitution?.replacementSku ?? `${item.sku}-SUB`);
    setSubDeltaDollars(((item.substitution?.priceDeltaCents ?? 0) / 100).toFixed(2));
  }

  function openShortEditor(item: PickLineItem) {
    setActiveEditor({ itemId: item.id, mode: "short" });
    setShortReason(item.shortPick?.reason ?? "out_of_stock");
    setShortNote(item.shortPick?.note ?? "");
  }

  function handleSaveSubstitution(item: PickLineItem) {
    if (!subTitle.trim()) {
      toast({ kind: "error", title: "Enter a replacement item title" });
      return;
    }
    const deltaCents = Math.round((Number.parseFloat(subDeltaDollars || "0") || 0) * 100);
    try {
      const next = recordItemSubstitution(session, item.id, {
        replacementSku: subSku.trim() || `${item.sku}-SUB`,
        replacementTitle: subTitle.trim(),
        priceDeltaCents: deltaCents,
        associateName: associateName.trim() || "Store Associate",
      });
      commitSession(next);
      setActiveEditor(null);
      toast({
        kind: "success",
        title: `Substitution recorded for ${item.title}`,
        description: "Text the customer for approval or mark approved once confirmed.",
      });
    } catch (err) {
      toast({ kind: "error", title: "Substitution failed", description: err instanceof Error ? err.message : "Error" });
    }
  }

  function handleResolveApproval(item: PickLineItem, approved: boolean) {
    try {
      const next = resolveSubstitutionApproval(session, item.id, approved);
      commitSession(next);
      toast({
        kind: approved ? "success" : "info",
        title: approved ? `Customer approved substitution` : `Substitution declined — marked short pick`,
      });
    } catch (err) {
      toast({ kind: "error", title: "Approval update failed", description: err instanceof Error ? err.message : "Error" });
    }
  }

  function handleSaveShortPick(item: PickLineItem) {
    try {
      const next = recordItemShortPick(session, item.id, {
        reason: shortReason,
        note: shortNote.trim() || undefined,
        associateName: associateName.trim() || "Store Associate",
      });
      commitSession(next);
      setActiveEditor(null);
      toast({ kind: "info", title: `Short pick recorded for ${item.title}` });
    } catch (err) {
      toast({ kind: "error", title: "Short pick failed", description: err instanceof Error ? err.message : "Error" });
    }
  }

  function handleStageAndLockCustody() {
    if (!binCode.trim()) {
      toast({ kind: "error", title: "Enter a staging bin or shelf code" });
      return;
    }
    const staffName = associateName.trim() || "Store Associate";
    const bags = Math.max(1, Number.parseInt(bagCount, 10) || 1);
    try {
      const staged = assignStagingLocation(session, {
        binCode: binCode.trim(),
        zone: stagingZone,
        bagCount: bags,
        associateName: staffName,
        sealed,
      });
      setSession(staged);

      const nowMs = Date.now();
      const pickupCfg = loadLocalPickupConfig(activeSlug);
      const existingContract = listLastMileContracts(activeSlug).find((c) => c.orderId === order.order_id);
      let contract = existingContract ?? createLastMileContract({
        orderId: order.order_id,
        storeSlug: activeSlug,
        fulfillmentChannel: resolveChannelFromOrder(order),
        sla: {
          pickupWindowStartIso: new Date(nowMs + 15 * 60_000).toISOString(),
          pickupWindowEndIso: new Date(nowMs + 45 * 60_000).toISOString(),
          deliveryPromiseByIso: new Date(nowMs + 75 * 60_000).toISOString(),
          maxHoldMinutes: pickupCfg.holdWindowMinutes || 60,
          temperatureClass: inferTempClass(staged.items),
          fragilityClass: staged.items.some((i) => i.fragile)
            ? "fragile"
            : staged.items.some((i) => i.heavy)
              ? "heavy_bulky"
              : "standard",
        },
        consumerTerms: {
          handoffPreference: "pin_verified_handoff",
          substitutionPreference: "contact_customer",
        },
        createdBy: staffName,
      });

      if (canTransitionCustodyStage(contract.fulfillmentChannel, contract.currentStage, "merchant_staged")) {
        contract = appendCustodyEvent(contract, {
          stage: "merchant_staged",
          actorRole: "merchant",
          actorId: staffName,
          note: `Staged in ${staged.staging?.binCode} (${PICK_ZONE_LABELS[stagingZone]}, ${bags} bag${bags === 1 ? "" : "s"}${sealed ? ", sealed" : ""})`,
        });
      }
      saveLastMileContract(contract);
      onContractUpdated?.(contract);

      toast({
        kind: "success",
        title: `Staged in ${staged.staging?.binCode} & Custody Locked`,
        description: `Custody chain advanced to "${contract.currentStage}" (PIN ${contract.consumerTerms.verificationPin}).`,
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Staging failed",
        description: err instanceof Error ? err.message : "Resolve pending items before staging.",
      });
    }
  }

  function handleResetSession() {
    const fresh = createPickSession({
      orderId: order.order_id,
      storeSlug: activeSlug,
      items: order.items.map(inferPickItemAttributes),
      strategy: "single_order",
      defaultSubstitutionPolicy: "contact_customer",
    });
    commitSession(fresh);
    setActiveEditor(null);
    toast({ kind: "info", title: "Pick checklist reset" });
  }

  return (
    <Card>
      <CardHeader
        title="Associate Picking &amp; Staging Station"
        description="Walk-optimized floor path: Backroom → Ambient (Heavy before Fragile) → Chilled → Frozen → Hot Expo / Counter."
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={progress.isStaged ? "success" : progress.readyToStage ? "primary" : "warning"}>
              {progress.isStaged
                ? `Staged · ${session.staging?.binCode}`
                : progress.readyToStage
                  ? "Ready to Stage"
                  : `${progress.resolvedLines}/${progress.totalLines} picked`}
            </Badge>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="min-h-11 sm:min-h-9"
              disabled={isCancelled}
              onClick={handleResetSession}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.common.reset")}
            </Button>
          </div>
        }
      />
      <CardBody className="space-y-4">
        {/* Progress bar */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              <strong className="text-foreground">{progress.percentComplete}%</strong> complete ·{" "}
              {progress.totalUnitsFulfilled}/{progress.totalUnitsRequested} units
              {progress.awaitingCustomerApprovalLines > 0 && (
                <span className="ms-1.5 font-semibold text-amber-700 dark:text-amber-300">
                  · {progress.awaitingCustomerApprovalLines} awaiting customer approval
                </span>
              )}
              {progress.priceDeltaCents !== 0 && (
                <span className="ms-1.5 font-mono text-foreground">
                  · Sub delta {progress.priceDeltaCents > 0 ? "+" : "-"}
                  {formatMoney(Math.abs(progress.priceDeltaCents), order.currency)}
                </span>
              )}
            </span>
            <span className="font-mono text-[11px]">
              {progress.pickedLines} picked · {progress.substitutedLines} sub · {progress.shortPickedLines} short
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Associate picking completion"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress.percentComplete}
            className="h-2 w-full overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full bg-primary transition-all"
              style={{ width: `${progress.percentComplete}%` }}
            />
          </div>
        </div>

        {/* Pick checklist */}
        {plannedStops.length === 0 ? (
          <div className="rounded-xl border border-border p-4 text-xs text-muted-foreground">
            No line items on this order to pick.
          </div>
        ) : (
          <ol className="space-y-2.5">
            {plannedStops.map((stop) => {
              const item = stop.item;
              const isEditingSub = activeEditor?.itemId === item.id && activeEditor.mode === "substitute";
              const isEditingShort = activeEditor?.itemId === item.id && activeEditor.mode === "short";
              const smsDraft = item.substitution
                ? buildSubstitutionSmsDraft(
                    order.order_id,
                    { title: item.title, sku: item.sku },
                    {
                      title: item.substitution.replacementTitle,
                      sku: item.substitution.replacementSku,
                      priceDeltaCents: item.substitution.priceDeltaCents,
                    },
                    customerPhone,
                  )
                : null;

              return (
                <li
                  key={item.id}
                  className="space-y-2.5 rounded-xl border border-border bg-background-lighter p-3 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 font-mono text-xs font-bold text-primary">
                        {stop.sequence}
                      </span>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`break-words text-sm font-semibold ${
                              item.status === "picked"
                                ? "text-muted-foreground line-through"
                                : "text-foreground"
                            }`}
                          >
                            {item.title}
                          </span>
                          <Badge tone="neutral">{stop.zoneLabel}</Badge>
                          {item.heavy && <Badge tone="warning">Heavy</Badge>}
                          {item.fragile && <Badge tone="destructive">Fragile</Badge>}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                          <span className="font-mono">SKU: {item.sku}</span>
                          <span>· Qty {item.qtyRequested}</span>
                          <span>· {stop.handlingNote}</span>
                        </div>
                      </div>
                    </div>
                    <Badge tone={itemStatusTone(item.status)}>
                      {item.status === "picked"
                        ? "Picked"
                        : item.status === "substituted"
                          ? item.substitution?.approvalStatus === "pending_customer"
                            ? "Sub Pending"
                            : "Substituted"
                          : item.status === "short_picked"
                            ? "Short Picked"
                            : t("console.ext.common.pending")}
                    </Badge>
                  </div>

                  {/* Active substitution details & SMS approval */}
                  {item.substitution && (
                    <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-semibold text-foreground">
                            Replacement: {item.substitution.replacementTitle}
                          </span>{" "}
                          <span className="font-mono text-[11px] text-muted-foreground">
                            ({item.substitution.replacementSku})
                          </span>
                        </div>
                        <Badge
                          tone={
                            item.substitution.approvalStatus === "approved" ||
                            item.substitution.approvalStatus === "auto_approved"
                              ? "success"
                              : item.substitution.approvalStatus === "declined"
                                ? "destructive"
                                : "warning"
                          }
                        >
                          {item.substitution.approvalStatus.replace(/_/g, " ")}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {smsDraft?.isValidPhone && (
                          <a
                            href={smsDraft.smsHref}
                            className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                            Text Customer for Approval
                          </a>
                        )}
                        {item.substitution.approvalStatus === "pending_customer" && (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="min-h-11 sm:min-h-9"
                              onClick={() => handleResolveApproval(item, true)}
                            >
                              <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                              Customer Approved
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="min-h-11 sm:min-h-9"
                              onClick={() => handleResolveApproval(item, false)}
                            >
                              <XCircle className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
                              Declined (Refund)
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Active short pick details */}
                  {item.shortPick && (
                    <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-2 text-destructive">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        Short {item.shortPick.qtyShort} ({item.shortPick.reason.replace(/_/g, " ")})
                        {item.shortPick.note ? ` — ${item.shortPick.note}` : ""}
                      </span>
                    </div>
                  )}

                  {/* 1-tap action bar */}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={item.status === "picked" ? "outline" : "primary"}
                      className="min-h-11 sm:min-h-9"
                      disabled={isCancelled}
                      onClick={() => handleTogglePick(item)}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {item.status === "picked" ? "Undo Pick" : "Picked"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-11 sm:min-h-9"
                      disabled={isCancelled}
                      onClick={() =>
                        isEditingSub ? setActiveEditor(null) : openSubstituteEditor(item)
                      }
                    >
                      <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      Substitute
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-11 sm:min-h-9"
                      disabled={isCancelled}
                      onClick={() =>
                        isEditingShort ? setActiveEditor(null) : openShortEditor(item)
                      }
                    >
                      <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                      Short Pick
                    </Button>
                  </div>

                  {/* Inline Substitute Form */}
                  {isEditingSub && (
                    <div className="space-y-2 rounded-lg border border-border bg-card p-2.5">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <Input
                          aria-label={`Replacement item name for ${item.title}`}
                          placeholder="Replacement item (e.g. Organic Oat Milk 64oz)"
                          value={subTitle}
                          onChange={(e) => setSubTitle(e.target.value)}
                          className="min-h-11 sm:min-h-9 sm:col-span-2 text-base sm:text-sm"
                        />
                        <Input
                          aria-label={`Price delta in dollars for ${item.title}`}
                          inputMode="decimal"
                          placeholder="Delta $ (0.00)"
                          value={subDeltaDollars}
                          onChange={(e) => setSubDeltaDollars(e.target.value)}
                          className="min-h-11 sm:min-h-9 text-base sm:text-sm"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button type="button" size="sm" className="min-h-11 sm:min-h-9" onClick={() => handleSaveSubstitution(item)}>
                          {t("common.save")}
                        </Button>
                        <Button type="button" size="sm" variant="outline" className="min-h-11 sm:min-h-9" onClick={() => setActiveEditor(null)}>
                          {t("common.cancel")}
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Inline Short Pick Form */}
                  {isEditingShort && (
                    <div className="space-y-2 rounded-lg border border-border bg-card p-2.5">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <Select
                          aria-label={t("console.ext.common.reason")}
                          value={shortReason}
                          onChange={(e) => setShortReason(e.target.value as ShortPickReason)}
                          className="min-h-11 sm:min-h-9 text-base sm:text-sm"
                        >
                          {SHORT_PICK_REASONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </Select>
                        <Input
                          aria-label={`Short pick note for ${item.title}`}
                          placeholder="Note (optional, e.g. shelf empty)"
                          value={shortNote}
                          onChange={(e) => setShortNote(e.target.value)}
                          className="min-h-11 sm:min-h-9 text-base sm:text-sm"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button type="button" size="sm" className="min-h-11 sm:min-h-9" onClick={() => handleSaveShortPick(item)}>
                          {t("common.save")}
                        </Button>
                        <Button type="button" size="sm" variant="outline" className="min-h-11 sm:min-h-9" onClick={() => setActiveEditor(null)}>
                          {t("common.cancel")}
                        </Button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}

        {/* Staging Bin / Tote Assignment */}
        <div className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-foreground">
              <Package className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Staging Bin / Tote Assignment</span>
            </div>
            {session.staging && (
              <Badge tone="success">
                <span className="inline-flex items-center gap-1">
                  <ClipboardCheck className="h-3 w-3" aria-hidden="true" />
                  {session.staging.binCode} · {session.staging.bagCount} bag{session.staging.bagCount === 1 ? "" : "s"}
                </span>
              </Badge>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <label htmlFor={`stage-bin-${order.order_id}`} className="text-[11px] font-medium text-muted-foreground">
                Bin / Shelf Code
              </label>
              <Input
                id={`stage-bin-${order.order_id}`}
                placeholder="Shelf B2, Fridge #1, Curbside Rack A"
                value={binCode}
                onChange={(e) => setBinCode(e.target.value)}
                className="min-h-11 sm:min-h-9 text-base sm:text-sm"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor={`stage-zone-${order.order_id}`} className="text-[11px] font-medium text-muted-foreground">
                Staging Zone
              </label>
              <Select
                id={`stage-zone-${order.order_id}`}
                value={stagingZone}
                onChange={(e) => setStagingZone(e.target.value as PickZone)}
                className="min-h-11 sm:min-h-9 text-base sm:text-sm"
              >
                {STAGING_ZONES.map((z) => (
                  <option key={z} value={z}>
                    {PICK_ZONE_LABELS[z]}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <label htmlFor={`stage-bags-${order.order_id}`} className="text-[11px] font-medium text-muted-foreground">
                Bag / Tote Count
              </label>
              <Input
                id={`stage-bags-${order.order_id}`}
                type="number"
                min={1}
                max={99}
                value={bagCount}
                onChange={(e) => setBagCount(e.target.value)}
                className="min-h-11 sm:min-h-9 text-base sm:text-sm"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor={`stage-staff-${order.order_id}`} className="text-[11px] font-medium text-muted-foreground">
                Associate Name
              </label>
              <Input
                id={`stage-staff-${order.order_id}`}
                placeholder="Alex M."
                value={associateName}
                onChange={(e) => setAssociateName(e.target.value)}
                className="min-h-11 sm:min-h-9 text-base sm:text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="inline-flex min-h-11 sm:min-h-9 cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
              <input
                type="checkbox"
                checked={sealed}
                onChange={(e) => setSealed(e.target.checked)}
                className="h-4 w-4 rounded border-border accent-primary"
              />
              Tamper-evident seal applied
            </label>
            <Button
              type="button"
              size="sm"
              className="min-h-11 sm:min-h-9"
              disabled={isCancelled || !progress.readyToStage}
              onClick={handleStageAndLockCustody}
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Stage Order &amp; Lock Custody
            </Button>
          </div>
          {!progress.readyToStage && (
            <p className="text-[11px] text-muted-foreground">
              Resolve all {progress.missingCount} remaining line(s) (picked, approved substitution, or short pick) to stage and lock custody.
            </p>
          )}
        </div>
      </CardBody>
    </Card>
  );
}
