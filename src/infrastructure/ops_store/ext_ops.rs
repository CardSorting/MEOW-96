// [LAYER: INFRASTRUCTURE]
//! Outbox, Gift Cards, Payouts, Saved Addresses, BYOC Shipping Vault, and Zero-Truncation Snapshot
//! Export helper implementations for `PartitionedOpsStore`.

use chrono::Utc;

use crate::domain::interfaces::{
    ByocShippingConfig, CommerceError, CommerceEventRecord, DeliveryRouteRecord, GiftCardRecord,
    MerchantPayoutRecord, PurchasedShippingLabel, RiskOverrideRecord, SavedAddress,
    TenantBillingProfile, TenantOpsSnapshot, WebhookEndpointRecord, MAX_OUTBOX_DELIVERY_ATTEMPTS,
    MAX_SAVED_ADDRESSES_PER_BUYER, MAX_WEBHOOK_ENDPOINTS_PER_TENANT,
};

use super::{
    PartitionedOpsStore, MAX_BILLING_PROFILES, MAX_DELIVERY_ROUTES, MAX_GIFT_CARDS,
    MAX_OUTBOX_EVENTS, MAX_PAYOUTS, MAX_RISK_OVERRIDES, MAX_SAVED_ADDRESSES, MAX_SHIPPING_CONFIGS,
    MAX_SHIPPING_LABELS, MAX_WEBHOOK_ENDPOINTS,
};

impl PartitionedOpsStore {
    pub(super) fn append_outbox_event_impl(
        &self,
        event: CommerceEventRecord,
    ) -> CommerceEventRecord {
        let key = (event.tenant_id.clone(), event.event_id.clone());
        let mut guard = self.state.write();
        while guard.outbox_events.len() >= MAX_OUTBOX_EVENTS {
            if let Some(evict) = guard.outbox_order.pop_front() {
                guard.outbox_events.remove(&evict);
            } else {
                break;
            }
        }
        guard.outbox_order.push_back(key.clone());
        guard.outbox_events.insert(key, event.clone());
        event
    }

    pub(super) fn list_outbox_events_impl(
        &self,
        tenant_id: &str,
        only_unacked: bool,
        limit: usize,
    ) -> Vec<CommerceEventRecord> {
        let guard = self.state.read();
        let mut out: Vec<CommerceEventRecord> = guard
            .outbox_events
            .values()
            .filter(|e| e.tenant_id == tenant_id && (!only_unacked || !e.acked))
            .cloned()
            .collect();
        out.sort_by(|a, b| a.created_at.cmp(&b.created_at));
        out.truncate(limit.clamp(1, 500));
        out
    }

    pub(super) fn ack_outbox_event_impl(
        &self,
        tenant_id: &str,
        event_id: &str,
    ) -> Result<CommerceEventRecord, CommerceError> {
        let key = (tenant_id.to_string(), event_id.to_string());
        let mut guard = self.state.write();
        let ev = guard.outbox_events.get_mut(&key).ok_or_else(|| {
            CommerceError::NotFound(format!("outbox event '{event_id}' not found"))
        })?;
        ev.acked = true;
        ev.dead_lettered = false;
        ev.acked_at = Some(Utc::now());
        Ok(ev.clone())
    }

    pub(super) fn nack_outbox_event_impl(
        &self,
        tenant_id: &str,
        event_id: &str,
        error_message: String,
    ) -> Result<CommerceEventRecord, CommerceError> {
        let key = (tenant_id.to_string(), event_id.to_string());
        let mut guard = self.state.write();
        let ev = guard.outbox_events.get_mut(&key).ok_or_else(|| {
            CommerceError::NotFound(format!("outbox event '{event_id}' not found"))
        })?;
        if ev.acked {
            return Err(CommerceError::Conflict(format!(
                "outbox event '{event_id}' is already acknowledged"
            )));
        }
        ev.delivery_attempts = ev.delivery_attempts.saturating_add(1);
        ev.last_error = Some(error_message.chars().take(512).collect());
        if ev.delivery_attempts >= MAX_OUTBOX_DELIVERY_ATTEMPTS {
            ev.dead_lettered = true;
        }
        Ok(ev.clone())
    }

    pub(super) fn replay_outbox_event_impl(
        &self,
        tenant_id: &str,
        event_id: &str,
    ) -> Result<CommerceEventRecord, CommerceError> {
        let key = (tenant_id.to_string(), event_id.to_string());
        let mut guard = self.state.write();
        let ev = guard.outbox_events.get_mut(&key).ok_or_else(|| {
            CommerceError::NotFound(format!("outbox event '{event_id}' not found"))
        })?;
        ev.acked = false;
        ev.acked_at = None;
        ev.dead_lettered = false;
        ev.delivery_attempts = 0;
        ev.last_error = None;
        Ok(ev.clone())
    }

