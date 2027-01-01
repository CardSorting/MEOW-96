// [LAYER: CORE]
//! Buyer Self-Service & Anti-Enumeration Order Tracking methods for `CommerceKernel`:
//! - Dual-proof order tracking (authenticated owner OR constant-time `order_token` SHA-256 hash)
//! - One-click reorder into active cart (runs on `CartWrite`, never starves `Checkout`)
//! - Unshipped buyer self-cancel with automatic payment refund, inventory restock, and ledger contra
//! - Unshipped buyer shipping-address edit with CAS optimistic versioning
//! - Owner-scoped customer order history (`/customers/me/orders`).

use chrono::Utc;
use uuid::Uuid;

use crate::core::commerce_kernel::{AddCartItemInput, CommerceKernel};
use crate::domain::cart::Cart;
use crate::domain::error::CommerceError;
use crate::domain::inventory::SkuKey;
use crate::domain::ledger::{build_order_refund_legs_split, StoreCreditTxKind};
use crate::domain::money::Money;
use crate::domain::order::{
    FulfillmentStatus, Order, OrderStatus, OrderTrackingView, RefundRecord, ShippingAddress,
};
use crate::domain::payment::{PaymentRail, PaymentRefundRequest, PaymentStatus};
use crate::domain::tenant::enforce_tenant_active;
use crate::plumbing::crypto::{constant_time_eq, sha256_hex};

impl CommerceKernel {
    fn verify_buyer_order_access(
        &self,
        tenant_id: &str,
        order_id: &str,
        caller_owner_scope: Option<&str>,
        order_token: Option<&str>,
    ) -> Result<(Order, bool), CommerceError> {
        let order = self
            .orders
            .get_order(tenant_id, order_id)
            .map_err(|_| CommerceError::NotFound("order not found".to_string()))?;

        let is_owner = caller_owner_scope.is_some_and(|scope| scope == order.owner_scope);
        let token_valid = order_token
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .is_some_and(|tok| {
                let hash = sha256_hex(tok.as_bytes());
                constant_time_eq(hash.as_bytes(), order.tracking_token_hash.as_bytes())
            });

        if !is_owner && !token_valid {
            // Anti-enumeration: identical 404 whether order_id doesn't exist or proof fails.
            return Err(CommerceError::NotFound("order not found".to_string()));
        }
        Ok((order, is_owner || token_valid))
    }

    pub fn get_order_tracking(
        &self,
        tenant_id: &str,
        order_id: &str,
        caller_owner_scope: Option<&str>,
        order_token: Option<&str>,
    ) -> Result<OrderTrackingView, CommerceError> {
        let (order, verified) =
            self.verify_buyer_order_access(tenant_id, order_id, caller_owner_scope, order_token)?;
        Ok(order.to_tracking_view(verified))
    }

    pub fn list_customer_orders(
        &self,
        tenant_id: &str,
        owner_scope: &str,
    ) -> Result<Vec<Order>, CommerceError> {
        let _ = self.tenants.get_tenant(tenant_id)?;
        Ok(self.orders.list_orders_for_owner(tenant_id, owner_scope))
    }

    pub fn reorder_into_cart(
        &self,
        tenant_id: &str,
        order_id: &str,
        target_owner_scope: &str,
        is_guest: bool,
        order_token: Option<&str>,
        segment: Option<String>,
    ) -> Result<Cart, CommerceError> {
        let (order, _) = self.verify_buyer_order_access(
            tenant_id,
            order_id,
            Some(target_owner_scope),
            order_token,
        )?;
        let mut last_cart = None;
        for line in &order.items {
            let updated = self.add_cart_item(
                tenant_id,
                target_owner_scope,
                is_guest,
                segment.clone(),
                AddCartItemInput {
                    product_id: line.product_id.clone(),
                    variant_id: line.variant_id.clone(),
                    quantity: line.quantity,
                    storefront_id: "web".to_string(),
                    market: "US".to_string(),
                    currency: Some(order.currency.as_str().to_string()),
                    expected_version: None,
                },
            )?;
            last_cart = Some(updated);
        }
        last_cart.ok_or_else(|| CommerceError::BadRequest("order contains no items".to_string()))
    }

    pub fn customer_update_shipping_address(
        &self,
        tenant_id: &str,
        order_id: &str,
        caller_owner_scope: Option<&str>,
        order_token: Option<&str>,
        address: ShippingAddress,
    ) -> Result<Order, CommerceError> {
        let tenant = self.tenants.get_tenant(tenant_id)?;
        enforce_tenant_active(&tenant)?;
        if address.country.trim().len() != 2 || address.line1.trim().is_empty() {
            return Err(CommerceError::BadRequest(
                "shipping address requires 2-letter ISO country and non-empty line1".to_string(),
            ));
        }
        let order_lock_key = format!("refund:{tenant_id}:{order_id}");
        let _order_guard = self.money_locks.lock_key(&order_lock_key);
        let (mut order, _) =
            self.verify_buyer_order_access(tenant_id, order_id, caller_owner_scope, order_token)?;
        if order.fulfillment_status != FulfillmentStatus::Pending
            || matches!(order.status, OrderStatus::Cancelled | OrderStatus::Refunded)
        {
            return Err(CommerceError::Conflict(
                "shipping address cannot be modified after packing, shipment, or cancellation"
                    .to_string(),
            ));
        }
        let expected_ver = order.version;
        order.shipping_address = Some(address);
        self.orders.update_order(order, expected_ver)
    }

