// [LAYER: UI]
import { Plus, Rocket, Sparkles, Store } from "lucide-react";
import { Link } from "react-router-dom";
import { TierSelectionPanel } from "@/components/console/TierSelectionPanel";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/StateViews";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { openCreateStoreModal } from "@/lib/navigation";
import { STARTER_ARCHETYPES, archetypePresetFor } from "@/lib/onboarding";
import { ROUTES } from "@/lib/routes";
import { loadOnboardingDraft } from "@/lib/storage";
import { canCreateStore, hasActiveTierSubscription } from "@/lib/tenant-access";
import type { CmsAppRecord, StoreArchetype } from "@/types/galx";

export function NoStoreState({
  heading,
  description,
}: {
  heading?: string;
  description?: string;
}) {
  const { t } = useI18n();
  const resolvedHeading = heading ?? t("console.noStoreSelected");
  const resolvedDescription = description ?? t("console.ext.overview.noStoreDesc");
  const { principal } = useAuth();
  const allowCreate = canCreateStore(principal);
  const subscribed = hasActiveTierSubscription(principal);
  const savedDraft = loadOnboardingDraft();
  const hasSavedDraft = Boolean(
    savedDraft && (savedDraft.businessName.trim() || savedDraft.handle.trim() || savedDraft.archetype),
  );
  const validDraftArchetype = STARTER_ARCHETYPES.some((a) => a.id === savedDraft?.archetype)
    ? (savedDraft?.archetype as StoreArchetype)
    : undefined;
  const draftPreset = archetypePresetFor(validDraftArchetype);

  if (!allowCreate) {
    return (
      <div className="space-y-6">
        <PageHeader title={resolvedHeading} description={resolvedDescription} />
        <EmptyState
          icon={<Store className="h-5 w-5" aria-hidden="true" />}
          title={t("console.ext.overview.noStoreTitle")}
          description="Your current role does not have permission to create storefronts. Ask a Workspace Owner to launch a store."
        />
      </div>
    );
  }

  if (!subscribed) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={resolvedHeading}
          description={t("console.ext.billing.choosePlanTitle")}
        />
        <Card className="mx-auto max-w-3xl">
          <CardBody>
            <TierSelectionPanel
              initialPlan={savedDraft?.marketingPlan}
              initialBilling={savedDraft?.billingCycle ?? "annual"}
              checkoutReturnPath={ROUTES.onboarding}
              onSubscribed={() =>
                openCreateStoreModal(
                  hasSavedDraft && savedDraft
                    ? {
                        archetype: validDraftArchetype,
                        name: savedDraft.businessName.trim() || undefined,
                        handle: savedDraft.handle.trim() || undefined,
                        themeId: savedDraft.themeId || undefined,
                        currency: savedDraft.currency || undefined,
                      }
                    : undefined,
                )
              }
            />
          </CardBody>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title={resolvedHeading} description={resolvedDescription} />

      {hasSavedDraft && savedDraft && (
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-4 text-xs">
          <div className="flex min-w-0 items-start gap-2.5">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-semibold text-foreground">
                Continue launching {savedDraft.businessName.trim() || "your saved store draft"}
              </p>
              <p className="mt-0.5 text-muted-foreground">
                {draftPreset.label}
                {savedDraft.handle ? ` · galx.ai/store/${savedDraft.handle}` : ""}
                {savedDraft.currency ? ` · ${savedDraft.currency}` : ""}
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() =>
              openCreateStoreModal({
                archetype: validDraftArchetype,
                name: savedDraft.businessName.trim() || undefined,
                handle: savedDraft.handle.trim() || undefined,
                themeId: savedDraft.themeId || undefined,
                currency: savedDraft.currency || undefined,
              })
            }
          >
            <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
            {/* Resume Store Setup */}
            {t("console.ext.common.continue")}
          </Button>
        </div>
      )}

      <EmptyState
        icon={<Store className="h-5 w-5" aria-hidden="true" />}
        title={t("console.ext.overview.noStoreTitle")}
        description={resolvedDescription}
        action={
          <Button type="button" size="sm" onClick={() => openCreateStoreModal()}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {t("console.createFirstStore")}
          </Button>
        }
      />
      <div className="mx-auto max-w-3xl">
        <p className="mb-2 text-center text-xs font-medium text-muted-foreground">
          Or pick a quick-start blueprint:
        </p>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {STARTER_ARCHETYPES.map((arch) => (
            <button
              key={arch.id}
              type="button"
              onClick={() => openCreateStoreModal(arch.id)}
              className="rounded-xl border border-border bg-card p-3 text-start transition-colors hover:border-primary/50 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            >
              <p className="text-xs font-semibold text-foreground">{arch.label}</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">{arch.tagline}</p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function DraftStoreBanner({
  store,
  context = "Changes saved here won't be visible on a public storefront URL until you publish.",
}: {
  store: CmsAppRecord | null;
  context?: string;
}) {
  const { t } = useI18n();
  if (!store || store.published?.slug) return null;

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300/70 bg-amber-50/70 px-4 py-3 text-xs dark:border-amber-800 dark:bg-amber-950/30"
    >
      <div className="min-w-0 space-y-0.5">
        <div className="font-semibold text-foreground">
          {store.name} · {t("common.draft")}
        </div>
        <p className="text-muted-foreground">{context}</p>
      </div>
      <Link
        to={ROUTES.consoleStorefront}
        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
        {t("console.ext.common.publish")}
      </Link>
    </div>
  );
}
