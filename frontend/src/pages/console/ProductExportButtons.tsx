// [LAYER: UI]
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Download, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { sanitizeCsvCell as escapeCsvCell } from "@/lib/format";
import {
  buildEbaySellerHubCsv,
  loadStoreMarketplaceMeta,
} from "@/lib/marketplace-metadata";
import { buildTcgplayerCsv } from "@/lib/tcgplayer-taxonomy";
import type { CmsProductRecord, InventoryLevelRecord } from "@/types/galx";

interface ProductExportButtonsProps {
  activeSlug: string | null;
  products: CmsProductRecord[];
  stockMap: Map<string, InventoryLevelRecord>;
  onOpenPolicy?: () => void;
}

function triggerCsvDownload(filename: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ProductExportButtons({
  activeSlug,
  products,
  stockMap,
  onOpenPolicy,
}: ProductExportButtonsProps) {
  const { toast } = useToast();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function handleExportStandardCsv() {
    const header = [
      "SKU",
      "Title",
      "Collection",
      "Price",
      "Currency",
      "Available Stock",
      "Tags",
      "Status",
    ];
    const rows = products.map((p) => {
      const state = p.publish_state || (p.active ? "published" : "draft");
      const stock = stockMap.get(p.product_id)?.available ?? "";
      return [
        p.sku,
        p.title,
        p.category || "General",
        (p.price_cents / 100).toFixed(2),
        p.currency || "USD",
        stock,
        (p.tags ?? []).join("; "),
        state,
      ]
        .map(escapeCsvCell)
        .join(",");
    });
    const csv = [header.map(escapeCsvCell).join(","), ...rows].join("\r\n");
    triggerCsvDownload(`catalog-${activeSlug || "store"}.csv`, csv);
    toast({
      kind: "success",
      title: "Exported Standard CSV",
      description: `${products.length} item(s) exported cleanly for spreadsheets.`,
    });
  }

  function handleExportTcgplayer() {
    const metaMap = loadStoreMarketplaceMeta(activeSlug);
    const csv = buildTcgplayerCsv(
      products.map((p) => {
        const meta = metaMap[p.product_id];
        return {
          sku: p.sku,
          title: p.title,
          category: p.category,
          tags: p.tags,
          price_cents: p.price_cents,
          quantity: stockMap.get(p.product_id)?.available ?? 1,
          photo_url: p.media?.[0]?.url ? resolveCdnImageUrl(p.media[0].url) : "",
          condition: meta?.condition,
          product_line: meta?.tcgplayerProductLine,
          set_name: meta?.setName,
          card_number: meta?.cardNumber,
          rarity: meta?.rarity,
        };
      }),
    );
    triggerCsvDownload(`tcgplayer-inventory-${activeSlug || "store"}.csv`, csv);
    toast({
      kind: "success",
      title: "Exported TCGplayer CSV",
      description: `${products.length} item(s) exported in 16-column TCGplayer format.`,
    });
  }

  function handleExportEbay() {
    const metaMap = loadStoreMarketplaceMeta(activeSlug);
    const csv = buildEbaySellerHubCsv(
      products.map((p) => ({
        sku: p.sku,
        title: p.title,
        description: p.description || p.summary || p.title,
        category: p.category,
        price_cents: p.price_cents,
        quantity: stockMap.get(p.product_id)?.available ?? 1,
        photo_url: p.media?.[0]?.url ? resolveCdnImageUrl(p.media[0].url) : "",
        meta: metaMap[p.product_id],
      })),
    );
    triggerCsvDownload(`ebay-seller-hub-${activeSlug || "store"}.csv`, csv);
    toast({
      kind: "success",
      title: "Exported eBay CSV",
      description: `${products.length} item(s) exported for eBay Seller Hub.`,
    });
  }

  const hasProducts = products.length > 0;

  return (
    <div ref={menuRef} className="relative inline-block">
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{t("console.ext.common.export")}</span>
        <ChevronDown
          className={`h-3 w-3 opacity-70 transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </Button>
      {open && (
        <div
          role="menu"
          className="absolute end-0 z-30 mt-1.5 w-48 rounded-xl border border-border bg-card p-1 text-xs shadow-lg"
        >
          {hasProducts && (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  handleExportStandardCsv();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start font-medium text-foreground hover:bg-muted cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                <span>Standard CSV</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  handleExportTcgplayer();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start font-medium text-foreground hover:bg-muted cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                <span>TCGplayer CSV</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  handleExportEbay();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start font-medium text-foreground hover:bg-muted cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                <span>eBay Seller Hub CSV</span>
              </button>
            </>
          )}
          {onOpenPolicy && (
            <>
              {hasProducts && <div className="my-1 border-t border-border" />}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onOpenPolicy();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start font-medium text-foreground hover:bg-muted cursor-pointer"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                <span>Listing Policy</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
