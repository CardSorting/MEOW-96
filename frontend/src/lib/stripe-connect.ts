// [LAYER: UI]
import type { TranslationKey } from "../i18n/types.ts";
import { resolveActiveLocale } from "./format.ts";
import type { BadgeTone } from "./status.ts";
import { CONNECT_COUNTRIES, formatFeeRate } from "./stripe-redirect.ts";
export { CONNECT_COUNTRIES };
import type {
  ConnectOnboardingStage,
  ConnectStatusResponse,
  StripeLiveReadinessView,
} from "../types/billing.ts";

type TranslateFn = (key: TranslationKey, params?: Record<string, string | number>) => string;

export type ConnectBusinessType =
  | "individual"
  | "company"
  | "non_profit"
  | "government_entity";

export interface ConnectBusinessTypeOption {
  value: ConnectBusinessType;
  label: string;
  description: string;
}

export const CONNECT_BUSINESS_TYPES: ConnectBusinessTypeOption[] = [
  {
    value: "individual",
    label: "Individual / Sole Proprietor",
    description: "Solo creator, artist, or freelancer operating under your own legal name or DBA.",
  },
  {
    value: "company",
    label: "Company / LLC / Corporation",
    description: "Registered LLC, corporation, partnership, or formal commercial entity.",
  },
  {
    value: "non_profit",
    label: "Non-Profit Organization",
    description: "Registered 501(c)(3) or tax-exempt charitable organization.",
  },
  {
    value: "government_entity",
    label: "Government / Public Institution",
    description: "Municipal agency, public university, or government body.",
  },
];

const CURRENCY_TO_COUNTRY: Record<string, string> = {
  USD: "US",
  CAD: "CA",
  GBP: "GB",
  AUD: "AU",
  NZD: "NZ",
  JPY: "JP",
  SGD: "SG",
  HKD: "HK",
  CHF: "CH",
  SEK: "SE",
  NOK: "NO",
  DKK: "DK",
  PLN: "PL",
  MXN: "MX",
  BRL: "BR",
  INR: "IN",
  AED: "AE",
};

const VALID_COUNTRY_SET = new Set(CONNECT_COUNTRIES.map((c) => c.code));

export function detectDefaultConnectCountry(
  storeCurrency?: string | null,
  localeOverride?: string,
): string {
  const cleanCurrency = (storeCurrency ?? "").trim().toUpperCase();
  // Non-USD national currencies strongly signal the merchant's primary bank country.
  if (cleanCurrency && cleanCurrency !== "USD" && CURRENCY_TO_COUNTRY[cleanCurrency]) {
    return CURRENCY_TO_COUNTRY[cleanCurrency];
  }
  try {
    const lang =
      localeOverride ??
      ((typeof navigator !== "undefined" ? navigator.language : "") ||
        Intl.DateTimeFormat().resolvedOptions().locale ||
        "");
    const parts = lang.replace(/_/g, "-").split("-");
    if (parts.length >= 2) {
      const region = parts[parts.length - 1].toUpperCase();
      if (VALID_COUNTRY_SET.has(region)) {
        return region;
      }
    }
  } catch {
    // ignore locale lookup issues
  }
  if (cleanCurrency === "EUR") {
    return "DE";
  }
  if (cleanCurrency && CURRENCY_TO_COUNTRY[cleanCurrency]) {
    return CURRENCY_TO_COUNTRY[cleanCurrency];
  }
  return "US";
}

export interface HumanizedRequirement {
  code: string;
  label: string;
  guidance: string;
}

