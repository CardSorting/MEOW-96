// [LAYER: UI]
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input, Textarea } from "@/components/ui/Input";
import { useI18n } from "@/i18n/context";

interface ProductEditorTitleCardProps {
  title: string;
  onTitleChange: (value: string) => void;
  description: string;
  onDescriptionChange: (value: string) => void;
  summary: string;
  onSummaryChange: (value: string) => void;
  showCustomSummary: boolean;
  onToggleCustomSummary: () => void;
  titleError?: string;
  descriptionError?: string;
}

export function ProductEditorTitleCard({
  title,
  onTitleChange,
  description,
  onDescriptionChange,
  summary,
  onSummaryChange,
  showCustomSummary,
  onToggleCustomSummary,
  titleError,
  descriptionError,
}: ProductEditorTitleCardProps) {
  const { t } = useI18n();
  return (
    <Card>
      <CardHeader
        title={`${t("console.ext.common.title")} & ${t("console.ext.common.description")}`}
        actions={<span className="text-[11px] text-muted-foreground">{title.length}/120</span>}
      />
      <CardBody className="space-y-4">
        <Field label={t("console.ext.products.productTitle")} htmlFor="editor-title" required error={titleError}>
          <Input
            id="editor-title"
            maxLength={120}
            placeholder="e.g. Heavyweight Studio Hoodie or Sky Striker Ace - Raye"
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
          />
        </Field>

        <Field
          label={t("console.ext.common.description")}
          htmlFor="editor-description"
          required
          error={descriptionError}
        >
          <Textarea
            id="editor-description"
            rows={6}
            placeholder="Describe key specs, condition, edition, materials, and what's included..."
            value={description}
            onChange={(e) => onDescriptionChange(e.target.value)}
            className="text-base sm:text-sm"
          />
        </Field>

        <div>
          <button
            type="button"
            onClick={onToggleCustomSummary}
            className="inline-flex min-h-11 items-center text-xs font-medium text-muted-foreground underline hover:text-foreground cursor-pointer sm:min-h-0"
          >
            {showCustomSummary
              ? "Hide card & search snippet"
              : "Customize card & search snippet (optional)"}
          </button>
          {showCustomSummary && (
            <div className="mt-2">
              <Field
                label="Card & Search Snippet"
                htmlFor="editor-summary"
                hint="Auto-generated from your description if left blank."
              >
                <Textarea
                  id="editor-summary"
                  rows={2}
                  placeholder="Short 1-sentence summary shown on product cards..."
                  value={summary}
                  onChange={(e) => onSummaryChange(e.target.value)}
                  className="text-base sm:text-sm"
                />
              </Field>
            </div>
          )}
        </div>
      </CardBody>
    </Card>
  );
}
