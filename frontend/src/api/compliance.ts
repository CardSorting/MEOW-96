// [LAYER: UI]
import type {
  ComplianceReportRecord,
  CopyrightClaimDetails,
  DelegationTarget,
  DmAccessMode,
  DmSafetyPolicy,
  EnforcementTier,
  FraudClaimDetails,
  MerchantComplianceOverview,
  MessageBlockRecord,
  OperatorComplianceOverview,
  PublicComplianceState,
  ReportCategory,
  ReportStatus,
  ReportTargetKind,
} from "../types/galx.ts";
import { invalidateScopedCacheMap, onCacheInvalidation } from "./cache-bus.ts";
import { apiFetch } from "./http.ts";
import { storefrontViewerHeaders } from "./viewer-headers.ts";

export { storefrontViewerHeaders } from "./viewer-headers.ts";
export * from "./creator.ts";

const COMPLIANCE_PUBLIC_TTL_MS = 15_000;
const COMPLIANCE_PUBLIC_CACHE_MAX = 128;
const publicComplianceCache = new Map<
  string,
  { expiresAt: number; data: PublicComplianceState }
>();

export function invalidatePublicComplianceCache(slug?: string): void {
  invalidateScopedCacheMap(publicComplianceCache, slug);
}

onCacheInvalidation("session", () => invalidatePublicComplianceCache());
onCacheInvalidation("storefront", (slug) => invalidatePublicComplianceCache(slug));

export async function getPublicComplianceState(slug: string): Promise<PublicComplianceState> {
  const hdrs = storefrontViewerHeaders(slug);
  const viewerKey =
    hdrs["x-portal-token"] || hdrs["x-cart-token"] || hdrs["x-viewer-key"] || "anon";
  const cacheKey = `${slug}::${viewerKey}`;
  if (typeof window !== "undefined") {
    const cached = publicComplianceCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      publicComplianceCache.delete(cacheKey);
      publicComplianceCache.set(cacheKey, cached);
      return cached.data;
    }
  }
  const data = await apiFetch<PublicComplianceState>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/compliance/public`,
    {
      method: "GET",
      requireAuth: false,
      headers: hdrs,
    },
  );
  if (typeof window !== "undefined") {
    if (publicComplianceCache.has(cacheKey)) {
      publicComplianceCache.delete(cacheKey);
    } else if (publicComplianceCache.size >= COMPLIANCE_PUBLIC_CACHE_MAX) {
      const oldestKey = publicComplianceCache.keys().next().value;
      if (oldestKey !== undefined) publicComplianceCache.delete(oldestKey);
    }
    publicComplianceCache.set(cacheKey, {
      data,
      expiresAt: Date.now() + COMPLIANCE_PUBLIC_TTL_MS,
    });
  }
  return data;
}

interface SubmitComplianceReportInput {
  category: ReportCategory;
  targetKind: ReportTargetKind;
  targetId?: string;
  targetLabel?: string;
  targetUrl?: string;
  summary: string;
  details: string;
  evidenceUrls?: string[];
  reporterName?: string;
  reporterEmail?: string;
  hideFromTenant?: boolean;
  alsoBlockStorefront?: boolean;
  copyrightClaim?: CopyrightClaimDetails;
  fraudClaim?: FraudClaimDetails;
}

export async function submitComplianceReport(
  slug: string,
  req: SubmitComplianceReportInput,
): Promise<{ report: ComplianceReportRecord }> {
  const res = await apiFetch<{ report: ComplianceReportRecord }>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/compliance/report`,
    {
      method: "POST",
      requireAuth: false,
      headers: storefrontViewerHeaders(slug),
      body: JSON.stringify(req),
    },
  );
  invalidatePublicComplianceCache(slug);
  return res;
}

export function getComplianceReportStatus(
  slug: string,
  reportId: string,
): Promise<{
  report: {
    reportId: string;
    category: ReportCategory;
    severity: string;
    status: ReportStatus;
    escalatedToOperator: boolean;
    hideFromTenant: boolean;
    resolutionNote?: string;
    enforcementAction?: string;
    createdAt: string;
    updatedAt: string;
  };
}> {
  return apiFetch(
    `/v1/cms/sites/${encodeURIComponent(slug)}/compliance/reports/${encodeURIComponent(reportId)}/status`,
    {
      method: "GET",
      requireAuth: false,
      headers: storefrontViewerHeaders(slug),
    },
  );
}

