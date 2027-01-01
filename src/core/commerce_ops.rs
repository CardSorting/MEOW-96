// [LAYER: CORE]
//! Carrier Shipments, Tracking Events, Operational Exception Queue, Non-AI Batch Catalog
//! Ingestion, and On-Demand Inventory Reservation Expiry for `CommerceKernel`.

use chrono::Utc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::core::commerce_kernel::CommerceKernel;
use crate::domain::catalog::Product;
use crate::domain::error::CommerceError;
use crate::domain::fulfillment::{
    ExceptionKind, ExceptionStatus, OperationalException, ShipmentEvent, ShipmentRecord,
    ShipmentStatus,
};
use crate::domain::inventory::SkuKey;
use crate::domain::order::{FulfillmentStatus, OrderStatus};
use crate::domain::payment::PaymentStatus;
use crate::domain::tenant::{authorize, enforce_tenant_active, Permission, Principal};

pub const MAX_BATCH_PRODUCTS: usize = 500;

#[derive(Debug, Clone, Deserialize)]
pub struct BatchProductItemInput {
    pub product: Product,
    #[serde(default)]
    pub initial_stock: Option<i64>,
    #[serde(default = "default_wh")]
    pub warehouse_id: String,
}

fn default_wh() -> String {
    "wh_primary".to_string()
}

#[derive(Debug, Clone, Serialize)]
pub struct BatchProductItemOutcome {
    pub product_id: String,
    pub ok: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct BatchProductsResult {
    pub created_count: usize,
    pub failed_count: usize,
    pub results: Vec<BatchProductItemOutcome>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ExpireReservationsResult {
    pub expired_holds_released: usize,
    pub conservation_healthy: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct StaleOrderRecoveryReport {
    pub recovered_order_ids: Vec<String>,
    pub holds_released: usize,
    pub exceptions_resolved: usize,
}

impl CommerceKernel {
    pub fn create_shipment(
        &self,
        principal: &Principal,
        tenant_id: &str,
        order_id: &str,
        carrier: String,
        tracking_number: String,
    ) -> Result<ShipmentRecord, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersWrite)?;
        if carrier.trim().is_empty() || tracking_number.trim().is_empty() {
            return Err(CommerceError::BadRequest(
                "carrier and tracking_number must be non-empty".to_string(),
            ));
        }
        let mut order = self.orders.get_order(tenant_id, order_id)?;
        let expected_ver = order.version;
        if let Some(next_fulfill) = ShipmentStatus::LabelCreated.to_fulfillment_status() {
            let _ = order.transition_fulfillment(next_fulfill);
            let _ = self.orders.update_order(order, expected_ver);
        }
        let now = Utc::now();
        let shipment = ShipmentRecord {
            shipment_id: format!("shp_{}", Uuid::new_v4().simple()),
            tenant_id: tenant_id.to_string(),
            order_id: order_id.to_string(),
            carrier: carrier.trim().to_string(),
            tracking_number: tracking_number.trim().to_string(),
            status: ShipmentStatus::LabelCreated,
            events: vec![ShipmentEvent {
                event_id: format!("sev_{}", Uuid::new_v4().simple()),
                status: ShipmentStatus::LabelCreated,
                location: None,
                detail: "shipping label created".to_string(),
                occurred_at: now,
            }],
            created_at: now,
            updated_at: now,
        };
        self.ops.create_shipment(shipment)
    }

    pub fn record_shipment_event(
        &self,
        principal: &Principal,
        tenant_id: &str,
        shipment_id: &str,
        status: ShipmentStatus,
        location: Option<String>,
        detail: String,
    ) -> Result<ShipmentRecord, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersWrite)?;
        let event = ShipmentEvent {
            event_id: format!("sev_{}", Uuid::new_v4().simple()),
            status,
            location,
            detail: detail.clone(),
            occurred_at: Utc::now(),
        };
        let rec = self
            .ops
            .append_shipment_event(tenant_id, shipment_id, event)?;

