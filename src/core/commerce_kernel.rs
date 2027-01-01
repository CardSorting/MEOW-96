// [LAYER: CORE]
//! Multi-Tenant `CommerceKernel` Orchestrator — Tenant, Catalog, Inventory, Orders & Diagnostics
//! (strictly decoupled from concrete `infrastructure` via `domain::interfaces::I*` traits).

use std::collections::{HashMap, VecDeque};
use std::sync::Arc;

use chrono::Utc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::core::bulkhead::WorkloadIsolationEngine;
use crate::core::checkout_admission::CheckoutAdmissionCoordinator;
use crate::core::single_flight::AsyncSingleFlight;
use crate::core::sweeper::{RuntimeSweeper, SweepReport};
use crate::core::work_coordinator::EndpointWorkCoordinator;
use crate::domain::breakwater::{PaymentExecutionMode, SuspensionScope};
use crate::domain::cart::Cart;
use crate::domain::catalog::Product;
use crate::domain::checkout::CheckoutAdmissionSnapshot;
use crate::domain::error::CommerceError;
use crate::domain::interfaces::{
    IBreakwaterStore, ICartStore, ICatalogStore, IDurableSnapshotStore, IGovernanceAuditor,
    IInventoryStore, ILedgerStore, IOpsStore, IOrderStore, IPaymentGateway, IPromotionStore,
    ITenantStore,
};
use crate::domain::inventory::{ConservationReport, SkuKey, StockBucket};
use crate::domain::ledger::{JournalEntry, LedgerVerificationReport};
use crate::domain::money::{
    default_fee_schedule, CommercialFeeSchedule, CurrencyCode, SalesChannel, TaxRule,
};
use crate::domain::order::{FulfillmentStatus, Order, RefundLineItemRequest, ShippingAddress};
use crate::domain::payment::{PaymentIntentRecord, PaymentRail};
use crate::domain::promotion::Promotion;
use crate::domain::security::{EconomicContainmentPolicy, UpdateContainmentRequest};
use crate::domain::tenant::{
    authorize, enforce_tenant_active, DeploymentRuntimeContext, Permission, Principal, Tenant,
    TenantQuota, TenantStatus,
};
use crate::domain::workload::{EndpointWorkReconciliation, LaneSaturationSnapshot};
use crate::plumbing::sync::{SharedState, SlidingWindowRateLimiter, StripedLocks};