export async function verifyStorefrontAge(
  slug: string,
  req: {
    birthYear: number;
    birthMonth: number;
    birthDay: number;
    attestationAccepted: boolean;
  },
): Promise<{
  verified: boolean;
  age: number;
  minimumAge: number;
  verifiedUntil: string;
  viewerKey: string;
}> {
  const res = await apiFetch<{
    verified: boolean;
    age: number;
    minimumAge: number;
    verifiedUntil: string;
    viewerKey: string;
  }>(`/v1/cms/sites/${encodeURIComponent(slug)}/compliance/age-verify`, {
    method: "POST",
    requireAuth: false,
    headers: storefrontViewerHeaders(slug),
    body: JSON.stringify(req),
  });
  invalidatePublicComplianceCache(slug);
  return res;
}

export async function acknowledgeConductPolicy(
  slug: string,
): Promise<{ conductAcknowledged: boolean; acknowledgedAt: string; viewerKey: string }> {
  const res = await apiFetch<{
    conductAcknowledged: boolean;
    acknowledgedAt: string;
    viewerKey: string;
  }>(`/v1/cms/sites/${encodeURIComponent(slug)}/compliance/conduct-ack`, {
    method: "POST",
    requireAuth: false,
    headers: storefrontViewerHeaders(slug),
    body: JSON.stringify({ acknowledged: true }),
  });
  invalidatePublicComplianceCache(slug);
  return res;
}

export async function setCustomerSelfBlock(
  slug: string,
  blocked: boolean,
  reason?: string,
): Promise<{ blockedByCustomer: boolean; viewerKey: string }> {
  const res = await apiFetch<{ blockedByCustomer: boolean; viewerKey: string }>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/compliance/self-block`,
    {
      method: "POST",
      requireAuth: false,
      headers: storefrontViewerHeaders(slug),
      body: JSON.stringify({ blocked, reason }),
    },
  );
  invalidatePublicComplianceCache(slug);
  return res;
}

export function getMerchantComplianceOverview(
  slug: string,
): Promise<MerchantComplianceOverview> {
  return apiFetch<MerchantComplianceOverview>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/compliance/overview`,
    { method: "GET" },
  );
}

export async function updateMerchantComplianceSettings(
  slug: string,
  req: {
    dmAccessMode?: DmAccessMode;
    requireConductAck?: boolean;
    blockExternalLinksFromCustomers?: boolean;
    blockedKeywords?: string[];
    maxMessagesPerMinute?: number;
    autoMuteStrikeThreshold?: number;
    legalEntityName?: string;
    copyrightNotice?: string;
    dmcaContactEmail?: string;
    r18Disclosed?: boolean;
    r18MinimumAge?: number;
    r18CustomNotice?: string;
  },
): Promise<{ policy: DmSafetyPolicy }> {
  const res = await apiFetch<{ policy: DmSafetyPolicy }>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/compliance/settings`,
    {
      method: "PUT",
      body: JSON.stringify(req),
    },
  );
  invalidatePublicComplianceCache(slug);
  return res;
}

export function triageMerchantReport(
  slug: string,
  reportId: string,
  req: { status: ReportStatus; resolutionNote?: string; enforcementAction?: string },
): Promise<{ report: ComplianceReportRecord }> {
  return apiFetch<{ report: ComplianceReportRecord }>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/compliance/reports/${encodeURIComponent(reportId)}/triage`,
    {
      method: "POST",
      body: JSON.stringify(req),
    },
  );
}

