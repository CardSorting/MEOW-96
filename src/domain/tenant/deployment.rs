// [LAYER: DOMAIN]
//! WordPress-Style Initial Deployment Mode (`SingleTenant` vs `MultiTenant`),
//! Operator Liability & Obligation Disclosures, Preflight Checks, and Installation State (0% I/O).

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::error::CommerceError;
use crate::domain::tenant::blueprints::ApplyBlueprintOutcome;

pub const SINGLE_TENANT_ACK_PHRASE: &str = "I_ACCEPT_SINGLE_TENANT_OBLIGATIONS";
pub const MULTI_TENANT_ACK_PHRASE: &str = "I_ACCEPT_MULTI_TENANT_MARKETPLACE_OBLIGATIONS";

/// Pure runtime environment metadata injected from the composition root (`0% I/O`).
#[derive(Debug, Clone, Default)]
pub struct DeploymentRuntimeContext {
    pub env_mode_override: Option<DeploymentMode>,
    pub setup_token_sha256: Option<String>,
    pub sqlite_durable: bool,
    pub internal_secret_configured: bool,
    pub stripe_external_configured: bool,
}

/// Top-level deployment topology chosen on initial installation or pinned via `MEOW96_DEPLOYMENT_MODE`.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DeploymentMode {
    /// One operator, one storefront (`max_tenants = 1`). Recommended default for solo store owners
    /// and developers: zero third-party seller onboarding or multi-seller chargeback exposure.
    #[default]
    SingleTenant,
    /// Marketplace / SaaS platform hosting multiple isolated storefronts (up to `4,096` tenants).
    /// Requires explicit acknowledgement of Project Breakwater `$0` defaults, Connect liability,
    /// KYC/KYB, dispute handling, and compliance obligations.
    MultiTenant,
}

impl DeploymentMode {
    pub fn parse_env(raw: &str) -> Result<Self, CommerceError> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "single" | "single_tenant" | "single-tenant" | "store" => Ok(Self::SingleTenant),
            "multi" | "multi_tenant" | "multi-tenant" | "marketplace" => Ok(Self::MultiTenant),
            other => Err(CommerceError::BadRequest(format!(
                "invalid MEOW96_DEPLOYMENT_MODE '{other}': expected 'single_tenant' or 'multi_tenant'"
            ))),
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::SingleTenant => "single_tenant",
            Self::MultiTenant => "multi_tenant",
        }
    }

    pub fn required_acknowledgement_phrase(self) -> &'static str {
        match self {
            Self::SingleTenant => SINGLE_TENANT_ACK_PHRASE,
            Self::MultiTenant => MULTI_TENANT_ACK_PHRASE,
        }
    }
}

/// Persisted WordPress-style installation lock & mode state.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeploymentInstallationState {
    pub installed: bool,
    pub mode: DeploymentMode,
    pub site_name: String,
    pub primary_tenant_id: Option<String>,
    pub primary_store_slug: Option<String>,
    pub admin_user_id: Option<String>,
    pub admin_email: Option<String>,
    pub obligations_acknowledged: bool,
    pub acknowledgement_phrase: Option<String>,
    pub acknowledged_at: Option<DateTime<Utc>>,
    pub installed_at: Option<DateTime<Utc>>,
    pub version: u64,
}