export function humanizeStripeRequirement(rawCode: string): HumanizedRequirement {
  const code = rawCode.trim();
  const lower = code.toLowerCase();

  if (lower.includes("external_account")) {
    return {
      code,
      label: "Bank account or debit card for payouts",
      guidance: "Add your checking account (routing & account number) or eligible debit card.",
    };
  }
  if (lower.includes("tos_acceptance")) {
    return {
      code,
      label: "Accept Stripe Connected Account Agreement",
      guidance: "Review and accept Stripe's seller terms on the hosted verification screen.",
    };
  }
  if (lower.includes("verification.document") || lower.includes("verification.additional_document")) {
    return {
      code,
      label: "Photo ID or business registration document",
      guidance: "Upload a clear photo of your government ID or formation document.",
    };
  }
  if (lower.includes("ssn_last_4") || lower.includes("id_number")) {
    return {
      code,
      label: "Personal tax / identity number",
      guidance: "Verify your SSN last 4 digits or national tax ID for KYC compliance.",
    };
  }
  if (lower.includes("company.tax_id") || lower.includes("company.registration_number")) {
    return {
      code,
      label: "Business tax ID (EIN / VAT / registration number)",
      guidance: "Provide your registered company tax identification number.",
    };
  }
  if (lower.includes("address")) {
    return {
      code,
      label: "Legal residential or business address",
      guidance: "Confirm your current street address, city, and postal code.",
    };
  }
  if (lower.includes("dob")) {
    return {
      code,
      label: "Date of birth",
      guidance: "Confirm the account owner's date of birth for identity verification.",
    };
  }
  if (lower.includes("business_profile.url") || lower.includes("business_profile.product_description")) {
    return {
      code,
      label: "Store website & product description",
      guidance: "Confirm what your storefront sells and your public storefront URL.",
    };
  }
  if (lower.includes("business_profile.mcc")) {
    return {
      code,
      label: "Business industry category",
      guidance: "Select the industry that best matches the products or media you sell.",
    };
  }
  if (lower.includes("owners") || lower.includes("representative") || lower.includes("directors")) {
    return {
      code,
      label: "Beneficial owner / representative details",
      guidance: "Provide details for individuals who own 25%+ or control the business.",
    };
  }
  if (lower.includes("phone") || lower.includes("email")) {
    return {
      code,
      label: "Contact phone or email",
      guidance: "Confirm a reachable phone number or email for payout notifications.",
    };
  }
  const readable = code
    .replace(/\./g, " ")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
  return {
    code,
    label: readable,
    guidance: "Complete this verification item inside Stripe's hosted onboarding flow.",
  };
}

export function resolveConnectStage(status: ConnectStatusResponse | null): ConnectOnboardingStage {
  if (!status || !status.connected) {
    return "not_connected";
  }
  const backendStage = (status.onboarding_stage ?? "").trim().toLowerCase();
  if (
    backendStage === "not_connected" ||
    backendStage === "action_required" ||
    backendStage === "pending_verification" ||
    backendStage === "restricted" ||
    backendStage === "active"
  ) {
    return backendStage;
  }
  if (status.charges_enabled && status.payouts_enabled) {
    return "active";
  }
  if (
    (status.requirements_past_due?.length ?? 0) > 0 ||
    status.disabled_reason?.startsWith("rejected.") ||
    status.disabled_reason === "listed"
  ) {
    return "restricted";
  }
  if (!status.details_submitted || (status.requirements_currently_due?.length ?? 0) > 0) {
    return "action_required";
  }
  return "pending_verification";
}

export interface ConnectPresentation {
  stage: ConnectOnboardingStage;
  badgeTone: BadgeTone;
  badgeLabel: string;
  headline: string;
  summary: string;
  stepIndex: 1 | 2 | 3;
  primaryCtaLabel: string;
  keepRateLabel: string;
  platformFeeLabel: string;
  checkoutBlockedByConnect: boolean;
  requirements: HumanizedRequirement[];
}

export function getConnectBusinessTypes(t?: TranslateFn): ConnectBusinessTypeOption[] {
  if (!t) return CONNECT_BUSINESS_TYPES;
  const labelKeys: Record<ConnectBusinessType, TranslationKey> = {
    individual: "console.ext.connect.bizIndividual",
    company: "console.ext.connect.bizCompany",
    non_profit: "console.ext.connect.bizNonProfit",
    government_entity: "console.ext.connect.bizGov",
  };
  return CONNECT_BUSINESS_TYPES.map((item) => ({
    ...item,
    label: t(labelKeys[item.value]),
  }));
}

