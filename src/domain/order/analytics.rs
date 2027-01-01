// [LAYER: DOMAIN]
//! Merchant Commerce Analytics & Formula-Injection-Safe RFC 4180 CSV Export (0% I/O).

use std::fmt::Write;

use serde::Serialize;

use crate::domain::order::{Order, OrderStatus};

#[derive(Debug, Clone, Serialize)]
pub struct LowStockAlert {
    pub product_id: String,
    pub variant_id: Option<String>,
    pub sku: String,
    pub title: String,
    pub available_qty: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct MerchantCommerceAnalytics {
    pub tenant_id: String,
    pub currency: String,
    pub total_orders: usize,
    pub confirmed_orders: usize,
    pub refunded_orders: usize,
    pub cancelled_orders: usize,
    pub gross_merchandise_value_minor: i64,
    pub total_discounts_minor: i64,
    pub total_tax_minor: i64,
    pub total_shipping_minor: i64,
    pub total_refunded_minor: i64,
    pub net_revenue_minor: i64,
    pub average_order_value_minor: i64,
    pub refund_rate_bps: i64,
    pub open_exceptions_count: usize,
    pub open_returns_count: usize,
    pub active_entitlements_count: usize,
    pub low_stock_skus: Vec<LowStockAlert>,
}

/// Pure deterministic computation of merchant commerce KPIs in exact integer minor units.
pub fn compute_merchant_analytics(
    tenant_id: &str,
    currency: &str,
    orders: &[Order],
    open_exceptions_count: usize,
    open_returns_count: usize,
    active_entitlements_count: usize,
    low_stock_skus: Vec<LowStockAlert>,
) -> MerchantCommerceAnalytics {
    let mut confirmed_orders = 0usize;
    let mut refunded_orders = 0usize;
    let mut cancelled_orders = 0usize;
    let mut gmv: i64 = 0;
    let mut discounts: i64 = 0;
    let mut tax: i64 = 0;
    let mut shipping: i64 = 0;
    let mut refunded: i64 = 0;

    for ord in orders {
        match ord.status {
            OrderStatus::Confirmed | OrderStatus::Fulfilled => confirmed_orders += 1,
            OrderStatus::Refunded | OrderStatus::PartiallyRefunded => refunded_orders += 1,
            OrderStatus::Cancelled => cancelled_orders += 1,
            OrderStatus::Pending => {}
        }
        if ord.status != OrderStatus::Cancelled {
            gmv = gmv.saturating_add(ord.total_minor);
            discounts = discounts.saturating_add(ord.discount_minor);
            tax = tax.saturating_add(ord.tax_minor);
            shipping = shipping.saturating_add(ord.shipping_minor);
            refunded = refunded.saturating_add(ord.refunded_minor);
        }
    }

    let net_revenue_minor = gmv.saturating_sub(refunded).max(0);
    let non_cancelled = orders.len().saturating_sub(cancelled_orders);
    let average_order_value_minor = if non_cancelled > 0 {
        gmv / (non_cancelled as i64)
    } else {
        0
    };
    let refund_rate_bps = if gmv > 0 {
        ((i128::from(refunded) * 10_000) / i128::from(gmv)) as i64
    } else {
        0
    };

    MerchantCommerceAnalytics {
        tenant_id: tenant_id.to_string(),
        currency: currency.to_string(),
        total_orders: orders.len(),
        confirmed_orders,
        refunded_orders,
        cancelled_orders,
        gross_merchandise_value_minor: gmv,
        total_discounts_minor: discounts,
        total_tax_minor: tax,
        total_shipping_minor: shipping,
        total_refunded_minor: refunded,
        net_revenue_minor,
        average_order_value_minor,
        refund_rate_bps,
        open_exceptions_count,
        open_returns_count,
        active_entitlements_count,
        low_stock_skus,
    }
}

fn push_csv_cell_safe(out: &mut String, raw: &str) {
    let trimmed_start = raw.trim_start();
    let needs_formula_guard = trimmed_start
        .chars()
        .next()
        .is_some_and(|c| matches!(c, '=' | '+' | '-' | '@' | '\t' | '\r'));
    let needs_quotes = raw.contains([',', '"', '\n', '\r']);
    if needs_quotes {
        out.push('"');
        if needs_formula_guard {
            out.push('\'');
        }
        for ch in raw.chars() {
            if ch == '"' {
                out.push_str("\"\"");
            } else {
                out.push(ch);
            }
        }
        out.push('"');
    } else {
        if needs_formula_guard {
            out.push('\'');
        }
        out.push_str(raw);
    }
}

/// Escapes a CSV cell per RFC 4180 and neutralizes spreadsheet formula injection
/// (`=`, `+`, `-`, `@`, `\t`, `\r`) with a leading single quote (`'`).
pub fn escape_csv_cell_safe(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len() + 4);
    push_csv_cell_safe(&mut out, raw);
    out
}

/// Exports tenant orders to a formula-injection-safe RFC 4180 CSV string in a single buffer.
pub fn export_orders_csv(orders: &[Order]) -> String {
    let mut out = String::with_capacity(160 + orders.len().saturating_mul(140));
    out.push_str(
        "order_id,status,payment_status,fulfillment_status,currency,subtotal_minor,discount_minor,tax_minor,shipping_minor,total_minor,refunded_minor,customer_email,created_at\n",
    );
    for o in orders {
        let email = o.customer_email_canonical.as_deref().unwrap_or("");
        push_csv_cell_safe(&mut out, &o.order_id);
        out.push(',');
        let _ = write!(
            out,
            "{:?},{:?},{:?},{},{},{},{},{},{},{},",
            o.status,
            o.payment_status,
            o.fulfillment_status,
            o.currency.as_str(),
            o.subtotal_minor,
            o.discount_minor,
            o.tax_minor,
            o.shipping_minor,
            o.total_minor,
            o.refunded_minor,
        );
        push_csv_cell_safe(&mut out, email);
        out.push(',');
        let _ = writeln!(out, "{}", o.created_at.to_rfc3339());
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn csv_cell_neutralizes_spreadsheet_formula_injection() {
        assert_eq!(
            escape_csv_cell_safe("=HYPERLINK(\"http://evil\")"),
            "\"'=HYPERLINK(\"\"http://evil\"\")\""
        );
        assert_eq!(escape_csv_cell_safe("+1234"), "'+1234");
        assert_eq!(escape_csv_cell_safe("@cmd"), "'@cmd");
        assert_eq!(escape_csv_cell_safe("normal,value"), "\"normal,value\"");
        assert_eq!(escape_csv_cell_safe("buyer@acme.io"), "buyer@acme.io");
    }
}
