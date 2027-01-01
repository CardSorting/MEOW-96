// [LAYER: UI]
import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Boxes,
  Check,
  Clock,
  FileDown,
  Film,
  Loader2,
  Megaphone,
  Scissors,
  Sparkles,
  Store,
  Tag,
} from "lucide-react";
import { Navigate, useNavigate } from "react-router-dom";
import { ErrorState } from "@/components/ui/StateViews";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { ROUTES } from "@/lib/routes";
import { canCreateStore, hasActiveTierSubscription } from "@/lib/tenant-access";
import { LANDING_IMAGES } from "@/pages/landing/landingImages";
import { CreateStoreModal } from "./CreateStoreModal";

type IntentId = "sell" | "engage" | "grow";

interface WizardAction {
  id: string;
  title: string;
  effort: string;
  to: string;
  icon: typeof Boxes;
  nextSteps: [string, string];
  requiresCreateStore?: boolean;
}

interface WizardIntent {
  id: IntentId;
  title: string;
  tags: string;
  icon: typeof Boxes;
  tone: "teal" | "coral";
  featured?: boolean;
  actions: WizardAction[];
}

const WIZARD_INTENTS: WizardIntent[] = [
  {
    id: "sell",
    title: "Sell a Product",
    tags: "Physical · Digital · Media",
    icon: Boxes,
    tone: "teal",
    featured: true,
    actions: [
      {
        id: "add-product",
        title: "Single Listing",
        effort: "~1 min",
        to: ROUTES.consoleProductNew,
        icon: Boxes,
        nextSteps: ["Add title, price & photos", "Publish live to your store"],
      },
      {
        id: "digital-download",
        title: "Digital Download",
        effort: "~1 min",
        to: ROUTES.consoleDigital,
        icon: FileDown,
        nextSteps: ["Upload file or license text", "Set price or Free & publish"],
      },
      {
        id: "ebook-release",
        title: "eBook or Publication",
        effort: "~2 min",
        to: ROUTES.consoleEbooks,
        icon: BookOpen,
        nextSteps: ["Upload PDF or EPUB edition", "Publish with built-in reader"],
      },
    ],
  },
  {
    id: "engage",
    title: "Engage Your Audience",
    tags: "Memberships · Media · DMs",
    icon: Megaphone,
    tone: "teal",
    actions: [
      {
        id: "memberships",
        title: "Membership Tiers",
        effort: "Instant",
        to: `${ROUTES.consoleMessages}?tab=memberships`,
        icon: Sparkles,
        nextSteps: ["Create monthly & bundle tiers", "Offer VIP perks & direct chat"],
      },
      {
        id: "media",
        title: "Media Vault Upload",
        effort: "~1 min",
        to: ROUTES.consoleMedia,
        icon: Film,
        nextSteps: ["Upload audio or HD video", "Publish albums & storefront streaming"],
      },
      {
        id: "outreach",
        title: "Buyer Outreach",
        effort: "~1 min",
        to: `${ROUTES.consoleMessages}?tab=outreach`,
        icon: Megaphone,
        nextSteps: ["Pick audience segment", "Send welcome or VIP note"],
      },
    ],
  },
  {
    id: "grow",
    title: "Promote & Grow",
    tags: "Discounts · QR Links",
    icon: Sparkles,
    tone: "coral",
    actions: [
      {
        id: "discount",
        title: "Discount or Coupon",
        effort: "Instant",
        to: ROUTES.consoleSettingsSection("discounts"),
        icon: Tag,
        nextSteps: ["Pick % or fixed amount", "Activate promo code"],
      },
      {
        id: "short-link",
        title: "Branded Short Link & QR",
        effort: "Instant",
        to: ROUTES.consoleLinks,
        icon: Scissors,
        nextSteps: ["Paste destination URL", "Download trackable QR code"],
      },
      {
        id: "new-store",
        title: "Launch Another Store",
        effort: "~2 min",
        to: ROUTES.onboarding,
        icon: Store,
        nextSteps: ["Name your new storefront", "Connect payouts & publish"],
        requiresCreateStore: true,
      },
    ],
  },
];

