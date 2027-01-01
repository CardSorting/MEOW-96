// [LAYER: UI]
import type { InferenceTierKind } from "../types/galx.ts";

export function tierOrder(tier?: InferenceTierKind | null): number {
  switch (tier) {
    case "free":
      return 0;
    case "global":
      return 1;
    case "standard":
      return 2;
    case "pro":
      return 3;
    case "enterprise":
      return 4;
    default:
      return 0;
  }
}

export const CONNECT_COUNTRIES = [
  { code: "US", label: "United States (US)" },
  { code: "CA", label: "Canada (CA)" },
  { code: "GB", label: "United Kingdom (GB)" },
  { code: "AU", label: "Australia (AU)" },
  { code: "NZ", label: "New Zealand (NZ)" },
  { code: "DE", label: "Germany (DE)" },
  { code: "FR", label: "France (FR)" },
  { code: "ES", label: "Spain (ES)" },
  { code: "IT", label: "Italy (IT)" },
  { code: "NL", label: "Netherlands (NL)" },
  { code: "BE", label: "Belgium (BE)" },
  { code: "AT", label: "Austria (AT)" },
  { code: "IE", label: "Ireland (IE)" },
  { code: "PT", label: "Portugal (PT)" },
  { code: "FI", label: "Finland (FI)" },
  { code: "SE", label: "Sweden (SE)" },
  { code: "NO", label: "Norway (NO)" },
  { code: "DK", label: "Denmark (DK)" },
  { code: "CH", label: "Switzerland (CH)" },
  { code: "PL", label: "Poland (PL)" },
  { code: "CZ", label: "Czechia (CZ)" },
  { code: "GR", label: "Greece (GR)" },
  { code: "HU", label: "Hungary (HU)" },
  { code: "RO", label: "Romania (RO)" },
  { code: "BG", label: "Bulgaria (BG)" },
  { code: "HR", label: "Croatia (HR)" },
  { code: "CY", label: "Cyprus (CY)" },
  { code: "EE", label: "Estonia (EE)" },
  { code: "LV", label: "Latvia (LV)" },
  { code: "LT", label: "Lithuania (LT)" },
  { code: "LU", label: "Luxembourg (LU)" },
  { code: "MT", label: "Malta (MT)" },
  { code: "SK", label: "Slovakia (SK)" },
  { code: "SI", label: "Slovenia (SI)" },
  { code: "JP", label: "Japan (JP)" },
  { code: "SG", label: "Singapore (SG)" },
  { code: "HK", label: "Hong Kong (HK)" },
  { code: "MY", label: "Malaysia (MY)" },
  { code: "TH", label: "Thailand (TH)" },
  { code: "IN", label: "India (IN)" },
  { code: "AE", label: "United Arab Emirates (AE)" },
  { code: "MX", label: "Mexico (MX)" },
  { code: "BR", label: "Brazil (BR)" },
  { code: "GI", label: "Gibraltar (GI)" },
  { code: "LI", label: "Liechtenstein (LI)" },
];

export function formatFeeRate(bps: number): string {
  const pct = bps / 100;
  return `${pct % 1 === 0 ? pct.toFixed(0) : pct.toFixed(1)}%`;
}

const ALLOWED_STRIPE_HOSTS = new Set([
  "checkout.stripe.com",
  "billing.stripe.com",
  "connect.stripe.com",
]);

function isTrustedStripeUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" && ALLOWED_STRIPE_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

interface RedirectToastFn {
  (opts: { kind: "success" | "info" | "error"; title: string; description?: string }): void;
}

export function redirectOrNotify(
  url: string,
  mode: string,
  title: string,
  toast: RedirectToastFn,
  onLocalRefresh: () => void,
) {
  if (isTrustedStripeUrl(url)) {
    window.location.assign(url);
    return;
  }
  toast({
    kind: "success",
    title,
    description:
      mode === "simulated"
        ? "Demo checkout mode active — subscription preview updated."
        : url,
  });
  onLocalRefresh();
}
