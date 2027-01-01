// [LAYER: INFRASTRUCTURE]
//! Bounded Partitioned Carrier Shipment & Operational Exception Store implementing `IOpsStore`.

mod bundles_notes;
mod ext_ops;
mod retention;

use std::collections::{HashMap, VecDeque};

use chrono::Utc;

use crate::domain::interfaces::{
    ByocShippingConfig, CommerceError, CommerceEventRecord, DeliveryRouteRecord,
    DigitalEntitlement, EntitlementStatus, ExceptionStatus, GiftCardRecord, IOpsStore,
    LocalCommerceConfig, LocalDeliveryQuote, MerchantPayoutRecord, OperationalException,
    OrderNoteRecord, ProductBundle, PurchasedShippingLabel, ReturnRecord, RiskOverrideRecord,
    SavedAddress, SavedForLaterItem, ShipmentEvent, ShipmentRecord, TenantBillingProfile,
    TenantOpsSnapshot, WebhookEndpointRecord,
};
use crate::plumbing::sync::SharedState;

type ScopedKey = (String, String);

const MAX_SHIPMENTS: usize = 32_768;
const MAX_EXCEPTIONS: usize = 16_384;
const MAX_RETURNS: usize = 16_384;
const MAX_LOCAL_CONFIGS: usize = 4_096;
const MAX_DELIVERY_QUOTES: usize = 16_384;
const MAX_ENTITLEMENTS: usize = 32_768;
pub(super) const MAX_OUTBOX_EVENTS: usize = 16_384;
pub(super) const MAX_GIFT_CARDS: usize = 16_384;
pub(super) const MAX_PAYOUTS: usize = 16_384;
pub(super) const MAX_SAVED_ADDRESSES: usize = 32_768;
pub(super) const MAX_SHIPPING_CONFIGS: usize = 4_096;
pub(super) const MAX_SHIPPING_LABELS: usize = 32_768;
pub(super) const MAX_DELIVERY_ROUTES: usize = 8_192;
pub(super) const MAX_BILLING_PROFILES: usize = 4_096;
pub(super) const MAX_WEBHOOK_ENDPOINTS: usize = 8_192;
pub(super) const MAX_RISK_OVERRIDES: usize = 4_096;
pub(super) const MAX_SAVED_FOR_LATER: usize = 32_768;
pub(super) const MAX_PRODUCT_BUNDLES: usize = 8_192;
pub(super) const MAX_ORDER_NOTES: usize = 32_768;
const MAX_EVENTS_PER_SHIPMENT: usize = 128;

#[derive(Default)]
struct OpsState {
    shipments: HashMap<ScopedKey, ShipmentRecord>,
    shipment_order: VecDeque<ScopedKey>,
    exceptions: HashMap<ScopedKey, OperationalException>,
    exception_order: VecDeque<ScopedKey>,
    returns: HashMap<ScopedKey, ReturnRecord>,
    return_order: VecDeque<ScopedKey>,
    local_configs: HashMap<String, LocalCommerceConfig>,
    local_config_order: VecDeque<String>,
    delivery_quotes: HashMap<ScopedKey, LocalDeliveryQuote>,
    quote_order: VecDeque<ScopedKey>,
    entitlements: HashMap<ScopedKey, DigitalEntitlement>,
    entitlement_order: VecDeque<ScopedKey>,
    outbox_events: HashMap<ScopedKey, CommerceEventRecord>,
    outbox_order: VecDeque<ScopedKey>,
    gift_cards: HashMap<ScopedKey, GiftCardRecord>,
    gift_card_order: VecDeque<ScopedKey>,
    payouts: HashMap<ScopedKey, MerchantPayoutRecord>,
    payout_order: VecDeque<ScopedKey>,
    saved_addresses: HashMap<ScopedKey, SavedAddress>,
    saved_address_order: VecDeque<ScopedKey>,
    shipping_configs: HashMap<String, ByocShippingConfig>,
    shipping_config_order: VecDeque<String>,
    shipping_labels: HashMap<ScopedKey, PurchasedShippingLabel>,
    shipping_label_order: VecDeque<ScopedKey>,
    delivery_routes: HashMap<ScopedKey, DeliveryRouteRecord>,
    delivery_route_order: VecDeque<ScopedKey>,
    billing_profiles: HashMap<String, TenantBillingProfile>,
    billing_profile_order: VecDeque<String>,
    webhook_endpoints: HashMap<ScopedKey, WebhookEndpointRecord>,
    webhook_endpoint_order: VecDeque<ScopedKey>,
    risk_overrides: HashMap<String, RiskOverrideRecord>,
    risk_override_order: VecDeque<String>,
    saved_for_later: HashMap<ScopedKey, SavedForLaterItem>,
    saved_for_later_order: VecDeque<ScopedKey>,
    product_bundles: HashMap<ScopedKey, ProductBundle>,
    product_bundle_order: VecDeque<ScopedKey>,
    order_notes: HashMap<ScopedKey, OrderNoteRecord>,
    order_note_order: VecDeque<ScopedKey>,
}

