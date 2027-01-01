// [LAYER: DOMAIN]
//! Formal Contractual Sovereignty (`I*` Traits & Re-Exported Value Contracts) decoupling
//! `CORE` and `INFRASTRUCTURE` from concrete domain internals (0% I/O).

pub mod breakwater;
pub use breakwater::{BreakwaterSnapshotState, IBreakwaterStore};

use chrono::{DateTime, Utc};

pub use crate::domain::breakwater::{
    aggregate_exposure_summary, evaluate_attempt_fraud, evaluate_attempt_fraud_slices,
    reconcile_incident_cases, validate_exposure_reservation,
    validate_exposure_reservation_with_totals, AttemptOutcome, BreakwaterAlert, BreakwaterPolicy,
    CaseAdjustmentKind, CaseAdjustmentRecord, CaseAdjustmentStatus, ConnectChargeMode,
    DurableWebhookLogRecord, ExposureReservation, ExposureTelemetrySummary, FraudAction,
    FraudEvaluationResult, IncidentReconciliationSummary, MerchantAuthorizationRecord,
    MerchantCapabilities, MerchantVerificationEvidence, PaymentAttemptRecord, PaymentExecutionMode,
    PaymentIncidentCase, PayoutAttribution, PilotFundingRecord, PolicyAuditEntry,
    ProductApprovalSnapshot, ReservationCheckDecision, ReservationStatus, ReserveExposureOutcome,
    ReserveExposureRequest, SuspensionReport, SuspensionScope, UnmatchedPaymentRecord,
    VelocityThresholds,
};

pub use crate::domain::cart::{Cart, SavedForLaterItem, MAX_SAVED_FOR_LATER_PER_BUYER};
pub use crate::domain::catalog::{Product, ProductBundle};
pub use crate::domain::error::CommerceError;
pub use crate::domain::extensions::{
    BioLinkItem, BioProfileConfig, ExtensionCapability, ExtensionManifest,
    ExtensionQuarantineStatus, ExtensionTrustTier, ExtensionsPortableBundle,
    ExtensionsRestoreReport, IExtensionHub, InstallExtensionInput, InstalledExtensionRecord,
    MicroAppListing, MusicAlbum, MusicTrack, PaidDmMessage, MAX_BIO_LINKS,
    MAX_EXTENSION_ITEMS_PER_STORE, MAX_INSTALLED_EXTENSIONS_PER_STORE, MAX_NFC_NDEF_BYTES,
};
pub use crate::domain::fulfillment::{
    validate_webhook_target_url, validate_webhook_target_url_str, ByocShippingConfig,
    ByocShippingConfigSummary, CarrierProvider, CommerceEventKind, CommerceEventRecord,
    DeliveryRouteRecord, DeliveryRouteStop, DigitalEntitlement, EntitlementStatus, ExceptionKind,
    ExceptionStatus, FulfillmentMode, GiftCardRecord, GiftCardStatus, IssuedGiftCardResponse,
    LocalCommerceConfig, LocalDeliveryQuote, OperationalException, PickupLocation,
    PurchasedShippingLabel, ReturnLineItem, ReturnRecord, ReturnResolution, ReturnStatus,
    RouteStatus, SavedAddress, ShipmentEvent, ShipmentRecord, ShipmentStatus, ShippingRateQuote,
    StopStatus, WebhookEndpointRecord, WebhookEndpointSummary, MAX_OUTBOX_DELIVERY_ATTEMPTS,
    MAX_SAVED_ADDRESSES_PER_BUYER, MAX_WEBHOOK_ENDPOINTS_PER_TENANT,
};
pub use crate::domain::inventory::{
    ConservationReport, HoldStatus, InventoryMovement, MovementKind, SkuKey, StockBucket, StockHold,
};
pub use crate::domain::ledger::{
    verify_journal_chain, EntrySide, JournalEntry, JournalLeg, LedgerAccount,
    LedgerVerificationReport, MerchantPayoutRecord, PayoutStatus, StoreCreditAccountSummary,
    StoreCreditEntry, StoreCreditTxKind,
};
pub use crate::domain::money::{apply_bps_half_up, CurrencyCode, Money};
pub use crate::domain::order::{Order, OrderNoteRecord, MAX_NOTES_PER_ORDER};
pub use crate::domain::payment::{
    PaymentIntentRecord, PaymentRail, PaymentRefundRequest, PaymentRoutingContext,
    PaymentSettlementRequest, PaymentSettlementResult, PaymentStatus,
};
pub use crate::domain::promotion::Promotion;
pub use crate::domain::security::RiskOverrideRecord;
pub use crate::domain::tenant::{
    CommercePlanTier, DeploymentInstallationState, DeploymentMode, Principal, SubscriptionStatus,
    Tenant, TenantBillingProfile, TenantRole, TenantStatus,
};