    pub(super) fn create_gift_card_impl(
        &self,
        card: GiftCardRecord,
    ) -> Result<GiftCardRecord, CommerceError> {
        let key = (card.tenant_id.clone(), card.card_id.clone());
        let mut guard = self.state.write();
        while guard.gift_cards.len() >= MAX_GIFT_CARDS {
            if let Some(evict) = guard.gift_card_order.pop_front() {
                guard.gift_cards.remove(&evict);
            } else {
                break;
            }
        }
        guard.gift_card_order.push_back(key.clone());
        guard.gift_cards.insert(key, card.clone());
        Ok(card)
    }

    pub(super) fn find_gift_card_by_hash_impl(
        &self,
        tenant_id: &str,
        code_hash: &str,
    ) -> Option<GiftCardRecord> {
        self.state
            .read()
            .gift_cards
            .values()
            .find(|c| c.tenant_id == tenant_id && c.code_hash == code_hash)
            .cloned()
    }

    pub(super) fn update_gift_card_impl(
        &self,
        card: GiftCardRecord,
    ) -> Result<GiftCardRecord, CommerceError> {
        let key = (card.tenant_id.clone(), card.card_id.clone());
        let mut guard = self.state.write();
        if !guard.gift_cards.contains_key(&key) {
            return Err(CommerceError::NotFound(format!(
                "gift card '{}' not found",
                card.card_id
            )));
        }
        guard.gift_cards.insert(key, card.clone());
        Ok(card)
    }

    pub(super) fn get_gift_card_impl(
        &self,
        tenant_id: &str,
        card_id: &str,
    ) -> Result<GiftCardRecord, CommerceError> {
        self.state
            .read()
            .gift_cards
            .get(&(tenant_id.to_string(), card_id.to_string()))
            .cloned()
            .ok_or_else(|| CommerceError::NotFound(format!("gift card '{card_id}' not found")))
    }

    pub(super) fn list_gift_cards_impl(
        &self,
        tenant_id: &str,
        limit: usize,
    ) -> Vec<GiftCardRecord> {
        let guard = self.state.read();
        let mut out: Vec<GiftCardRecord> = guard
            .gift_cards
            .values()
            .filter(|c| c.tenant_id == tenant_id)
            .cloned()
            .collect();
        out.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        out.truncate(limit.clamp(1, 500));
        out
    }

    pub(super) fn create_payout_impl(
        &self,
        payout: MerchantPayoutRecord,
    ) -> Result<MerchantPayoutRecord, CommerceError> {
        let key = (payout.tenant_id.clone(), payout.payout_id.clone());
        let mut guard = self.state.write();
        while guard.payouts.len() >= MAX_PAYOUTS {
            if let Some(evict) = guard.payout_order.pop_front() {
                guard.payouts.remove(&evict);
            } else {
                break;
            }
        }
        guard.payout_order.push_back(key.clone());
        guard.payouts.insert(key, payout.clone());
        Ok(payout)
    }

    pub(super) fn find_payout_by_idempotency_impl(
        &self,
        tenant_id: &str,
        idempotency_key: &str,
    ) -> Option<MerchantPayoutRecord> {
        self.state
            .read()
            .payouts
            .values()
            .find(|p| p.tenant_id == tenant_id && p.idempotency_key == idempotency_key)
            .cloned()
    }

    pub(super) fn list_payouts_impl(
        &self,
        tenant_id: &str,
        limit: usize,
    ) -> Vec<MerchantPayoutRecord> {
        let guard = self.state.read();
        let mut out: Vec<MerchantPayoutRecord> = guard
            .payouts
            .values()
            .filter(|p| p.tenant_id == tenant_id)
            .cloned()
            .collect();
        out.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        out.truncate(limit.clamp(1, 500));
        out
    }

