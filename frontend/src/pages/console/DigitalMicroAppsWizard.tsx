// [LAYER: UI]
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Check, GitBranch, ShieldCheck } from "lucide-react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { getOpsOverview } from "@/api/console";
import {
  deleteGitHubConnection,
  getDigitalOverview,
  type GitHubConnectionSummary,
} from "@/api/digital";
import { syncMicroAppRepoStream } from "@/api/digital-stream";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import {
  clearMicroAppDraft,
  isValidGitHubRepoSlug,
  loadMicroAppDraft,
  saveMicroAppDraft,
  savePublishedMicroAppMeta,
  type MicroAppDraft,
} from "@/lib/microapp-metadata";
import { resolveOrCreateListingProduct } from "@/lib/digital-listing";
import { ROUTES } from "@/lib/routes";
import type { CmsProductRecord } from "@/types/galx";
import {
  MicroAppContentRatingStep,
  MicroAppDataSafetyStep,
  MicroAppReviewStep,
} from "./MicroAppComplianceSteps";
import { MicroAppListingStep } from "./MicroAppListingStep";
import { MicroAppSourceStep } from "./MicroAppSourceStep";
import { NoStoreState } from "./NoStoreState";

type StepSlug = "source" | "listing" | "data-safety" | "content-rating" | "review";

const STEPS: Array<{ slug: StepSlug; num: number; title: string; subtitle: string }> = [
  { slug: "source", num: 1, title: "Source & Bundle", subtitle: "GitHub or starter code" },
  { slug: "listing", num: 2, title: "Listing & Media", subtitle: "Icon, splash & description" },
  { slug: "data-safety", num: 3, title: "Data Safety", subtitle: "App Privacy & network" },
  { slug: "content-rating", num: 4, title: "Rating & IP", subtitle: "Age, export & copyright" },
  { slug: "review", num: 5, title: "Review & Publish", subtitle: "Pre-release sign-off" },
];