pub struct CommerceKernelDeps {
    pub tenants: Arc<dyn ITenantStore>,
    pub catalog: Arc<dyn ICatalogStore>,
    pub inventory: Arc<dyn IInventoryStore>,
    pub carts: Arc<dyn ICartStore>,
    pub promotions: Arc<dyn IPromotionStore>,
    pub orders: Arc<dyn IOrderStore>,
    pub ledger: Arc<dyn ILedgerStore>,
    pub ops: Arc<dyn IOpsStore>,
    pub breakwater: Arc<dyn IBreakwaterStore>,
    pub default_execution_mode: PaymentExecutionMode,
    pub deployment_ctx: DeploymentRuntimeContext,
    pub gateways: HashMap<PaymentRail, Arc<dyn IPaymentGateway>>,
    pub admission: CheckoutAdmissionCoordinator,
    pub isolation: WorkloadIsolationEngine,
    pub work_coordinator: EndpointWorkCoordinator,
    pub rate_limiter: Arc<SlidingWindowRateLimiter>,
    pub governance: Arc<dyn IGovernanceAuditor>,
    pub snapshot_store: Option<Arc<dyn IDurableSnapshotStore>>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateTenantInput {
    pub tenant_id: String,
    pub slug: String,
    pub display_name: String,
    #[serde(default = "default_usd")]
    pub default_currency: String,
    #[serde(default = "default_tax_bps")]
    pub default_tax_bps: i64,
    #[serde(default)]
    pub tax_rules: Vec<TaxRule>,
    #[serde(default)]
    pub shipping_taxable: bool,
    #[serde(default = "default_platform_fee_bps")]
    pub platform_fee_bps: i64,
    #[serde(default)]
    pub webhook_secret: Option<String>,
    #[serde(default)]
    pub quota: Option<TenantQuota>,
}

fn default_usd() -> String {
    "USD".to_string()
}
fn default_tax_bps() -> i64 {
    825
}
fn default_platform_fee_bps() -> i64 {
    250
}

#[derive(Debug, Clone, Deserialize)]
pub struct AddCartItemInput {
    pub product_id: String,
    #[serde(default)]
    pub variant_id: Option<String>,
    pub quantity: i64,
    #[serde(default = "default_storefront")]
    pub storefront_id: String,
    #[serde(default = "default_market")]
    pub market: String,
    #[serde(default)]
    pub currency: Option<String>,
    #[serde(default)]
    pub expected_version: Option<u64>,
}

fn default_storefront() -> String {
    "web".to_string()
}
fn default_market() -> String {
    "US".to_string()
}

#[derive(Debug, Clone, Deserialize)]
pub struct SyncCartLineInput {
    pub product_id: String,
    #[serde(default)]
    pub variant_id: Option<String>,
    pub quantity: i64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SyncCartInput {
    pub items: Vec<SyncCartLineInput>,
    #[serde(default)]
    pub promo_codes: Vec<String>,
    #[serde(default = "default_storefront")]
    pub storefront_id: String,
    #[serde(default = "default_market")]
    pub market: String,
    #[serde(default)]
    pub currency: Option<String>,
    #[serde(default)]
    pub expected_version: Option<u64>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CheckoutInput {
    pub idempotency_key: String,
    #[serde(default = "default_warehouse")]
    pub warehouse_id: String,
    #[serde(default = "default_storefront")]
    pub storefront_id: String,
    #[serde(default = "default_market")]
    pub market: String,
    #[serde(default)]
    pub customer_email: Option<String>,
    #[serde(default)]
    pub promo_codes: Vec<String>,
    #[serde(default)]
    pub shipping_minor: i64,
    #[serde(default)]
    pub shipping_address: Option<ShippingAddress>,
    #[serde(default)]
    pub payment_rail: PaymentRail,
    #[serde(default)]
    pub payment_intent_id: Option<String>,
    #[serde(default)]
    pub simulate_payment_timeout: bool,
    #[serde(default)]
    pub sales_channel: SalesChannel,
}

fn default_warehouse() -> String {
    "wh_primary".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CheckoutOutcome {
    pub order: Order,
    pub replayed: bool,
    pub ambiguous: bool,
    pub hold_ids: Vec<String>,
    pub tracking_token: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct RefundInput {
    pub idempotency_key: String,
    #[serde(default)]
    pub lines: Vec<RefundLineItemRequest>,
    #[serde(default)]
    pub amount_minor: Option<i64>,
    #[serde(default = "default_refund_reason")]
    pub reason: String,
    #[serde(default)]
    pub restock: bool,
    #[serde(default)]
    pub to_store_credit: bool,
}

fn default_refund_reason() -> String {
    "customer_request".to_string()
}

#[derive(Debug, Clone, Serialize)]
pub struct KernelDiagnosticsSnapshot {
    pub lanes: Vec<LaneSaturationSnapshot>,
    pub checkout_admission: CheckoutAdmissionSnapshot,
    pub work_reconciliation: EndpointWorkReconciliation,
    pub inventory_conservation: ConservationReport,
    pub cart_store: serde_json::Value,
    pub rate_limiter_keys: usize,
    pub active_single_flights: usize,
}

/// Bounded FIFO map tracking active inventory holds for ambiguous pending orders (`MAX = 16,384`).
#[derive(Debug, Default)]
pub(crate) struct BoundedOrderHoldMap {
    map: HashMap<String, Vec<String>>,
    order: VecDeque<String>,
}

impl BoundedOrderHoldMap {
    const MAX_ENTRIES: usize = 16_384;

    pub(crate) fn insert(&mut self, order_id: String, holds: Vec<String>) {
        if !self.map.contains_key(&order_id) {
            while self.map.len() >= Self::MAX_ENTRIES {
                if let Some(evict) = self.order.pop_front() {
                    self.map.remove(&evict);
                } else {
                    break;
                }
            }
            if self.order.len() > Self::MAX_ENTRIES.saturating_mul(2) {
                let map = &self.map;
                self.order.retain(|k| map.contains_key(k));
            }
            self.order.push_back(order_id.clone());
        }
        self.map.insert(order_id, holds);
    }

    pub(crate) fn remove(&mut self, order_id: &str) -> Option<Vec<String>> {
        let removed = self.map.remove(order_id);
        if removed.is_some() && self.order.len() > self.map.len().saturating_mul(2).max(256) {
            let map = &self.map;
            self.order.retain(|k| map.contains_key(k));
        }
        removed
    }
}

/// Core multi-tenant commerce engine coordinating domain invariants and `I*` stores.
#[derive(Clone)]
pub struct CommerceKernel {
    pub(crate) tenants: Arc<dyn ITenantStore>,
    pub(crate) catalog: Arc<dyn ICatalogStore>,
    pub(crate) inventory: Arc<dyn IInventoryStore>,
    pub(crate) carts: Arc<dyn ICartStore>,
    pub(crate) promotions: Arc<dyn IPromotionStore>,
    pub(crate) orders: Arc<dyn IOrderStore>,
    pub(crate) ledger: Arc<dyn ILedgerStore>,
    pub(crate) ops: Arc<dyn IOpsStore>,
    pub(crate) breakwater: Arc<dyn IBreakwaterStore>,
    pub(crate) default_execution_mode: PaymentExecutionMode,
    pub(crate) deployment_ctx: DeploymentRuntimeContext,
    pub(crate) gateways: Arc<HashMap<PaymentRail, Arc<dyn IPaymentGateway>>>,
    pub(crate) admission: CheckoutAdmissionCoordinator,
    pub(crate) isolation: WorkloadIsolationEngine,
    pub(crate) work_coordinator: EndpointWorkCoordinator,
    pub(crate) rate_limiter: Arc<SlidingWindowRateLimiter>,
    governance: Arc<dyn IGovernanceAuditor>,
    pub(crate) snapshot_store: Option<Arc<dyn IDurableSnapshotStore>>,
    sweeper: RuntimeSweeper,
    pub(crate) cart_read_flight: AsyncSingleFlight<Cart, CommerceError>,
    pub(crate) active_holds_by_order: Arc<parking_lot::Mutex<BoundedOrderHoldMap>>,
    pub(crate) money_locks: Arc<StripedLocks<64>>,
    pub(crate) containment: SharedState<EconomicContainmentPolicy>,
}

impl CommerceKernel {
    pub fn new(deps: CommerceKernelDeps) -> Self {
        let sweeper = RuntimeSweeper::new(
            Arc::clone(&deps.inventory),
            Arc::clone(&deps.carts),
            Arc::clone(&deps.rate_limiter),
        );
        Self {
            tenants: deps.tenants,
            catalog: deps.catalog,
            inventory: deps.inventory,
            carts: deps.carts,
            promotions: deps.promotions,
            orders: deps.orders,
            ledger: deps.ledger,
            ops: deps.ops,
            breakwater: deps.breakwater,
            default_execution_mode: deps.default_execution_mode,
            deployment_ctx: deps.deployment_ctx,
            gateways: Arc::new(deps.gateways),
            admission: deps.admission,
            isolation: deps.isolation,
            work_coordinator: deps.work_coordinator,
            rate_limiter: deps.rate_limiter,
            governance: deps.governance,
            snapshot_store: deps.snapshot_store,
            sweeper,
            cart_read_flight: AsyncSingleFlight::new(),
            active_holds_by_order: Arc::new(
                parking_lot::Mutex::new(BoundedOrderHoldMap::default()),
            ),
            money_locks: Arc::new(StripedLocks::new()),
            containment: SharedState::default(),
        }
    }

    pub fn get_containment_policy(&self) -> EconomicContainmentPolicy {
        self.containment.read().clone()
    }

    pub fn breakwater_store(&self) -> &Arc<dyn IBreakwaterStore> {
        &self.breakwater
    }

    pub fn default_execution_mode(&self) -> PaymentExecutionMode {
        self.default_execution_mode
    }

    pub fn update_containment_policy(
        &self,
        principal: &Principal,
        req: UpdateContainmentRequest,
    ) -> Result<EconomicContainmentPolicy, CommerceError> {
        authorize(principal, &principal.tenant_id, Permission::PlatformOps)?;
        let mut guard = self.containment.write();
        guard.apply_update(req, &principal.user_id)?;
        Ok(guard.clone())
    }

    pub fn get_fee_schedule(
        &self,
        tenant_id: &str,
    ) -> Result<CommercialFeeSchedule, CommerceError> {
        let tenant = self.tenants.get_tenant(tenant_id)?;
        Ok(default_fee_schedule(tenant.platform_fee_bps))
    }

    pub fn isolation(&self) -> &WorkloadIsolationEngine {
        &self.isolation
    }

    pub fn admission(&self) -> &CheckoutAdmissionCoordinator {
        &self.admission
    }

    pub fn work_coordinator(&self) -> &EndpointWorkCoordinator {
        &self.work_coordinator
    }

    pub fn rate_limiter(&self) -> &SlidingWindowRateLimiter {
        &self.rate_limiter
    }

    pub fn register_token(&self, token: &str, principal: Principal) {
        self.tenants.register_token(token, principal);
    }

    pub fn resolve_token(&self, token: &str) -> Option<Principal> {
        self.tenants.resolve_token(token)
    }

    pub fn create_tenant(&self, input: CreateTenantInput) -> Result<Tenant, CommerceError> {
        self.enforce_tenant_creation_mode_policy()?;
        let currency = CurrencyCode::parse(&input.default_currency)?;
        let now = Utc::now();
        let tenant = Tenant {
            tenant_id: input.tenant_id,
            slug: input.slug,
            display_name: input.display_name,
            default_currency: currency,
            default_tax_bps: input.default_tax_bps.clamp(0, 3_000),
            tax_rules: input.tax_rules,
            shipping_taxable: input.shipping_taxable,
            platform_fee_bps: input.platform_fee_bps.clamp(0, 5_000),
            webhook_secret: input
                .webhook_secret
                .filter(|s| !s.trim().is_empty())
                .unwrap_or_else(|| format!("whsec_{}", Uuid::new_v4().simple())),
            status: TenantStatus::Active,
            quarantine_reason: None,
            quota: input.quota.unwrap_or_default(),
            created_at: now,
            updated_at: now,
        };
        self.tenants.create_tenant(tenant)
    }

    pub fn get_tenant(&self, tenant_id: &str) -> Result<Tenant, CommerceError> {
        self.tenants.get_tenant(tenant_id)
    }

    pub fn get_tenant_by_slug(&self, slug: &str) -> Result<Tenant, CommerceError> {
        self.tenants.get_tenant_by_slug(slug)
    }

    pub fn list_tenants(&self) -> Vec<Tenant> {
        self.tenants.list_tenants()
    }

    pub fn set_tenant_status(
        &self,
        principal: &Principal,
        tenant_id: &str,
        status: TenantStatus,
        reason: Option<String>,
    ) -> Result<Tenant, CommerceError> {
        authorize(principal, tenant_id, Permission::PlatformOps)?;
        let updated = self
            .tenants
            .set_tenant_status(tenant_id, status, reason.clone())?;
        if matches!(status, TenantStatus::Quarantined | TenantStatus::Suspended) {
            let _ = self.execute_scope_suspension(
                SuspensionScope::Seller(tenant_id.to_string()),
                &principal.user_id,
                reason
                    .as_deref()
                    .unwrap_or("tenant_status_suspended_or_quarantined"),
            );
        }
        Ok(updated)
    }

    pub fn upsert_product(
        &self,
        principal: &Principal,
        product: Product,
    ) -> Result<Product, CommerceError> {
        authorize(principal, &product.tenant_id, Permission::CatalogWrite)?;
        let tenant = self.tenants.get_tenant(&product.tenant_id)?;
        enforce_tenant_active(&tenant)?;
        let prior = self
            .catalog
            .get_product(&product.tenant_id, &product.product_id)
            .ok();
        if prior.is_none()
            && self.catalog.count_products(&product.tenant_id) >= tenant.quota.max_products
        {
            return Err(CommerceError::Conflict(format!(
                "tenant '{}' reached product quota ({})",
                tenant.tenant_id, tenant.quota.max_products
            )));
        }
        // Iron Citadel v4 Unverified Catalog Spam Cap: in Live mode, sellers without
        // operator live approval are capped at `max_free_listings_per_unverified_seller` (default 3).
        if prior.is_none()
            && self.default_execution_mode == PaymentExecutionMode::Live
            && principal.role != crate::domain::tenant::TenantRole::PlatformAdmin
        {
            let is_live_approved = self
                .breakwater
                .get_merchant_auth(&product.tenant_id)
                .ok()
                .flatten()
                .is_some_and(|a| a.is_live_eligible());
            if !is_live_approved {
                let cap = self
                    .breakwater
                    .get_policy()
                    .map(|p| p.risk_economics.max_free_listings_per_unverified_seller)
                    .unwrap_or(3)
                    .max(1);
                if self.catalog.count_products(&product.tenant_id) >= cap {
                    return Err(CommerceError::Forbidden(format!(
                        "unverified_listing_cap_reached: unapproved live sellers are capped at {cap} listings until operator approval"
                    )));
                }
            }
        }
        let saved = self.catalog.upsert_product(product)?;
        if let Some(prev) = prior {
            let variant_prices_changed = prev.variants.len() != saved.variants.len()
                || prev
                    .variants
                    .iter()
                    .zip(saved.variants.iter())
                    .any(|(a, b)| a.price_minor != b.price_minor || a.variant_id != b.variant_id);
            let material_change = prev.base_price_minor != saved.base_price_minor
                || prev.currency != saved.currency
                || prev.active != saved.active
                || variant_prices_changed;
            if material_change {
                let _ = self.breakwater.invalidate_merchant_approval(
                    &saved.tenant_id,
                    &format!("material_product_change:{}", saved.product_id),
                    &principal.user_id,
                );
            }
        }
        Ok(saved)
    }

    pub fn list_products(&self, tenant_id: &str) -> Result<Vec<Product>, CommerceError> {
        let _ = self.tenants.get_tenant(tenant_id)?;
        Ok(self.catalog.list_products(tenant_id))
    }

    pub fn set_stock(
        &self,
        principal: &Principal,
        key: SkuKey,
        on_hand: i64,
    ) -> Result<StockBucket, CommerceError> {
        authorize(principal, &key.tenant_id, Permission::InventoryWrite)?;
        let tenant = self.tenants.get_tenant(&key.tenant_id)?;
        enforce_tenant_active(&tenant)?;
        self.inventory.set_stock(key, on_hand, &principal.user_id)
    }

    pub fn get_stock_bucket(&self, key: &SkuKey) -> Option<StockBucket> {
        self.inventory.get_bucket(key)
    }

    pub fn transfer_stock(
        &self,
        principal: &Principal,
        from: &SkuKey,
        to: &SkuKey,
        quantity: i64,
    ) -> Result<(StockBucket, StockBucket), CommerceError> {
        if from.tenant_id != to.tenant_id {
            return Err(CommerceError::CrossTenantViolation {
                expected: from.tenant_id.clone(),
                actual: to.tenant_id.clone(),
            });
        }
        authorize(principal, &from.tenant_id, Permission::InventoryWrite)?;
        let tenant = self.tenants.get_tenant(&from.tenant_id)?;
        enforce_tenant_active(&tenant)?;
        self.inventory
            .transfer_stock(from, to, quantity, &principal.user_id)
    }

    pub fn upsert_promotion(
        &self,
        principal: &Principal,
        promo: Promotion,
    ) -> Result<Promotion, CommerceError> {
        authorize(principal, &promo.tenant_id, Permission::PromotionsWrite)?;
        let tenant = self.tenants.get_tenant(&promo.tenant_id)?;
        enforce_tenant_active(&tenant)?;
        self.promotions.upsert_promotion(promo)
    }

    pub fn issue_store_credit(
        &self,
        principal: &Principal,
        tenant_id: &str,
        owner_scope: &str,
        currency: CurrencyCode,
        amount_minor: i64,
        reference_id: &str,
    ) -> Result<i64, CommerceError> {
        authorize(principal, tenant_id, Permission::TenantAdmin)?;
        let tenant = self.tenants.get_tenant(tenant_id)?;
        enforce_tenant_active(&tenant)?;
        if self.default_execution_mode == PaymentExecutionMode::Live
            && principal.role != crate::domain::tenant::TenantRole::PlatformAdmin
        {
            let approved = self
                .breakwater
                .get_merchant_auth(tenant_id)
                .ok()
                .flatten()
                .is_some_and(|a| a.is_live_eligible());
            if !approved {
                return Err(CommerceError::Forbidden(
                    "store credit issuance in Live mode requires PlatformAdmin or operator-approved live seller"
                        .to_string(),
                ));
            }
        }
        if amount_minor <= 0 {
            return Err(CommerceError::BadRequest(
                "store credit grant must be positive".to_string(),
            ));
        }
        self.ledger.adjust_store_credit(
            tenant_id,
            owner_scope,
            currency,
            amount_minor,
            reference_id,
        )
    }

    pub fn get_store_credit_balance(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        currency: &CurrencyCode,
    ) -> i64 {
        self.ledger
            .get_store_credit_balance(tenant_id, owner_scope, currency)
    }

    pub fn create_payment_intent(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        rail: PaymentRail,
        amount_minor: i64,
        currency: &CurrencyCode,
        idempotency_key: &str,
    ) -> Result<PaymentIntentRecord, CommerceError> {
        self.create_payment_intent_with_context(
            tenant_id,
            owner_scope,
            None,
            None,
            rail,
            amount_minor,
            currency,
            idempotency_key,
            crate::core::commerce_breakwater_admission::CheckoutLiveContext::default(),
        )
    }

    pub fn get_order(&self, tenant_id: &str, order_id: &str) -> Result<Order, CommerceError> {
        self.orders.get_order(tenant_id, order_id)
    }

    pub fn list_orders(
        &self,
        principal: &Principal,
        tenant_id: &str,
        limit: usize,
    ) -> Result<Vec<Order>, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersReadAll)?;
        Ok(self.orders.list_orders(tenant_id, limit))
    }

    pub fn update_fulfillment(
        &self,
        principal: &Principal,
        tenant_id: &str,
        order_id: &str,
        next: FulfillmentStatus,
    ) -> Result<Order, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersWrite)?;
        let order_lock_key = format!("refund:{tenant_id}:{order_id}");
        let _order_guard = self.money_locks.lock_key(&order_lock_key);
        let mut order = self.orders.get_order(tenant_id, order_id)?;
        let expected_ver = order.version;
        order.transition_fulfillment(next)?;
        self.orders.update_order(order, expected_ver)
    }