pub trait ITenantStore: Send + Sync {
    fn create_tenant(&self, tenant: Tenant) -> Result<Tenant, CommerceError>;
    fn get_tenant(&self, tenant_id: &str) -> Result<Tenant, CommerceError>;
    fn get_tenant_by_slug(&self, slug: &str) -> Result<Tenant, CommerceError>;
    fn list_tenants(&self) -> Vec<Tenant>;
    fn set_tenant_status(
        &self,
        tenant_id: &str,
        status: TenantStatus,
        reason: Option<String>,
    ) -> Result<Tenant, CommerceError>;
    fn register_token(&self, token: &str, principal: Principal);
    fn resolve_token(&self, token: &str) -> Option<Principal>;
    fn get_deployment_state(&self) -> Option<DeploymentInstallationState> {
        None
    }
    fn save_deployment_state(
        &self,
        state: DeploymentInstallationState,
    ) -> Result<DeploymentInstallationState, CommerceError> {
        Ok(state)
    }
}

pub trait ICatalogStore: Send + Sync {
    fn upsert_product(&self, product: Product) -> Result<Product, CommerceError>;
    fn get_product(&self, tenant_id: &str, product_id: &str) -> Result<Product, CommerceError>;
    fn list_products(&self, tenant_id: &str) -> Vec<Product>;
    fn count_products(&self, tenant_id: &str) -> usize;
}

pub trait IInventoryStore: Send + Sync {
    fn set_stock(
        &self,
        key: SkuKey,
        on_hand: i64,
        actor_id: &str,
    ) -> Result<StockBucket, CommerceError>;
    fn get_bucket(&self, key: &SkuKey) -> Option<StockBucket>;
    fn available_for_sku(
        &self,
        tenant_id: &str,
        product_id: &str,
        variant_id: Option<&str>,
        warehouse_id: Option<&str>,
    ) -> (bool, i64, bool);
    /// Atomically reserves all requested SKU quantities in deterministic stripe-lock order.
    fn reserve_batch(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        order_id: Option<String>,
        items: &[(SkuKey, i64)],
        ttl_secs: i64,
        actor_id: &str,
    ) -> Result<Vec<StockHold>, CommerceError>;
    fn commit_holds(
        &self,
        hold_ids: &[String],
        order_id: &str,
        actor_id: &str,
    ) -> Result<usize, CommerceError>;
    fn release_holds(&self, hold_ids: &[String], actor_id: &str) -> Result<usize, CommerceError>;
    fn restock_items(
        &self,
        items: &[(SkuKey, i64)],
        reference_id: &str,
        actor_id: &str,
    ) -> Result<(), CommerceError>;
    fn transfer_stock(
        &self,
        from: &SkuKey,
        to: &SkuKey,
        quantity: i64,
        actor_id: &str,
    ) -> Result<(StockBucket, StockBucket), CommerceError>;
    fn sweep_expired_holds(&self, now: DateTime<Utc>) -> usize;
    fn list_movements(&self, tenant_id: &str, limit: usize) -> Vec<InventoryMovement>;
    fn verify_conservation(&self) -> ConservationReport;
    fn export_buckets(&self) -> Vec<StockBucket>;
    fn import_buckets(&self, buckets: Vec<StockBucket>) -> usize;
}

pub trait ICartStore: Send + Sync {
    fn get_cart(&self, tenant_id: &str, owner_scope: &str) -> Option<Cart>;
    fn save_cart(&self, cart: Cart, expected_version: Option<u64>) -> Result<Cart, CommerceError>;
    fn delete_cart(&self, tenant_id: &str, owner_scope: &str);
    fn sweep_stale(&self, max_guest_idle_secs: u64, max_member_idle_secs: u64) -> (usize, usize);
    fn list_abandoned_carts(&self, tenant_id: &str, min_idle_secs: u64, limit: usize) -> Vec<Cart>;
    fn stats_json(&self) -> serde_json::Value;
}

