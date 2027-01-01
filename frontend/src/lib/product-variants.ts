// [LAYER: UI]
import type { ProductVariantRecord } from "../types/galx.ts";

export interface VariantDraftRow {
  variant_id: string;
  label: string;
  sku: string;
  priceDollars: string;
  options: Record<string, string>;
  version: number;
}

export interface BackendProductVariantPayload {
  variant_id: string;
  sku: string;
  label: string;
  price_cents: number;
  attributes: Record<string, string>;
  version: number;
  retired: boolean;
  min_qty: number;
}

function skuToken(raw: string, fallback: string): string {
  const cleaned = raw
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 14);
  return cleaned || fallback;
}

function buildVariantSku(baseSku: string, label: string, index: number): string {
  const base = skuToken(baseSku, "ITEM");
  const suffix = skuToken(label, `V${index + 1}`);
  return `${base}-${suffix}`;
}

export function createEmptyVariantDraft(
  baseSku: string,
  basePriceDollars: string,
  existingCount: number,
): VariantDraftRow {
  const idx = existingCount + 1;
  return {
    variant_id: `var_${Date.now().toString(36)}_${idx}`,
    label: "",
    sku: buildVariantSku(baseSku, `OPT${idx}`, existingCount),
    priceDollars: basePriceDollars || "0.00",
    options: {},
    version: 1,
  };
}

export function variantsToDraftRows(variants: ProductVariantRecord[] | undefined): VariantDraftRow[] {
  if (!Array.isArray(variants) || variants.length === 0) return [];
  return variants.map((v, idx) => ({
    variant_id: v.variant_id || `var_${idx + 1}`,
    label: v.title || v.sku || `Option ${idx + 1}`,
    sku: v.sku || "",
    priceDollars: ((typeof v.price_cents === "number" ? v.price_cents : 0) / 100).toFixed(2),
    options: v.options && typeof v.options === "object" ? { ...v.options } : {},
    version: 1,
  }));
}

/**
 * Generates variant combinations from 1 or 2 option groups (e.g., Size + Color).
 * Preserves existing SKU/price edits when a generated label matches an existing row.
 */
export function generateVariantDraftsFromOptions(params: {
  optionGroups: Array<{ name: string; values: string[] }>;
  baseSku: string;
  basePriceDollars: string;
  existing?: VariantDraftRow[];
  maxVariants?: number;
}): VariantDraftRow[] {
  const maxVariants = params.maxVariants ?? 30;
  const cleanedGroups = params.optionGroups
    .map((g) => ({
      name: g.name.trim(),
      values: Array.from(
        new Set(
          g.values
            .map((v) => v.trim())
            .filter(Boolean),
        ),
      ),
    }))
    .filter((g) => g.name && g.values.length > 0);

  if (cleanedGroups.length === 0) return params.existing ?? [];

  let combos: Array<Record<string, string>> = [{}];
  for (const group of cleanedGroups) {
    const next: Array<Record<string, string>> = [];
    for (const prefix of combos) {
      for (const val of group.values) {
        next.push({ ...prefix, [group.name]: val });
        if (next.length >= maxVariants) break;
      }
      if (next.length >= maxVariants) break;
    }
    combos = next;
  }

  const existingByLabel = new Map(
    (params.existing ?? []).map((row) => [row.label.trim().toLowerCase(), row]),
  );
  const usedSkus = new Set<string>();
  const baseSkuUpper = params.baseSku.trim().toUpperCase();
  if (baseSkuUpper) usedSkus.add(baseSkuUpper);

  return combos.map((opts, idx) => {
    const label = Object.values(opts).join(" / ");
    const prev = existingByLabel.get(label.toLowerCase());
    let candidateSku = (prev?.sku.trim() || buildVariantSku(params.baseSku, label, idx)).toUpperCase();
    if (usedSkus.has(candidateSku)) {
      candidateSku = `${candidateSku}-${idx + 1}`;
    }
    usedSkus.add(candidateSku);
    return {
      variant_id: prev?.variant_id || `var_${skuToken(label, `v${idx + 1}`).toLowerCase()}_${idx + 1}`,
      label,
      sku: candidateSku,
      priceDollars: prev?.priceDollars || params.basePriceDollars || "0.00",
      options: opts,
      version: prev?.version ?? 1,
    };
  });
}

export function validateAndBuildVariantPayloads(
  rows: VariantDraftRow[],
  baseSku: string,
): { payloads: BackendProductVariantPayload[]; error: string | null } {
  if (rows.length === 0) return { payloads: [], error: null };

  const baseUpper = baseSku.trim().toUpperCase();
  const seenSkus = new Set<string>();
  const payloads: BackendProductVariantPayload[] = [];

  for (let idx = 0; idx < rows.length; idx++) {
    const row = rows[idx];
    const label = row.label.trim();
    if (!label) {
      return {
        payloads: [],
        error: `Variant #${idx + 1} needs a label (e.g. "Small" or "Ivory / 500ml").`,
      };
    }
    const rawSku = (row.sku.trim() || buildVariantSku(baseSku, label, idx)).toUpperCase();
    if (!rawSku) {
      return { payloads: [], error: `Variant "${label}" requires a SKU.` };
    }
    if (baseUpper && rawSku === baseUpper) {
      return {
        payloads: [],
        error: `Variant "${label}" SKU (${rawSku}) must differ from the main product SKU.`,
      };
    }
    if (seenSkus.has(rawSku)) {
      return {
        payloads: [],
        error: `Duplicate variant SKU "${rawSku}". Each variant must have a unique SKU.`,
      };
    }
    seenSkus.add(rawSku);

    const parsedPrice = Number.parseFloat(row.priceDollars);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      return {
        payloads: [],
        error: `Variant "${label}" needs a valid price ($0.00 or higher).`,
      };
    }
    const priceCents = Math.round(parsedPrice * 100);
    payloads.push({
      variant_id: row.variant_id.trim() || `var_${idx + 1}`,
      sku: rawSku,
      label,
      price_cents: priceCents,
      attributes:
        Object.keys(row.options).length > 0 ? row.options : { Option: label },
      version: Math.max(1, row.version || 1),
      retired: false,
      min_qty: 1,
    });
  }

  return { payloads, error: null };
}
