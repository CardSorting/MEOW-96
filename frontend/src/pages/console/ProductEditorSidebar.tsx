// [LAYER: UI]
import { useState } from "react";
import { CheckCircle2, Circle, Eye, Tag } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input, Select } from "@/components/ui/Input";
import { TagInput } from "@/components/ui/TagInput";
import { useI18n } from "@/i18n/context";
import { resolveCdnImageUrl } from "@/lib/cdn";
import {
  EBAY_US_CATEGORIES,
  EBAY_US_CATEGORY_GROUPS,
  findEbayCategory,
} from "@/lib/ebay-taxonomy";
import {
  findTcgplayerCategory,
  TCGPLAYER_CATEGORIES,
} from "@/lib/tcgplayer-taxonomy";
import { cn } from "@/lib/format";

interface ReadinessCheck {
  label: string;
  done: boolean;
}

export interface ProductEditorSidebarProps {
  isEditMode: boolean;
  currency?: string;
  publishOnCreate: boolean;
  setPublishOnCreate: (value: boolean) => void;
  category: string;
  setCategory: (value: string) => void;
  tags: string[];
  setTags: (value: string[]) => void;
  allStoreTags: string[];
  title: string;
  summary: string;
  busy: boolean;
  coverImage: string;
  priceCents: number;
  compareAtCents: number | null;
  discountPct: number | null;
  readinessChecks: ReadinessCheck[];
  readinessScore: number;
}

