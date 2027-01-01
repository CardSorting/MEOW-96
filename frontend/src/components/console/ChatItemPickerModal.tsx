// [LAYER: UI]
import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Box,
  Cpu,
  Film,
  Gift,
  Lock,
  Music,
  Package,
  Search,
} from "lucide-react";
import { getOpsOverview } from "@/api/console";
import { getDigitalOverview } from "@/api/digital";
import { getMerchantEbooks } from "@/api/ebooks";
import { getMerchantMedia } from "@/api/media";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useI18n } from "@/i18n/context";
import type { TranslationKey } from "@/i18n/types";
import { resolveCdnImageUrl } from "@/lib/cdn";
import {
  buildStorefrontItemsForPicker,
  DM_PPV_PRESETS_CENTS,
  parseDollarsToCents,
  type ShareableItemKind,
  type StoreShareableItem,
} from "@/lib/digital-listing";
import { cn } from "@/lib/format";

const KIND_FILTERS: Array<{ id: "all" | ShareableItemKind; labelKey: TranslationKey }> = [
  { id: "all", labelKey: "common.all" },
  { id: "digital", labelKey: "console.nav.digital" },
  { id: "audio", labelKey: "console.nav.media" },
  { id: "video", labelKey: "store.nav.media" },
  { id: "ebook", labelKey: "console.nav.ebooks" },
  { id: "microapp", labelKey: "store.nav.apps" },
  { id: "product", labelKey: "console.nav.products" },
];

function KindIcon({ kind }: { kind: ShareableItemKind }) {
  if (kind === "ebook") return <BookOpen className="h-4 w-4 text-primary" aria-hidden="true" />;
  if (kind === "audio") return <Music className="h-4 w-4 text-primary" aria-hidden="true" />;
  if (kind === "video") return <Film className="h-4 w-4 text-primary" aria-hidden="true" />;
  if (kind === "microapp") return <Cpu className="h-4 w-4 text-primary" aria-hidden="true" />;
  if (kind === "digital") return <Box className="h-4 w-4 text-primary" aria-hidden="true" />;
  return <Package className="h-4 w-4 text-primary" aria-hidden="true" />;
}