/// Bounded in-memory carrier shipment and operational exception store.
#[derive(Clone, Default)]
pub struct PartitionedOpsStore {
    state: SharedState<OpsState>,
}

impl PartitionedOpsStore {
    pub fn new() -> Self {
        Self::default()
    }
}

impl IOpsStore for PartitionedOpsStore {
    fn create_shipment(&self, shipment: ShipmentRecord) -> Result<ShipmentRecord, CommerceError> {
        let key = (shipment.tenant_id.clone(), shipment.shipment_id.clone());
        let mut guard = self.state.write();
        if guard.shipments.contains_key(&key) {
            return Err(CommerceError::Conflict(format!(
                "shipment '{}' already exists",
                shipment.shipment_id
            )));
        }
        while guard.shipments.len() >= MAX_SHIPMENTS {
            if let Some(evict) = guard.shipment_order.pop_front() {
                guard.shipments.remove(&evict);
            } else {
                break;
            }
        }
        guard.shipment_order.push_back(key.clone());
        guard.shipments.insert(key, shipment.clone());
        Ok(shipment)
    }

    fn append_shipment_event(
        &self,
        tenant_id: &str,
        shipment_id: &str,
        event: ShipmentEvent,
    ) -> Result<ShipmentRecord, CommerceError> {
        let key = (tenant_id.to_string(), shipment_id.to_string());
        let mut guard = self.state.write();
        let rec = guard.shipments.get_mut(&key).ok_or_else(|| {
            CommerceError::NotFound(format!("shipment '{shipment_id}' not found"))
        })?;
        rec.status = event.status;
        if rec.events.len() >= MAX_EVENTS_PER_SHIPMENT {
            rec.events.remove(0);
        }
        rec.events.push(event);
        rec.updated_at = Utc::now();
        Ok(rec.clone())
    }

    fn list_order_shipments(&self, tenant_id: &str, order_id: &str) -> Vec<ShipmentRecord> {
        let guard = self.state.read();
        let mut out: Vec<ShipmentRecord> = guard
            .shipments
            .values()
            .filter(|s| s.tenant_id == tenant_id && s.order_id == order_id)
            .cloned()
            .collect();
        out.sort_by(|a, b| a.created_at.cmp(&b.created_at));
        out
    }

    fn list_all_shipments(&self, tenant_id: &str) -> Vec<ShipmentRecord> {
        let guard = self.state.read();
        let mut out: Vec<ShipmentRecord> = guard
            .shipments
            .values()
            .filter(|s| s.tenant_id == tenant_id)
            .cloned()
            .collect();
        out.sort_by(|a, b| a.created_at.cmp(&b.created_at));
        out
    }

    fn open_exception(
        &self,
        exception: OperationalException,
    ) -> Result<OperationalException, CommerceError> {
        let key = (exception.tenant_id.clone(), exception.exception_id.clone());
        let mut guard = self.state.write();
        while guard.exceptions.len() >= MAX_EXCEPTIONS {
            if let Some(evict) = guard.exception_order.pop_front() {
                guard.exceptions.remove(&evict);
            } else {
                break;
            }
        }
        guard.exception_order.push_back(key.clone());
        guard.exceptions.insert(key, exception.clone());
        Ok(exception)
    }