export function ProductEditorSidebar({
  isEditMode,
  currency = "USD",
  publishOnCreate,
  setPublishOnCreate,
  category,
  setCategory,
  tags,
  setTags,
  allStoreTags,
  title,
  summary,
  busy,
  coverImage,
  priceCents,
  compareAtCents,
  discountPct,
  readinessChecks,
  readinessScore,
}: ProductEditorSidebarProps) {
  const { t, formatMoney } = useI18n();
  const [catQuery, setCatQuery] = useState("");
  const matchedEbay = findEbayCategory(category);
  const matchedTcg = findTcgplayerCategory(category);
  const isPreset = Boolean(matchedEbay) || Boolean(matchedTcg) || category === "General";
  const [customMode, setCustomMode] = useState(!isPreset);
  const categorySelectValue =
    customMode || !isPreset
      ? "__custom__"
      : matchedEbay?.name ?? matchedTcg?.displayName ?? "General";

  const normalizedCatQuery = catQuery.trim().toLowerCase();
  const filteredEbayCategories = normalizedCatQuery
    ? EBAY_US_CATEGORIES.filter(
        (c) =>
          c.name.toLowerCase().includes(normalizedCatQuery) ||
          c.group.toLowerCase().includes(normalizedCatQuery) ||
          c.path.toLowerCase().includes(normalizedCatQuery) ||
          c.id.includes(normalizedCatQuery),
      )
    : EBAY_US_CATEGORIES;
  const filteredTcgCategories = normalizedCatQuery
    ? TCGPLAYER_CATEGORIES.filter(
        (c) =>
          c.displayName.toLowerCase().includes(normalizedCatQuery) ||
          c.name.toLowerCase().includes(normalizedCatQuery) ||
          String(c.id).includes(normalizedCatQuery),
      )
    : TCGPLAYER_CATEGORIES;

  return (
    <div className="space-y-5">
      {/* 1. Live Storefront Preview + Readiness Bar (Top of Right Column) */}
      <Card>
        <CardHeader
          title={t("console.ext.common.preview")}
          actions={
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              {readinessScore}% ready
            </span>
          }
        />
        <CardBody className="space-y-4">
          <div className="overflow-hidden rounded-xl border border-border bg-background">
            <div className="relative aspect-[4/3] w-full bg-muted">
              {coverImage ? (
                <img
                  src={resolveCdnImageUrl(coverImage)}
                  alt={title || t("console.ext.common.preview")}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-xs text-muted-foreground">
                  Upload a photo to preview
                </div>
              )}
              {discountPct && (
                <span className="absolute left-2.5 top-2.5 rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-primary-foreground">
                  {discountPct}% OFF
                </span>
              )}
            </div>
            <div className="space-y-1 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                {category || "General"}
              </div>
              <div className="line-clamp-1 text-sm font-semibold text-foreground">
                {title.trim() || "Untitled Product"}
              </div>
              {summary.trim() && summary.trim().toLowerCase() !== title.trim().toLowerCase() && (
                <div className="line-clamp-2 text-xs text-muted-foreground">{summary.trim()}</div>
              )}
              <div className="flex items-baseline gap-2 pt-1">
                <span className="text-sm font-bold text-foreground">
                  {formatMoney(priceCents, currency)}
                </span>
                {compareAtCents && compareAtCents > priceCents && (
                  <span className="text-xs text-muted-foreground line-through">
                    {formatMoney(compareAtCents, currency)}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Compact Readiness Progress */}
          <div className="space-y-2 border-t border-border pt-3">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-all duration-300"
                style={{ width: `${readinessScore}%` }}
              />
            </div>
            <div className="grid grid-cols-2 gap-x-2 gap-y-1.5">
              {readinessChecks.map((check) => (
                <div key={check.label} className="flex items-center gap-1.5 text-[11px]">
                  {check.done ? (
                    <CheckCircle2
                      className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                  ) : (
                    <Circle
                      className="h-3.5 w-3.5 shrink-0 text-muted-foreground/40"
                      aria-hidden="true"
                    />
                  )}
                  <span
                    className={cn(
                      "truncate",
                      check.done ? "text-foreground" : "text-muted-foreground",
                    )}
                    title={check.label}
                  >
                    {check.label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </CardBody>
      </Card>

      {/* 2. Organization (Single Category Selector + Tags) */}
      <Card>
        <CardHeader
          title="Organization"
          actions={<Tag className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
        />
        <CardBody className="space-y-4">
          <Field
            label="Category (eBay US & TCGplayer)"
            htmlFor="editor-cat-preset"
            hint={
              matchedEbay
                ? `eBay US #${matchedEbay.id} · ${matchedEbay.path}`
                : matchedTcg
                  ? `TCGplayer #${matchedTcg.id} · ${matchedTcg.displayName}`
                  : undefined
            }
          >
            <div className="space-y-1.5">
              <Input
                id="editor-cat-search"
                name="category_filter"
                aria-label="Filter eBay and TCGplayer categories"
                placeholder="Search 175+ eBay & TCGplayer categories…"
                value={catQuery}
                onChange={(e) => setCatQuery(e.target.value)}
                className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
              />
              <Select
                id="editor-cat-preset"
                value={categorySelectValue}
                onChange={(e) => {
                  if (e.target.value === "__custom__") {
                    setCustomMode(true);
                  } else {
                    setCustomMode(false);
                    setCategory(e.target.value);
                  }
                }}
                className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
              >
                <option value="General">General</option>
                {EBAY_US_CATEGORY_GROUPS.map((group) => {
                  const items = filteredEbayCategories.filter((c) => c.group === group);
                  if (items.length === 0) return null;
                  return (
                    <optgroup key={group} label={`eBay · ${group}`}>
                      {items.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name} (#{c.id})
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
                {filteredTcgCategories.length > 0 && (
                  <optgroup label="TCGplayer · Product Lines">
                    {filteredTcgCategories.map((c) => (
                      <option key={`tcg-${c.id}`} value={c.displayName}>
                        {c.displayName} (TCG #{c.id})
                      </option>
                    ))}
                  </optgroup>
                )}
                <option value="__custom__">Custom category…</option>
              </Select>
            </div>
          </Field>

          {(customMode || !isPreset) && (
            <Field label="Custom Category" htmlFor="editor-cat-custom">
              <Input
                id="editor-cat-custom"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g. Trading Cards"
                className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
              />
            </Field>
          )}

          <TagInput
            id="editor-tags"
            label={t("console.ext.common.tags")}
            value={tags}
            onChange={setTags}
            storeTags={allStoreTags}
            autoSuggestSource={{ text: `${title} ${summary}`, category }}
            disabled={busy}
            placeholder="Add tags…"
          />
        </CardBody>
      </Card>

      {/* 3. Publishing Status (Compact Segmented Control) */}
      {!isEditMode && (
        <Card>
          <CardHeader title={t("console.ext.products.storefrontVisibility")} />
          <CardBody>
            <div
              role="group"
              aria-label={t("console.ext.products.storefrontVisibility")}
              className="grid grid-cols-2 gap-2 rounded-xl bg-muted/50 p-1"
            >
              <button
                type="button"
                aria-pressed={publishOnCreate}
                onClick={() => setPublishOnCreate(true)}
                className={cn(
                  "min-h-11 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer sm:min-h-0",
                  publishOnCreate
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t("console.ext.products.publishedLive")}
              </button>
              <button
                type="button"
                aria-pressed={!publishOnCreate}
                onClick={() => setPublishOnCreate(false)}
                className={cn(
                  "min-h-11 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer sm:min-h-0",
                  !publishOnCreate
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t("console.ext.products.draftHidden")}
              </button>
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
