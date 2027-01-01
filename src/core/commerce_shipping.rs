// [LAYER: CORE]
//! Multi-Tenant BYOC Carrier Shipping Credential Vault, Deterministic Multi-Carrier Rate Quotes,
//! Idempotent Label Purchasing (with Shipment + Fulfillment Progression), and Filtered Order Search.

use chrono::Utc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::core::commerce_kernel::CommerceKernel;
use crate::domain::error::CommerceError;
use crate::domain::fulfillment::{
    compute_carrier_rates, mask_key_last4, ByocShippingConfig, ByocShippingConfigSummary,
    CarrierProvider, PurchasedShippingLabel, ShipmentEvent, ShipmentRecord, ShipmentStatus,
    ShippingRateQuote,
};
use crate::domain::order::{FulfillmentStatus, Order, OrderStatus};
use crate::domain::tenant::{authorize, Permission, Principal};
use crate::plumbing::crypto::hmac_sha256_hex;

#[derive(Debug, Clone, Deserialize)]
pub struct SaveByocShippingInput {
    pub provider: CarrierProvider,
    pub account_label: String,
    pub api_key: String,
    pub origin_postal_code: String,
    pub origin_country: String,
    #[serde(default = "default_sandbox")]
    pub sandbox_mode: bool,
}

fn default_sandbox() -> bool {
    true
}

#[derive(Debug, Clone, Deserialize)]
pub struct QuoteOrderShippingInput {
    #[serde(default = "default_weight_grams")]
    pub weight_grams: u32,
    #[serde(default)]
    pub dest_country: Option<String>,
}

fn default_weight_grams() -> u32 {
    500
}

#[derive(Debug, Clone, Deserialize)]
pub struct BuyShippingLabelInput {
    pub idempotency_key: String,
    pub carrier: String,
    pub service_level: String,
    pub rate_minor: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct BuyShippingLabelOutcome {
    pub label: PurchasedShippingLabel,
    pub shipment: Option<ShipmentRecord>,
    pub replayed: bool,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct OrderSearchFilter {
    #[serde(default)]
    pub status: Option<OrderStatus>,
    #[serde(default)]
    pub fulfillment_status: Option<FulfillmentStatus>,
    #[serde(default)]
    pub q: Option<String>,
    #[serde(default = "default_order_limit")]
    pub limit: usize,
    #[serde(default)]
    pub offset: usize,
}

fn default_order_limit() -> usize {
    50
}

impl CommerceKernel {
    /// Stores BYOC carrier credentials with zero plaintext at rest (HMAC-SHA256 digest + last4 only).
    pub fn save_byoc_shipping_config(
        &self,
        principal: &Principal,
        tenant_id: &str,
        input: SaveByocShippingInput,
    ) -> Result<ByocShippingConfigSummary, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersWrite)?;
        if input.api_key.trim().len() < 8 {
            return Err(CommerceError::BadRequest(
                "carrier api_key must be at least 8 characters".to_string(),
            ));
        }
        if input.origin_postal_code.trim().is_empty() || input.origin_country.trim().len() != 2 {
            return Err(CommerceError::BadRequest(
                "origin_postal_code and 2-letter origin_country are required".to_string(),
            ));
        }
        let tenant = self.tenants.get_tenant(tenant_id)?;
        let api_key_hash = hmac_sha256_hex(
            tenant.webhook_secret.as_bytes(),
            input.api_key.trim().as_bytes(),
        );
        let cfg = ByocShippingConfig {
            tenant_id: tenant_id.to_string(),
            provider: input.provider,
            account_label: input.account_label.trim().to_string(),
            api_key_hash,
            key_last4: mask_key_last4(&input.api_key),
            origin_postal_code: input.origin_postal_code.trim().to_string(),
            origin_country: input.origin_country.trim().to_ascii_uppercase(),
            sandbox_mode: input.sandbox_mode,
            updated_at: Utc::now(),
        };
        let saved = self.ops.save_shipping_config(cfg)?;
        Ok(ByocShippingConfigSummary::from_config(&saved))
    }