export function CreateWizardPage() {
  const { t } = useI18n();
  const { principal, activeStore, authChecked, storesLoading, storesLoaded, storesError, refreshStores } =
    useAuth();
  const navigate = useNavigate();
  const [selectedIntentId, setSelectedIntentId] = useState<IntentId | null>(null);
  const [selectedActionId, setSelectedActionId] = useState<string | null>(null);
  const [createStoreOpen, setCreateStoreOpen] = useState(false);

  if (authChecked && !storesLoaded && !storesLoading && storesError) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center px-4">
        <div className="w-full max-w-md">
          <ErrorState message={storesError} onRetry={() => void refreshStores()} />
        </div>
      </div>
    );
  }

  if (!authChecked || !storesLoaded || storesLoading) {
    return (
      <div
        role="status"
        aria-label={t("common.loading")}
        className="flex min-h-[50vh] items-center justify-center px-4"
      >
        <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden="true" />
      </div>
    );
  }

  if (!hasActiveTierSubscription(principal) || !activeStore) {
    return <Navigate to={ROUTES.onboarding} replace />;
  }

  const allowCreateStore = canCreateStore(principal);
  const selectedIntent = WIZARD_INTENTS.find((intent) => intent.id === selectedIntentId) ?? null;
  const visibleActions = selectedIntent
    ? selectedIntent.actions.filter((action) => !action.requiresCreateStore || allowCreateStore)
    : [];
  const selectedAction =
    visibleActions.find((action) => action.id === selectedActionId) ?? visibleActions[0] ?? null;

  function handleSelectIntent(intent: WizardIntent) {
    const firstValid =
      intent.actions.find((a) => !a.requiresCreateStore || allowCreateStore) ?? intent.actions[0];
    setSelectedIntentId(intent.id);
    setSelectedActionId(firstValid ? firstValid.id : null);
  }

  function handleResetIntent() {
    setSelectedIntentId(null);
    setSelectedActionId(null);
  }

  return (
    <div className="mx-auto w-full max-w-xl px-4 pb-28 pt-5 sm:py-10">
      {/* Top Bar + 3-Stage Progress Breadcrumb */}
      <div className="mb-6 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => (selectedIntent ? handleResetIntent() : navigate(-1))}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-card px-4 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t("common.back")}</span>
          </button>

          {/* 3-Stage Visual Pill */}
          <div className="flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-[11px] font-bold">
            <span className={selectedIntent ? "text-primary" : "text-foreground"}>
              1. Goal
            </span>
            <span className="text-muted-foreground/60">→</span>
            <span className={selectedIntent ? "text-foreground" : "text-muted-foreground"}>
              2. Format
            </span>
            <span className="text-muted-foreground/60">→</span>
            <span className="text-muted-foreground">3. Launch</span>
          </div>
        </div>

        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-all duration-300"
            style={{ width: selectedIntent ? "100%" : "50%" }}
          />
        </div>

        {selectedIntent && (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-primary/20 bg-primary/8 px-3.5 py-2">
            <span className="text-xs font-bold text-foreground">
              Goal: <span className="text-primary">{selectedIntent.title}</span>
            </span>
            <button
              type="button"
              onClick={handleResetIntent}
              className="min-h-[32px] rounded-full px-2.5 text-xs font-bold text-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            >
              Change
            </button>
          </div>
        )}

        <div className="pt-0.5">
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
            {selectedIntent ? "Pick your exact flow" : "What do you want to create?"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {selectedIntent
              ? "Tap an option to see what happens next, then launch."
              : "Pick one goal — no menus or guesswork."}
          </p>
        </div>
      </div>

      {/* Step 1: 4 Focused High-Level Intents (Featured Card First) */}
      {!selectedIntent ? (
        <div className="space-y-3">
          {WIZARD_INTENTS.map((intent) => {
            const Icon = intent.icon;
            const isCoral = intent.tone === "coral";

            if (intent.featured) {
              return (
                <button
                  key={intent.id}
                  type="button"
                  onClick={() => handleSelectIntent(intent)}
                  className="w-full overflow-hidden rounded-3xl border-2 border-primary/30 bg-card text-start shadow-sm transition-all hover:border-primary active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                >
                  <div className="aspect-[21/9] w-full overflow-hidden bg-[#eeece5]">
                    <img
                      src={LANDING_IMAGES.mobileStoreGoods}
                      alt="Products, eBooks, and media preview"
                      width={1200}
                      height={670}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4 p-4">
                    <div className="flex min-w-0 items-center gap-3.5">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#0f766e]/12 text-[#0f766e] dark:bg-[#2dd4bf]/15 dark:text-[#2dd4bf]">
                        <Icon className="h-6 w-6" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-base font-extrabold text-foreground">
                            {intent.title}
                          </span>
                          <span className="rounded-full bg-primary/12 px-2 py-0.5 text-[10px] font-bold text-primary">
                            Most Popular
                          </span>
                        </div>
                        <span className="mt-0.5 block text-xs font-medium text-muted-foreground">
                          {intent.tags}
                        </span>
                      </div>
                    </div>
                    <ArrowRight className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                  </div>
                </button>
              );
            }

            return (
              <button
                key={intent.id}
                type="button"
                onClick={() => handleSelectIntent(intent)}
                className="flex min-h-[84px] w-full items-center justify-between gap-4 rounded-3xl border border-border bg-card p-4 text-start shadow-2xs transition-all hover:border-primary/40 hover:bg-muted/40 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                <div className="flex min-w-0 items-center gap-4">
                  <span
                    className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ${
                      isCoral
                        ? "bg-[#e03e2d]/12 text-[#e03e2d] dark:bg-[#f87171]/15 dark:text-[#f87171]"
                        : "bg-[#0f766e]/12 text-[#0f766e] dark:bg-[#2dd4bf]/15 dark:text-[#2dd4bf]"
                    }`}
                  >
                    <Icon className="h-7 w-7" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <span className="block text-base font-extrabold text-foreground">
                      {intent.title}
                    </span>
                    <span className="mt-0.5 block text-xs font-medium text-muted-foreground">
                      {intent.tags}
                    </span>
                  </div>
                </div>
                <ArrowRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      ) : (
        /* Step 2: Selectable Flow Cards + "What You'll Do Next" Preview + Sticky Launch Bar */
        <div className="space-y-3">
          {visibleActions.map((action) => {
            const Icon = action.icon;
            const isSelected = selectedAction?.id === action.id;
            return (
              <button
                key={action.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedActionId(action.id)}
                className={`w-full rounded-3xl border p-4 text-start transition-all active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer ${
                  isSelected
                    ? "border-2 border-primary bg-primary/[0.04] shadow-sm"
                    : "border-border bg-card shadow-2xs hover:border-primary/40 hover:bg-muted/40"
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3.5">
                    <span
                      className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ${
                        isSelected
                          ? "bg-primary text-primary-foreground"
                          : "bg-primary/12 text-primary"
                      }`}
                    >
                      <Icon className="h-7 w-7" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <span className="block text-base font-extrabold text-foreground">
                        {action.title}
                      </span>
                      <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        <span>{action.effort}</span>
                      </span>
                    </div>
                  </div>

                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${
                      isSelected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-transparent"
                    }`}
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                  </span>
                </div>

                {isSelected && (
                  <div className="mt-3.5 border-t border-border/70 pt-3">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      What you&apos;ll do next
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      {action.nextSteps.map((step, idx) => (
                        <span
                          key={step}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-card px-2.5 py-1.5 text-xs font-semibold text-foreground ring-1 ring-border"
                        >
                          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-primary/15 text-[10px] font-extrabold text-primary">
                            {idx + 1}
                          </span>
                          <span>{step}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </button>
            );
          })}

          {selectedAction && (
            <div className="sticky bottom-4 z-20 mt-6 space-y-2 rounded-3xl border border-border bg-card/95 p-3 shadow-lg backdrop-blur-md">
              <button
                type="button"
                onClick={() => {
                  if (selectedAction.id === "new-store") {
                    setCreateStoreOpen(true);
                  } else {
                    navigate(selectedAction.to);
                  }
                }}
                className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-primary px-5 text-sm font-extrabold text-primary-foreground shadow-sm transition-opacity hover:opacity-95 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                <span>Open {selectedAction.title}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleResetIntent}
                className="flex min-h-[38px] w-full items-center justify-center rounded-xl text-xs font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                Choose a different goal
              </button>
            </div>
          )}
        </div>
      )}

      <CreateStoreModal open={createStoreOpen} onClose={() => setCreateStoreOpen(false)} />
    </div>
  );
}