/// Durable per-customer promotion redemption counter (preserves `max_uses_per_customer` across restarts).
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct PromoCustomerUsageRecord {
    pub tenant_id: String,
    pub code: String,
    pub customer_key: String,
    pub used_count: u32,
}

/// Point-in-time, zero-truncation snapshot of all bounded ops collections for one tenant.
#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
pub struct TenantOpsSnapshot {
    pub shipments: Vec<ShipmentRecord>,
    pub exceptions: Vec<OperationalException>,
    pub returns: Vec<ReturnRecord>,
    pub entitlements: Vec<DigitalEntitlement>,
    pub outbox_events: Vec<CommerceEventRecord>,
    pub gift_cards: Vec<GiftCardRecord>,
    pub payouts: Vec<MerchantPayoutRecord>,
    pub saved_addresses: Vec<SavedAddress>,
    pub local_config: Option<LocalCommerceConfig>,
    #[serde(default)]
    pub shipping_config: Option<ByocShippingConfig>,
    #[serde(default)]
    pub shipping_labels: Vec<PurchasedShippingLabel>,
    #[serde(default)]
    pub delivery_routes: Vec<DeliveryRouteRecord>,
    #[serde(default)]
    pub billing_profile: Option<TenantBillingProfile>,
    #[serde(default)]
    pub webhook_endpoints: Vec<WebhookEndpointRecord>,
    #[serde(default)]
    pub risk_override: Option<RiskOverrideRecord>,
    #[serde(default)]
    pub saved_for_later: Vec<SavedForLaterItem>,
    #[serde(default)]
    pub product_bundles: Vec<ProductBundle>,
    #[serde(default)]
    pub order_notes: Vec<OrderNoteRecord>,
}

pub trait IPromotionStore: Send + Sync {
    fn upsert_promotion(&self, promo: Promotion) -> Result<Promotion, CommerceError>;
    fn get_by_code(&self, tenant_id: &str, code: &str) -> Option<Promotion>;
    fn list_promotions(&self, tenant_id: &str) -> Vec<Promotion>;
    fn consume_codes(
        &self,
        tenant_id: &str,
        codes: &[String],
        customer_key: &str,
    ) -> Result<(), CommerceError>;
    fn customer_usage_count(&self, tenant_id: &str, code: &str, customer_key: &str) -> u32;
    fn export_customer_uses(&self) -> Vec<PromoCustomerUsageRecord>;
    fn import_customer_uses(&self, rows: Vec<PromoCustomerUsageRecord>) -> usize;
}

pub trait IOrderStore: Send + Sync {
    fn insert_order(&self, order: Order) -> Result<Order, CommerceError>;
    fn update_order(&self, order: Order, expected_version: u64) -> Result<Order, CommerceError>;
    fn get_order(&self, tenant_id: &str, order_id: &str) -> Result<Order, CommerceError>;
    fn find_by_idempotency(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        idempotency_key: &str,
    ) -> Option<Order>;
    fn find_by_payment_intent(&self, tenant_id: &str, payment_intent_id: &str) -> Option<Order>;
    fn list_orders_for_owner(&self, tenant_id: &str, owner_scope: &str) -> Vec<Order>;
    fn list_orders(&self, tenant_id: &str, limit: usize) -> Vec<Order>;
    fn export_all_orders(&self, tenant_id: &str) -> Vec<Order>;
    fn save_payment_intent(&self, intent: PaymentIntentRecord) -> Result<(), CommerceError>;
    fn get_payment_intent(&self, tenant_id: &str, intent_id: &str) -> Option<PaymentIntentRecord>;
    fn claim_webhook_event(&self, event_id: &str) -> bool;
}