export function DigitalMicroAppsReleasePage() {
  const { step: rawStep = "source" } = useParams<{ step?: string }>();
  const currentStep: StepSlug =
    rawStep === "listing" ||
    rawStep === "data-safety" ||
    rawStep === "content-rating" ||
    rawStep === "review"
      ? rawStep
      : "source";

  const { activeStore, activeSlug } = useAuth();
  const { toast } = useToast();
  const { t } = useI18n();
  const navigate = useNavigate();
  const liveSlug = activeStore?.published?.slug || activeSlug || "";

  const [draft, setDraft] = useState<MicroAppDraft>(() => loadMicroAppDraft(liveSlug));
  const [products, setProducts] = useState<CmsProductRecord[]>([]);
  const [connections, setConnections] = useState<GitHubConnectionSummary[]>([]);
  const [unlinkTarget, setUnlinkTarget] = useState<GitHubConnectionSummary | null>(null);
  const [busy, setBusy] = useState(false);

  const updateDraft = useCallback(
    (patch: Partial<MicroAppDraft>) => {
      setDraft((prev) => {
        const next = { ...prev, ...patch };
        saveMicroAppDraft(liveSlug, next);
        return next;
      });
    },
    [liveSlug],
  );

  const reloadConnections = useCallback(async () => {
    if (!liveSlug) return [];
    const ov = await getDigitalOverview(liveSlug).catch(() => null);
    const list = ov?.githubConnections ?? [];
    setConnections(list);
    return list;
  }, [liveSlug]);

  useEffect(() => {
    setDraft(loadMicroAppDraft(liveSlug));
    if (!liveSlug) return;
    void Promise.all([
      getDigitalOverview(liveSlug).catch(() => null),
      getOpsOverview(liveSlug).catch(() => null),
    ]).then(([ov, opsOv]) => {
      if (ov) setConnections(ov.githubConnections ?? []);
      const catalogProducts = opsOv?.products ?? [];
      setProducts(catalogProducts);
      if (catalogProducts.length > 0) {
        setDraft((prev) =>
          prev.appProductId === "prod_microapp_1"
            ? { ...prev, appProductId: catalogProducts[0].product_id }
            : prev,
        );
      }
    });
  }, [liveSlug]);

  if (!activeStore) {
    return (
      <NoStoreState description="Select or create a store to release interactive micro-apps." />
    );
  }

  const step1Valid = Boolean(
    draft.appProductId.trim() &&
      isValidGitHubRepoSlug(draft.repoFullName) &&
      (draft.sourceMode !== "inline" || draft.inlineEntryCode.trim().length > 0),
  );
  const step2Valid = Boolean(draft.displayName.trim() && draft.description.trim());
  const step3Valid = Boolean(draft.privacyAck);
  const step4Valid = Boolean(
    draft.exportComplianceAck &&
      draft.noMalwareAck &&
      draft.ipOwnershipAck &&
      draft.noOffPlatformPayAck,
  );
  const allComplianceValid = step1Valid && step2Valid && step3Valid && step4Valid;

  if (currentStep === "listing" && !step1Valid) {
    return <Navigate to={ROUTES.consoleMicroappNewStep("source")} replace />;
  }
  if (currentStep === "data-safety" && (!step1Valid || !step2Valid)) {
    return (
      <Navigate
        to={ROUTES.consoleMicroappNewStep(step1Valid ? "listing" : "source")}
        replace
      />
    );
  }
  if (currentStep === "content-rating" && (!step1Valid || !step2Valid || !step3Valid)) {
    const target: StepSlug = !step1Valid ? "source" : !step2Valid ? "listing" : "data-safety";
    return <Navigate to={ROUTES.consoleMicroappNewStep(target)} replace />;
  }
  if (currentStep === "review" && !allComplianceValid) {
    const target: StepSlug = !step1Valid
      ? "source"
      : !step2Valid
        ? "listing"
        : !step3Valid
          ? "data-safety"
          : "content-rating";
    return <Navigate to={ROUTES.consoleMicroappNewStep(target)} replace />;
  }

  async function handleConfirmUnlink() {
    if (!unlinkTarget) return;
    setBusy(true);
    try {
      await deleteGitHubConnection(liveSlug, unlinkTarget.connectionId);
      setConnections((prev) =>
        prev.filter((c) => c.connectionId !== unlinkTarget.connectionId),
      );
      toast({ kind: "success", title: `Unlinked @${unlinkTarget.githubLogin}` });
      setUnlinkTarget(null);
    } catch (err) {
      toast({
        kind: "error",
        title: "Failed to unlink GitHub account",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handlePublishRelease() {
    if (!allComplianceValid) return;
    setBusy(true);
    try {
      const files =
        draft.sourceMode === "inline" && draft.inlineEntryCode.trim()
          ? [
              { path: draft.inlineEntryPath.trim() || "index.html", content: draft.inlineEntryCode },
              ...(draft.companionCode.trim()
                ? [{ path: draft.companionPath.trim() || "main.c", content: draft.companionCode }]
                : []),
            ]
          : undefined;
      const { productId: resolvedProductId } = await resolveOrCreateListingProduct({
        slug: liveSlug,
        state: {
          mode: draft.pricingMode ?? "free",
          priceDollars: draft.priceDollars ?? "4.99",
          compareAtDollars: draft.compareAtDollars ?? "",
          productId: draft.appProductId,
          status: draft.publishStatus ?? "published",
        },
        skuPrefix: "APP",
        title: draft.displayName.trim() || draft.repoFullName.trim(),
        summary: draft.tagline.trim() || draft.description.trim() || "Interactive Micro-App",
        category: "Micro-Apps",
        coverUrl: draft.iconUrl,
        createFreeProduct: draft.pricingMode === "free" && !products.some((p) => p.product_id === draft.appProductId),
        onProductCreated: (prod) => setProducts((prev) => [prod, ...prev]),
      });
      const finalProductId = resolvedProductId || draft.appProductId.trim();
      const synced = await syncMicroAppRepoStream(liveSlug, {
        productId: finalProductId,
        repoFullName: draft.repoFullName.trim(),
        gitRef: draft.gitRef.trim() || "main",
        rootDir: draft.sourceMode === "github" ? draft.rootDir.trim() || undefined : undefined,
        connectionId:
          draft.sourceMode === "github" ? draft.connectionId.trim() || undefined : undefined,
        files,
        listing: {
          displayName: draft.displayName.trim(),
          tagline: draft.tagline.trim() || undefined,
          description: draft.description.trim(),
          iconUrl: draft.iconUrl.trim() || undefined,
          splashscreenUrl: draft.splashscreenUrl.trim() || undefined,
          supportUrl: draft.supportUrl.trim() || undefined,
          category: draft.appCategory,
          privacyPolicyUrl: draft.privacyPolicyUrl.trim() || undefined,
          dataCollection: draft.dataCollection,
          dataSharingThirdParty: draft.dataSharingThirdParty,
          networkAccess: draft.networkAccess,
          ageRating: draft.ageRating,
          complianceAttested: true,
        },
      });

      savePublishedMicroAppMeta(liveSlug, {
        appId: synced.appId,
        productId: synced.productId,
        displayName: draft.displayName.trim(),
        tagline: draft.tagline.trim() || undefined,
        description: draft.description.trim(),
        iconUrl: draft.iconUrl.trim() || undefined,
        splashscreenUrl: draft.splashscreenUrl.trim() || undefined,
        supportUrl: draft.supportUrl.trim() || undefined,
        category: draft.appCategory,
        privacyPolicyUrl: draft.privacyPolicyUrl.trim() || undefined,
        dataCollection: draft.dataCollection,
        dataSharingThirdParty: draft.dataSharingThirdParty,
        networkAccess: draft.networkAccess,
        ageRating: draft.ageRating,
        updatedAt: new Date().toISOString(),
      });

      clearMicroAppDraft(liveSlug);
      const isQuarantined = synced.reviewStatus === "quarantined";
      toast({
        kind: isQuarantined ? "error" : "success",
        title: isQuarantined
          ? `${draft.displayName.trim() || synced.repoFullName} was quarantined by security scan`
          : `Submitted ${draft.displayName.trim() || synced.repoFullName} for Admin Review`,
        description: isQuarantined
          ? "Automated screening flagged critical security risks. Review findings in your Micro-App Console."
          : "Automated screening passed. An administrator must approve the release before it goes live on your storefront.",
      });
      navigate(ROUTES.consoleMicroapps);
    } catch (err) {
      toast({
        kind: "error",
        title: "Release sync failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  const activeMeta = STEPS.find((s) => s.slug === currentStep) ?? STEPS[0];
  const stepValidMap: Record<StepSlug, boolean> = {
    source: step1Valid,
    listing: step2Valid,
    "data-safety": step3Valid,
    "content-rating": step4Valid,
    review: allComplianceValid,
  };
  const nextStepMap: Partial<Record<StepSlug, { slug: StepSlug; label: string }>> = {
    source: { slug: "listing", label: "Continue to Listing & Media" },
    listing: { slug: "data-safety", label: "Continue to Data Safety" },
    "data-safety": { slug: "content-rating", label: "Continue to Rating & IP" },
    "content-rating": { slug: "review", label: "Continue to Review" },
  };
  const prevStepMap: Partial<Record<StepSlug, StepSlug>> = {
    listing: "source",
    "data-safety": "listing",
    "content-rating": "data-safety",
    review: "content-rating",
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <PageHeader
        title={`Step ${activeMeta.num} of 5 · ${activeMeta.title}`}
        description={activeMeta.subtitle}
        actions={
          <Link
            to={ROUTES.consoleMicroapps}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
            {t("common.back")}
          </Link>
        }
      />

      <nav aria-label="Micro-app release steps">
        <ol className="grid gap-2 sm:grid-cols-5">
          {STEPS.map((item) => {
            const active = item.slug === currentStep;
            const completed = stepValidMap[item.slug] && activeMeta.num > item.num;
            const reachable =
              item.slug === "source" ||
              (item.slug === "listing" && step1Valid) ||
              (item.slug === "data-safety" && step1Valid && step2Valid) ||
              (item.slug === "content-rating" && step1Valid && step2Valid && step3Valid) ||
              (item.slug === "review" && allComplianceValid);

            return (
              <li key={item.slug}>
                {reachable ? (
                  <Link
                    to={ROUTES.consoleMicroappNewStep(item.slug)}
                    aria-current={active ? "step" : undefined}
                    className={`flex w-full items-center gap-2 rounded-xl border p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      active
                        ? "border-primary bg-primary/10 text-foreground"
                        : completed
                          ? "border-emerald-500/40 bg-emerald-500/5 text-foreground"
                          : "border-border bg-card text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        active
                          ? "bg-primary text-primary-foreground"
                          : completed
                            ? "bg-emerald-600 text-white"
                            : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {completed ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : item.num}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold">{item.title}</div>
                      <div className="truncate text-[10px] text-muted-foreground">
                        {item.subtitle}
                      </div>
                    </div>
                  </Link>
                ) : (
                  <div className="flex w-full items-center gap-2 rounded-xl border border-border/60 bg-card/50 p-2.5 text-muted-foreground opacity-60">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold">
                      {item.num}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold">{item.title}</div>
                      <div className="truncate text-[10px]">{item.subtitle}</div>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </nav>

      <Card>
        <CardBody className="space-y-6 p-5 sm:p-6">
          {currentStep === "source" && (
            <MicroAppSourceStep
              liveSlug={liveSlug}
              draft={draft}
              products={products}
              connections={connections}
              onUpdateDraft={updateDraft}
              onConnectionsChange={setConnections}
              onReloadConnections={reloadConnections}
              onRequestUnlink={setUnlinkTarget}
            />
          )}
          {currentStep === "listing" && (
            <MicroAppListingStep
              liveSlug={liveSlug}
              draft={draft}
              products={products}
              onUpdateDraft={updateDraft}
            />
          )}
          {currentStep === "data-safety" && (
            <MicroAppDataSafetyStep
              liveSlug={liveSlug}
              draft={draft}
              onUpdateDraft={updateDraft}
            />
          )}
          {currentStep === "content-rating" && (
            <MicroAppContentRatingStep draft={draft} onUpdateDraft={updateDraft} />
          )}
          {currentStep === "review" && <MicroAppReviewStep draft={draft} />}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
            {prevStepMap[currentStep] ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => navigate(ROUTES.consoleMicroappNewStep(prevStepMap[currentStep]!))}
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                {t("common.previous")}
              </Button>
            ) : (
              <Link
                to={ROUTES.consoleMicroapps}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted/70"
              >
                {t("common.cancel")}
              </Link>
            )}

            {nextStepMap[currentStep] ? (
              <Button
                type="button"
                size="sm"
                disabled={!stepValidMap[currentStep]}
                onClick={() =>
                  navigate(ROUTES.consoleMicroappNewStep(nextStepMap[currentStep]!.slug))
                }
              >
                {t("console.ext.common.continue")}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                loading={busy}
                disabled={!allComplianceValid}
                onClick={() => void handlePublishRelease()}
              >
                <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {t("console.ext.common.publish")}
              </Button>
            )}
          </div>
        </CardBody>
      </Card>

      <ConfirmDialog
        open={Boolean(unlinkTarget)}
        title={`Unlink @${unlinkTarget?.githubLogin ?? ""}?`}
        description="Removes this stored GitHub token from your tenant vault."
        confirmLabel="Unlink"
        tone="destructive"
        loading={busy}
        onClose={() => setUnlinkTarget(null)}
        onConfirm={() => void handleConfirmUnlink()}
      />
    </div>
  );
}
