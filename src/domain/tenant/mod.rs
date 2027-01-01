// [LAYER: DOMAIN]
//! Multi-Tenant Isolation, Quotas, Quarantine State, and Role-Based Access Control (0% I/O).

pub mod billing;
pub mod blueprints;
pub mod deployment;
pub use billing::{CommercePlanTier, SubscriptionStatus, TenantBillingProfile};
pub use blueprints::{
    catalog_commerce_blueprints, find_commerce_blueprint, materialize_blueprint_product,
    materialize_blueprint_promo, ApplyBlueprintOutcome, BlueprintProductSeed, BlueprintPromoSeed,
    BlueprintVariantSeed, CommerceBlueprint, BLUEPRINT_SCHEMA_VERSION,
};
pub use deployment::{
    build_four_commerce_freedoms, build_mode_disclosures, validate_store_slug, CommerceFreedom,
    DeploymentInstallationState, DeploymentMode, DeploymentPreflightCheck,
    DeploymentRuntimeContext, InitializeDeploymentInput, InitializeDeploymentOutcome,
    OperatorObligationDisclosure, PortabilityImportOutcome, PortabilityManifest,
    PortabilityVerifyReport, PreflightStatus, SetupStatusResponse, UpdateDeploymentModeInput,
    MULTI_TENANT_ACK_PHRASE, RESERVED_STORE_SLUGS, SINGLE_TENANT_ACK_PHRASE,
};

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::money::{CurrencyCode, TaxRule};
use crate::domain::CommerceError;

/// Tenant lifecycle state controlling admission and isolation fencing.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TenantStatus {
    #[default]
    Active,
    Throttled,
    Quarantined,
    Suspended,
}

/// Hard per-tenant resource quotas preventing noisy-neighbor exhaustion.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TenantQuota {
    pub max_products: usize,
    pub max_warehouses: usize,
    pub max_active_carts: usize,
    pub max_concurrent_checkouts: u32,
    pub max_promotions: usize,
}

impl Default for TenantQuota {
    fn default() -> Self {
        Self {
            max_products: 5_000,
            max_warehouses: 32,
            max_active_carts: 10_000,
            max_concurrent_checkouts: 8,
            max_promotions: 256,
        }
    }
}

/// Authoritative multi-tenant store configuration.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Tenant {
    pub tenant_id: String,
    pub slug: String,
    pub display_name: String,
    pub default_currency: CurrencyCode,
    pub default_tax_bps: i64,
    pub tax_rules: Vec<TaxRule>,
    pub shipping_taxable: bool,
    pub platform_fee_bps: i64,
    pub webhook_secret: String,
    pub status: TenantStatus,
    pub quarantine_reason: Option<String>,
    pub quota: TenantQuota,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

impl Tenant {
    pub fn tax_policy(&self) -> crate::domain::money::TaxPolicy {
        crate::domain::money::TaxPolicy {
            default_rate_bps: self.default_tax_bps,
            shipping_taxable: self.shipping_taxable,
            rules: self.tax_rules.clone(),
        }
    }
}

/// Alias kept for backwards compatibility with earlier docs.
pub type TenantRecord = Tenant;

/// Role inside a tenant namespace.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TenantRole {
    PlatformAdmin,
    TenantOwner,
    TenantStaff,
    Customer,
    Guest,
}

impl TenantRole {
    pub fn is_staff(self) -> bool {
        matches!(
            self,
            Self::PlatformAdmin | Self::TenantOwner | Self::TenantStaff
        )
    }
}

/// Fine-grained commerce permission tokens.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Permission {
    CatalogWrite,
    InventoryWrite,
    PromotionsWrite,
    OrdersReadAll,
    OrdersWrite,
    RefundsWrite,
    LedgerRead,
    TenantAdmin,
    PlatformOps,
}

/// Authenticated request principal strictly pinned to a single tenant namespace (unless PlatformAdmin).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Principal {
    pub tenant_id: String,
    pub user_id: String,
    pub email: Option<String>,
    pub role: TenantRole,
    pub segment: Option<String>,
}

pub type AuthPrincipal = Principal;

/// Enforces tenant boundary pinning and RBAC permission checks.
pub fn authorize(
    principal: &Principal,
    target_tenant_id: &str,
    perm: Permission,
) -> Result<(), CommerceError> {
    if principal.role != TenantRole::PlatformAdmin && principal.tenant_id != target_tenant_id {
        return Err(CommerceError::CrossTenantViolation {
            expected: target_tenant_id.to_string(),
            actual: principal.tenant_id.clone(),
        });
    }
    let allowed = match principal.role {
        TenantRole::PlatformAdmin => true,
        TenantRole::TenantOwner => perm != Permission::PlatformOps,
        TenantRole::TenantStaff => matches!(
            perm,
            Permission::CatalogWrite
                | Permission::InventoryWrite
                | Permission::PromotionsWrite
                | Permission::OrdersReadAll
                | Permission::OrdersWrite
                | Permission::RefundsWrite
                | Permission::LedgerRead
        ),
        TenantRole::Customer | TenantRole::Guest => false,
    };
    if !allowed {
        return Err(CommerceError::Forbidden(format!(
            "role {:?} lacks permission {:?}",
            principal.role, perm
        )));
    }
    Ok(())
}

/// Rejects mutations against quarantined or suspended tenants before consuming scarce capacity.
pub fn enforce_tenant_active(tenant: &Tenant) -> Result<(), CommerceError> {
    match tenant.status {
        TenantStatus::Active | TenantStatus::Throttled => Ok(()),
        TenantStatus::Quarantined => Err(CommerceError::TenantQuarantined {
            tenant_id: tenant.tenant_id.clone(),
            reason: tenant
                .quarantine_reason
                .clone()
                .unwrap_or_else(|| "quarantined by platform policy".to_string()),
        }),
        TenantStatus::Suspended => Err(CommerceError::Forbidden(format!(
            "tenant '{}' is suspended",
            tenant.tenant_id
        ))),
    }
}