pub trait ILedgerStore: Send + Sync {
    fn append_entry(
        &self,
        tenant_id: &str,
        reference_id: &str,
        currency: CurrencyCode,
        memo: String,
        legs: Vec<JournalLeg>,
    ) -> Result<JournalEntry, CommerceError>;
    fn list_entries(&self, tenant_id: &str, limit: usize) -> Vec<JournalEntry>;
    fn verify_tenant_chain(&self, tenant_id: &str) -> LedgerVerificationReport;
    fn get_store_credit_balance(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        currency: &CurrencyCode,
    ) -> i64;
    fn adjust_store_credit(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        currency: CurrencyCode,
        delta_minor: i64,
        reference_id: &str,
    ) -> Result<i64, CommerceError>;
    #[allow(clippy::too_many_arguments)]
    fn record_store_credit_tx(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        currency: CurrencyCode,
        kind: StoreCreditTxKind,
        delta_minor: i64,
        reference_id: &str,
        memo: String,
        emit_journal: bool,
    ) -> Result<StoreCreditEntry, CommerceError>;
    fn reverse_store_credit_entry(
        &self,
        tenant_id: &str,
        entry_id: &str,
        actor_id: &str,
        reason: String,
    ) -> Result<StoreCreditEntry, CommerceError>;
    fn list_store_credit_entries(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        limit: usize,
    ) -> Vec<StoreCreditEntry>;
    fn export_ledger_state(&self) -> LedgerSnapshotState;
    fn import_ledger_state(&self, state: LedgerSnapshotState);
}

/// Complete serializable state of the hash-chained double-entry journal & store credit store.
#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
pub struct LedgerSnapshotState {
    pub journals: Vec<JournalEntry>,
    pub store_credits: Vec<(String, String, String, i64)>,
    pub credit_entries: Vec<StoreCreditEntry>,
}

pub trait IPaymentGateway: Send + Sync {
    fn rail(&self) -> PaymentRail;
    /// True for real external HTTP payment providers (e.g. Stripe API); triggers Breakwater by default.
    fn is_external_provider(&self) -> bool {
        false
    }
    fn create_intent(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        amount_minor: i64,
        currency: &CurrencyCode,
        idempotency_key: &str,
        cart_snapshot_hash: &str,
    ) -> Result<PaymentIntentRecord, CommerceError>;
    #[allow(clippy::too_many_arguments)]
    fn create_intent_routed(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        amount_minor: i64,
        currency: &CurrencyCode,
        idempotency_key: &str,
        cart_snapshot_hash: &str,
        routing: PaymentRoutingContext,
    ) -> Result<PaymentIntentRecord, CommerceError> {
        let mut rec = self.create_intent(
            tenant_id,
            owner_scope,
            amount_minor,
            currency,
            idempotency_key,
            cart_snapshot_hash,
        )?;
        rec.routing = routing;
        Ok(rec)
    }
    fn cancel_intent(
        &self,
        _tenant_id: &str,
        _intent_id: &str,
        _idempotency_key: &str,
    ) -> Result<bool, CommerceError> {
        Ok(false)
    }
    fn settle(
        &self,
        req: &PaymentSettlementRequest,
    ) -> Result<PaymentSettlementResult, CommerceError>;
    fn refund(&self, req: &PaymentRefundRequest) -> Result<String, CommerceError>;
    fn telemetry_json(&self) -> serde_json::Value;
}

/// Formal contract for native architectural, security, and documentation governance auditing.
pub trait IGovernanceAuditor: Send + Sync {
    fn engine_version(&self) -> &'static str;
    fn workspace_doctor_json(&self, root_dir: &str) -> Result<serde_json::Value, CommerceError>;
    fn audit_zenith_json(&self, root_dir: &str) -> Result<serde_json::Value, CommerceError>;
    fn trust_scan_json(&self, root_dir: &str) -> Result<serde_json::Value, CommerceError>;
    fn docs_check_json(&self, root_dir: &str) -> Result<serde_json::Value, CommerceError>;
}

