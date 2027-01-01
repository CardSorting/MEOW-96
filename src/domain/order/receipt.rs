// [LAYER: DOMAIN]
//! Deterministic, Tax-Compliant Itemized Order Receipt & SHA-256 Audit Digest Builder (0% I/O).

use std::collections::BTreeMap;

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::money::{CurrencyCode, TaxClass};
use crate::domain::order::{Order, OrderStatus};
use crate::domain::payment::{PaymentRail, PaymentStatus};
use crate::plumbing::crypto::sha256_hex;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReceiptLineItem {
    pub line_id: String,
    pub sku: String,
    pub title: String,
    pub quantity: i64,
    pub unit_price_minor: i64,
    pub gross_minor: i64,
    pub discount_minor: i64,
    pub tax_minor: i64,
    pub net_total_minor: i64,
    pub refunded_qty: i64,
    pub refunded_minor: i64,
    pub tax_class: TaxClass,
    pub is_digital: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ReceiptTaxBreakdown {
    pub tax_class: TaxClass,
    pub taxable_base_minor: i64,
    pub tax_minor: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OrderReceipt {
    pub receipt_number: String,
    pub tenant_id: String,
    pub tenant_slug: String,
    pub merchant_name: String,
    pub order_id: String,
    pub issued_at: DateTime<Utc>,
    pub currency: CurrencyCode,
    pub status: OrderStatus,
    pub payment_rail: PaymentRail,
    pub payment_status: PaymentStatus,
    pub promo_codes: Vec<String>,
    pub lines: Vec<ReceiptLineItem>,
    pub tax_breakdown: Vec<ReceiptTaxBreakdown>,
    pub subtotal_minor: i64,
    pub discount_minor: i64,
    pub tax_minor: i64,
    pub shipping_minor: i64,
    pub total_minor: i64,
    pub store_credit_applied_minor: i64,
    pub external_gateway_minor: i64,
    pub refunded_minor: i64,
    pub net_paid_minor: i64,
    pub receipt_sha256: String,
}

fn tax_class_sort_key(tc: TaxClass) -> u8 {
    match tc {
        TaxClass::Standard => 0,
        TaxClass::Reduced => 1,
        TaxClass::Digital => 2,
        TaxClass::Exempt => 3,
    }
}

/// Builds an immutable, SHA-256-sealed itemized order receipt with split-tender & tax breakdown.
pub fn build_order_receipt(merchant_name: &str, tenant_slug: &str, order: &Order) -> OrderReceipt {
    let mut tax_buckets: BTreeMap<u8, (TaxClass, i64, i64)> = BTreeMap::new();
    let lines: Vec<ReceiptLineItem> = order
        .items
        .iter()
        .map(|l| {
            let taxable = l.gross_minor.saturating_sub(l.discount_minor).max(0);
            let entry = tax_buckets
                .entry(tax_class_sort_key(l.tax_class))
                .or_insert((l.tax_class, 0, 0));
            entry.1 = entry.1.saturating_add(taxable);
            entry.2 = entry.2.saturating_add(l.tax_minor);
            ReceiptLineItem {
                line_id: l.line_id.clone(),
                sku: l.sku.clone(),
                title: l.title.clone(),
                quantity: l.quantity,
                unit_price_minor: l.unit_price_minor,
                gross_minor: l.gross_minor,
                discount_minor: l.discount_minor,
                tax_minor: l.tax_minor,
                net_total_minor: l.net_total_minor,
                refunded_qty: l.refunded_qty,
                refunded_minor: l.refunded_minor,
                tax_class: l.tax_class,
                is_digital: l.is_digital,
            }
        })
        .collect();

    let tax_breakdown: Vec<ReceiptTaxBreakdown> = tax_buckets
        .into_values()
        .map(
            |(tax_class, taxable_base_minor, tax_minor)| ReceiptTaxBreakdown {
                tax_class,
                taxable_base_minor,
                tax_minor,
            },
        )
        .collect();

    let external_gateway_minor = order
        .total_minor
        .saturating_sub(order.store_credit_applied_minor)
        .max(0);
    let net_paid_minor = order
        .total_minor
        .saturating_sub(order.refunded_minor)
        .max(0);
    let receipt_number = format!(
        "RCPT-{}-{}",
        tenant_slug.to_ascii_uppercase(),
        order.order_id.to_ascii_uppercase()
    );
    let canonical = format!(
        "{}|{}|{}|{}|{}|{}|{}|{}|{}|{}",
        receipt_number,
        order.tenant_id,
        order.order_id,
        order.currency.as_str(),
        order.subtotal_minor,
        order.discount_minor,
        order.tax_minor,
        order.shipping_minor,
        order.total_minor,
        order.refunded_minor
    );
    let receipt_sha256 = sha256_hex(canonical.as_bytes());

    OrderReceipt {
        receipt_number,
        tenant_id: order.tenant_id.clone(),
        tenant_slug: tenant_slug.to_string(),
        merchant_name: merchant_name.to_string(),
        order_id: order.order_id.clone(),
        issued_at: order.created_at,
        currency: order.currency,
        status: order.status,
        payment_rail: order.payment_rail,
        payment_status: order.payment_status,
        promo_codes: order.promo_codes.clone(),
        lines,
        tax_breakdown,
        subtotal_minor: order.subtotal_minor,
        discount_minor: order.discount_minor,
        tax_minor: order.tax_minor,
        shipping_minor: order.shipping_minor,
        total_minor: order.total_minor,
        store_credit_applied_minor: order.store_credit_applied_minor,
        external_gateway_minor,
        refunded_minor: order.refunded_minor,
        net_paid_minor,
        receipt_sha256,
    }
}
