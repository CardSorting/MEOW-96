// [LAYER: UI]
import { ShieldCheck, Sparkles } from "lucide-react";
import type { ListingModerationScreenResult } from "@/api/listing-moderation";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input } from "@/components/ui/Input";
import { useI18n } from "@/i18n/context";

interface ProductEditorSeoCardProps {
  title: string;
  seoTitle: string;
  onSeoTitleChange: (value: string) => void;
  r18Disclosed: boolean;
  onR18DisclosedChange: (checked: boolean) => void;
  screenBusy: boolean;
  screenResult: ListingModerationScreenResult | null;
  onRunScreen: () => void;
  onApplyEnrichment: () => void;
}

export function ProductEditorSeoCard({
  title,
  seoTitle,
  onSeoTitleChange,
  r18Disclosed,
  onR18DisclosedChange,
  screenBusy,
  screenResult,
  onRunScreen,
  onApplyEnrichment,
}: ProductEditorSeoCardProps) {
  const { t } = useI18n();
  return (
    <Card>
      <CardHeader
        title={t("console.ext.products.seoTitle")}
        description="Check store policy compliance and get search title, tag, and pricing suggestions before publishing."
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={screenBusy}
            onClick={onRunScreen}
            className="min-h-11 sm:min-h-0"
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Check &amp; Optimize
          </Button>
        }
      />
      <CardBody className="space-y-4">
        <Field
          label="Search Engine Title"
          htmlFor="editor-seo-title"
          hint={`${seoTitle.length}/60 characters · Shown in Google results and shared links`}
        >
          <Input
            id="editor-seo-title"
            maxLength={70}
            placeholder={title.trim() || "Short, clear search title (up to 60 characters)..."}
            value={seoTitle}
            onChange={(e) => onSeoTitleChange(e.target.value)}
            className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
          />
        </Field>

        <label
          htmlFor="editor-r18-disclosed"
          className="flex min-h-11 cursor-pointer select-none items-center gap-2.5 text-xs text-muted-foreground sm:min-h-0"
        >
          <input
            id="editor-r18-disclosed"
            name="r18_disclosed"
            type="checkbox"
            checked={r18Disclosed}
            onChange={(e) => onR18DisclosedChange(e.target.checked)}
            className="h-4 w-4 shrink-0 rounded border-border"
          />
          <span>
            Mark listing as 18+ / Adult — shows an age check before shoppers view this item
          </span>
        </label>

        {screenResult && (
          <div className="space-y-2.5 rounded-lg border border-border bg-muted/30 p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  tone={
                    screenResult.decision === "reject"
                      ? "destructive"
                      : screenResult.decision === "review"
                        ? "warning"
                        : "success"
                  }
                >
                  {screenResult.decision === "reject"
                    ? `Blocked: ${screenResult.policyTitle ?? "Policy Violation"}`
                    : screenResult.decision === "review"
                      ? "Needs Review"
                      : "Policy Approved"}
                </Badge>
                {screenResult.enrichment && (
                  <Badge tone="primary">
                    Quality {screenResult.enrichment.listingQualityScore}/100
                  </Badge>
                )}
                <span className="text-[11px] text-muted-foreground">
                  {screenResult.clairicEscalated
                    ? "AI Policy Review"
                    : "Automated Policy Check"}
                  {screenResult.cacheHit ? " (cached)" : ""}
                </span>
              </div>
              {screenResult.enrichment && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={onApplyEnrichment}
                  className="min-h-11 sm:min-h-0"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("console.ext.common.apply")}
                </Button>
              )}
            </div>
            {screenResult.enrichment && (
              <div className="space-y-1 text-[11px] text-muted-foreground">
                <div>
                  <span className="font-medium text-foreground">Suggested Search Title:</span>{" "}
                  {screenResult.enrichment.seoTitle}
                </div>
                <div>
                  <span className="font-medium text-foreground">Suggested Category &amp; Tags:</span>{" "}
                  {screenResult.enrichment.suggestedCategory} ·{" "}
                  {screenResult.enrichment.suggestedTags.join(", ")}
                </div>
                <div>
                  <span className="font-medium text-foreground">Pricing Tip:</span>{" "}
                  {screenResult.enrichment.pricingRationale}
                </div>
                {screenResult.enrichment.qualityTips.length > 0 && (
                  <ul className="list-disc space-y-0.5 pl-4 pt-1">
                    {screenResult.enrichment.qualityTips.map((tip) => (
                      <li key={tip}>{tip}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