        if let Some(next_fulfill) = status.to_fulfillment_status() {
            if let Ok(mut order) = self.orders.get_order(tenant_id, &rec.order_id) {
                let ver = order.version;
                if order.transition_fulfillment(next_fulfill).is_ok() {
                    let _ = self.orders.update_order(order, ver);
                }
            }
            if status == ShipmentStatus::Delivered {
                self.emit_commerce_event(
                    tenant_id,
                    crate::domain::fulfillment::CommerceEventKind::ShipmentDelivered,
                    &rec.shipment_id,
                    serde_json::json!({
                        "shipment_id": rec.shipment_id,
                        "order_id": rec.order_id,
                        "carrier": rec.carrier,
                    }),
                );
            }
        } else if status == ShipmentStatus::Exception {
            let _ = self.open_system_exception(
                tenant_id,
                Some(rec.order_id.clone()),
                ExceptionKind::CarrierDelay,
                "high",
                format!("carrier exception on {}: {detail}", rec.tracking_number),
            );
        }
        Ok(rec)
    }

    pub fn list_order_shipments(&self, tenant_id: &str, order_id: &str) -> Vec<ShipmentRecord> {
        self.ops.list_order_shipments(tenant_id, order_id)
    }

    pub(crate) fn open_system_exception(
        &self,
        tenant_id: &str,
        order_id: Option<String>,
        kind: ExceptionKind,
        severity: &str,
        summary: String,
    ) -> Result<OperationalException, CommerceError> {
        self.ops.open_exception(OperationalException {
            exception_id: format!("exc_{}", Uuid::new_v4().simple()),
            tenant_id: tenant_id.to_string(),
            order_id,
            kind,
            severity: severity.to_string(),
            summary,
            status: ExceptionStatus::Open,
            resolution_note: None,
            resolved_by: None,
            created_at: Utc::now(),
            resolved_at: None,
        })
    }

    pub fn list_exceptions(
        &self,
        principal: &Principal,
        tenant_id: &str,
        only_open: bool,
        limit: usize,
    ) -> Result<Vec<OperationalException>, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersReadAll)?;
        Ok(self.ops.list_exceptions(tenant_id, only_open, limit))
    }

    pub fn resolve_exception(
        &self,
        principal: &Principal,
        tenant_id: &str,
        exception_id: &str,
        resolution_note: String,
    ) -> Result<OperationalException, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersWrite)?;
        self.ops
            .resolve_exception(tenant_id, exception_id, &principal.user_id, resolution_note)
    }

    /// Non-AI bulk product ingestion (up to 500 items) with per-item outcome reporting & stock seed.
    pub fn batch_upsert_products(
        &self,
        principal: &Principal,
        tenant_id: &str,
        items: Vec<BatchProductItemInput>,
    ) -> Result<BatchProductsResult, CommerceError> {
        authorize(principal, tenant_id, Permission::CatalogWrite)?;
        let tenant = self.tenants.get_tenant(tenant_id)?;
        enforce_tenant_active(&tenant)?;
        if items.is_empty() || items.len() > MAX_BATCH_PRODUCTS {
            return Err(CommerceError::BadRequest(format!(
                "batch size must be between 1 and {MAX_BATCH_PRODUCTS}"
            )));
        }
        let mut results = Vec::with_capacity(items.len());
        let mut created_count = 0usize;
        let mut failed_count = 0usize;

        for mut item in items {
            item.product.tenant_id = tenant_id.to_string();
            let pid = item.product.product_id.clone();
            match self.upsert_product(principal, item.product) {
                Ok(saved) => {
                    if let Some(qty) = item.initial_stock.filter(|&q| q >= 0) {
                        let key =
                            SkuKey::new(tenant_id, &saved.product_id, None, item.warehouse_id);
                        let _ = self.inventory.set_stock(key, qty, &principal.user_id);
                    }
                    created_count += 1;
                    results.push(BatchProductItemOutcome {
                        product_id: saved.product_id,
                        ok: true,
                        error: None,
                    });
                }
                Err(err) => {
                    failed_count += 1;
                    results.push(BatchProductItemOutcome {
                        product_id: pid,
                        ok: false,
                        error: Some(err.to_string()),
                    });
                }
            }
        }
        Ok(BatchProductsResult {
            created_count,
            failed_count,
            results,
        })
    }

    /// Reclaims expired soft inventory holds on demand and returns fresh conservation proof.
    pub fn expire_inventory_reservations(
        &self,
        principal: &Principal,
        tenant_id: &str,
    ) -> Result<ExpireReservationsResult, CommerceError> {
        authorize(principal, tenant_id, Permission::InventoryWrite)?;
        let released = self.inventory.sweep_expired_holds(Utc::now());
        let conservation = self.inventory.verify_conservation();
        Ok(ExpireReservationsResult {
            expired_holds_released: released,
            conservation_healthy: conservation.healthy,
        })
    }

    /// Deterministically recovers stale `PaymentStatus::Ambiguous` orders older than
    /// `stale_after_secs`: releases lingering holds, voids/cancels orders, and auto-resolves
    /// open `PaymentAmbiguous` exceptions.
    pub fn recover_stale_ambiguous_orders(
        &self,
        principal: &Principal,
        tenant_id: &str,
        stale_after_secs: i64,
    ) -> Result<StaleOrderRecoveryReport, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersWrite)?;
        let cutoff = Utc::now() - chrono::Duration::seconds(stale_after_secs.max(0));
        let orders = self.orders.list_orders(tenant_id, 500);
        let open_excs = self.ops.list_exceptions(tenant_id, true, 500);

        let mut recovered_order_ids = Vec::new();
        let mut holds_released = 0usize;
        let mut exceptions_resolved = 0usize;

        for mut ord in orders {
            if ord.payment_status != PaymentStatus::Ambiguous || ord.created_at > cutoff {
                continue;
            }
            if let Some(ref pi_id) = ord.payment_intent_id {
                if let Ok(Some(res)) = self.breakwater.find_reservation_by_intent(pi_id) {
                    if res.status == crate::domain::breakwater::ReservationStatus::UnknownAmbiguous
                        && principal.role != crate::domain::tenant::TenantRole::PlatformAdmin
                    {
                        // Phase 2 invariant: unknown live exposure stays reserved until operator reconciliation.
                        continue;
                    }
                }
            }
            let expected_ver = ord.version;
            if let Some(hold_ids) = self.active_holds_by_order.lock().remove(&ord.order_id) {
                if !hold_ids.is_empty() {
                    holds_released += self
                        .inventory
                        .release_holds(&hold_ids, "system:stale_recovery")
                        .unwrap_or(0);
                }
            }
            ord.payment_status = PaymentStatus::Voided;
            ord.status = OrderStatus::Cancelled;
            ord.fulfillment_status = FulfillmentStatus::Cancelled;
            if self.orders.update_order(ord.clone(), expected_ver).is_ok() {
                for exc in open_excs.iter().filter(|e| {
                    e.kind == ExceptionKind::PaymentAmbiguous
                        && e.order_id.as_deref() == Some(ord.order_id.as_str())
                }) {
                    if self
                        .ops
                        .resolve_exception(
                            tenant_id,
                            &exc.exception_id,
                            &principal.user_id,
                            "auto_resolved_stale_ambiguous_order".to_string(),
                        )
                        .is_ok()
                    {
                        exceptions_resolved += 1;
                    }
                }
                recovered_order_ids.push(ord.order_id);
            }
        }

        Ok(StaleOrderRecoveryReport {
            recovered_order_ids,
            holds_released,
            exceptions_resolved,
        })
    }
}