impl Default for DeploymentInstallationState {
    fn default() -> Self {
        Self {
            installed: false,
            mode: DeploymentMode::SingleTenant,
            site_name: "MEOW96 Store".to_string(),
            primary_tenant_id: None,
            primary_store_slug: None,
            admin_user_id: None,
            admin_email: None,
            obligations_acknowledged: false,
            acknowledgement_phrase: None,
            acknowledged_at: None,
            installed_at: None,
            version: 0,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PreflightStatus {
    Ok,
    Warning,
    ActionRequired,
}

/// Single runtime readiness check shown during the WordPress-style pre-install screen.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeploymentPreflightCheck {
    pub name: String,
    pub status: PreflightStatus,
    pub detail: String,
    pub remediation: Option<String>,
}

/// Plain-English disclosure of operator obligations and liability for each deployment mode.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OperatorObligationDisclosure {
    pub mode: DeploymentMode,
    pub title: String,
    pub recommended_for: String,
    pub payment_liability_summary: String,
    pub obligations: Vec<String>,
    pub deployment_notes: Vec<String>,
    pub required_acknowledgement_phrase: String,
}

/// Public, secret-free setup status returned by `GET /api/v1/setup/status`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SetupStatusResponse {
    pub installed: bool,
    pub mode: DeploymentMode,
    pub mode_locked_by_env: bool,
    pub setup_token_required: bool,
    pub site_name: String,
    pub primary_tenant_id: Option<String>,
    pub primary_store_slug: Option<String>,
    pub tenant_count: usize,
    pub allow_additional_tenants: bool,
    pub live_payments_default_budget_minor: i64,
    pub preflight: Vec<DeploymentPreflightCheck>,
    pub mode_disclosures: Vec<OperatorObligationDisclosure>,
}

/// First-run WordPress-style installation payload (`POST /api/v1/setup/initialize`).
#[derive(Debug, Clone, Deserialize)]
pub struct InitializeDeploymentInput {
    pub mode: DeploymentMode,
    pub site_name: String,
    pub primary_store_slug: String,
    pub primary_store_name: String,
    #[serde(default = "default_usd_currency")]
    pub default_currency: String,
    #[serde(default = "default_admin_user_id")]
    pub admin_user_id: String,
    pub admin_email: String,
    pub acknowledgement_phrase: String,
    #[serde(default)]
    pub setup_token: Option<String>,
    #[serde(default)]
    pub blueprint_id: Option<String>,
}

fn default_usd_currency() -> String {
    "USD".to_string()
}

fn default_admin_user_id() -> String {
    "admin".to_string()
}

/// One-time setup completion receipt (Bearer tokens are shown ONCE and stored hashed at rest).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InitializeDeploymentOutcome {
    pub installation: DeploymentInstallationState,
    pub primary_tenant_id: String,
    pub primary_store_slug: String,
    pub admin_bearer_token: String,
    pub store_owner_bearer_token: String,
    #[serde(default)]
    pub blueprint_applied: Option<ApplyBlueprintOutcome>,
    pub next_steps: Vec<String>,
}

/// Controlled `PlatformAdmin` mode transition payload (`PUT /api/v1/setup/mode`).
#[derive(Debug, Clone, Deserialize)]
pub struct UpdateDeploymentModeInput {
    pub mode: DeploymentMode,
    pub acknowledgement_phrase: String,
    pub reason: String,
}

/// One of the Four Freedoms of Sovereign Commerce (the commerce counterpart to open software freedoms).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CommerceFreedom {
    pub code: String,
    pub title: String,
    pub guarantee: String,
    pub enforcement: String,
}

/// Public, secret-free Ecosystem, Site Health & `.org` <-> `.com` Portability Manifest.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PortabilityManifest {
    pub kernel: String,
    pub version: String,
    pub license: String,
    pub deployment_mode: DeploymentMode,
    pub installed: bool,
    pub sqlite_durable: bool,
    pub snapshot_schema_version: u32,
    pub portability_guarantee: String,
    pub inventory_conservation_healthy: bool,
    pub tenant_count: usize,
    pub checkout_express_reserve_slots: u32,
    pub four_commerce_freedoms: Vec<CommerceFreedom>,
    pub preflight: Vec<DeploymentPreflightCheck>,
}

/// Zero-mutation dry-run verification report for a SHA-256-sealed Snapshot v4 bundle.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PortabilityVerifyReport {
    pub schema_version: u32,
    pub checksum_valid: bool,
    pub sha256_checksum: String,
    pub payload_bytes: usize,
    pub ready_to_import: bool,
    pub deployment_mode: Option<DeploymentMode>,
    pub tenants_count: usize,
    pub products_count: usize,
    pub stock_buckets_count: usize,
    pub orders_count: usize,
    pub journal_entries_count: usize,
}

