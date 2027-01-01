// [LAYER: UI]
import type { CmsAppRecord, PlatformPrincipal } from "../types/galx.ts";
import { ROUTES } from "./routes.ts";
import { hasActiveTierSubscription } from "./tenant-access.ts";

type OnboardingStage = "account" | "plan" | "store" | "complete";

export function resolveOnboardingStage(
  principal:
    | Pick<PlatformPrincipal, "tier_subscribed" | "subscription_status">
    | null
    | undefined,
  storesCount: number,
  forcePlanStep = false,
): OnboardingStage {
  if (!principal) return "account";
  if (forcePlanStep || !hasActiveTierSubscription(principal)) return "plan";
  if (storesCount <= 0) return "store";
  return "complete";
}

function resolveOnboardingRouteForStage(stage: OnboardingStage): string {
  switch (stage) {
    case "account":
      return `${ROUTES.consoleAuth}?tab=signup`;
    case "plan":
      return ROUTES.onboardingPlan;
    case "store":
      return ROUTES.onboardingStore;
    case "complete":
      return ROUTES.consoleOverview;
  }
}

export function resolveMerchantPortalRoute(
  principal:
    | Pick<PlatformPrincipal, "tier_subscribed" | "subscription_status">
    | null
    | undefined,
  stores: readonly CmsAppRecord[] | number,
  readyFallback: string = ROUTES.consoleOverview,
): string {
  if (!principal) return ROUTES.consoleAuth;
  const count = typeof stores === "number" ? stores : stores.length;
  const stage = resolveOnboardingStage(principal, count);
  if (stage !== "complete") {
    return resolveOnboardingRouteForStage(stage);
  }
  return readyFallback;
}
