// [LAYER: UI]
import { EN_MESSAGES } from "../i18n/packs/en.ts";
import { EN_STOREFRONT } from "../i18n/packs/en/storefront.ts";
import { interpolate } from "../i18n/registry.ts";
import type { TranslationKey } from "../i18n/types.ts";
import type { ReportCategory, ReportTargetKind } from "../types/galx.ts";
import { buildGalxProhibitedItemsSections } from "./prohibited-items-policy.ts";
import { GALX_SERVICE_AGREEMENTS } from "./service-agreements.ts";

type PolicyTranslator = (
  key: TranslationKey,
  params?: Record<string, string | number>,
) => string;

const DEFAULT_POLICY_MESSAGES: Record<string, string> = {
  ...EN_MESSAGES,
  ...EN_STOREFRONT,
};

const DEFAULT_POLICY_TRANSLATOR: PolicyTranslator = (key, params) =>
  interpolate(DEFAULT_POLICY_MESSAGES[key] ?? key, params);

interface PolicySection {
  heading: string;
  body: string;
}

interface PolicyLegalMeta {
  legalEntityName?: string;
  copyrightNotice?: string;
  dmcaContactEmail?: string;
}

export interface ReportPreset {
  targetKind?: ReportTargetKind;
  targetId?: string;
  targetLabel?: string;
  targetUrl?: string;
  defaultCategory?: ReportCategory;
}

interface ReportCategoryOption {
  value: ReportCategory;
  label: string;
  description: string;
  routingLabel: string;
  severityHint: "critical" | "high" | "medium" | "low";
}

export const REPORT_CATEGORY_OPTIONS: ReportCategoryOption[] = [
  {
    value: "copyright_ip",
    label: "Copyright / DMCA Infringement",
    description:
      "Unauthorized reproduction of copyrighted text, eBooks, artwork, audio, software, or trademarks.",
    routingLabel: "Storefront + GALX Legal / DMCA Desk",
    severityHint: "high",
  },
  {
    value: "harassment_abuse",
    label: "Harassment, Threats & Hate Speech",
    description:
      "Targeted harassment, intimidation, violence threats, hate slurs, or abusive conduct.",
    routingLabel: "Priority GALX Trust & Safety Escalation",
    severityHint: "high",
  },
  {
    value: "direct_message_abuse",
    label: "Direct Message Misconduct / Unwanted DMs",
    description:
      "Abusive, coercive, or non-consensual direct messages, retaliation, or persistent unwanted contact.",
    routingLabel: "Priority GALX Trust & Safety Escalation",
    severityHint: "high",
  },
  {
    value: "privacy_doxxing",
    label: "Privacy Violation / Doxxing",
    description:
      "Non-consensual sharing of private addresses, phone numbers, financial data, or identity records.",
    routingLabel: "Critical GALX Safety Escalation",
    severityHint: "critical",
  },
  {
    value: "illegal_prohibited",
    label: "Illegal or Prohibited Goods & Content",
    description:
      "Dangerous, unlawful, or restricted merchandise, malware, or severe legal violations.",
    routingLabel: "Critical GALX Safety Escalation",
    severityHint: "critical",
  },
  {
    value: "spam_scam",
    label: "Fraud, Phishing or Off-Platform Scam",
    description:
      "Fake verification links, credential phishing, gift-card/crypto demands, or off-platform payment lures.",
    routingLabel: "Storefront + GALX Anti-Fraud Desk",
    severityHint: "high",
  },
  {
    value: "impersonation",
    label: "Staff Impersonation or Brand Spoofing",
    description:
      "Impersonating GALX support/operators, storefront staff, creators, or verified rights holders.",
    routingLabel: "Priority GALX Trust & Safety Escalation",
    severityHint: "high",
  },
  {
    value: "other",
    label: "Other Compliance Concern",
    description:
      "General storefront policy question, accessibility barrier, or other safety concern.",
    routingLabel: "Storefront Moderation Queue",
    severityHint: "low",
  },
];

