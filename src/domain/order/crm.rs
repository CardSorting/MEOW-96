// [LAYER: DOMAIN]
//! Deterministic Multi-Tenant Customer Lifetime Value (LTV) CRM Directory Aggregation (0% I/O).

use std::collections::BTreeMap;

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::order::{Order, OrderStatus};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CustomerLtvSummary {
    pub tenant_id: String,
    pub owner_scope: String,
    pub customer_email_canonical: Option<String>,
    pub order_count: usize,
    pub gross_spent_minor: i64,
    pub refunded_minor: i64,
    pub net_ltv_minor: i64,
    pub store_credit_balance_minor: i64,
    pub last_order_at: DateTime<Utc>,
}

/// Aggregates orders into a deterministic LTV-sorted merchant customer CRM directory.
pub fn compute_customer_ltv_directory<F>(
    tenant_id: &str,
    orders: &[Order],
    credit_lookup: F,
    limit: usize,
) -> Vec<CustomerLtvSummary>
where
    F: Fn(&str) -> i64,
{
    let mut by_owner: BTreeMap<String, CustomerLtvSummary> = BTreeMap::new();
    for ord in orders {
        if ord.status == OrderStatus::Cancelled {
            continue;
        }
        let entry = by_owner
            .entry(ord.owner_scope.clone())
            .or_insert_with(|| CustomerLtvSummary {
                tenant_id: tenant_id.to_string(),
                owner_scope: ord.owner_scope.clone(),
                customer_email_canonical: ord.customer_email_canonical.clone(),
                order_count: 0,
                gross_spent_minor: 0,
                refunded_minor: 0,
                net_ltv_minor: 0,
                store_credit_balance_minor: credit_lookup(&ord.owner_scope),
                last_order_at: ord.created_at,
            });
        entry.order_count += 1;
        entry.gross_spent_minor = entry.gross_spent_minor.saturating_add(ord.total_minor);
        entry.refunded_minor = entry.refunded_minor.saturating_add(ord.refunded_minor);
        entry.net_ltv_minor = entry
            .gross_spent_minor
            .saturating_sub(entry.refunded_minor)
            .max(0);
        if ord.created_at > entry.last_order_at {
            entry.last_order_at = ord.created_at;
        }
        if entry.customer_email_canonical.is_none() {
            entry.customer_email_canonical = ord.customer_email_canonical.clone();
        }
    }

    let mut out: Vec<CustomerLtvSummary> = by_owner.into_values().collect();
    out.sort_by(|a, b| {
        b.net_ltv_minor
            .cmp(&a.net_ltv_minor)
            .then_with(|| b.order_count.cmp(&a.order_count))
    });
    out.truncate(limit.clamp(1, 500));
    out
}