    fn resolve_exception(
        &self,
        tenant_id: &str,
        exception_id: &str,
        actor_id: &str,
        resolution_note: String,
    ) -> Result<OperationalException, CommerceError> {
        let key = (tenant_id.to_string(), exception_id.to_string());
        let mut guard = self.state.write();
        let exc = guard.exceptions.get_mut(&key).ok_or_else(|| {
            CommerceError::NotFound(format!("exception '{exception_id}' not found"))
        })?;
        exc.status = ExceptionStatus::Resolved;
        exc.resolved_by = Some(actor_id.to_string());
        exc.resolution_note = Some(resolution_note);
        exc.resolved_at = Some(Utc::now());
        Ok(exc.clone())
    }

    fn list_exceptions(
        &self,
        tenant_id: &str,
        only_open: bool,
        limit: usize,
    ) -> Vec<OperationalException> {
        let guard = self.state.read();
        let mut out: Vec<OperationalException> = guard
            .exceptions
            .values()
            .filter(|e| {
                e.tenant_id == tenant_id && (!only_open || e.status == ExceptionStatus::Open)
            })
            .cloned()
            .collect();
        out.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        out.truncate(limit.clamp(1, 500));
        out
    }

    fn create_return(&self, record: ReturnRecord) -> Result<ReturnRecord, CommerceError> {
        let key = (record.tenant_id.clone(), record.return_id.clone());
        let mut guard = self.state.write();
        if guard.returns.contains_key(&key) {
            return Err(CommerceError::Conflict(format!(
                "return '{}' already exists",
                record.return_id
            )));
        }
        while guard.returns.len() >= MAX_RETURNS {
            if let Some(evict) = guard.return_order.pop_front() {
                guard.returns.remove(&evict);
            } else {
                break;
            }
        }
        guard.return_order.push_back(key.clone());
        guard.returns.insert(key, record.clone());
        Ok(record)
    }

    fn get_return(&self, tenant_id: &str, return_id: &str) -> Result<ReturnRecord, CommerceError> {
        self.state
            .read()
            .returns
            .get(&(tenant_id.to_string(), return_id.to_string()))
            .cloned()
            .ok_or_else(|| CommerceError::NotFound(format!("return '{return_id}' not found")))
    }

    fn update_return(&self, record: ReturnRecord) -> Result<ReturnRecord, CommerceError> {
        let key = (record.tenant_id.clone(), record.return_id.clone());
        let mut guard = self.state.write();
        if !guard.returns.contains_key(&key) {
            return Err(CommerceError::NotFound(format!(
                "return '{}' not found",
                record.return_id
            )));
        }
        guard.returns.insert(key, record.clone());
        Ok(record)
    }

    fn list_returns(
        &self,
        tenant_id: &str,
        order_id: Option<&str>,
        limit: usize,
    ) -> Vec<ReturnRecord> {
        let guard = self.state.read();
        let mut out: Vec<ReturnRecord> = guard
            .returns
            .values()
            .filter(|r| r.tenant_id == tenant_id && order_id.is_none_or(|oid| r.order_id == oid))
            .cloned()
            .collect();
        out.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        out.truncate(limit.clamp(1, 500));
        out
    }

    fn save_local_commerce_config(
        &self,
        cfg: LocalCommerceConfig,
    ) -> Result<LocalCommerceConfig, CommerceError> {
        let mut guard = self.state.write();
        if !guard.local_configs.contains_key(&cfg.tenant_id) {
            while guard.local_configs.len() >= MAX_LOCAL_CONFIGS {
                if let Some(evict) = guard.local_config_order.pop_front() {
                    guard.local_configs.remove(&evict);
                } else {
                    break;
                }
            }
            guard.local_config_order.push_back(cfg.tenant_id.clone());
        }
        guard
            .local_configs
            .insert(cfg.tenant_id.clone(), cfg.clone());
        Ok(cfg)
    }

    fn get_local_commerce_config(&self, tenant_id: &str) -> Option<LocalCommerceConfig> {
        self.state.read().local_configs.get(tenant_id).cloned()
    }

