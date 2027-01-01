// [LAYER: UI]
import { ArrowLeft, ExternalLink, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/i18n/context";
import { ROUTES } from "@/lib/routes";
import type { CmsProductRecord } from "@/types/galx";

interface ProductEditorHeaderBarProps {
  isEditMode: boolean;
  isPublished: boolean;
  title: string;
  existingProduct: CmsProductRecord | null;
  liveSlug?: string;
  readinessScore: number;
  busy: boolean;
  onDiscard: () => void;
  onTogglePublish: () => void;
  onSaveDraft: () => void;
  onCreateAndPublish: () => void;
}

export function ProductEditorHeaderBar({
  isEditMode,
  isPublished,
  title,
  existingProduct,
  liveSlug,
  readinessScore,
  busy,
  onDiscard,
  onTogglePublish,
  onSaveDraft,
  onCreateAndPublish,
}: ProductEditorHeaderBarProps) {
  const { t } = useI18n();
  return (
    <div className="sticky top-14 z-10 -mx-4 -mt-4 border-b border-border bg-background/95 px-4 py-3 backdrop-blur lg:-mx-6 lg:-mt-6 lg:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <Link
            to={ROUTES.consoleProducts}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:px-2.5 sm:py-1.5"
          >
            <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
            <span>{t("console.nav.products")}</span>
          </Link>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-base font-semibold text-foreground sm:text-lg">
                {isEditMode ? title || t("console.ext.products.editProduct") : t("console.ext.products.addProduct")}
              </h1>
              {isEditMode && existingProduct ? (
                <Badge
                  tone={statusTone(
                    existingProduct.publish_state ?? (isPublished ? "published" : "draft"),
                  )}
                >
                  {formatStatusLabel(
                    existingProduct.publish_state ?? (isPublished ? "published" : "draft"),
                  )}
                </Badge>
              ) : (
                <Badge tone={readinessScore >= 80 ? "success" : "neutral"}>
                  {readinessScore}% Ready
                </Badge>
              )}
            </div>
            <p className="hidden text-xs text-muted-foreground sm:block">
              {isEditMode
                ? `${t("console.ext.products.sku")}: ${existingProduct?.sku} · ${t("console.ext.products.subtitle")}`
                : t("console.ext.products.subtitle")}
            </p>
          </div>
        </div>

        {/* Mobile quick secondary actions (primary Save lives in ConsoleMobileSaveBar) */}
        <div className="flex items-center gap-2 lg:hidden">
          {isEditMode && isPublished && liveSlug && existingProduct && (
            <Link
              to={ROUTES.storeProductDetail(liveSlug, existingProduct.slug || existingProduct.product_id)}
              aria-label={t("console.ext.common.viewOnStorefront")}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted"
            >
              <span>{t("console.ext.common.view")}</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
          {isEditMode && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={busy}
              onClick={onTogglePublish}
              className="min-h-11 sm:min-h-0"
            >
              {isPublished ? t("console.ext.common.unpublish") : t("console.ext.common.publish")}
            </Button>
          )}
        </div>

        {/* Desktop full action bar */}
        <div className="hidden flex-wrap items-center gap-2 lg:flex">
          {isEditMode && isPublished && liveSlug && existingProduct && (
            <Link
              to={ROUTES.storeProductDetail(liveSlug, existingProduct.slug || existingProduct.product_id)}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground hover:bg-muted"
            >
              <span>{t("console.ext.common.viewOnStorefront")}</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
          <Button type="button" variant="ghost" size="sm" onClick={onDiscard}>
            {t("common.cancel")}
          </Button>
          {isEditMode ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={busy}
                onClick={onTogglePublish}
              >
                {isPublished ? t("console.ext.common.unpublish") : t("console.ext.common.publish")}
              </Button>
              {isPublished && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  loading={busy}
                  onClick={onSaveDraft}
                >
                  {t("common.draft")}
                </Button>
              )}
              <Button type="submit" size="sm" loading={busy}>
                {t("console.ext.common.saveChanges")}
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={busy}
                onClick={onSaveDraft}
              >
                {t("common.draft")}
              </Button>
              <Button
                type="button"
                size="sm"
                loading={busy}
                onClick={onCreateAndPublish}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                {t("console.ext.common.publish")}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