    pub fn get_byoc_shipping_summary(
        &self,
        principal: &Principal,
        tenant_id: &str,
    ) -> Result<ByocShippingConfigSummary, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersReadAll)?;
        Ok(match self.ops.get_shipping_config(tenant_id) {
            Some(cfg) => ByocShippingConfigSummary::from_config(&cfg),
            None => ByocShippingConfigSummary::unconfigured(tenant_id),
        })
    }

    pub fn delete_byoc_shipping_config(
        &self,
        principal: &Principal,
        tenant_id: &str,
    ) -> Result<(), CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersWrite)?;
        self.ops.delete_shipping_config(tenant_id)
    }

    /// Computes deterministic multi-carrier rate quotes using the tenant's BYOC shipping config.
    pub fn quote_order_shipping_rates(
        &self,
        principal: &Principal,
        tenant_id: &str,
        order_id: &str,
        input: QuoteOrderShippingInput,
    ) -> Result<Vec<ShippingRateQuote>, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersReadAll)?;
        let cfg = self.ops.get_shipping_config(tenant_id).ok_or_else(|| {
            CommerceError::BadRequest(
                "BYOC shipping credentials are not configured for this tenant".to_string(),
            )
        })?;
        let order = self.orders.get_order(tenant_id, order_id)?;
        let dest_country = input
            .dest_country
            .as_deref()
            .or_else(|| order.shipping_address.as_ref().map(|a| a.country.as_str()))
            .unwrap_or(&cfg.origin_country);
        Ok(compute_carrier_rates(
            &cfg,
            input.weight_grams,
            dest_country,
            order.currency,
        ))
    }

    /// Idempotently purchases a merchant-funded shipping label, creates a ShipmentRecord,
    /// and advances Order fulfillment_status to Packed.
    pub fn buy_order_shipping_label(
        &self,
        principal: &Principal,
        tenant_id: &str,
        order_id: &str,
        input: BuyShippingLabelInput,
    ) -> Result<BuyShippingLabelOutcome, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersWrite)?;
        if input.idempotency_key.trim().is_empty() {
            return Err(CommerceError::BadRequest(
                "idempotency_key is required to purchase a shipping label".to_string(),
            ));
        }
        if input.rate_minor <= 0 {
            return Err(CommerceError::BadRequest(
                "rate_minor must be positive".to_string(),
            ));
        }
        if let Some(existing) = self
            .ops
            .find_shipping_label_by_idempotency(tenant_id, &input.idempotency_key)
        {
            return Ok(BuyShippingLabelOutcome {
                label: existing,
                shipment: None,
                replayed: true,
            });
        }
        let cfg = self.ops.get_shipping_config(tenant_id).ok_or_else(|| {
            CommerceError::BadRequest(
                "BYOC shipping credentials are not configured for this tenant".to_string(),
            )
        })?;
        let mut order = self.orders.get_order(tenant_id, order_id)?;
        if order.status == OrderStatus::Cancelled || order.status == OrderStatus::Refunded {
            return Err(CommerceError::Conflict(
                "cannot purchase shipping label for cancelled or refunded order".to_string(),
            ));
        }
        if order.payment_status != crate::domain::payment::PaymentStatus::Captured {
            return Err(CommerceError::Conflict(format!(
                "cannot purchase shipping label for unpaid order (payment_status={:?})",
                order.payment_status
            )));
        }

        let now = Utc::now();
        let label_id = format!("lbl_{}", Uuid::new_v4().simple());
        let shipment_id = format!("shp_{}", Uuid::new_v4().simple());
        let tracking_number = format!(
            "{}{}",
            input
                .carrier
                .chars()
                .filter(|c| c.is_ascii_alphanumeric())
                .take(4)
                .collect::<String>()
                .to_ascii_uppercase(),
            &Uuid::new_v4().simple().to_string()[..12].to_ascii_uppercase()
        );
        let label_url = format!("https://labels.meow96.local/{tenant_id}/{label_id}.pdf");

        let shipment = self.ops.create_shipment(ShipmentRecord {
            shipment_id: shipment_id.clone(),
            tenant_id: tenant_id.to_string(),
            order_id: order_id.to_string(),
            carrier: input.carrier.trim().to_string(),
            tracking_number: tracking_number.clone(),
            status: ShipmentStatus::LabelCreated,
            events: vec![ShipmentEvent {
                event_id: format!("sev_{}", Uuid::new_v4().simple()),
                status: ShipmentStatus::LabelCreated,
                location: Some(format!(
                    "{}, {}",
                    cfg.origin_postal_code, cfg.origin_country
                )),
                detail: format!(
                    "BYOC {} label purchased ({})",
                    input.carrier, input.service_level
                ),
                occurred_at: now,
            }],
            created_at: now,
            updated_at: now,
        })?;

        if order.fulfillment_status == FulfillmentStatus::Pending {
            let expected_v = order.version;
            order.fulfillment_status = FulfillmentStatus::Packed;
            order.updated_at = now;
            let _ = self.orders.update_order(order, expected_v)?;
        }

        let label = self.ops.save_shipping_label(PurchasedShippingLabel {
            label_id,
            tenant_id: tenant_id.to_string(),
            order_id: order_id.to_string(),
            shipment_id,
            idempotency_key: input.idempotency_key,
            provider: cfg.provider,
            carrier: input.carrier.trim().to_string(),
            service_level: input.service_level.trim().to_string(),
            tracking_number,
            label_url,
            rate_minor: input.rate_minor,
            currency: self.tenants.get_tenant(tenant_id)?.default_currency,
            created_at: now,
        })?;

        Ok(BuyShippingLabelOutcome {
            label,
            shipment: Some(shipment),
            replayed: false,
        })
    }

    /// Searches and paginates tenant orders by status, fulfillment_status, or free-text query.
    pub fn search_orders(
        &self,
        principal: &Principal,
        tenant_id: &str,
        filter: OrderSearchFilter,
    ) -> Result<Vec<Order>, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersReadAll)?;
        let needle = filter
            .q
            .as_deref()
            .map(|s| s.trim().to_ascii_lowercase())
            .filter(|s| !s.is_empty());
        let mut orders: Vec<Order> = self
            .orders
            .export_all_orders(tenant_id)
            .into_iter()
            .filter(|o| filter.status.is_none_or(|s| o.status == s))
            .filter(|o| {
                filter
                    .fulfillment_status
                    .is_none_or(|f| o.fulfillment_status == f)
            })
            .filter(|o| {
                needle.as_deref().is_none_or(|n| {
                    o.order_id.to_ascii_lowercase().contains(n)
                        || o.customer_email_canonical
                            .as_deref()
                            .is_some_and(|e| e.to_ascii_lowercase().contains(n))
                        || o.items
                            .iter()
                            .any(|i| i.sku.to_ascii_lowercase().contains(n))
                })
            })
            .collect();
        orders.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        Ok(orders
            .into_iter()
            .skip(filter.offset)
            .take(filter.limit.clamp(1, 500))
            .collect())
    }
}