    fn save_delivery_quote(
        &self,
        quote: LocalDeliveryQuote,
    ) -> Result<LocalDeliveryQuote, CommerceError> {
        let key = (quote.tenant_id.clone(), quote.quote_id.clone());
        let mut guard = self.state.write();
        while guard.delivery_quotes.len() >= MAX_DELIVERY_QUOTES {
            if let Some(evict) = guard.quote_order.pop_front() {
                guard.delivery_quotes.remove(&evict);
            } else {
                break;
            }
        }
        guard.quote_order.push_back(key.clone());
        guard.delivery_quotes.insert(key, quote.clone());
        Ok(quote)
    }

    fn get_delivery_quote(&self, tenant_id: &str, quote_id: &str) -> Option<LocalDeliveryQuote> {
        self.state
            .read()
            .delivery_quotes
            .get(&(tenant_id.to_string(), quote_id.to_string()))
            .cloned()
    }

    fn grant_entitlement(
        &self,
        entitlement: DigitalEntitlement,
    ) -> Result<DigitalEntitlement, CommerceError> {
        let key = (
            entitlement.tenant_id.clone(),
            entitlement.entitlement_id.clone(),
        );
        let mut guard = self.state.write();
        while guard.entitlements.len() >= MAX_ENTITLEMENTS {
            if let Some(evict) = guard.entitlement_order.pop_front() {
                guard.entitlements.remove(&evict);
            } else {
                break;
            }
        }
        guard.entitlement_order.push_back(key.clone());
        guard.entitlements.insert(key, entitlement.clone());
        Ok(entitlement)
    }

    fn list_entitlements(
        &self,
        tenant_id: &str,
        owner_scope: Option<&str>,
        order_id: Option<&str>,
        limit: usize,
    ) -> Vec<DigitalEntitlement> {
        let guard = self.state.read();
        let mut out: Vec<DigitalEntitlement> = guard
            .entitlements
            .values()
            .filter(|e| {
                e.tenant_id == tenant_id
                    && owner_scope.is_none_or(|o| e.owner_scope == o)
                    && order_id.is_none_or(|oid| e.order_id == oid)
            })
            .cloned()
            .collect();
        out.sort_by(|a, b| b.granted_at.cmp(&a.granted_at));
        out.truncate(limit.clamp(1, 500));
        out
    }

    fn revoke_order_entitlements(
        &self,
        tenant_id: &str,
        order_id: &str,
        product_ids: Option<&[String]>,
        reason: &str,
    ) -> usize {
        let mut guard = self.state.write();
        let now = Utc::now();
        let mut count = 0usize;
        for ent in guard.entitlements.values_mut() {
            if ent.tenant_id != tenant_id
                || ent.order_id != order_id
                || ent.status != EntitlementStatus::Active
            {
                continue;
            }
            if let Some(pids) = product_ids {
                if !pids.iter().any(|p| p == &ent.product_id) {
                    continue;
                }
            }
            ent.status = EntitlementStatus::Revoked;
            ent.revoked_reason = Some(reason.to_string());
            ent.revoked_at = Some(now);
            count += 1;
        }
        count
    }

    fn record_entitlement_download(
        &self,
        tenant_id: &str,
        entitlement_id: &str,
        owner_scope: &str,
    ) -> Result<DigitalEntitlement, CommerceError> {
        let key = (tenant_id.to_string(), entitlement_id.to_string());
        let mut guard = self.state.write();
        let ent = guard.entitlements.get_mut(&key).ok_or_else(|| {
            CommerceError::NotFound(format!("entitlement '{entitlement_id}' not found"))
        })?;
        if ent.owner_scope != owner_scope {
            return Err(CommerceError::Forbidden(
                "caller does not own this digital entitlement".to_string(),
            ));
        }
        if ent.status != EntitlementStatus::Active {
            return Err(CommerceError::Forbidden(format!(
                "digital entitlement is {:?}",
                ent.status
            )));
        }
        if ent.download_count >= ent.max_downloads {
            return Err(CommerceError::Forbidden(format!(
                "download limit reached ({}/{})",
                ent.download_count, ent.max_downloads
            )));
        }
        ent.download_count = ent.download_count.saturating_add(1);
        Ok(ent.clone())
    }

