// [LAYER: UI]

export type ReportCategory =
  | "copyright_ip"
  | "harassment_abuse"
  | "direct_message_abuse"
  | "spam_scam"
  | "illegal_prohibited"
  | "privacy_doxxing"
  | "impersonation"
  | "other";

export type ReportTargetKind =
  | "storefront"
  | "product"
  | "direct_message"
  | "digital_asset"
  | "ebook"
  | "media"
  | "bio_link"
  | "customer";

export type ReportStatus =
  | "open"
  | "under_review"
  | "escalated"
  | "action_taken"
  | "dismissed";

export type DelegationTarget =
  | "storefront_merchant"
  | "trust_and_safety"
  | "legal_dmca"
  | "platform_admin";

export type EnforcementTier =
  | "none"
  | "notice_warning"
  | "temporary_cooldown"
  | "store_restriction"
  | "platform_suspension";

export interface AdminNotificationRecord {
  notificationId: string;
  kind: string;
  severity: string;
  siteSlug: string;
  reportId?: string;
  offenderKey?: string;
  summary: string;
  detail: string;
  status: "unread" | "acknowledged" | "resolved" | string;
  delegatedTo?: string;
  createdAt: string;
  acknowledgedAt?: string;
  acknowledgedBy?: string;
}

export interface OffenderStandingSummary {
  actorKey: string;
  siteSlugs: string[];
  strikes: number;
  reportCount: number;
  escalatedReports: number;
  activeBlocks: number;
  standing: "clean" | "warned" | "cooldown" | "restricted" | "suspended" | string;
  lastIncidentAt?: string;
}

export type DmAccessMode =
  | "open"
  | "authenticated_only"
  | "subscribers_only"
  | "disabled";

export interface CopyrightClaimDetails {
  rightsOwnerName: string;
  originalWorkDescription: string;
  originalWorkUrl?: string;
  goodFaithAttestation: boolean;
  perjuryAttestation: boolean;
  electronicSignature: string;
}

export interface FraudClaimDetails {
  impersonatedRole?: string;
  claimedIdentity?: string;
  requestedPaymentMethod?: string;
  requestedSensitiveData?: string;
  suspectedPhishingUrl?: string;
}

export interface ComplianceAuditEntry {
  at: string;
  actor: string;
  action: string;
  note: string;
}

export interface ComplianceReportRecord {
  reportId: string;
  siteSlug: string;
  tenantId: string;
  reporterKey: string;
  reporterRole: string;
  reporterName?: string;
  reporterEmail?: string;
  category: ReportCategory;
  severity: string;
  targetKind: ReportTargetKind;
  targetId?: string;
  targetLabel?: string;
  targetUrl?: string;
  summary: string;
  details: string;
  evidenceUrls: string[];
  copyrightClaim?: CopyrightClaimDetails;
  fraudClaim?: FraudClaimDetails;
  escalatedToOperator: boolean;
  hideFromTenant: boolean;
  status: ReportStatus;
  delegatedTo?: DelegationTarget;
  enforcementTier?: EnforcementTier;
  resolutionNote?: string;
  enforcementAction?: string;
  reviewedBy?: string;
  createdAt: string;
  updatedAt: string;
  auditTrail: ComplianceAuditEntry[];
}

export interface DmSafetyPolicy {
  dmAccessMode: DmAccessMode;
  requireConductAck: boolean;
  blockExternalLinksFromCustomers: boolean;
  blockedKeywords?: string[];
  maxMessagesPerMinute: number;
  autoMuteStrikeThreshold: number;
  legalEntityName?: string;
  copyrightNotice?: string;
  dmcaContactEmail?: string;
  r18Disclosed?: boolean;
  r18MinimumAge?: number;
  r18CustomNotice?: string;
  r18DisclosedAt?: string;
  operatorDmLocked: boolean;
  operatorLockReason?: string;
  ageVerified?: boolean;
  ageVerifiedUntil?: string;
  ageDenied?: boolean;
  ageDeniedUntil?: string;
}

export interface MessageBlockRecord {
  blockId: string;
  scope: "store" | "platform" | string;
  siteSlug?: string;
  targetKey: string;
  targetLabel?: string;
  blockerRole: "customer" | "merchant" | "operator" | "system_auto" | string;
  reason: string;
  expiresAt?: string;
  createdAt: string;
}

export interface SafetyEventRecord {
  eventId: string;
  siteSlug: string;
  actorKey: string;
  kind: string;
  detail: string;
  createdAt: string;
}

export interface ViewerSafetySnapshot {
  viewerKey: string;
  blockedByCustomer: boolean;
  blockedByMerchantOrOperator: boolean;
  blockReason?: string;
  mutedUntil?: string;
  conductAcknowledged: boolean;
  strikes: number;
  operatorDmLocked: boolean;
  operatorLockReason?: string;
  ageVerified?: boolean;
  ageVerifiedUntil?: string;
  ageDenied?: boolean;
  ageDeniedUntil?: string;
}

export interface PublicComplianceState {
  slug: string;
  policy: DmSafetyPolicy;
  viewer: ViewerSafetySnapshot;
}

export interface MerchantComplianceOverview {
  slug: string;
  policy: DmSafetyPolicy;
  reports: ComplianceReportRecord[];
  confidentialOperatorReportsCount: number;
  blocks: MessageBlockRecord[];
  customerSelfBlockedCount: number;
  customerSelfBlockedThreadIds: string[];
  safetyEvents: SafetyEventRecord[];
  stats: {
    totalReports: number;
    openReports: number;
    escalatedReports: number;
    activeBlocks: number;
    safetyInterceptions: number;
    selfBlockedCustomers: number;
  };
}

export interface OperatorComplianceOverview {
  reports: ComplianceReportRecord[];
  blocks: MessageBlockRecord[];
  lockedStores: { slug: string; reason?: string }[];
  r18Stores?: {
    slug: string;
    minimumAge: number;
    disclosedAt?: string;
    customNotice?: string;
  }[];
  notifications?: AdminNotificationRecord[];
  offenders?: OffenderStandingSummary[];
  stats: {
    totalReports: number;
    openReports: number;
    escalatedReports: number;
    copyrightReports: number;
    activeBlocks: number;
    lockedStoresCount: number;
    r18StoresCount?: number;
    unreadNotifications?: number;
    repeatOffenders?: number;
  };
}