    /// Cancels an unshipped order on behalf of the verified buyer, automatically refunding any
    /// captured amount, releasing pending holds or restocking committed physical SKUs, and
    /// appending balanced double-entry ledger contra entries.
    pub fn customer_cancel_order(
        &self,
        tenant_id: &str,
        order_id: &str,
        caller_owner_scope: Option<&str>,
        order_token: Option<&str>,
        reason: Option<String>,
    ) -> Result<Order, CommerceError> {
        let tenant = self.tenants.get_tenant(tenant_id)?;
        enforce_tenant_active(&tenant)?;
        // Per-order mutex serializes buyer self-cancel against concurrent self-cancel,
        // merchant refund_order, and update_fulfillment transitions (zero double-refund/restock).
        let order_lock_key = format!("refund:{tenant_id}:{order_id}");
        let _order_guard = self.money_locks.lock_key(&order_lock_key);
        let (mut order, _) =
            self.verify_buyer_order_access(tenant_id, order_id, caller_owner_scope, order_token)?;

        if order.status == OrderStatus::Cancelled {
            return Ok(order);
        }
        if order.fulfillment_status != FulfillmentStatus::Pending
            || !matches!(order.status, OrderStatus::Pending | OrderStatus::Confirmed)
        {
            return Err(CommerceError::Conflict(format!(
                "order '{}' cannot be self-cancelled (status={:?}, fulfillment={:?})",
                order.order_id, order.status, order.fulfillment_status
            )));
        }

        let expected_ver = order.version;
        let was_confirmed = order.status == OrderStatus::Confirmed;
        let cancel_reason = reason
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "buyer_self_cancel".to_string());

        let restock_plan: Vec<(SkuKey, i64)> = if was_confirmed {
            order
                .items
                .iter()
                .filter(|l| !l.is_digital && l.remaining_refundable_qty() > 0)
                .map(|l| {
                    (
                        SkuKey::new(
                            tenant_id,
                            &l.product_id,
                            l.variant_id.clone(),
                            &order.warehouse_id,
                        ),
                        l.remaining_refundable_qty(),
                    )
                })
                .collect()
        } else {
            Vec::new()
        };

        // Refund payment FIRST before touching inventory or order state so a gateway failure
        // NEVER inflates inventory via premature restock. Enforce split-tender caps so store credit
        // can NEVER be laundered into a cash gateway refund.
        let refund_amt = order.remaining_refundable_minor();
        if order.payment_status == PaymentStatus::Captured && refund_amt > 0 {
            let idem = format!("self_cancel_{}", order.order_id);
            let gateway_refund_minor = if order.payment_rail == PaymentRail::StoreCredit {
                0
            } else {
                refund_amt.min(order.remaining_gateway_refundable_minor())
            };
            let credit_refund_minor = refund_amt.saturating_sub(gateway_refund_minor);
            let gw_ref = if gateway_refund_minor > 0 {
                if let Some(gw) = self.gateways.get(&order.payment_rail) {
                    Some(
                        gw.refund(&PaymentRefundRequest {
                            tenant_id: tenant_id.to_string(),
                            order_id: order.order_id.clone(),
                            provider_ref: order
                                .payment_intent_id
                                .clone()
                                .unwrap_or_else(|| order.order_id.clone()),
                            amount: Money::new(gateway_refund_minor, order.currency),
                            idempotency_key: idem.clone(),
                            reason: cancel_reason.clone(),
                        })?,
                    )
                } else {
                    Some(format!("void_{}", order.order_id))
                }
            } else {
                None
            };
            let credit_ref = if credit_refund_minor > 0 {
                let entry = self.ledger.record_store_credit_tx(
                    tenant_id,
                    &order.owner_scope,
                    order.currency,
                    StoreCreditTxKind::RefundCredit,
                    credit_refund_minor,
                    &format!("cancel:{}", order.order_id),
                    format!("order_self_cancel_credit:{}", order.order_id),
                    false,
                )?;
                Some(entry.entry_id)
            } else {
                None
            };
            let provider_ref = gw_ref
                .or(credit_ref)
                .unwrap_or_else(|| format!("void_{}", order.order_id));

            order.gateway_refunded_minor = order
                .gateway_refunded_minor
                .saturating_add(gateway_refund_minor);
            order.refunded_minor = order.refunded_minor.saturating_add(refund_amt);
            order.payment_status = PaymentStatus::Refunded;
            order.refunds.push(RefundRecord {
                refund_id: format!("ref_{}", Uuid::new_v4().simple()),
                idempotency_key: idem,
                amount_minor: refund_amt,
                reason: cancel_reason,
                restock: true,
                provider_ref,
                created_at: Utc::now(),
            });

            let legs = build_order_refund_legs_split(gateway_refund_minor, credit_refund_minor);
            if !legs.is_empty() {
                self.ledger.append_entry(
                    tenant_id,
                    &order.order_id,
                    order.currency,
                    format!("order_self_cancel_refund:{}", order.order_id),
                    legs,
                )?;
            }
        } else {
            order.payment_status = PaymentStatus::Voided;
        }

        order.status = OrderStatus::Cancelled;
        order.fulfillment_status = FulfillmentStatus::Cancelled;
        let saved = self.orders.update_order(order, expected_ver)?;

        // Release pending holds or restock committed physical items strictly AFTER cancel commits.
        let pending_holds = self
            .active_holds_by_order
            .lock()
            .remove(&saved.order_id)
            .unwrap_or_default();
        if !pending_holds.is_empty() {
            let _ = self
                .inventory
                .release_holds(&pending_holds, "buyer:self_cancel");
        } else if !restock_plan.is_empty() {
            let _ =
                self.inventory
                    .restock_items(&restock_plan, &saved.order_id, "buyer:self_cancel");
        }
        self.ops
            .revoke_order_entitlements(tenant_id, &saved.order_id, None, "customer_cancelled");
        Ok(saved)
    }
}