    fn append_outbox_event(&self, event: CommerceEventRecord) -> CommerceEventRecord {
        self.append_outbox_event_impl(event)
    }

    fn list_outbox_events(
        &self,
        tenant_id: &str,
        only_unacked: bool,
        limit: usize,
    ) -> Vec<CommerceEventRecord> {
        self.list_outbox_events_impl(tenant_id, only_unacked, limit)
    }

    fn ack_outbox_event(
        &self,
        tenant_id: &str,
        event_id: &str,
    ) -> Result<CommerceEventRecord, CommerceError> {
        self.ack_outbox_event_impl(tenant_id, event_id)
    }

    fn nack_outbox_event(
        &self,
        tenant_id: &str,
        event_id: &str,
        error_message: String,
    ) -> Result<CommerceEventRecord, CommerceError> {
        self.nack_outbox_event_impl(tenant_id, event_id, error_message)
    }

    fn replay_outbox_event(
        &self,
        tenant_id: &str,
        event_id: &str,
    ) -> Result<CommerceEventRecord, CommerceError> {
        self.replay_outbox_event_impl(tenant_id, event_id)
    }

    fn create_gift_card(&self, card: GiftCardRecord) -> Result<GiftCardRecord, CommerceError> {
        self.create_gift_card_impl(card)
    }

    fn find_gift_card_by_hash(&self, tenant_id: &str, code_hash: &str) -> Option<GiftCardRecord> {
        self.find_gift_card_by_hash_impl(tenant_id, code_hash)
    }

    fn update_gift_card(&self, card: GiftCardRecord) -> Result<GiftCardRecord, CommerceError> {
        self.update_gift_card_impl(card)
    }

    fn get_gift_card(
        &self,
        tenant_id: &str,
        card_id: &str,
    ) -> Result<GiftCardRecord, CommerceError> {
        self.get_gift_card_impl(tenant_id, card_id)
    }

    fn list_gift_cards(&self, tenant_id: &str, limit: usize) -> Vec<GiftCardRecord> {
        self.list_gift_cards_impl(tenant_id, limit)
    }

    fn create_payout(
        &self,
        payout: MerchantPayoutRecord,
    ) -> Result<MerchantPayoutRecord, CommerceError> {
        self.create_payout_impl(payout)
    }

    fn find_payout_by_idempotency(
        &self,
        tenant_id: &str,
        idempotency_key: &str,
    ) -> Option<MerchantPayoutRecord> {
        self.find_payout_by_idempotency_impl(tenant_id, idempotency_key)
    }

    fn list_payouts(&self, tenant_id: &str, limit: usize) -> Vec<MerchantPayoutRecord> {
        self.list_payouts_impl(tenant_id, limit)
    }

    fn upsert_saved_address(&self, addr: SavedAddress) -> Result<SavedAddress, CommerceError> {
        self.upsert_saved_address_impl(addr)
    }

    fn list_saved_addresses(&self, tenant_id: &str, owner_scope: &str) -> Vec<SavedAddress> {
        self.list_saved_addresses_impl(tenant_id, owner_scope)
    }

    fn list_all_saved_addresses(&self, tenant_id: &str) -> Vec<SavedAddress> {
        self.list_all_saved_addresses_impl(tenant_id)
    }

    fn delete_saved_address(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        address_id: &str,
    ) -> Result<(), CommerceError> {
        self.delete_saved_address_impl(tenant_id, owner_scope, address_id)
    }

    fn save_shipping_config(
        &self,
        cfg: ByocShippingConfig,
    ) -> Result<ByocShippingConfig, CommerceError> {
        self.save_shipping_config_impl(cfg)
    }

    fn get_shipping_config(&self, tenant_id: &str) -> Option<ByocShippingConfig> {
        self.get_shipping_config_impl(tenant_id)
    }

    fn delete_shipping_config(&self, tenant_id: &str) -> Result<(), CommerceError> {
        self.delete_shipping_config_impl(tenant_id)
    }

    fn save_shipping_label(
        &self,
        label: PurchasedShippingLabel,
    ) -> Result<PurchasedShippingLabel, CommerceError> {
        self.save_shipping_label_impl(label)
    }

