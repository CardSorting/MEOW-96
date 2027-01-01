// [LAYER: INFRASTRUCTURE]
//! Partitioned Order, PaymentIntent, Idempotency Index, and Bounded Webhook Dedup Store.

use std::collections::HashMap;

use chrono::Utc;

use crate::domain::interfaces::{CommerceError, IOrderStore, Order, PaymentIntentRecord};
use crate::plumbing::sync::SharedState;
use crate::plumbing::telemetry::BoundedIdDedupRing;

type OrderKey = (String, String);
type IdemKey = (String, String, String);
type IntentKey = (String, String);

struct OrderState {
    orders: HashMap<OrderKey, Order>,
    by_idempotency: HashMap<IdemKey, String>,
    by_payment_intent: HashMap<IntentKey, String>,
    intents: HashMap<IntentKey, PaymentIntentRecord>,
    webhook_dedup: BoundedIdDedupRing,
}

impl Default for OrderState {
    fn default() -> Self {
        Self {
            orders: HashMap::new(),
            by_idempotency: HashMap::new(),
            by_payment_intent: HashMap::new(),
            intents: HashMap::new(),
            webhook_dedup: BoundedIdDedupRing::with_capacity(8_192),
        }
    }
}

/// Partitioned order & webhook deduplication store implementing `IOrderStore`.
#[derive(Clone, Default)]
pub struct PartitionedOrderStore {
    state: SharedState<OrderState>,
}

impl PartitionedOrderStore {
    pub fn new() -> Self {
        Self::default()
    }
}

impl IOrderStore for PartitionedOrderStore {
    fn insert_order(&self, mut order: Order) -> Result<Order, CommerceError> {
        let mut guard = self.state.write();
        let okey = (order.tenant_id.clone(), order.order_id.clone());
        if guard.orders.contains_key(&okey) {
            return Err(CommerceError::Conflict(format!(
                "order '{}' already exists",
                order.order_id
            )));
        }
        let ikey = (
            order.tenant_id.clone(),
            order.owner_scope.clone(),
            order.idempotency_key.clone(),
        );
        if let Some(existing_id) = guard.by_idempotency.get(&ikey) {
            return Err(CommerceError::Conflict(format!(
                "idempotency key already bound to order '{existing_id}'"
            )));
        }
        order.version = 1;
        order.updated_at = Utc::now();
        if let Some(ref pi) = order.payment_intent_id {
            guard.by_payment_intent.insert(
                (order.tenant_id.clone(), pi.clone()),
                order.order_id.clone(),
            );
        }
        guard.by_idempotency.insert(ikey, order.order_id.clone());
        guard.orders.insert(okey, order.clone());
        Ok(order)
    }

    fn update_order(
        &self,
        mut order: Order,
        expected_version: u64,
    ) -> Result<Order, CommerceError> {
        let mut guard = self.state.write();
        let okey = (order.tenant_id.clone(), order.order_id.clone());
        let current = guard.orders.get(&okey).ok_or_else(|| {
            CommerceError::NotFound(format!("order '{}' not found", order.order_id))
        })?;
        if current.version != expected_version {
            return Err(CommerceError::Conflict(format!(
                "order '{}' version conflict: expected {expected_version}, got {}",
                order.order_id, current.version
            )));
        }
        order.version = current.version.saturating_add(1);
        order.updated_at = Utc::now();
        if let Some(ref pi) = order.payment_intent_id {
            guard.by_payment_intent.insert(
                (order.tenant_id.clone(), pi.clone()),
                order.order_id.clone(),
            );
        }
        guard.orders.insert(okey, order.clone());
        Ok(order)
    }

    fn get_order(&self, tenant_id: &str, order_id: &str) -> Result<Order, CommerceError> {
        self.state
            .read()
            .orders
            .get(&(tenant_id.to_string(), order_id.to_string()))
            .cloned()
            .ok_or_else(|| CommerceError::NotFound(format!("order '{order_id}' not found")))
    }

    fn find_by_idempotency(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        idempotency_key: &str,
    ) -> Option<Order> {
        let guard = self.state.read();
        let oid = guard.by_idempotency.get(&(
            tenant_id.to_string(),
            owner_scope.to_string(),
            idempotency_key.to_string(),
        ))?;
        guard
            .orders
            .get(&(tenant_id.to_string(), oid.clone()))
            .cloned()
    }

    fn find_by_payment_intent(&self, tenant_id: &str, payment_intent_id: &str) -> Option<Order> {
        let guard = self.state.read();
        let oid = guard
            .by_payment_intent
            .get(&(tenant_id.to_string(), payment_intent_id.to_string()))?;
        guard
            .orders
            .get(&(tenant_id.to_string(), oid.clone()))
            .cloned()
    }

    fn list_orders_for_owner(&self, tenant_id: &str, owner_scope: &str) -> Vec<Order> {
        let guard = self.state.read();
        let mut out: Vec<Order> = guard
            .orders
            .values()
            .filter(|o| o.tenant_id == tenant_id && o.owner_scope == owner_scope)
            .cloned()
            .collect();
        out.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        out
    }

    fn list_orders(&self, tenant_id: &str, limit: usize) -> Vec<Order> {
        let guard = self.state.read();
        let mut out: Vec<Order> = guard
            .orders
            .values()
            .filter(|o| o.tenant_id == tenant_id)
            .cloned()
            .collect();
        out.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        out.truncate(limit.clamp(1, 500));
        out
    }

    fn export_all_orders(&self, tenant_id: &str) -> Vec<Order> {
        let guard = self.state.read();
        let mut out: Vec<Order> = guard
            .orders
            .values()
            .filter(|o| o.tenant_id == tenant_id)
            .cloned()
            .collect();
        out.sort_by(|a, b| a.created_at.cmp(&b.created_at));
        out
    }

    fn save_payment_intent(&self, intent: PaymentIntentRecord) -> Result<(), CommerceError> {
        let mut guard = self.state.write();
        guard
            .intents
            .insert((intent.tenant_id.clone(), intent.intent_id.clone()), intent);
        Ok(())
    }

    fn get_payment_intent(&self, tenant_id: &str, intent_id: &str) -> Option<PaymentIntentRecord> {
        self.state
            .read()
            .intents
            .get(&(tenant_id.to_string(), intent_id.to_string()))
            .cloned()
    }

    fn claim_webhook_event(&self, event_id: &str) -> bool {
        self.state
            .write()
            .webhook_dedup
            .try_claim(event_id.to_string())
    }
}