export function ChatItemPickerModal({
  open,
  onClose,
  slug,
  currency = "USD",
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  slug: string;
  currency?: string;
  onSelect: (payload: {
    item: StoreShareableItem;
    priceDollars: string;
    note: string;
    url: string;
  }) => void;
}) {
  const { t, formatMoney } = useI18n();
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<StoreShareableItem[]>([]);
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | ShareableItemKind>("all");
  const [selectedItem, setSelectedItem] = useState<StoreShareableItem | null>(null);
  const [pricingMode, setPricingMode] = useState<"free" | "ppv">("free");
  const [ppvDollars, setPpvDollars] = useState("4.99");

  useEffect(() => {
    if (!open || !slug) return;
    let cancelled = false;
    setLoading(true);
    void Promise.all([
      getOpsOverview(slug).catch(() => null),
      getDigitalOverview(slug).catch(() => null),
      getMerchantMedia(slug).catch(() => null),
      getMerchantEbooks(slug).catch(() => null),
    ])
      .then(([ops, dig, med, ebk]) => {
        if (cancelled) return;
        const built = buildStorefrontItemsForPicker({
          slug,
          currency,
          products: ops?.products ?? [],
          assets: dig?.assets ?? [],
          media: med?.media ?? [],
          ebooks: ebk?.ebooks ?? [],
          microapps: dig?.microapps ?? [],
        });
        setItems(built);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, slug, currency]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (kindFilter !== "all" && item.kind !== kindFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q)
      );
    });
  }, [items, search, kindFilter]);

  function handlePickItem(item: StoreShareableItem) {
    setSelectedItem(item);
    if (item.isFree || item.priceCents <= 0) {
      setPricingMode("free");
      setPpvDollars("0");
    } else {
      setPricingMode("ppv");
      setPpvDollars((item.priceCents / 100).toFixed(2));
    }
  }

  function handleConfirm() {
    if (!selectedItem) return;
    const finalDollars = pricingMode === "free" ? "0" : ppvDollars;
    onSelect({
      item: selectedItem,
      priceDollars: finalDollars,
      note: `${selectedItem.title} (${selectedItem.subtitle})`,
      url: selectedItem.url,
    });
    setSelectedItem(null);
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("console.ext.messages.attachItemTitle")}
      description="Pick a digital download, music track, video, eBook, micro-app, or product to send for free or as a paid PPV unlock."
      size="lg"
    >
      <div className="space-y-4 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search
              className="pointer-events-none absolute top-2.5 start-2.5 h-3.5 w-3.5 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("console.ext.messages.searchItemsPlaceholder")}
              className="ps-8"
              aria-label={t("common.search")}
            />
          </div>
          <div className="flex flex-wrap gap-1">
            {KIND_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setKindFilter(f.id)}
                className={cn(
                  "cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                  kindFilter === f.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground hover:bg-muted",
                )}
              >
                {t(f.labelKey)}
              </button>
            ))}
          </div>
        </div>

        <div className="max-h-64 space-y-1.5 overflow-y-auto rounded-xl border border-border bg-muted/20 p-2">
          {loading ? (
            <div className="py-8 text-center text-muted-foreground">{t("common.loading")}</div>
          ) : filtered.length === 0 ? (
            <div className="py-8 text-center text-muted-foreground">
              {t("console.ext.common.noResults")}
            </div>
          ) : (
            filtered.map((item) => {
              const selected = selectedItem?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handlePickItem(item)}
                  className={cn(
                    "flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border p-2.5 text-start transition-colors",
                    selected
                      ? "border-primary bg-primary/8"
                      : "border-border bg-card hover:bg-muted/50",
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {item.thumbnailUrl ? (
                      <img
                        src={resolveCdnImageUrl(item.thumbnailUrl)}
                        alt={item.title}
                        className="h-9 w-9 shrink-0 rounded-md border border-border object-cover"
                      />
                    ) : (
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-muted/40">
                        <KindIcon kind={item.kind} />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-foreground">{item.title}</div>
                      <div className="truncate text-[11px] text-muted-foreground">
                        {item.subtitle}
                      </div>
                    </div>
                  </div>
                  <Badge tone={item.isFree ? "success" : "primary"}>
                    {item.isFree ? t("store.checkout.free") : formatMoney(item.priceCents, item.currency)}
                  </Badge>
                </button>
              );
            })
          )}
        </div>

        {selectedItem && (
          <div className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-foreground">
                {selectedItem.title}
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setPricingMode("free");
                    setPpvDollars("0");
                  }}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold",
                    pricingMode === "free"
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : "border-border bg-card text-foreground hover:bg-muted",
                  )}
                >
                  <Gift className="h-3 w-3" aria-hidden="true" />
                  {t("console.ext.messages.sendFree")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPricingMode("ppv");
                    if (parseDollarsToCents(ppvDollars) <= 0) {
                      setPpvDollars(
                        selectedItem.priceCents > 0
                          ? (selectedItem.priceCents / 100).toFixed(2)
                          : "4.99",
                      );
                    }
                  }}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold",
                    pricingMode === "ppv"
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-foreground hover:bg-muted",
                  )}
                >
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  {t("console.ext.messages.payToUnlock")}
                </button>
              </div>
            </div>

            {pricingMode === "ppv" && (
              <div className="flex flex-wrap items-end gap-3">
                <div className="w-36">
                  <Field label={t("console.ext.messages.unlockPrice", { currency })} htmlFor="chat-picker-ppv">
                    <Input
                      id="chat-picker-ppv"
                      type="number"
                      min="0.50"
                      step="0.01"
                      value={ppvDollars}
                      onChange={(e) => setPpvDollars(e.target.value)}
                    />
                  </Field>
                </div>
                <div className="flex flex-wrap gap-1.5 pb-1">
                  {DM_PPV_PRESETS_CENTS.map((cents) => (
                    <button
                      key={cents}
                      type="button"
                      onClick={() => setPpvDollars((cents / 100).toFixed(2))}
                      className="cursor-pointer rounded-md border border-border bg-card px-2 py-1 text-[11px] font-medium hover:bg-muted"
                    >
                      {formatMoney(cents, currency)}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!selectedItem}
            onClick={handleConfirm}
          >
            {t("console.ext.messages.attachToMessage")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