    pub(super) fn upsert_saved_address_impl(
        &self,
        addr: SavedAddress,
    ) -> Result<SavedAddress, CommerceError> {
        let key = (addr.tenant_id.clone(), addr.address_id.clone());
        let mut guard = self.state.write();
        let is_new = !guard.saved_addresses.contains_key(&key);
        if is_new {
            let buyer_count = guard
                .saved_addresses
                .values()
                .filter(|a| a.tenant_id == addr.tenant_id && a.owner_scope == addr.owner_scope)
                .count();
            if buyer_count >= MAX_SAVED_ADDRESSES_PER_BUYER {
                return Err(CommerceError::Conflict(format!(
                    "buyer saved address limit ({MAX_SAVED_ADDRESSES_PER_BUYER}) reached"
                )));
            }
            while guard.saved_addresses.len() >= MAX_SAVED_ADDRESSES {
                if let Some(evict) = guard.saved_address_order.pop_front() {
                    guard.saved_addresses.remove(&evict);
                } else {
                    break;
                }
            }
            guard.saved_address_order.push_back(key.clone());
        }
        if addr.is_default {
            for existing in guard.saved_addresses.values_mut() {
                if existing.tenant_id == addr.tenant_id
                    && existing.owner_scope == addr.owner_scope
                    && existing.address_id != addr.address_id
                {
                    existing.is_default = false;
                }
            }
        }
        guard.saved_addresses.insert(key, addr.clone());
        Ok(addr)
    }

    pub(super) fn list_saved_addresses_impl(
        &self,
        tenant_id: &str,
        owner_scope: &str,
    ) -> Vec<SavedAddress> {
        let guard = self.state.read();
        let mut out: Vec<SavedAddress> = guard
            .saved_addresses
            .values()
            .filter(|a| a.tenant_id == tenant_id && a.owner_scope == owner_scope)
            .cloned()
            .collect();
        out.sort_by(|a, b| {
            b.is_default
                .cmp(&a.is_default)
                .then_with(|| b.updated_at.cmp(&a.updated_at))
        });
        out
    }

    pub(super) fn list_all_saved_addresses_impl(&self, tenant_id: &str) -> Vec<SavedAddress> {
        self.state
            .read()
            .saved_addresses
            .values()
            .filter(|a| a.tenant_id == tenant_id)
            .cloned()
            .collect()
    }

    pub(super) fn delete_saved_address_impl(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        address_id: &str,
    ) -> Result<(), CommerceError> {
        let key = (tenant_id.to_string(), address_id.to_string());
        let mut guard = self.state.write();
        let Some(existing) = guard.saved_addresses.get(&key) else {
            return Err(CommerceError::NotFound(format!(
                "saved address '{address_id}' not found"
            )));
        };
        if existing.owner_scope != owner_scope {
            return Err(CommerceError::Forbidden(
                "cannot delete another buyer's saved address".to_string(),
            ));
        }
        let state = &mut *guard;
        state.saved_addresses.remove(&key);
        if state.saved_address_order.len() > state.saved_addresses.len().saturating_mul(2).max(128)
        {
            let map = &state.saved_addresses;
            state.saved_address_order.retain(|k| map.contains_key(k));
        }
        Ok(())
    }

    pub(super) fn save_shipping_config_impl(
        &self,
        cfg: ByocShippingConfig,
    ) -> Result<ByocShippingConfig, CommerceError> {
        let mut guard = self.state.write();
        if !guard.shipping_configs.contains_key(&cfg.tenant_id) {
            while guard.shipping_configs.len() >= MAX_SHIPPING_CONFIGS {
                if let Some(evict) = guard.shipping_config_order.pop_front() {
                    guard.shipping_configs.remove(&evict);
                } else {
                    break;
                }
            }
            guard.shipping_config_order.push_back(cfg.tenant_id.clone());
        }
        guard
            .shipping_configs
            .insert(cfg.tenant_id.clone(), cfg.clone());
        Ok(cfg)
    }

    pub(super) fn get_shipping_config_impl(&self, tenant_id: &str) -> Option<ByocShippingConfig> {
        self.state.read().shipping_configs.get(tenant_id).cloned()
    }

    pub(super) fn delete_shipping_config_impl(&self, tenant_id: &str) -> Result<(), CommerceError> {
        let mut guard = self.state.write();
        let state = &mut *guard;
        state.shipping_configs.remove(tenant_id);
        if state.shipping_config_order.len()
            > state.shipping_configs.len().saturating_mul(2).max(64)
        {
            let map = &state.shipping_configs;
            state.shipping_config_order.retain(|k| map.contains_key(k));
        }
        Ok(())
    }

