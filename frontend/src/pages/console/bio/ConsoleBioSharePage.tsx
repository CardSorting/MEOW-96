// [LAYER: UI]
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Layers,
  Minus,
  Nfc,
  Plus,
  QrCode,
  UserPlus,
} from "lucide-react";
import { Link } from "react-router-dom";
import { resolveBackendPath } from "@/api/http";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input, Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import {
  buildBioDropShareUrl,
  getActiveProductVariants,
  sanitizeBioPromoCode,
} from "@/lib/bio-commerce";
import { copyTextToClipboard, formatCents } from "@/lib/format";
import {
  buildNfcShareUrl,
  detectShareCapabilities,
  loadTenantNfcTag,
  measureNdefUriBytes,
  saveTenantNfcTag,
  writeNfcTagUrl,
} from "@/lib/nfc-share";
import { ROUTES } from "@/lib/routes";
import { useConsoleBioWorkspace } from "./ConsoleBioShell";

const PLACEMENT_PRESETS = ["booth", "counter", "card", "packaging", "stage"] as const;

export function ConsoleBioSharePage() {
  const { activeStore, liveSlug, storeCfg, products, featuredProducts, bio } =
    useConsoleBioWorkspace();
  const { toast } = useToast();

  const publishedSlug = activeStore.published?.slug || "";
  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://galx.ai";

  // Interactive Direct-to-Cart Drop Link Builder (with per-item qty & variant selection)
  const [dropTitle, setDropTitle] = useState(bio.bundleLabel || bio.shopTitle || "");
  const [dropPromo, setDropPromo] = useState(bio.promoCode || "");
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    featuredProducts.slice(0, 6).map((p) => p.product_id),
  );
  const [qtyById, setQtyById] = useState<Record<string, number>>({});
  const [variantById, setVariantById] = useState<Record<string, string>>({});
  const [copiedKey, setCopiedKey] = useState<"drop" | "nfc" | "bio" | null>(null);
  const [trackedQr, setTrackedQr] = useState(true);
  const [placementTag, setPlacementTag] = useState(() => loadTenantNfcTag(liveSlug));
  const [nfcWriting, setNfcWriting] = useState(false);
  const [nfcStatus, setNfcStatus] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setPlacementTag(loadTenantNfcTag(liveSlug));
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [liveSlug]);

  useEffect(() => {
    if (selectedIds.length === 0 && featuredProducts.length > 0) {
      setSelectedIds(featuredProducts.slice(0, 6).map((p) => p.product_id));
    }
  }, [featuredProducts, selectedIds.length]);

  const capabilities = useMemo(() => detectShareCapabilities(), []);

  const pickPool = useMemo(
    () => (featuredProducts.length > 0 ? featuredProducts : products.slice(0, 12)),
    [featuredProducts, products],
  );
  const poolById = useMemo(
    () => new Map(pickPool.map((p) => [p.product_id, p])),
    [pickPool],
  );

  const dropItemsPayload = useMemo(
    () =>
      selectedIds
        .map((id) => {
          const prod = poolById.get(id);
          if (!prod) return null;
          const activeVars = getActiveProductVariants(prod);
          const chosenVarId =
            variantById[id] && activeVars.some((v) => v.variant_id === variantById[id])
              ? variantById[id]
              : activeVars[0]?.variant_id ?? null;
          const qty = Math.max(1, Math.min(20, qtyById[id] ?? 1));
          const chosenVar = activeVars.find((v) => v.variant_id === chosenVarId) ?? null;
          return {
            product_id: id,
            variant_id: chosenVarId,
            quantity: qty,
            unit_cents: chosenVar?.price_cents ?? prod.price_cents,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x)),
    [selectedIds, poolById, variantById, qtyById],
  );

  const dropTotalCents = dropItemsPayload.reduce(
    (sum, item) => sum + item.unit_cents * item.quantity,
    0,
  );
  const dropTotalCount = dropItemsPayload.reduce((sum, item) => sum + item.quantity, 0);

  const dropUrl = useMemo(() => {
    if (!publishedSlug) return "";
    return buildBioDropShareUrl({
      origin,
      slug: publishedSlug,
      items: dropItemsPayload.map((item) => ({
        product_id: item.product_id,
        variant_id: item.variant_id,
        quantity: item.quantity,
      })),
      promoCode: dropPromo,
      title: dropTitle,
    });
  }, [origin, publishedSlug, dropItemsPayload, dropPromo, dropTitle]);

  const dropPickQuery = useMemo(
    () =>
      dropItemsPayload
        .map((item) => {
          const ref = item.variant_id
            ? `${item.product_id}~${item.variant_id}`
            : item.product_id;
          return item.quantity > 1 ? `${ref}:${item.quantity}` : ref;
        })
        .join(","),
    [dropItemsPayload],
  );

  const nfcUrl = useMemo(
    () =>
      publishedSlug
        ? buildNfcShareUrl(publishedSlug, origin, storeCfg.customDomain, placementTag)
        : "",
    [publishedSlug, origin, storeCfg.customDomain, placementTag],
  );

  const ndefSize = useMemo(() => measureNdefUriBytes(nfcUrl), [nfcUrl]);
  const qrSrc = publishedSlug
    ? resolveBackendPath(
        `/v1/cms/sites/${encodeURIComponent(publishedSlug)}/qr.svg${trackedQr ? "?mode=tracked" : ""}`,
      )
    : "";

  async function handleCopy(kind: "drop" | "nfc" | "bio", value: string, label: string) {
    if (!value) return;
    const ok = await copyTextToClipboard(value);
    if (!ok) {
      toast({ kind: "error", title: "Copy failed", description: value });
      return;
    }
    setCopiedKey(kind);
    setTimeout(() => setCopiedKey((cur) => (cur === kind ? null : cur)), 2000);
    toast({ kind: "success", title: label });
  }

  async function handleWriteNfc() {
    if (!nfcUrl) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setNfcWriting(true);
    setNfcStatus("Hold your NTAG213/215 tag against the back of your device...");
    try {
      await writeNfcTagUrl(nfcUrl, controller.signal);
      setNfcStatus("NFC tag programmed and ready to tap.");
      toast({ kind: "success", title: "NFC tag written" });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "NFC write failed";
      setNfcStatus(msg);
      toast({ kind: "error", title: "NFC write failed", description: msg });
    } finally {
      setNfcWriting(false);
    }
  }

  function handleUpdateTag(val: string) {
    setPlacementTag(val);
    saveTenantNfcTag(liveSlug, val);
  }

  function toggleDropItem(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id].slice(0, 12),
    );
  }

  return (
    <div className="space-y-6">
      {/* Direct-to-Cart Drop Link Builder */}
      <Card>
        <CardHeader
          title="Direct-to-Cart Drop Link Builder"
          description="Build a shareable /bio/drop link that opens a pre-selected multi-item drop ready for 1-tap checkout."
          actions={<Layers className="h-4 w-4 text-primary" aria-hidden="true" />}
        />
        <CardBody className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Drop Page Title" htmlFor="drop-builder-title">
              <Input
                id="drop-builder-title"
                placeholder="Weekend Merch Drop"
                maxLength={80}
                value={dropTitle}
                onChange={(e) => setDropTitle(e.target.value)}
              />
            </Field>
            <Field label="Auto-Apply Promo Code" htmlFor="drop-builder-promo">
              <Input
                id="drop-builder-promo"
                placeholder="DROP15"
                maxLength={32}
                value={dropPromo}
                onChange={(e) => setDropPromo(sanitizeBioPromoCode(e.target.value))}
              />
            </Field>
          </div>

          {pickPool.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-foreground">
                <span>Included Drop Items ({dropTotalCount})</span>
                <span className="tabular-nums text-primary">
                  {formatCents(dropTotalCents, storeCfg.currency || "USD")}
                </span>
              </div>
              <div className="max-h-72 space-y-2 overflow-y-auto">
                {pickPool.map((p) => {
                  const checked = selectedIds.includes(p.product_id);
                  const activeVars = getActiveProductVariants(p);
                  const selectedVarId =
                    variantById[p.product_id] ?? activeVars[0]?.variant_id ?? "";
                  const qty = qtyById[p.product_id] ?? 1;
                  return (
                    <div
                      key={p.product_id}
                      className={`space-y-2 rounded-lg border p-2.5 text-xs ${
                        checked ? "border-primary bg-accent/25" : "border-border"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleDropItem(p.product_id)}
                            className="rounded border-input"
                          />
                          <span className="truncate font-medium">{p.title}</span>
                        </label>
                        {checked && (
                          <div className="inline-flex shrink-0 items-center rounded-md border border-border bg-card">
                            <button
                              type="button"
                              aria-label={`Decrease drop quantity for ${p.title}`}
                              disabled={qty <= 1}
                              onClick={() =>
                                setQtyById((prev) => ({
                                  ...prev,
                                  [p.product_id]: Math.max(1, qty - 1),
                                }))
                              }
                              className="flex h-7 w-7 cursor-pointer items-center justify-center text-foreground hover:bg-muted disabled:opacity-40"
                            >
                              <Minus className="h-3 w-3" aria-hidden="true" />
                            </button>
                            <span className="w-6 text-center text-[11px] font-bold tabular-nums">
                              {qty}
                            </span>
                            <button
                              type="button"
                              aria-label={`Increase drop quantity for ${p.title}`}
                              disabled={qty >= 20}
                              onClick={() =>
                                setQtyById((prev) => ({
                                  ...prev,
                                  [p.product_id]: Math.min(20, qty + 1),
                                }))
                              }
                              className="flex h-7 w-7 cursor-pointer items-center justify-center text-foreground hover:bg-muted disabled:opacity-40"
                            >
                              <Plus className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                        <span className="shrink-0 font-semibold tabular-nums">
                          {formatCents(p.price_cents * qty, p.currency)}
                        </span>
                      </div>
                      {checked && activeVars.length > 0 && (
                        <Select
                          aria-label={`Choose variant for ${p.title}`}
                          value={selectedVarId}
                          onChange={(e) =>
                            setVariantById((prev) => ({
                              ...prev,
                              [p.product_id]: e.target.value,
                            }))
                          }
                          className="h-8 text-xs"
                        >
                          {activeVars.map((v) => (
                            <option key={v.variant_id} value={v.variant_id}>
                              {v.title} — {formatCents(v.price_cents, p.currency)}
                            </option>
                          ))}
                        </Select>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {publishedSlug ? (
            <div className="space-y-2.5 rounded-xl border border-primary/35 bg-accent/20 p-3.5">
              <div className="break-all font-mono text-[11px] text-foreground">
                {dropUrl}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() =>
                    void handleCopy("drop", dropUrl, "Drop Link copied to clipboard")
                  }
                >
                  {copiedKey === "drop" ? (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {copiedKey === "drop" ? "Copied" : "Copy Drop Link"}
                </Button>
                <Link
                  to={ROUTES.storeBioDrop(publishedSlug, {
                    pick: dropPickQuery,
                    promo: dropPromo,
                    title: dropTitle,
                  })}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted"
                >
                  <span>Preview Drop Page</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          ) : (
            <Badge tone="warning">
              Publish your storefront first to activate live Drop Links.
            </Badge>
          )}
        </CardBody>
      </Card>

      {/* Inline QR Nametag & Web NFC Studio */}
      <Card>
        <CardHeader
          title="QR Pass, vCard & Web NFC Tag Studio"
          description="Program physical NTAG213/215 tap-to-shop cards or download crisp vector QR posters."
          actions={<QrCode className="h-4 w-4 text-primary" aria-hidden="true" />}
        />
        <CardBody className="space-y-4">
          {publishedSlug ? (
            <>
              <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
                <div className="rounded-2xl border border-border bg-white p-3">
                  <img
                    src={qrSrc}
                    alt={`${bio.headline || activeStore.name} QR`}
                    width={160}
                    height={160}
                    className="h-40 w-40"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={trackedQr}
                      onChange={(e) => setTrackedQr(e.target.checked)}
                      className="rounded border-input"
                    />
                    <span>Track QR scans in Analytics (?mode=tracked)</span>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={qrSrc}
                      download={`${publishedSlug}-bio-qr.svg`}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted"
                    >
                      <Download className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      Download QR SVG
                    </a>
                    <a
                      href={resolveBackendPath(
                        `/v1/cms/sites/${encodeURIComponent(publishedSlug)}/contact.vcf`,
                      )}
                      download={`${publishedSlug}.vcf`}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted"
                    >
                      <UserPlus className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      Download vCard
                    </a>
                    <Link
                      to={ROUTES.storeBioShare(publishedSlug)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted"
                    >
                      <span>Open Public Pass</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </div>

              <div className="space-y-3 border-t border-border pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Nfc className="h-4 w-4 text-primary" aria-hidden="true" />
                    NFC Placement Tag
                  </span>
                  <Badge tone={ndefSize.fitsNtag213 ? "success" : "warning"}>
                    {ndefSize.bytes} B · {ndefSize.fitsNtag213 ? "Fits NTAG213" : "Use NTAG215"}
                  </Badge>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {PLACEMENT_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        handleUpdateTag(placementTag === preset ? "" : preset)
                      }
                      className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs font-medium ${
                        placementTag === preset
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>

                <Input
                  aria-label="NFC placement tag label"
                  placeholder="Optional placement tag (e.g. booth-1)"
                  value={placementTag}
                  onChange={(e) => handleUpdateTag(e.target.value)}
                />

                <div className="break-all rounded-lg border border-border bg-muted/30 px-3 py-2 font-mono text-[11px] text-muted-foreground">
                  {nfcUrl}
                </div>

                <div className="flex flex-wrap gap-2">
                  {capabilities.webNfcSupported && (
                    <Button
                      type="button"
                      size="sm"
                      loading={nfcWriting}
                      onClick={() => void handleWriteNfc()}
                    >
                      <Nfc className="h-3.5 w-3.5" aria-hidden="true" />
                      Write NFC Tag
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void handleCopy("nfc", nfcUrl, "NFC URI copied to clipboard")
                    }
                  >
                    {copiedKey === "nfc" ? (
                      <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {copiedKey === "nfc" ? "Copied" : "Copy NFC URI"}
                  </Button>
                </div>

                {nfcStatus && (
                  <p aria-live="polite" className="text-xs text-muted-foreground">
                    {nfcStatus}
                  </p>
                )}
              </div>
            </>
          ) : (
            <Badge tone="warning">
              Publish your storefront to generate QR passes and NFC tags.
            </Badge>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
