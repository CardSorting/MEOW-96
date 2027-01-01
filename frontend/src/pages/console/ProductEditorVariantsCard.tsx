// [LAYER: UI]
import { useState } from "react";
import { Layers, Plus, Sparkles, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input } from "@/components/ui/Input";
import {
  createEmptyVariantDraft,
  generateVariantDraftsFromOptions,
  type VariantDraftRow,
} from "@/lib/product-variants";

interface ProductEditorVariantsCardProps {
  currency: string;
  baseSku: string;
  basePriceDollars: string;
  variants: VariantDraftRow[];
  onChange: (next: VariantDraftRow[]) => void;
  error?: string;
}

export function ProductEditorVariantsCard({
  currency,
  baseSku,
  basePriceDollars,
  variants,
  onChange,
  error,
}: ProductEditorVariantsCardProps) {
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const [opt1Name, setOpt1Name] = useState("Size");
  const [opt1Values, setOpt1Values] = useState("");
  const [opt2Name, setOpt2Name] = useState("Color");
  const [opt2Values, setOpt2Values] = useState("");

  function handleGenerate() {
    const groups = [
      {
        name: opt1Name,
        values: opt1Values.split(",").map((v) => v.trim()).filter(Boolean),
      },
      {
        name: opt2Name,
        values: opt2Values.split(",").map((v) => v.trim()).filter(Boolean),
      },
    ];
    const generated = generateVariantDraftsFromOptions({
      optionGroups: groups,
      baseSku,
      basePriceDollars,
      existing: variants,
    });
    if (generated.length > 0) {
      onChange(generated);
      setGeneratorOpen(false);
    }
  }

  function handleAddRow() {
    onChange([
      ...variants,
      createEmptyVariantDraft(baseSku, basePriceDollars, variants.length),
    ]);
  }

  function updateRow(idx: number, patch: Partial<VariantDraftRow>) {
    onChange(variants.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  }

  function removeRow(idx: number) {
    onChange(variants.filter((_, i) => i !== idx));
  }

  return (
    <Card>
      <CardHeader
        title="Options & Variants"
        description="Offer sizes, colors, editions, or bundle tiers with individual SKUs and pricing."
        actions={
          <div className="flex items-center gap-1.5">
            {variants.length > 0 && (
              <Badge tone="primary">
                {variants.length} {variants.length === 1 ? "variant" : "variants"}
              </Badge>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setGeneratorOpen((v) => !v)}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {generatorOpen ? "Hide Generator" : "Generate Matrix"}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={handleAddRow}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add Variant
            </Button>
          </div>
        }
      />
      <CardBody className="space-y-4">
        {generatorOpen && (
          <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-3.5">
            <div className="text-xs font-semibold text-foreground">
              Quick Option Matrix (comma-separated values)
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Option 1 Name" htmlFor="variant-opt1-name">
                <Input
                  id="variant-opt1-name"
                  name="variant_opt1_name"
                  value={opt1Name}
                  onChange={(e) => setOpt1Name(e.target.value)}
                  placeholder="e.g. Size"
                  className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
                />
              </Field>
              <Field label="Option 1 Values" htmlFor="variant-opt1-values">
                <Input
                  id="variant-opt1-values"
                  name="variant_opt1_values"
                  value={opt1Values}
                  onChange={(e) => setOpt1Values(e.target.value)}
                  placeholder="Small, Medium, Large"
                  className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
                />
              </Field>
              <Field label="Option 2 Name (optional)" htmlFor="variant-opt2-name">
                <Input
                  id="variant-opt2-name"
                  name="variant_opt2_name"
                  value={opt2Name}
                  onChange={(e) => setOpt2Name(e.target.value)}
                  placeholder="e.g. Color"
                  className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
                />
              </Field>
              <Field label="Option 2 Values (optional)" htmlFor="variant-opt2-values">
                <Input
                  id="variant-opt2-values"
                  name="variant_opt2_values"
                  value={opt2Values}
                  onChange={(e) => setOpt2Values(e.target.value)}
                  placeholder="Ivory, Cobalt"
                  className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
                />
              </Field>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setGeneratorOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleGenerate}
                disabled={!opt1Values.trim() && !opt2Values.trim()}
              >
                Generate Variants
              </Button>
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
          >
            {error}
          </div>
        )}

        {variants.length === 0 ? (
          <div className="flex items-center gap-3 rounded-xl border border-dashed border-border bg-muted/20 px-4 py-4 text-xs text-muted-foreground">
            <Layers className="h-4 w-4 shrink-0 opacity-60" aria-hidden="true" />
            <span>
              No variants configured yet. Shoppers will purchase the single default SKU above, or click{" "}
              <strong className="font-medium text-foreground">Add Variant</strong> /{" "}
              <strong className="font-medium text-foreground">Generate Matrix</strong> to sell multiple options.
            </span>
          </div>
        ) : (
          <div className="space-y-2.5">
            {variants.map((row, idx) => (
              <div
                key={row.variant_id}
                className="grid grid-cols-1 gap-2.5 rounded-xl border border-border bg-background p-3 sm:grid-cols-12 sm:items-end"
              >
                <div className="sm:col-span-5">
                  <Field
                    label={`Variant #${idx + 1} Label`}
                    htmlFor={`editor-var-label-${idx}`}
                  >
                    <Input
                      id={`editor-var-label-${idx}`}
                      name={`variant_label_${idx}`}
                      placeholder="e.g. 500ml / Ivory"
                      value={row.label}
                      onChange={(e) => updateRow(idx, { label: e.target.value })}
                      className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
                    />
                  </Field>
                </div>
                <div className="sm:col-span-3">
                  <Field label="Variant SKU" htmlFor={`editor-var-sku-${idx}`}>
                    <Input
                      id={`editor-var-sku-${idx}`}
                      name={`variant_sku_${idx}`}
                      placeholder="ITEM-OPT1"
                      value={row.sku}
                      onChange={(e) => updateRow(idx, { sku: e.target.value.toUpperCase() })}
                      className="min-h-11 font-mono text-base sm:min-h-0 sm:h-9 sm:text-xs"
                    />
                  </Field>
                </div>
                <div className="sm:col-span-3">
                  <Field
                    label={`Price (${currency})`}
                    htmlFor={`editor-var-price-${idx}`}
                  >
                    <Input
                      id={`editor-var-price-${idx}`}
                      name={`variant_price_${idx}`}
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      value={row.priceDollars}
                      onChange={(e) => updateRow(idx, { priceDollars: e.target.value })}
                      className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
                    />
                  </Field>
                </div>
                <div className="flex justify-end sm:col-span-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Remove variant ${row.label || idx + 1}`}
                    onClick={() => removeRow(idx)}
                    className="h-9 w-9 p-0 text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
