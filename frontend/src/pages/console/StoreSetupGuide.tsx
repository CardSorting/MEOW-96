// [LAYER: UI]
import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Circle,
  Copy,
  ExternalLink,
  EyeOff,
  Rocket,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { useI18n } from "@/i18n/context";
import { ROUTES } from "@/lib/routes";
import { isSetupGuideDismissed, setSetupGuideDismissed } from "@/lib/storage";
import { resolveConnectPresentation } from "@/lib/stripe-connect";
import type { ConnectStatusResponse, StripeLiveReadinessView } from "@/types/billing";

interface StoreSetupGuideProps {
  storeKey: string;
  storeSlug?: string;
  isPublished: boolean;
  productsCount: number;
  payoutReady: boolean;
  connectStatus?: ConnectStatusResponse | null;
  stripeReadiness?: StripeLiveReadinessView | null;
  requireConnectForCheckout?: boolean;
  hasBranding: boolean;
  onCopyLiveUrl: (slug: string) => void;
}

export function StoreSetupGuide({
  storeKey,
  storeSlug,
  isPublished,
  productsCount,
  payoutReady,
  connectStatus,
  stripeReadiness,
  requireConnectForCheckout,
  hasBranding,
  onCopyLiveUrl,
}: StoreSetupGuideProps) {
  const { t } = useI18n();
  const [dismissed, setDismissed] = useState(() => isSetupGuideDismissed(storeKey));

  const effectiveReadiness: Pick<StripeLiveReadinessView, "require_connect_for_checkout"> | null =
    stripeReadiness ??
    (requireConnectForCheckout !== undefined
      ? { require_connect_for_checkout: requireConnectForCheckout }
      : null);

  const connectPres = resolveConnectPresentation(connectStatus ?? null, effectiveReadiness);
  const payoutsDone = Boolean(
    payoutReady || (connectStatus?.charges_enabled && connectStatus?.payouts_enabled),
  );
  const payoutStage = payoutsDone ? "active" : connectPres.stage;
  const payoutLabel =
    payoutStage === "active"
      ? "Stripe Express bank payouts active"
      : payoutStage === "pending_verification"
        ? "Stripe verification under review"
        : payoutStage === "action_required" || payoutStage === "restricted"
          ? "Finish Stripe Express verification"
          : "Connect Stripe Express bank payouts";
  const payoutHelper = connectStatus
    ? `${connectPres.summary}${connectPres.checkoutBlockedByConnect ? " Required before buyers can check out." : ""}`
    : effectiveReadiness?.require_connect_for_checkout
      ? "Verify your bank account via Stripe Express to unlock live buyer checkout and direct payouts."
      : "Verify your bank account once to receive direct customer payouts.";

  const steps = [
    {
      id: "created",
      done: true,
      label: "Create your store workspace",
      helper: "Account and storefront configuration initialized.",
      to: ROUTES.consoleStorefront,
      cta: "Workspace Ready",
      badge: null as { tone: typeof connectPres.badgeTone; label: string } | null,
    },
    {
      id: "product",
      done: productsCount > 0,
      label: "Add your first product or digital drop",
      helper: "Upload physical goods, eBooks, audio, or downloadable packs.",
      to: productsCount > 0 ? ROUTES.consoleProducts : ROUTES.consoleProductNew,
      cta: productsCount > 0 ? t("console.ext.common.manage") : t("console.ext.products.addProduct"),
      badge: null,
    },
    {
      id: "brand",
      done: hasBranding || isPublished,
      label: "Customize your look & store address",
      helper: "Fine-tune colors, theme palette, and galx.ai storefront link.",
      to: ROUTES.consoleStorefront,
      cta: isPublished ? t("console.ext.common.configure") : t("console.ext.common.publish"),
      badge: null,
    },
    {
      id: "payouts",
      done: payoutsDone,
      label: payoutLabel,
      helper: payoutHelper,
      to: ROUTES.consoleBillingSection("payouts"),
      cta: payoutsDone ? t("console.ext.common.manage") : connectPres.primaryCtaLabel,
      badge: connectStatus ? { tone: connectPres.badgeTone, label: connectPres.badgeLabel } : null,
    },
  ];

  const shareDone = Boolean(isPublished && productsCount > 0);
  const doneCount = steps.filter((s) => s.done).length + (shareDone ? 1 : 0);
  const totalCount = steps.length + 1;
  const pct = Math.round((doneCount / totalCount) * 100);

  const recommendedNextStep =
    (connectPres.checkoutBlockedByConnect && !payoutsDone ? steps[3] : null) ??
    steps.find((s) => !s.done) ??
    (!shareDone
      ? {
        id: "share",
        done: false,
        label: isPublished ? "Add a product and share your storefront" : "Publish your live storefront",
        helper: isPublished
          ? "Once your catalog has an item, share your storefront link with buyers."
          : "Publish your storefront so customers can browse and check out.",
        to: isPublished ? ROUTES.consoleProductNew : ROUTES.consoleStorefront,
        cta: isPublished ? t("console.ext.products.addProduct") : t("console.ext.common.publish"),
      }
      : null);

  if (dismissed) {
    return (
      <div className="flex items-center justify-end">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            setSetupGuideDismissed(storeKey, false);
            setDismissed(false);
          }}
        >
          <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
          {t("console.ext.overview.setupGuideTitle")} ({doneCount}/{totalCount})
        </Button>
      </div>
    );
  }

  return (
    <Card>
      <CardHeader
        title={t("console.ext.overview.setupGuideTitle")}
        description="Follow these steps to get your storefront ready for buyers and direct bank payouts."
        actions={
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-0.5 font-mono text-[11px] font-semibold text-accent-foreground">
              <Rocket className="h-3 w-3" aria-hidden="true" />
              {doneCount} / {totalCount}
            </span>
            <button
              type="button"
              onClick={() => {
                setSetupGuideDismissed(storeKey, true);
                setDismissed(true);
              }}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <EyeOff className="h-3 w-3" aria-hidden="true" />
              {t("console.ext.common.dismiss")}
            </button>
          </div>
        }
      />
      <CardBody className="space-y-4">
        <div className="h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
          <div
            className="h-full rounded-full bg-primary transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>

        {recommendedNextStep && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-3.5 py-2.5 text-xs">
            <div className="flex min-w-0 items-start gap-2.5">
              {connectPres.checkoutBlockedByConnect && recommendedNextStep.id === "payouts" ? (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              ) : (
                <Rocket className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <p className="font-semibold text-foreground">
                  Recommended next step: {recommendedNextStep.label}
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {recommendedNextStep.helper}
                </p>
              </div>
            </div>
            <Link
              to={recommendedNextStep.to}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {recommendedNextStep.cta}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        )}

        <div className="grid gap-2.5 md:grid-cols-2 lg:grid-cols-3">
          {steps.map((step) => (
            <Link
              key={step.id}
              to={step.to}
              className="flex flex-col justify-between gap-2 rounded-xl border border-border bg-background-lighter p-3.5 transition-colors hover:border-primary/40 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="flex items-start gap-2.5">
                {step.done ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                ) : (
                  <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <p className="text-xs font-semibold text-foreground">{step.label}</p>
                    {step.badge && (
                      <Badge tone={step.badge.tone} className="text-[10px]">
                        {step.badge.label}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{step.helper}</p>
                </div>
              </div>
              <span className="self-end text-[11px] font-semibold text-primary">
                {step.cta} &rarr;
              </span>
            </Link>
          ))}

          <div className="flex flex-col justify-between gap-2 rounded-xl border border-border bg-background-lighter p-3.5 md:col-span-2 lg:col-span-2">
            <div className="flex items-start gap-2.5">
              {shareDone ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
              ) : (
                <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold text-foreground">Share your live storefront link</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {storeSlug
                    ? `Live address: /store/${storeSlug}`
                    : "Publish your storefront so customers can browse and check out."}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {storeSlug ? (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => onCopyLiveUrl(storeSlug)}
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    {t("common.copy")}
                  </Button>
                  <Link
                    to={ROUTES.storeRoot(storeSlug)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {t("console.openStorefront")}
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </>
              ) : (
                <Link
                  to={ROUTES.consoleStorefront}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {t("console.ext.common.publish")} &rarr;
                </Link>
              )}
            </div>
          </div>
        </div>
      </CardBody>
    </Card>
  );
}