    pub(super) fn save_shipping_label_impl(
        &self,
        label: PurchasedShippingLabel,
    ) -> Result<PurchasedShippingLabel, CommerceError> {
        let key = (label.tenant_id.clone(), label.label_id.clone());
        let mut guard = self.state.write();
        while guard.shipping_labels.len() >= MAX_SHIPPING_LABELS {
            if let Some(evict) = guard.shipping_label_order.pop_front() {
                guard.shipping_labels.remove(&evict);
            } else {
                break;
            }
        }
        guard.shipping_label_order.push_back(key.clone());
        guard.shipping_labels.insert(key, label.clone());
        Ok(label)
    }

    pub(super) fn find_shipping_label_by_idempotency_impl(
        &self,
        tenant_id: &str,
        idempotency_key: &str,
    ) -> Option<PurchasedShippingLabel> {
        self.state
            .read()
            .shipping_labels
            .values()
            .find(|l| l.tenant_id == tenant_id && l.idempotency_key == idempotency_key)
            .cloned()
    }

    pub(super) fn save_delivery_route_impl(
        &self,
        route: DeliveryRouteRecord,
    ) -> Result<DeliveryRouteRecord, CommerceError> {
        let key = (route.tenant_id.clone(), route.route_id.clone());
        let mut guard = self.state.write();
        if !guard.delivery_routes.contains_key(&key) {
            while guard.delivery_routes.len() >= MAX_DELIVERY_ROUTES {
                if let Some(evict) = guard.delivery_route_order.pop_front() {
                    guard.delivery_routes.remove(&evict);
                } else {
                    break;
                }
            }
            guard.delivery_route_order.push_back(key.clone());
        }
        guard.delivery_routes.insert(key, route.clone());
        Ok(route)
    }

    pub(super) fn get_delivery_route_impl(
        &self,
        tenant_id: &str,
        route_id: &str,
    ) -> Result<DeliveryRouteRecord, CommerceError> {
        self.state
            .read()
            .delivery_routes
            .get(&(tenant_id.to_string(), route_id.to_string()))
            .cloned()
            .ok_or_else(|| {
                CommerceError::NotFound(format!("delivery route '{route_id}' not found"))
            })
    }

    pub(super) fn list_delivery_routes_impl(
        &self,
        tenant_id: &str,
        limit: usize,
    ) -> Vec<DeliveryRouteRecord> {
        let guard = self.state.read();
        let mut out: Vec<DeliveryRouteRecord> = guard
            .delivery_routes
            .values()
            .filter(|r| r.tenant_id == tenant_id)
            .cloned()
            .collect();
        out.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        out.truncate(limit.clamp(1, 500));
        out
    }

    pub(super) fn save_billing_profile_impl(
        &self,
        profile: TenantBillingProfile,
    ) -> Result<TenantBillingProfile, CommerceError> {
        let mut guard = self.state.write();
        if !guard.billing_profiles.contains_key(&profile.tenant_id) {
            while guard.billing_profiles.len() >= MAX_BILLING_PROFILES {
                if let Some(evict) = guard.billing_profile_order.pop_front() {
                    guard.billing_profiles.remove(&evict);
                } else {
                    break;
                }
            }
            guard
                .billing_profile_order
                .push_back(profile.tenant_id.clone());
        }
        guard
            .billing_profiles
            .insert(profile.tenant_id.clone(), profile.clone());
        Ok(profile)
    }

    pub(super) fn get_billing_profile_impl(&self, tenant_id: &str) -> Option<TenantBillingProfile> {
        self.state.read().billing_profiles.get(tenant_id).cloned()
    }

    pub(super) fn save_webhook_endpoint_impl(
        &self,
        endpoint: WebhookEndpointRecord,
    ) -> Result<WebhookEndpointRecord, CommerceError> {
        let key = (endpoint.tenant_id.clone(), endpoint.endpoint_id.clone());
        let mut guard = self.state.write();
        if !guard.webhook_endpoints.contains_key(&key) {
            let tenant_count = guard
                .webhook_endpoints
                .values()
                .filter(|w| w.tenant_id == endpoint.tenant_id)
                .count();
            if tenant_count >= MAX_WEBHOOK_ENDPOINTS_PER_TENANT {
                return Err(CommerceError::Conflict(format!(
                    "webhook endpoint limit ({MAX_WEBHOOK_ENDPOINTS_PER_TENANT}) reached"
                )));
            }
            while guard.webhook_endpoints.len() >= MAX_WEBHOOK_ENDPOINTS {
                if let Some(evict) = guard.webhook_endpoint_order.pop_front() {
                    guard.webhook_endpoints.remove(&evict);
                } else {
                    break;
                }
            }
            guard.webhook_endpoint_order.push_back(key.clone());
        }
        guard.webhook_endpoints.insert(key, endpoint.clone());
        Ok(endpoint)
    }

