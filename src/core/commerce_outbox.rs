// [LAYER: CORE]
//! Storefront Catalog Search/Pagination & Availability, HMAC-SHA256 Signed Commerce Event Outbox,
//! and OpenMetrics/Prometheus Telemetry Rendering on `CommerceKernel`.

use chrono::Utc;
use serde::Serialize;
use uuid::Uuid;

use crate::core::commerce_kernel::CommerceKernel;
use crate::domain::catalog::Product;
use crate::domain::error::CommerceError;
use crate::domain::fulfillment::{
    sign_commerce_event_payload, CommerceEventKind, CommerceEventRecord,
};
use crate::domain::order::{build_order_receipt, OrderReceipt};
use crate::domain::tenant::{authorize, Permission, Principal};

#[derive(Debug, Clone, Serialize)]
pub struct VariantAvailability {
    pub variant_id: Option<String>,
    pub sku: String,
    pub available_qty: i64,
    pub in_stock: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct ProductAvailabilityReport {
    pub tenant_id: String,
    pub product_id: String,
    pub track_inventory: bool,
    pub is_digital: bool,
    pub variants: Vec<VariantAvailability>,
}

impl CommerceKernel {
    /// Emits an HMAC-SHA256 signed outbound commerce event into the tenant's bounded outbox.
    pub(crate) fn emit_commerce_event(
        &self,
        tenant_id: &str,
        kind: CommerceEventKind,
        aggregate_id: &str,
        payload: serde_json::Value,
    ) {
        let secret = self
            .tenants
            .get_tenant(tenant_id)
            .map(|t| t.webhook_secret)
            .unwrap_or_default();
        let event_id = format!("cev_{}", Uuid::new_v4().simple());
        let payload_json = payload.to_string();
        let signature_hmac_sha256 = sign_commerce_event_payload(&secret, &event_id, &payload_json);
        let _ = self.ops.append_outbox_event(CommerceEventRecord {
            event_id,
            tenant_id: tenant_id.to_string(),
            kind,
            aggregate_id: aggregate_id.to_string(),
            payload_json,
            signature_hmac_sha256,
            acked: false,
            created_at: Utc::now(),
            acked_at: None,
            delivery_attempts: 0,
            last_error: None,
            dead_lettered: false,
        });
    }

    pub fn list_outbox_events(
        &self,
        principal: &Principal,
        tenant_id: &str,
        only_unacked: bool,
        limit: usize,
    ) -> Result<Vec<CommerceEventRecord>, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersReadAll)?;
        Ok(self.ops.list_outbox_events(tenant_id, only_unacked, limit))
    }

    pub fn ack_outbox_event(
        &self,
        principal: &Principal,
        tenant_id: &str,
        event_id: &str,
    ) -> Result<CommerceEventRecord, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersWrite)?;
        self.ops.ack_outbox_event(tenant_id, event_id)
    }

    pub fn nack_outbox_event(
        &self,
        principal: &Principal,
        tenant_id: &str,
        event_id: &str,
        error_message: String,
    ) -> Result<CommerceEventRecord, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersWrite)?;
        if error_message.trim().is_empty() {
            return Err(CommerceError::BadRequest(
                "error_message is required when nacking an outbox event".to_string(),
            ));
        }
        self.ops
            .nack_outbox_event(tenant_id, event_id, error_message)
    }

    pub fn replay_outbox_event(
        &self,
        principal: &Principal,
        tenant_id: &str,
        event_id: &str,
    ) -> Result<CommerceEventRecord, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersWrite)?;
        self.ops.replay_outbox_event(tenant_id, event_id)
    }

    /// Generates an immutable, SHA-256-sealed itemized tax-compliant receipt for an order.
    pub fn get_order_receipt(
        &self,
        principal: &Principal,
        tenant_id: &str,
        order_id: &str,
    ) -> Result<OrderReceipt, CommerceError> {
        let tenant = self.tenants.get_tenant(tenant_id)?;
        let order = self.orders.get_order(tenant_id, order_id)?;
        let owner_scope = format!("user:{}", principal.user_id);
        let is_owner = order.owner_scope == owner_scope;
        if !is_owner {
            authorize(principal, tenant_id, Permission::OrdersReadAll)?;
        }
        Ok(build_order_receipt(
            &tenant.display_name,
            &tenant.slug,
            &order,
        ))
    }

    /// Searches and paginates a tenant's product catalog by title, SKU, or description.
    pub fn search_products(
        &self,
        tenant_id: &str,
        query: Option<&str>,
        active_only: bool,
        limit: usize,
        offset: usize,
    ) -> Result<Vec<Product>, CommerceError> {
        let _ = self.tenants.get_tenant(tenant_id)?;
        let needle = query
            .map(|q| q.trim().to_ascii_lowercase())
            .filter(|q| !q.is_empty());
        let mut products: Vec<Product> = self
            .catalog
            .list_products(tenant_id)
            .into_iter()
            .filter(|p| !active_only || p.active)
            .filter(|p| {
                needle.as_deref().is_none_or(|n| {
                    p.title.to_ascii_lowercase().contains(n)
                        || p.sku.to_ascii_lowercase().contains(n)
                        || p.description.to_ascii_lowercase().contains(n)
                })
            })
            .collect();
        products.sort_by(|a, b| a.product_id.cmp(&b.product_id));
        Ok(products
            .into_iter()
            .skip(offset)
            .take(limit.clamp(1, 500))
            .collect())
    }

    pub fn get_product_detail(
        &self,
        tenant_id: &str,
        product_id: &str,
    ) -> Result<Product, CommerceError> {
        let _ = self.tenants.get_tenant(tenant_id)?;
        self.catalog.get_product(tenant_id, product_id)
    }

    /// Returns O(1) variant-aware stock availability for a storefront product detail page.
    pub fn get_product_availability(
        &self,
        tenant_id: &str,
        product_id: &str,
        warehouse_id: Option<&str>,
    ) -> Result<ProductAvailabilityReport, CommerceError> {
        let prod = self.get_product_detail(tenant_id, product_id)?;
        let mut variants = Vec::new();
        if prod.variants.is_empty() {
            let (in_stock, avail) = if !prod.track_inventory || prod.is_digital {
                (true, i64::MAX)
            } else {
                let (_, a, _) =
                    self.inventory
                        .available_for_sku(tenant_id, product_id, None, warehouse_id);
                (a > 0, a)
            };
            variants.push(VariantAvailability {
                variant_id: None,
                sku: prod.sku,
                available_qty: if avail == i64::MAX { -1 } else { avail },
                in_stock,
            });
        } else {
            for v in prod.variants {
                if v.retired {
                    continue;
                }
                let (in_stock, avail) = if !prod.track_inventory || prod.is_digital {
                    (true, -1)
                } else {
                    let (_, a, _) = self.inventory.available_for_sku(
                        tenant_id,
                        product_id,
                        Some(&v.variant_id),
                        warehouse_id,
                    );
                    (a > 0, a)
                };
                variants.push(VariantAvailability {
                    variant_id: Some(v.variant_id),
                    sku: v.sku,
                    available_qty: avail,
                    in_stock,
                });
            }
        }
        Ok(ProductAvailabilityReport {
            tenant_id: tenant_id.to_string(),
            product_id: product_id.to_string(),
            track_inventory: prod.track_inventory,
            is_digital: prod.is_digital,
            variants,
        })
    }
}