    pub fn list_journal_entries(
        &self,
        principal: &Principal,
        tenant_id: &str,
        limit: usize,
    ) -> Result<Vec<JournalEntry>, CommerceError> {
        authorize(principal, tenant_id, Permission::LedgerRead)?;
        Ok(self.ledger.list_entries(tenant_id, limit))
    }

    pub fn verify_ledger_chain(
        &self,
        principal: &Principal,
        tenant_id: &str,
    ) -> Result<LedgerVerificationReport, CommerceError> {
        authorize(principal, tenant_id, Permission::LedgerRead)?;
        Ok(self.ledger.verify_tenant_chain(tenant_id))
    }

    pub fn verify_inventory_conservation(&self) -> ConservationReport {
        self.inventory.verify_conservation()
    }

    pub fn run_maintenance_sweep(
        &self,
        max_guest_idle_secs: u64,
        max_member_idle_secs: u64,
    ) -> SweepReport {
        self.sweeper
            .sweep_once(max_guest_idle_secs, max_member_idle_secs)
    }

    pub fn diagnostics(&self) -> KernelDiagnosticsSnapshot {
        KernelDiagnosticsSnapshot {
            lanes: self.isolation.snapshot_all(),
            checkout_admission: self.admission.snapshot(),
            work_reconciliation: self.work_coordinator.reconciliation_snapshot(),
            inventory_conservation: self.inventory.verify_conservation(),
            cart_store: self.carts.stats_json(),
            rate_limiter_keys: self.rate_limiter.len(),
            active_single_flights: self.cart_read_flight.active_flights(),
        }
    }

    pub fn governance_engine_version(&self) -> &'static str {
        self.governance.engine_version()
    }

    pub fn governance_doctor(&self, root_dir: &str) -> Result<serde_json::Value, CommerceError> {
        self.governance.workspace_doctor_json(root_dir)
    }

    pub fn governance_audit(&self, root_dir: &str) -> Result<serde_json::Value, CommerceError> {
        self.governance.audit_zenith_json(root_dir)
    }

    pub fn governance_trust_scan(
        &self,
        root_dir: &str,
    ) -> Result<serde_json::Value, CommerceError> {
        self.governance.trust_scan_json(root_dir)
    }

    pub fn governance_docs_check(
        &self,
        root_dir: &str,
    ) -> Result<serde_json::Value, CommerceError> {
        self.governance.docs_check_json(root_dir)
    }
}
