// [LAYER: CORE]
//! Digital Product Entitlements, Merchant Commerce Analytics, and Safe CSV Export on `CommerceKernel`.

use chrono::Utc;
use uuid::Uuid;

use crate::core::commerce_kernel::CommerceKernel;
use crate::domain::error::CommerceError;
use crate::domain::fulfillment::{DigitalEntitlement, EntitlementStatus, ReturnStatus};
use crate::domain::order::{
    compute_merchant_analytics, export_orders_csv, LowStockAlert, MerchantCommerceAnalytics, Order,
};
use crate::domain::tenant::{authorize, Permission, Principal, TenantRole};
use crate::plumbing::crypto::sha256_hex;

const DEFAULT_MAX_DIGITAL_DOWNLOADS: u32 = 5;

impl CommerceKernel {
    /// Grants digital entitlements for every `is_digital` line item in a captured order.
    pub(crate) fn grant_digital_entitlements_for_order(&self, order: &Order) {
        let now = Utc::now();
        for line in &order.items {
            if !line.is_digital {
                continue;
            }
            let raw_key = format!("lic_{}_{}", order.order_id, Uuid::new_v4().simple());
            let ent = DigitalEntitlement {
                entitlement_id: format!("ent_{}", Uuid::new_v4().simple()),
                tenant_id: order.tenant_id.clone(),
                order_id: order.order_id.clone(),
                line_id: line.line_id.clone(),
                product_id: line.product_id.clone(),
                variant_id: line.variant_id.clone(),
                owner_scope: order.owner_scope.clone(),
                license_key_hash: sha256_hex(raw_key.as_bytes()),
                download_count: 0,
                max_downloads: DEFAULT_MAX_DIGITAL_DOWNLOADS,
                status: EntitlementStatus::Active,
                revoked_reason: None,
                granted_at: now,
                revoked_at: None,
            };
            let _ = self.ops.grant_entitlement(ent);
        }
    }

    pub fn list_customer_entitlements(
        &self,
        tenant_id: &str,
        owner_scope: &str,
    ) -> Result<Vec<DigitalEntitlement>, CommerceError> {
        let _ = self.tenants.get_tenant(tenant_id)?;
        Ok(self
            .ops
            .list_entitlements(tenant_id, Some(owner_scope), None, 200))
    }

    pub fn list_order_entitlements(
        &self,
        principal: &Principal,
        tenant_id: &str,
        order_id: &str,
    ) -> Result<Vec<DigitalEntitlement>, CommerceError> {
        let order = self.orders.get_order(tenant_id, order_id)?;
        let caller_scope = format!("user:{}", principal.user_id);
        let is_staff = matches!(
            principal.role,
            TenantRole::PlatformAdmin | TenantRole::TenantOwner | TenantRole::TenantStaff
        );
        if principal.role != TenantRole::PlatformAdmin && principal.tenant_id != tenant_id {
            return Err(CommerceError::CrossTenantViolation {
                expected: tenant_id.to_string(),
                actual: principal.tenant_id.clone(),
            });
        }
        if !is_staff && order.owner_scope != caller_scope {
            return Err(CommerceError::Forbidden(
                "cannot view digital entitlements for another buyer's order".to_string(),
            ));
        }
        Ok(self
            .ops
            .list_entitlements(tenant_id, None, Some(order_id), 200))
    }

    pub fn redeem_digital_download(
        &self,
        tenant_id: &str,
        entitlement_id: &str,
        owner_scope: &str,
    ) -> Result<DigitalEntitlement, CommerceError> {
        let _ = self.tenants.get_tenant(tenant_id)?;
        self.ops
            .record_entitlement_download(tenant_id, entitlement_id, owner_scope)
    }

    pub fn get_merchant_analytics(
        &self,
        principal: &Principal,
        tenant_id: &str,
        low_stock_threshold: i64,
    ) -> Result<MerchantCommerceAnalytics, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersReadAll)?;
        let tenant = self.tenants.get_tenant(tenant_id)?;
        let orders = self.orders.list_orders(tenant_id, 500);
        let open_exceptions = self.ops.list_exceptions(tenant_id, true, 500).len();
        let open_returns = self
            .ops
            .list_returns(tenant_id, None, 500)
            .into_iter()
            .filter(|r| matches!(r.status, ReturnStatus::Requested | ReturnStatus::Approved))
            .count();
        let active_entitlements = self
            .ops
            .list_entitlements(tenant_id, None, None, 500)
            .into_iter()
            .filter(|e| e.status == EntitlementStatus::Active)
            .count();

        let threshold = low_stock_threshold.max(0);
        let mut low_stock_skus = Vec::new();
        for prod in self.catalog.list_products(tenant_id) {
            if !prod.track_inventory || prod.is_digital || !prod.active {
                continue;
            }
            if prod.variants.is_empty() {
                let (_, avail, _) =
                    self.inventory
                        .available_for_sku(tenant_id, &prod.product_id, None, None);
                if avail <= threshold {
                    low_stock_skus.push(LowStockAlert {
                        product_id: prod.product_id.clone(),
                        variant_id: None,
                        sku: prod.sku.clone(),
                        title: prod.title.clone(),
                        available_qty: avail,
                    });
                }
            } else {
                for v in &prod.variants {
                    if v.retired {
                        continue;
                    }
                    let (_, avail, _) = self.inventory.available_for_sku(
                        tenant_id,
                        &prod.product_id,
                        Some(&v.variant_id),
                        None,
                    );
                    if avail <= threshold {
                        low_stock_skus.push(LowStockAlert {
                            product_id: prod.product_id.clone(),
                            variant_id: Some(v.variant_id.clone()),
                            sku: v.sku.clone(),
                            title: format!("{} ({})", prod.title, v.label),
                            available_qty: avail,
                        });
                    }
                }
            }
        }

        Ok(compute_merchant_analytics(
            tenant_id,
            tenant.default_currency.as_str(),
            &orders,
            open_exceptions,
            open_returns,
            active_entitlements,
            low_stock_skus,
        ))
    }

    pub fn export_orders_csv_report(
        &self,
        principal: &Principal,
        tenant_id: &str,
        limit: usize,
    ) -> Result<String, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersReadAll)?;
        let orders = self.orders.list_orders(tenant_id, limit.clamp(1, 500));
        Ok(export_orders_csv(&orders))
    }

    /// Surfaces high-value idle carts (`idle >= min_idle_secs`, sorted by subtotal descending)
    /// for merchant abandoned-cart recovery workflows.
    pub fn list_abandoned_carts(
        &self,
        principal: &Principal,
        tenant_id: &str,
        min_idle_secs: u64,
        limit: usize,
    ) -> Result<Vec<AbandonedCartSummary>, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersReadAll)?;
        let now = Utc::now();
        let carts = self
            .carts
            .list_abandoned_carts(tenant_id, min_idle_secs, limit);
        Ok(carts
            .into_iter()
            .map(|c| AbandonedCartSummary {
                cart_id: c.cart_id,
                owner_scope: c.owner_scope,
                is_guest: c.is_guest,
                item_count: c.item_count,
                subtotal_minor: c.subtotal_minor,
                currency: c.currency.as_str().to_string(),
                idle_secs: now.signed_duration_since(c.updated_at).num_seconds().max(0) as u64,
            })
            .collect())
    }
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct AbandonedCartSummary {
    pub cart_id: String,
    pub owner_scope: String,
    pub is_guest: bool,
    pub item_count: i64,
    pub subtotal_minor: i64,
    pub currency: String,
    pub idle_secs: u64,
}