export async function submitMerchantCustomerReport(
  slug: string,
  req: {
    category: ReportCategory;
    targetKind?: ReportTargetKind;
    targetId?: string;
    targetLabel?: string;
    summary: string;
    details: string;
    evidenceUrls?: string[];
    alsoBlockTarget?: boolean;
  },
): Promise<{ report: ComplianceReportRecord; block?: MessageBlockRecord | null }> {
  const res = await apiFetch<{ report: ComplianceReportRecord; block?: MessageBlockRecord | null }>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/compliance/merchant-report`,
    {
      method: "POST",
      body: JSON.stringify(req),
    },
  );
  invalidatePublicComplianceCache(slug);
  return res;
}

export async function createMerchantBlock(
  slug: string,
  req: {
    targetKey: string;
    targetLabel?: string;
    reason: string;
    durationMinutes?: number;
  },
): Promise<{ block: MessageBlockRecord }> {
  const res = await apiFetch<{ block: MessageBlockRecord }>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/compliance/blocks`,
    {
      method: "POST",
      body: JSON.stringify(req),
    },
  );
  invalidatePublicComplianceCache(slug);
  return res;
}

export async function deleteMerchantBlock(
  slug: string,
  blockId: string,
): Promise<{ removed: boolean; blockId: string }> {
  const res = await apiFetch<{ removed: boolean; blockId: string }>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/compliance/blocks/${encodeURIComponent(blockId)}`,
    { method: "DELETE" },
  );
  invalidatePublicComplianceCache(slug);
  return res;
}

export function listOperatorComplianceReports(filters?: {
  status?: string;
  category?: string;
  slug?: string;
}): Promise<OperatorComplianceOverview> {
  const qs = new URLSearchParams();
  if (filters?.status) qs.set("status", filters.status);
  if (filters?.category) qs.set("category", filters.category);
  if (filters?.slug) qs.set("slug", filters.slug);
  const query = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<OperatorComplianceOverview>(`/v1/compliance/operator/reports${query}`, {
    method: "GET",
  });
}

export async function actionOperatorReport(
  reportId: string,
  req: {
    status: ReportStatus;
    delegatedTo?: DelegationTarget;
    enforcementTier?: EnforcementTier;
    resolutionNote?: string;
    enforcementAction?: string;
    lockStorefrontDms?: boolean;
    blockActor?: {
      targetKey: string;
      targetLabel?: string;
      scope: "store" | "platform";
      reason: string;
      durationMinutes?: number;
    };
  },
): Promise<{ report: ComplianceReportRecord; block?: MessageBlockRecord | null }> {
  const res = await apiFetch<{ report: ComplianceReportRecord; block?: MessageBlockRecord | null }>(
    `/v1/compliance/operator/reports/${encodeURIComponent(reportId)}/action`,
    {
      method: "POST",
      body: JSON.stringify(req),
    },
  );
  invalidatePublicComplianceCache();
  return res;
}

export function ackOperatorNotification(
  notificationId: string,
  status: "acknowledged" | "resolved" = "acknowledged",
): Promise<{ notification: { notificationId: string; status: string } }> {
  return apiFetch(
    `/v1/compliance/operator/notifications/${encodeURIComponent(notificationId)}/ack`,
    {
      method: "POST",
      body: JSON.stringify({ status }),
    },
  );
}

export async function setOperatorStoreDmLock(
  slug: string,
  locked: boolean,
  reason?: string,
): Promise<{ slug: string; policy: DmSafetyPolicy }> {
  const res = await apiFetch<{ slug: string; policy: DmSafetyPolicy }>(
    `/v1/compliance/operator/stores/${encodeURIComponent(slug)}/dm-lock`,
    {
      method: "POST",
      body: JSON.stringify({ locked, reason }),
    },
  );
  invalidatePublicComplianceCache(slug);
  return res;
}

export async function createOperatorBlock(req: {
  scope: "store" | "platform";
  siteSlug?: string;
  targetKey: string;
  targetLabel?: string;
  reason: string;
  durationMinutes?: number;
}): Promise<{ block: MessageBlockRecord }> {
  const res = await apiFetch<{ block: MessageBlockRecord }>(`/v1/compliance/operator/blocks`, {
    method: "POST",
    body: JSON.stringify(req),
  });
  invalidatePublicComplianceCache(req.scope === "store" ? req.siteSlug : undefined);
  return res;
}

export async function deleteOperatorBlock(
  blockId: string,
): Promise<{ removed: boolean; blockId: string }> {
  const res = await apiFetch<{ removed: boolean; blockId: string }>(
    `/v1/compliance/operator/blocks/${encodeURIComponent(blockId)}`,
    { method: "DELETE" },
  );
  invalidatePublicComplianceCache();
  return res;
}