/// Post-import portability outcome proving conservation after restoring a portable bundle.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PortabilityImportOutcome {
    pub schema_version: u32,
    pub sha256_checksum: String,
    pub tenants_restored: usize,
    pub products_restored: usize,
    pub stock_buckets_restored: usize,
    pub orders_restored: usize,
    pub journal_entries_restored: usize,
    pub inventory_conservation_healthy: bool,
}

/// Reserved top-level route and infrastructure slugs forbidden as store slugs.
pub const RESERVED_STORE_SLUGS: &[&str] = &[
    "admin",
    "api",
    "assets",
    "auth",
    "cloud",
    "console",
    "discover",
    "extend",
    "galx",
    "healthz",
    "metrics",
    "migrate",
    "onboarding",
    "open-source",
    "play",
    "playground",
    "portal",
    "pricing",
    "setup",
    "static",
    "store",
    "stores",
    "templates",
    "v1",
];

/// Validates a URL-safe storefront slug (`2..=64` chars of `[a-z0-9-]`, no leading/trailing `-`,
/// and not colliding with reserved system/platform routes).
pub fn validate_store_slug(raw: &str) -> Result<String, CommerceError> {
    let slug = raw.trim().to_ascii_lowercase();
    let valid = (2..=64).contains(&slug.len())
        && !slug.starts_with('-')
        && !slug.ends_with('-')
        && !slug.contains("--")
        && slug
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
    if !valid {
        return Err(CommerceError::BadRequest(
            "primary_store_slug must be 2-64 lowercase alphanumeric/hyphen chars (e.g. 'my-shop')"
                .to_string(),
        ));
    }
    if RESERVED_STORE_SLUGS.contains(&slug.as_str()) {
        return Err(CommerceError::BadRequest(format!(
            "primary_store_slug '{slug}' is reserved for system routes; choose a storefront slug"
        )));
    }
    Ok(slug)
}

/// Returns the Four Freedoms of Sovereign Commerce encoded in the MEOW96 `.org` + `.com` contract.
pub fn build_four_commerce_freedoms() -> Vec<CommerceFreedom> {
    vec![
        CommerceFreedom {
            code: "F0_RUN_ZERO_RENT".to_string(),
            title: "Freedom to Run at 0% Platform Rent".to_string(),
            guarantee: "Self-host the full 18 MB Apache-2.0 commerce kernel on your own hardware or cloud with zero feature paywalls and zero GMV commission.".to_string(),
            enforcement: "Apache-2.0 license + Single-Tenant default mode (0 bps platform fee)".to_string(),
        },
        CommerceFreedom {
            code: "F1_PROVE_EVERY_CENT".to_string(),
            title: "Freedom to Inspect & Mathematically Prove Every Cent".to_string(),
            guarantee: "Verify inventory conservation (on_hand == available + reserved), Hamilton 0-cent penny-drift splits, and the SHA-256 double-entry ledger on demand.".to_string(),
            enforcement: "64-stripe Inventory Conservation + SHA-256 hash-chained JournalEntry books".to_string(),
        },
        CommerceFreedom {
            code: "F2_EXTEND_SAFELY".to_string(),
            title: "Freedom to Extend Without Compromising Checkout".to_string(),
            guarantee: "Install capability-scoped themes and creator extensions inside a strictly quarantined subsystem that cannot touch checkout locks, stock stripes, or payment rails.".to_string(),
            enforcement: "5-Zone Joyzoning + /api/v1/extensions/* zero-kernel-coupling quarantine".to_string(),
        },
        CommerceFreedom {
            code: "F3_PORTABLE_EXIT".to_string(),
            title: "Freedom to Move Between Self-Hosted (.org) and Managed Cloud (.com)".to_string(),
            guarantee: "Export, dry-run verify, and atomically import your entire store state in a SHA-256-sealed Snapshot v4 bundle with zero vendor lock-in.".to_string(),
            enforcement: "/api/v1/portability/{manifest,export,verify,import} with constant-time SHA-256 checks".to_string(),
        },
    ]
}