export function buildDynamicPageContent(
  pageSlug: string,
  storeName: string,
  slug: string,
  tagline: string,
  currency: string,
  supportAddress: string,
  categories: string[],
  legal?: PolicyLegalMeta,
  t: PolicyTranslator = DEFAULT_POLICY_TRANSLATOR,
): { title: string; subtitle: string; sections: PolicySection[] } {
  const collectionText =
    categories.length > 0 ? categories.join(", ") : "our curated catalog";
  const rightsHolderLabel = legal?.legalEntityName?.trim() || storeName;
  const dmcaEmail = legal?.dmcaContactEmail?.trim() || "dmca@galx.ai";
  const year = new Date().getFullYear();

  switch (pageSlug) {
    case "about":
      return {
        title: t("policy.about.title", { storeName }),
        subtitle: tagline || t("policy.about.subtitle", { storeName }),
        sections: [
          {
            heading: t("policy.about.s1.h"),
            body: t("policy.about.s1.b", {
              storeName,
              categories: collectionText,
              currency,
            }),
          },
          {
            heading: t("policy.about.s2.h"),
            body: t("policy.about.s2.b", {
              storeName,
              legalEntity: rightsHolderLabel,
            }),
          },
          {
            heading: t("policy.about.s3.h"),
            body: t("policy.about.s3.b", { storeName }),
          },
        ],
      };
    case "contact":
      return {
        title: t("policy.contact.title", { storeName }),
        subtitle: t("policy.contact.subtitle"),
        sections: [
          {
            heading: t("policy.contact.s1.h"),
            body: t("policy.contact.s1.b", { supportEmail: supportAddress }),
          },
          {
            heading: t("policy.contact.s2.h"),
            body: t("policy.contact.s2.b", { storeName }),
          },
        ],
      };
    case "privacy":
      return {
        title: t("policy.privacy.title"),
        subtitle: t("policy.privacy.subtitle", { storeName }),
        sections: [
          {
            heading: t("policy.privacy.s1.h"),
            body: t("policy.privacy.s1.b", {
              legalEntity: rightsHolderLabel,
              storeName,
            }),
          },
          {
            heading: t("policy.privacy.s2.h"),
            body: t("policy.privacy.s2.b", { storeName }),
          },
          {
            heading: t("policy.privacy.s3.h"),
            body: t("policy.privacy.s3.b", { supportEmail: supportAddress }),
          },
          {
            heading: t("policy.ext.privacy.s4.h"),
            body: t("policy.ext.privacy.s4.b", { legalEntity: rightsHolderLabel, storeName }),
          },
        ],
      };
    case "cookies":
      return {
        title: t("policy.cookies.title"),
        subtitle: t("policy.cookies.subtitle", { storeName }),
        sections: [
          {
            heading: t("policy.cookies.s1.h"),
            body: t("policy.cookies.s1.b"),
          },
          {
            heading: t("policy.cookies.s2.h"),
            body: t("policy.cookies.s2.b"),
          },
        ],
      };
    case "terms":
      return {
        title: t("policy.terms.title"),
        subtitle: t("policy.terms.subtitle", { storeName }),
        sections: [
          {
            heading: t("policy.terms.s1.h"),
            body: t("policy.terms.s1.b", {
              storeName,
              slug,
              legalEntity: rightsHolderLabel,
            }),
          },
          {
            heading: t("policy.terms.s2.h"),
            body: t("policy.terms.s2.b", { storeName, currency }),
          },
          {
            heading: t("policy.ext.terms.s3.h"),
            body: t("policy.ext.terms.s3.b", { storeName, slug, legalEntity: rightsHolderLabel }),
          },
          ...GALX_SERVICE_AGREEMENTS,
        ],
      };
    case "copyright":
      return {
        title: t("policy.copyright.title"),
        subtitle: t("policy.copyright.subtitle", { storeName }),
        sections: [
          {
            heading: t("policy.copyright.s1.h"),
            body:
              legal?.copyrightNotice?.trim() ||
              t("policy.copyright.s1.b", {
                year: String(year),
                legalEntity: rightsHolderLabel,
              }),
          },
          {
            heading: t("policy.copyright.s2.h"),
            body: t("policy.copyright.s2.b", {
              storeName,
              dmcaEmail,
              supportEmail: supportAddress,
            }),
          },
          {
            heading: t("policy.ext.copyright.s3.h"),
            body: t("policy.ext.copyright.s3.b", {
              legalEntity: rightsHolderLabel,
              storeName,
              dmcaEmail,
            }),
          },
        ],
      };
    case "conduct":
    case "safety":
    case "fraud":
      return {
        title: t("policy.conduct.title"),
        subtitle: t("policy.conduct.subtitle", { storeName }),
        sections: [
          {
            heading: t("policy.conduct.s1.h"),
            body: t("policy.conduct.s1.b"),
          },
          {
            heading: t("policy.conduct.s2.h"),
            body: t("policy.conduct.s2.b", { storeName }),
          },
          {
            heading: t("policy.ext.conduct.s3.h"),
            body: t("policy.ext.conduct.s3.b", { storeName }),
          },
          {
            heading: t("policy.ext.conduct.s4.h"),
            body: t("policy.ext.conduct.s4.b"),
          },
          {
            heading: t("policy.ext.conduct.s5.h"),
            body: t("policy.ext.conduct.s5.b"),
          },
          {
            heading: t("policy.ext.conduct.s6.h"),
            body: t("policy.ext.conduct.s6.b"),
          },
          {
            heading: t("policy.ext.conduct.s7.h"),
            body: t("policy.ext.conduct.s7.b", { storeName }),
          },
        ],
      };
    case "prohibited":
    case "prohibited-items":
    case "restricted-items":
      return {
        title: t("policy.ext.prohibited.title"),
        subtitle: t("policy.ext.prohibited.subtitle", { storeName }),
        sections: buildGalxProhibitedItemsSections(storeName),
      };
    case "returns":
      return {
        title: t("policy.returns.title"),
        subtitle: t("policy.returns.subtitle", { storeName }),
        sections: [
          {
            heading: t("policy.returns.s1.h"),
            body: t("policy.returns.s1.b"),
          },
          {
            heading: t("policy.returns.s2.h"),
            body: t("policy.returns.s2.b", { currency }),
          },
        ],
      };
    case "accessibility":
      return {
        title: t("policy.accessibility.title"),
        subtitle: t("policy.accessibility.subtitle", { storeName }),
        sections: [
          {
            heading: t("policy.accessibility.s1.h"),
            body: t("policy.accessibility.s1.b"),
          },
          {
            heading: t("policy.accessibility.s2.h"),
            body: t("policy.accessibility.s2.b"),
          },
          {
            heading: t("policy.accessibility.s3.h"),
            body: t("policy.accessibility.s3.b", {
              storeName,
              supportEmail: supportAddress,
            }),
          },
        ],
      };
    case "faq":
      return {
        title: t("policy.faq.title"),
        subtitle: t("policy.faq.subtitle", { storeName }),
        sections: [],
      };
    default:
      return {
        title: storeName,
        subtitle: tagline || t("policy.ext.defaultSubtitle"),
        sections: [
          {
            heading: t("policy.ext.defaultHeading"),
            body: t("policy.ext.defaultBody", { storeName }),
          },
        ],
      };
  }
}
