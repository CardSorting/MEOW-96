// [LAYER: DOMAIN]
//! Order Aggregate, Exact Line-Item Discount/Tax Allocation, Fulfillment/Shipment State Machine,
//! Zero-Over-Refund Line-Item Accounting, Merchant Analytics & Formula-Safe CSV Export (0% I/O).

pub mod analytics;
pub mod crm;
pub mod notes;
pub mod receipt;
pub use analytics::{
    compute_merchant_analytics, escape_csv_cell_safe, export_orders_csv, LowStockAlert,
    MerchantCommerceAnalytics,
};
pub use crm::{compute_customer_ltv_directory, CustomerLtvSummary};
pub use notes::{OrderNoteRecord, MAX_NOTES_PER_ORDER};
pub use receipt::{build_order_receipt, OrderReceipt, ReceiptLineItem, ReceiptTaxBreakdown};

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::error::CommerceError;
use crate::domain::money::{allocate_proportional, CurrencyCode, TaxClass, TaxPolicy};
use crate::domain::payment::{PaymentRail, PaymentStatus};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum OrderStatus {
    #[default]
    Pending,
    Confirmed,
    Fulfilled,
    PartiallyRefunded,
    Refunded,
    Cancelled,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FulfillmentStatus {
    #[default]
    Pending,
    Packed,
    InTransit,
    Delivered,
    Cancelled,
    /// Project Breakwater: late settlement after suspension or fraud hold; blocks auto-fulfillment.
    SuspendedHold,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ShippingAddress {
    pub country: String,
    pub region: Option<String>,
    pub postal_code: Option<String>,
    pub city: Option<String>,
    pub line1: String,
}

/// Line item storing exact Hamilton-allocated discount & tax so partial refunds never drift by 1 cent.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OrderLine {
    pub line_id: String,
    pub product_id: String,
    pub variant_id: Option<String>,
    pub sku: String,
    pub title: String,
    pub quantity: i64,
    pub unit_price_minor: i64,
    pub gross_minor: i64,
    pub discount_minor: i64,
    pub tax_minor: i64,
    pub net_total_minor: i64,
    pub tax_class: TaxClass,
    pub is_digital: bool,
    pub refunded_qty: i64,
    pub refunded_minor: i64,
    pub offer_fingerprint: String,
}

impl OrderLine {
    pub fn remaining_refundable_qty(&self) -> i64 {
        self.quantity.saturating_sub(self.refunded_qty).max(0)
    }

    pub fn remaining_refundable_minor(&self) -> i64 {
        self.net_total_minor
            .saturating_sub(self.refunded_minor)
            .max(0)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RefundRecord {
    pub refund_id: String,
    pub idempotency_key: String,
    pub amount_minor: i64,
    pub reason: String,
    pub restock: bool,
    pub provider_ref: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Order {
    pub order_id: String,
    pub tenant_id: String,
    pub customer_id: Option<String>,
    pub owner_scope: String,
    pub customer_email_canonical: Option<String>,
    pub warehouse_id: String,
    pub currency: CurrencyCode,
    pub items: Vec<OrderLine>,
    pub promo_codes: Vec<String>,
    pub subtotal_minor: i64,
    pub discount_minor: i64,
    pub tax_minor: i64,
    pub shipping_minor: i64,
    pub total_minor: i64,
    #[serde(default)]
    pub store_credit_applied_minor: i64,
    #[serde(default)]
    pub gateway_refunded_minor: i64,
    pub refunded_minor: i64,
    pub payment_rail: PaymentRail,
    pub payment_status: PaymentStatus,
    pub payment_intent_id: Option<String>,
    pub idempotency_key: String,
    pub tracking_token_hash: String,
    pub shipping_address: Option<ShippingAddress>,
    pub status: OrderStatus,
    pub fulfillment_status: FulfillmentStatus,
    pub refunds: Vec<RefundRecord>,
    pub version: u64,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

impl Order {
    pub fn remaining_refundable_minor(&self) -> i64 {
        self.total_minor.saturating_sub(self.refunded_minor).max(0)
    }

    /// Exact cash/gateway portion actually collected on the external payment rail
    /// (excludes buyer store-credit tender to prevent store-credit-to-cash refund laundering).
    pub fn gateway_paid_minor(&self) -> i64 {
        if self.payment_rail == PaymentRail::StoreCredit {
            return 0;
        }
        self.total_minor
            .saturating_sub(self.store_credit_applied_minor.max(0))
            .max(0)
    }

    pub fn remaining_gateway_refundable_minor(&self) -> i64 {
        self.gateway_paid_minor()
            .saturating_sub(self.gateway_refunded_minor.max(0))
            .max(0)
    }

    pub fn transition_fulfillment(&mut self, next: FulfillmentStatus) -> Result<(), CommerceError> {
        let legal = matches!(
            (self.fulfillment_status, next),
            (a, b) if a == b
        ) || matches!(
            (self.fulfillment_status, next),
            (
                FulfillmentStatus::Pending,
                FulfillmentStatus::Packed | FulfillmentStatus::Cancelled
            ) | (
                FulfillmentStatus::Packed,
                FulfillmentStatus::InTransit | FulfillmentStatus::Cancelled
            ) | (FulfillmentStatus::InTransit, FulfillmentStatus::Delivered)
                | (
                    FulfillmentStatus::Pending | FulfillmentStatus::Packed,
                    FulfillmentStatus::SuspendedHold
                )
                | (
                    FulfillmentStatus::SuspendedHold,
                    FulfillmentStatus::Cancelled
                )
        );
        if !legal {
            return Err(CommerceError::Conflict(format!(
                "illegal fulfillment transition: {:?} -> {:?}",
                self.fulfillment_status, next
            )));
        }
        self.fulfillment_status = next;
        if next == FulfillmentStatus::Delivered && self.status == OrderStatus::Confirmed {
            self.status = OrderStatus::Fulfilled;
        }
        Ok(())
    }
}

/// Line-item partial refund request (quantity-exact, zero penny drift).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RefundLineItemRequest {
    pub line_id: String,
    pub quantity: i64,
}

/// Computes exact refundable minor units for a line item given Hamilton-allocated net total
/// using an exact `O(1)` zero-allocation closed form (identical to equal-weight Hamilton split).
pub fn compute_line_refund_minor(line: &OrderLine, refund_qty: i64) -> Result<i64, CommerceError> {
    if refund_qty <= 0 {
        return Err(CommerceError::BadRequest(
            "refund quantity must be positive".to_string(),
        ));
    }
    let rem_qty = line.remaining_refundable_qty();
    if refund_qty > rem_qty {
        return Err(CommerceError::Conflict(format!(
            "cannot refund qty {refund_qty} for line '{}'; only {rem_qty} remaining",
            line.line_id
        )));
    }
    let rem_minor = line.remaining_refundable_minor();
    if refund_qty == rem_qty {
        // Exact final-unit flush guarantees sum(partial refunds) == line.net_total_minor (0 penny drift).
        return Ok(rem_minor);
    }
    // Equal-weight Hamilton largest-remainder closed form:
    // Every unit receives `q = rem_minor / rem_qty`, and the first `rem_minor % rem_qty` units
    // receive `+1` minor unit (deterministic lowest-index tie-break).
    let q = rem_minor / rem_qty;
    let extra = (rem_minor % rem_qty).min(refund_qty);
    let amt = q.saturating_mul(refund_qty).saturating_add(extra);
    Ok(amt.min(rem_minor))
}

/// Masks email PII (`alice@example.com` -> `a***@example.com`) for safe tracking views.
pub fn mask_email_pii(email: &str) -> String {
    let trimmed = email.trim();
    let Some((local, domain)) = trimmed.split_once('@') else {
        return "***".to_string();
    };
    let first = local.chars().next().unwrap_or('*');
    format!("{first}***@{domain}")
}

/// Anti-enumeration order tracking projection returned only after token or owner proof.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OrderTrackingView {
    pub order_id: String,
    pub tenant_id: String,
    pub status: OrderStatus,
    pub fulfillment_status: FulfillmentStatus,
    pub payment_status: PaymentStatus,
    pub currency: CurrencyCode,
    pub subtotal_minor: i64,
    pub discount_minor: i64,
    pub tax_minor: i64,
    pub shipping_minor: i64,
    pub total_minor: i64,
    #[serde(default)]
    pub store_credit_applied_minor: i64,
    pub refunded_minor: i64,
    pub masked_email: Option<String>,
    pub shipping_address: Option<ShippingAddress>,
    pub items: Vec<OrderLine>,
    pub version: u64,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

impl Order {
    pub fn to_tracking_view(&self, include_address: bool) -> OrderTrackingView {
        OrderTrackingView {
            order_id: self.order_id.clone(),
            tenant_id: self.tenant_id.clone(),
            status: self.status,
            fulfillment_status: self.fulfillment_status,
            payment_status: self.payment_status,
            currency: self.currency,
            subtotal_minor: self.subtotal_minor,
            discount_minor: self.discount_minor,
            tax_minor: self.tax_minor,
            shipping_minor: self.shipping_minor,
            total_minor: self.total_minor,
            store_credit_applied_minor: self.store_credit_applied_minor,
            refunded_minor: self.refunded_minor,
            masked_email: self.customer_email_canonical.as_deref().map(mask_email_pii),
            shipping_address: if include_address {
                self.shipping_address.clone()
            } else {
                None
            },
            items: self.items.clone(),
            version: self.version,
            created_at: self.created_at,
            updated_at: self.updated_at,
        }
    }
}

#[derive(Debug, Clone)]
pub struct PricedLineInput {
    pub line_id: String,
    pub product_id: String,
    pub variant_id: Option<String>,
    pub sku: String,
    pub title: String,
    pub quantity: i64,
    pub unit_price_minor: i64,
    pub tax_class: TaxClass,
    pub is_digital: bool,
    pub offer_fingerprint: String,
}

pub struct ComputedOrderPricing {
    pub lines: Vec<OrderLine>,
    pub subtotal_minor: i64,
    pub discount_minor: i64,
    pub tax_minor: i64,
    pub shipping_minor: i64,
    pub total_minor: i64,
}

/// Computes exact line-by-line order totals using Hamilton largest-remainder discount allocation
/// and jurisdiction/tax-class rules, guaranteeing `sum(line.net_total_minor) + shipping == total`.
pub fn price_order_lines(
    inputs: Vec<PricedLineInput>,
    total_discount_minor: i64,
    shipping_minor: i64,
    tax_policy: &TaxPolicy,
    country: &str,
    region: Option<&str>,
) -> Result<ComputedOrderPricing, CommerceError> {
    if inputs.is_empty() {
        return Err(CommerceError::BadRequest(
            "order must include at least one line item".to_string(),
        ));
    }
    let mut gross_weights = Vec::with_capacity(inputs.len());
    let mut subtotal_minor = 0i64;
    for inp in &inputs {
        let g = inp
            .unit_price_minor
            .checked_mul(inp.quantity)
            .ok_or_else(|| CommerceError::BadRequest("line gross total overflow".to_string()))?;
        subtotal_minor = subtotal_minor
            .checked_add(g)
            .ok_or_else(|| CommerceError::BadRequest("order subtotal overflow".to_string()))?;
        gross_weights.push(g);
    }

    let effective_discount = total_discount_minor.clamp(0, subtotal_minor);
    let line_discounts = allocate_proportional(effective_discount, &gross_weights)?;

    let mut lines = Vec::with_capacity(inputs.len());
    let mut tax_sum = 0i64;
    for ((inp, gross), disc) in inputs
        .into_iter()
        .zip(gross_weights.into_iter())
        .zip(line_discounts.into_iter())
    {
        let taxable = gross.saturating_sub(disc).max(0);
        let rate_bps = tax_policy.resolve_rate_bps(country, region, inp.tax_class);
        let line_tax = TaxPolicy::compute_tax_minor(taxable, rate_bps);
        let net_total = taxable
            .checked_add(line_tax)
            .ok_or_else(|| CommerceError::BadRequest("line net total overflow".to_string()))?;
        tax_sum = tax_sum
            .checked_add(line_tax)
            .ok_or_else(|| CommerceError::BadRequest("tax sum overflow".to_string()))?;
        lines.push(OrderLine {
            line_id: inp.line_id,
            product_id: inp.product_id,
            variant_id: inp.variant_id,
            sku: inp.sku,
            title: inp.title,
            quantity: inp.quantity,
            unit_price_minor: inp.unit_price_minor,
            gross_minor: gross,
            discount_minor: disc,
            tax_minor: line_tax,
            net_total_minor: net_total,
            tax_class: inp.tax_class,
            is_digital: inp.is_digital,
            refunded_qty: 0,
            refunded_minor: 0,
            offer_fingerprint: inp.offer_fingerprint,
        });
    }

    let ship = shipping_minor.max(0);
    if tax_policy.is_shipping_taxable(country, region) && ship > 0 {
        let ship_rate = tax_policy.resolve_rate_bps(country, region, TaxClass::Standard);
        tax_sum = tax_sum.saturating_add(TaxPolicy::compute_tax_minor(ship, ship_rate));
    }
    let total_minor = subtotal_minor
        .saturating_sub(effective_discount)
        .checked_add(tax_sum)
        .and_then(|v| v.checked_add(ship))
        .ok_or_else(|| CommerceError::BadRequest("order total overflow".to_string()))?;

    Ok(ComputedOrderPricing {
        lines,
        subtotal_minor,
        discount_minor: effective_discount,
        tax_minor: tax_sum,
        shipping_minor: ship,
        total_minor,
    })
}