/// Returns transparent, plain-English operator obligation disclosures for both deployment modes.
pub fn build_mode_disclosures() -> Vec<OperatorObligationDisclosure> {
    vec![
        OperatorObligationDisclosure {
            mode: DeploymentMode::SingleTenant,
            title: "Single-Tenant Storefront (Recommended Default)".to_string(),
            recommended_for:
                "Solo founders, brands, creators, and developers deploying one dedicated store."
                    .to_string(),
            payment_liability_summary:
                "You sell only your own products on your own merchant account. Zero third-party seller onboarding and zero multi-seller Connect chargeback cross-contamination."
                    .to_string(),
            obligations: vec![
                "You are Merchant of Record for your own storefront's orders, refunds, sales tax/VAT filings, and customer disputes.".to_string(),
                "Configure MEOW96_SQLITE_PATH on persistent storage and maintain encrypted backups before accepting live orders.".to_string(),
                "Protect your one-time PlatformAdmin and StoreOwner Bearer tokens; they are stored as SHA-256 hashes and cannot be recovered if lost.".to_string(),
                "Terminate TLS (HTTPS) in front of MEOW96 and set MEOW96_INTERNAL_SECRET (>= 16 chars) on any non-loopback deployment.".to_string(),
            ],
            deployment_notes: vec![
                "Locks the tenant registry to 1 primary store (`POST /api/v1/tenants` returns 403 for additional stores).".to_string(),
                "Project Breakwater keeps live payments OFF ($0 default allowance) until you explicitly activate a funded pilot or switch out of sandbox.".to_string(),
                "You can intentionally upgrade to Multi-Tenant later as PlatformAdmin via PUT /api/v1/setup/mode.".to_string(),
            ],
            required_acknowledgement_phrase: SINGLE_TENANT_ACK_PHRASE.to_string(),
        },
        OperatorObligationDisclosure {
            mode: DeploymentMode::MultiTenant,
            title: "Multi-Tenant Marketplace / SaaS Platform".to_string(),
            recommended_for:
                "Platform operators hosting multiple independent sellers with formal underwriting, compliance, and risk operations."
                    .to_string(),
            payment_liability_summary:
                "Hosting third-party sellers introduces card-testing, chargeback, and regulatory risk. MEOW96 enforces Project Breakwater ($0 default live allowance), bans legacy type=express accounts, and requires either Stripe-confirmed Direct Charges (controller[losses][payments]=stripe) or an explicitly funded Destination pilot with Iron Citadel v4 reserves."
                    .to_string(),
            obligations: vec![
                "Live seller payments default to $0 (OFF); Stripe Connect onboarding alone NEVER authorizes a seller to process real card money.".to_string(),
                "You must verify every seller manually (or obtain written Stripe confirmation of controller.losses.payments = \"stripe\" for Direct Charges) before granting live capabilities.".to_string(),
                "You remain responsible for platform compliance (KYC/KYB, prohibited-goods enforcement, sanctions screening, Visa/Mastercard VAMP monitoring, and tax reporting such as 1099-K/DAC7).".to_string(),
                "Production live keys (sk_live_*) MUST run with MEOW96_SQLITE_PATH (durable WAL) and MEOW96_INTERNAL_SECRET (>= 16 chars) on non-loopback binds.".to_string(),
                "Keep /api/v1/webhooks/payments and /api/v1/webhooks/breakwater reachable even during global stops so disputes, refunds, and 1-strike auto-quarantine stay active.".to_string(),
            ],
            deployment_notes: vec![
                "Permits creating up to 4,096 isolated tenants via PlatformAdmin POST /api/v1/tenants.".to_string(),
                "Enforces Iron Citadel v4 defaults ($49 opening fee receipt, $0.20 listing/relist fee, 28% probationary fee, 75% 120-day reserve, 45-day payout hold, 3-SKU unverified Live cap).".to_string(),
                "Cannot be downgraded to Single-Tenant while more than 1 tenant exists.".to_string(),
            ],
            required_acknowledgement_phrase: MULTI_TENANT_ACK_PHRASE.to_string(),
        },
    ]
}