/// Formal contract for carrier shipments and operational exceptions storage.
pub trait IOpsStore: Send + Sync {
    fn create_shipment(&self, shipment: ShipmentRecord) -> Result<ShipmentRecord, CommerceError>;
    fn append_shipment_event(
        &self,
        tenant_id: &str,
        shipment_id: &str,
        event: ShipmentEvent,
    ) -> Result<ShipmentRecord, CommerceError>;
    fn list_order_shipments(&self, tenant_id: &str, order_id: &str) -> Vec<ShipmentRecord>;
    fn list_all_shipments(&self, tenant_id: &str) -> Vec<ShipmentRecord>;
    fn open_exception(
        &self,
        exception: OperationalException,
    ) -> Result<OperationalException, CommerceError>;
    fn resolve_exception(
        &self,
        tenant_id: &str,
        exception_id: &str,
        actor_id: &str,
        resolution_note: String,
    ) -> Result<OperationalException, CommerceError>;
    fn list_exceptions(
        &self,
        tenant_id: &str,
        only_open: bool,
        limit: usize,
    ) -> Vec<OperationalException>;
    fn create_return(&self, record: ReturnRecord) -> Result<ReturnRecord, CommerceError>;
    fn get_return(&self, tenant_id: &str, return_id: &str) -> Result<ReturnRecord, CommerceError>;
    fn update_return(&self, record: ReturnRecord) -> Result<ReturnRecord, CommerceError>;
    fn list_returns(
        &self,
        tenant_id: &str,
        order_id: Option<&str>,
        limit: usize,
    ) -> Vec<ReturnRecord>;
    fn save_local_commerce_config(
        &self,
        cfg: LocalCommerceConfig,
    ) -> Result<LocalCommerceConfig, CommerceError>;
    fn get_local_commerce_config(&self, tenant_id: &str) -> Option<LocalCommerceConfig>;
    fn save_delivery_quote(
        &self,
        quote: LocalDeliveryQuote,
    ) -> Result<LocalDeliveryQuote, CommerceError>;
    fn get_delivery_quote(&self, tenant_id: &str, quote_id: &str) -> Option<LocalDeliveryQuote>;
    fn grant_entitlement(
        &self,
        entitlement: DigitalEntitlement,
    ) -> Result<DigitalEntitlement, CommerceError>;
    fn list_entitlements(
        &self,
        tenant_id: &str,
        owner_scope: Option<&str>,
        order_id: Option<&str>,
        limit: usize,
    ) -> Vec<DigitalEntitlement>;
    fn revoke_order_entitlements(
        &self,
        tenant_id: &str,
        order_id: &str,
        product_ids: Option<&[String]>,
        reason: &str,
    ) -> usize;
    fn record_entitlement_download(
        &self,
        tenant_id: &str,
        entitlement_id: &str,
        owner_scope: &str,
    ) -> Result<DigitalEntitlement, CommerceError>;
    fn append_outbox_event(&self, event: CommerceEventRecord) -> CommerceEventRecord;
    fn list_outbox_events(
        &self,
        tenant_id: &str,
        only_unacked: bool,
        limit: usize,
    ) -> Vec<CommerceEventRecord>;
    fn ack_outbox_event(
        &self,
        tenant_id: &str,
        event_id: &str,
    ) -> Result<CommerceEventRecord, CommerceError>;
    fn nack_outbox_event(
        &self,
        tenant_id: &str,
        event_id: &str,
        error_message: String,
    ) -> Result<CommerceEventRecord, CommerceError>;
    fn replay_outbox_event(
        &self,
        tenant_id: &str,
        event_id: &str,
    ) -> Result<CommerceEventRecord, CommerceError>;
    fn create_gift_card(&self, card: GiftCardRecord) -> Result<GiftCardRecord, CommerceError>;
    fn find_gift_card_by_hash(&self, tenant_id: &str, code_hash: &str) -> Option<GiftCardRecord>;
    fn update_gift_card(&self, card: GiftCardRecord) -> Result<GiftCardRecord, CommerceError>;
    fn get_gift_card(
        &self,
        tenant_id: &str,
        card_id: &str,
    ) -> Result<GiftCardRecord, CommerceError>;
    fn list_gift_cards(&self, tenant_id: &str, limit: usize) -> Vec<GiftCardRecord>;
    fn create_payout(
        &self,
        payout: MerchantPayoutRecord,
    ) -> Result<MerchantPayoutRecord, CommerceError>;
    fn find_payout_by_idempotency(
        &self,
        tenant_id: &str,
        idempotency_key: &str,
    ) -> Option<MerchantPayoutRecord>;
    fn list_payouts(&self, tenant_id: &str, limit: usize) -> Vec<MerchantPayoutRecord>;
    fn upsert_saved_address(&self, addr: SavedAddress) -> Result<SavedAddress, CommerceError>;
    fn list_saved_addresses(&self, tenant_id: &str, owner_scope: &str) -> Vec<SavedAddress>;
    fn list_all_saved_addresses(&self, tenant_id: &str) -> Vec<SavedAddress>;
    fn delete_saved_address(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        address_id: &str,
    ) -> Result<(), CommerceError>;
    fn save_shipping_config(
        &self,
        cfg: ByocShippingConfig,
    ) -> Result<ByocShippingConfig, CommerceError>;
    fn get_shipping_config(&self, tenant_id: &str) -> Option<ByocShippingConfig>;
    fn delete_shipping_config(&self, tenant_id: &str) -> Result<(), CommerceError>;
    fn save_shipping_label(
        &self,
        label: PurchasedShippingLabel,
    ) -> Result<PurchasedShippingLabel, CommerceError>;
    fn find_shipping_label_by_idempotency(
        &self,
        tenant_id: &str,
        idempotency_key: &str,
    ) -> Option<PurchasedShippingLabel>;
    fn save_delivery_route(
        &self,
        route: DeliveryRouteRecord,
    ) -> Result<DeliveryRouteRecord, CommerceError>;
    fn get_delivery_route(
        &self,
        tenant_id: &str,
        route_id: &str,
    ) -> Result<DeliveryRouteRecord, CommerceError>;
    fn list_delivery_routes(&self, tenant_id: &str, limit: usize) -> Vec<DeliveryRouteRecord>;
    fn save_billing_profile(
        &self,
        profile: TenantBillingProfile,
    ) -> Result<TenantBillingProfile, CommerceError>;
    fn get_billing_profile(&self, tenant_id: &str) -> Option<TenantBillingProfile>;
    fn save_webhook_endpoint(
        &self,
        endpoint: WebhookEndpointRecord,
    ) -> Result<WebhookEndpointRecord, CommerceError>;
    fn list_webhook_endpoints(&self, tenant_id: &str) -> Vec<WebhookEndpointRecord>;
    fn delete_webhook_endpoint(
        &self,
        tenant_id: &str,
        endpoint_id: &str,
    ) -> Result<(), CommerceError>;
    fn save_risk_override(
        &self,
        record: RiskOverrideRecord,
    ) -> Result<RiskOverrideRecord, CommerceError>;
    fn get_risk_override(&self, tenant_id: &str) -> Option<RiskOverrideRecord>;
    fn upsert_saved_for_later(
        &self,
        item: SavedForLaterItem,
    ) -> Result<SavedForLaterItem, CommerceError>;
    fn list_saved_for_later(&self, tenant_id: &str, owner_scope: &str) -> Vec<SavedForLaterItem>;
    fn delete_saved_for_later(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        item_id: &str,
    ) -> Result<SavedForLaterItem, CommerceError>;
    fn save_product_bundle(&self, bundle: ProductBundle) -> Result<ProductBundle, CommerceError>;
    fn get_product_bundle(
        &self,
        tenant_id: &str,
        bundle_id: &str,
    ) -> Result<ProductBundle, CommerceError>;
    fn list_product_bundles(&self, tenant_id: &str) -> Vec<ProductBundle>;
    fn append_order_note(&self, note: OrderNoteRecord) -> Result<OrderNoteRecord, CommerceError>;
    fn list_order_notes(
        &self,
        tenant_id: &str,
        order_id: &str,
        include_internal: bool,
    ) -> Vec<OrderNoteRecord>;
    fn export_all_ops_for_tenant(&self, tenant_id: &str) -> TenantOpsSnapshot;
}

/// Tamper-evident, SHA-256-checksummed durable snapshot envelope for crash recovery.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct DurableSnapshotEnvelope {
    pub schema_version: u32,
    pub captured_at: DateTime<Utc>,
    pub sha256_checksum: String,
    pub payload_json: String,
}

/// Formal contract for crash-safe durable commerce state snapshot persistence.
pub trait IDurableSnapshotStore: Send + Sync {
    fn write_snapshot(&self, envelope: &DurableSnapshotEnvelope) -> Result<(), CommerceError>;
    fn read_snapshot(&self) -> Result<Option<DurableSnapshotEnvelope>, CommerceError>;
}