    fn find_shipping_label_by_idempotency(
        &self,
        tenant_id: &str,
        idempotency_key: &str,
    ) -> Option<PurchasedShippingLabel> {
        self.find_shipping_label_by_idempotency_impl(tenant_id, idempotency_key)
    }

    fn save_delivery_route(
        &self,
        route: DeliveryRouteRecord,
    ) -> Result<DeliveryRouteRecord, CommerceError> {
        self.save_delivery_route_impl(route)
    }

    fn get_delivery_route(
        &self,
        tenant_id: &str,
        route_id: &str,
    ) -> Result<DeliveryRouteRecord, CommerceError> {
        self.get_delivery_route_impl(tenant_id, route_id)
    }

    fn list_delivery_routes(&self, tenant_id: &str, limit: usize) -> Vec<DeliveryRouteRecord> {
        self.list_delivery_routes_impl(tenant_id, limit)
    }

    fn save_billing_profile(
        &self,
        profile: TenantBillingProfile,
    ) -> Result<TenantBillingProfile, CommerceError> {
        self.save_billing_profile_impl(profile)
    }

    fn get_billing_profile(&self, tenant_id: &str) -> Option<TenantBillingProfile> {
        self.get_billing_profile_impl(tenant_id)
    }

    fn save_webhook_endpoint(
        &self,
        endpoint: WebhookEndpointRecord,
    ) -> Result<WebhookEndpointRecord, CommerceError> {
        self.save_webhook_endpoint_impl(endpoint)
    }

    fn list_webhook_endpoints(&self, tenant_id: &str) -> Vec<WebhookEndpointRecord> {
        self.list_webhook_endpoints_impl(tenant_id)
    }

    fn delete_webhook_endpoint(
        &self,
        tenant_id: &str,
        endpoint_id: &str,
    ) -> Result<(), CommerceError> {
        self.delete_webhook_endpoint_impl(tenant_id, endpoint_id)
    }

    fn save_risk_override(
        &self,
        record: RiskOverrideRecord,
    ) -> Result<RiskOverrideRecord, CommerceError> {
        self.save_risk_override_impl(record)
    }

    fn get_risk_override(&self, tenant_id: &str) -> Option<RiskOverrideRecord> {
        self.get_risk_override_impl(tenant_id)
    }

    fn upsert_saved_for_later(
        &self,
        item: SavedForLaterItem,
    ) -> Result<SavedForLaterItem, CommerceError> {
        self.upsert_saved_for_later_impl(item)
    }

    fn list_saved_for_later(&self, tenant_id: &str, owner_scope: &str) -> Vec<SavedForLaterItem> {
        self.list_saved_for_later_impl(tenant_id, owner_scope)
    }

    fn delete_saved_for_later(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        item_id: &str,
    ) -> Result<SavedForLaterItem, CommerceError> {
        self.delete_saved_for_later_impl(tenant_id, owner_scope, item_id)
    }

    fn save_product_bundle(&self, bundle: ProductBundle) -> Result<ProductBundle, CommerceError> {
        self.save_product_bundle_impl(bundle)
    }

    fn get_product_bundle(
        &self,
        tenant_id: &str,
        bundle_id: &str,
    ) -> Result<ProductBundle, CommerceError> {
        self.get_product_bundle_impl(tenant_id, bundle_id)
    }

    fn list_product_bundles(&self, tenant_id: &str) -> Vec<ProductBundle> {
        self.list_product_bundles_impl(tenant_id)
    }

    fn append_order_note(&self, note: OrderNoteRecord) -> Result<OrderNoteRecord, CommerceError> {
        self.append_order_note_impl(note)
    }

    fn list_order_notes(
        &self,
        tenant_id: &str,
        order_id: &str,
        include_internal: bool,
    ) -> Vec<OrderNoteRecord> {
        self.list_order_notes_impl(tenant_id, order_id, include_internal)
    }

    fn export_all_ops_for_tenant(&self, tenant_id: &str) -> TenantOpsSnapshot {
        self.export_all_ops_for_tenant_impl(tenant_id)
    }
}