export function resolveConnectPresentation(
  status: ConnectStatusResponse | null,
  stripeReadiness: Pick<StripeLiveReadinessView, "require_connect_for_checkout"> | null | undefined,
  planFeeBps?: number,
  t?: TranslateFn,
): ConnectPresentation {
  const stage = resolveConnectStage(status);
  const feeBps = status?.platform_fee_bps ?? planFeeBps ?? 200;
  const keepPct = Math.max(0, 10000 - feeBps) / 100;
  const keepRateLabel = `${keepPct % 1 === 0 ? keepPct.toFixed(0) : keepPct.toFixed(1)}%`;
  const platformFeeLabel = formatFeeRate(feeBps);
  const checkoutBlockedByConnect = Boolean(
    stripeReadiness?.require_connect_for_checkout && !status?.charges_enabled,
  );

  const rawCodes = Array.from(
    new Set([
      ...(status?.requirements_past_due ?? []),
      ...(status?.requirements_currently_due ?? []),
    ]),
  );
  const requirements = rawCodes.map(humanizeStripeRequirement);

  switch (stage) {
    case "active":
      return {
        stage,
        badgeTone: "success",
        badgeLabel: t ? t("console.ext.connect.step3") : "Payouts Active",
        headline: "Your store is verified to accept payments and receive bank payouts",
        summary: status?.payout_destination_summary
          ? `Direct payouts route automatically to ${status.payout_destination_summary}.`
          : "Customer card payments settle directly to your verified Stripe Express account.",
        stepIndex: 3,
        primaryCtaLabel: t ? t("console.ext.connect.ctaDashboard") : "Open Express Dashboard",
        keepRateLabel,
        platformFeeLabel,
        checkoutBlockedByConnect,
        requirements,
      };
    case "pending_verification":
      return {
        stage,
        badgeTone: "primary",
        badgeLabel: t ? t("admin.ext.common.underReview") : "Under Review",
        headline: "Stripe is reviewing your submitted details",
        summary:
          "You submitted your onboarding details. Stripe typically finishes identity and bank checks within minutes to 1–2 business days.",
        stepIndex: 2,
        primaryCtaLabel: t ? t("console.ext.common.refreshStatus") : "Refresh Verification Status",
        keepRateLabel,
        platformFeeLabel,
        checkoutBlockedByConnect,
        requirements,
      };
    case "restricted":
      return {
        stage,
        badgeTone: "destructive",
        badgeLabel: t ? t("admin.ext.role.restricted") : "Restricted",
        headline: "Action required to restore card charges or bank payouts",
        summary:
          status?.disabled_reason === "account_not_found"
            ? "Your previously linked Stripe account could not be found in the current Stripe environment."
            : "Stripe paused charges or payouts until overdue verification items are resolved.",
        stepIndex: 2,
        primaryCtaLabel: t ? t("console.ext.connect.ctaResolve") : "Resolve in Stripe",
        keepRateLabel,
        platformFeeLabel,
        checkoutBlockedByConnect,
        requirements,
      };
    case "action_required":
      return {
        stage,
        badgeTone: "warning",
        badgeLabel: t ? t("console.ext.connect.badgeAction") : "Action Needed",
        headline: "Finish verifying your bank and identity details on Stripe",
        summary:
          requirements.length > 0
            ? `${requirements.length} verification item${requirements.length === 1 ? "" : "s"} remaining before payouts can start.`
            : "Continue your Stripe Express setup to enable customer card payments and direct bank transfers.",
        stepIndex: 2,
        primaryCtaLabel: t ? t("console.ext.connect.ctaContinue") : "Continue Setup on Stripe",
        keepRateLabel,
        platformFeeLabel,
        checkoutBlockedByConnect,
        requirements,
      };
    default:
      return {
        stage: "not_connected",
        badgeTone: "neutral",
        badgeLabel: t ? t("console.ext.connect.badgeNotConnected") : "Not Connected",
        headline: "Connect your bank account to get paid directly from every sale",
        summary:
          "Set up Stripe Express once in 3–5 minutes. GALX automatically splits your store revenue and sends payouts straight to your bank.",
        stepIndex: 1,
        primaryCtaLabel: t ? t("console.ext.connect.ctaConnect") : "Connect Stripe Payouts",
        keepRateLabel,
        platformFeeLabel,
        checkoutBlockedByConnect,
        requirements,
      };
  }
}

export function formatDeadlineDate(
  unixSeconds?: number | null,
  locale?: string,
): string | null {
  if (!unixSeconds || !Number.isFinite(unixSeconds) || unixSeconds <= 0) return null;
  try {
    return new Intl.DateTimeFormat(resolveActiveLocale(locale), {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(new Date(unixSeconds * 1000));
  } catch {
    return null;
  }
}