    pub(super) fn list_webhook_endpoints_impl(
        &self,
        tenant_id: &str,
    ) -> Vec<WebhookEndpointRecord> {
        let guard = self.state.read();
        let mut out: Vec<WebhookEndpointRecord> = guard
            .webhook_endpoints
            .values()
            .filter(|w| w.tenant_id == tenant_id)
            .cloned()
            .collect();
        out.sort_by(|a, b| a.created_at.cmp(&b.created_at));
        out
    }

    pub(super) fn delete_webhook_endpoint_impl(
        &self,
        tenant_id: &str,
        endpoint_id: &str,
    ) -> Result<(), CommerceError> {
        let key = (tenant_id.to_string(), endpoint_id.to_string());
        let mut guard = self.state.write();
        guard.webhook_endpoints.remove(&key).ok_or_else(|| {
            CommerceError::NotFound(format!("webhook endpoint '{endpoint_id}' not found"))
        })?;
        Ok(())
    }

    pub(super) fn save_risk_override_impl(
        &self,
        record: RiskOverrideRecord,
    ) -> Result<RiskOverrideRecord, CommerceError> {
        let mut guard = self.state.write();
        if !guard.risk_overrides.contains_key(&record.tenant_id) {
            while guard.risk_overrides.len() >= MAX_RISK_OVERRIDES {
                if let Some(evict) = guard.risk_override_order.pop_front() {
                    guard.risk_overrides.remove(&evict);
                } else {
                    break;
                }
            }
            guard
                .risk_override_order
                .push_back(record.tenant_id.clone());
        }
        guard
            .risk_overrides
            .insert(record.tenant_id.clone(), record.clone());
        Ok(record)
    }

    pub(super) fn get_risk_override_impl(&self, tenant_id: &str) -> Option<RiskOverrideRecord> {
        self.state.read().risk_overrides.get(tenant_id).cloned()
    }

    pub(super) fn export_all_ops_for_tenant_impl(&self, tenant_id: &str) -> TenantOpsSnapshot {
        let guard = self.state.read();
        TenantOpsSnapshot {
            shipments: guard
                .shipments
                .values()
                .filter(|s| s.tenant_id == tenant_id)
                .cloned()
                .collect(),
            exceptions: guard
                .exceptions
                .values()
                .filter(|e| e.tenant_id == tenant_id)
                .cloned()
                .collect(),
            returns: guard
                .returns
                .values()
                .filter(|r| r.tenant_id == tenant_id)
                .cloned()
                .collect(),
            entitlements: guard
                .entitlements
                .values()
                .filter(|e| e.tenant_id == tenant_id)
                .cloned()
                .collect(),
            outbox_events: guard
                .outbox_events
                .values()
                .filter(|e| e.tenant_id == tenant_id)
                .cloned()
                .collect(),
            gift_cards: guard
                .gift_cards
                .values()
                .filter(|c| c.tenant_id == tenant_id)
                .cloned()
                .collect(),
            payouts: guard
                .payouts
                .values()
                .filter(|p| p.tenant_id == tenant_id)
                .cloned()
                .collect(),
            saved_addresses: guard
                .saved_addresses
                .values()
                .filter(|a| a.tenant_id == tenant_id)
                .cloned()
                .collect(),
            local_config: guard.local_configs.get(tenant_id).cloned(),
            shipping_config: guard.shipping_configs.get(tenant_id).cloned(),
            shipping_labels: guard
                .shipping_labels
                .values()
                .filter(|l| l.tenant_id == tenant_id)
                .cloned()
                .collect(),
            delivery_routes: guard
                .delivery_routes
                .values()
                .filter(|r| r.tenant_id == tenant_id)
                .cloned()
                .collect(),
            billing_profile: guard.billing_profiles.get(tenant_id).cloned(),
            webhook_endpoints: guard
                .webhook_endpoints
                .values()
                .filter(|w| w.tenant_id == tenant_id)
                .cloned()
                .collect(),
            risk_override: guard.risk_overrides.get(tenant_id).cloned(),
            saved_for_later: guard
                .saved_for_later
                .values()
                .filter(|s| s.tenant_id == tenant_id)
                .cloned()
                .collect(),
            product_bundles: guard
                .product_bundles
                .values()
                .filter(|b| b.tenant_id == tenant_id)
                .cloned()
                .collect(),
            order_notes: guard
                .order_notes
                .values()
                .filter(|n| n.tenant_id == tenant_id)
                .cloned()
                .collect(),
        }
    }
}
