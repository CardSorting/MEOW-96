// [LAYER: INFRASTRUCTURE]
//! Partitioned Promotion Store with Atomic Global & Canonical Per-Customer Redemption Caps.

use std::collections::{HashMap, VecDeque};

use crate::domain::interfaces::{
    CommerceError, IPromotionStore, PromoCustomerUsageRecord, Promotion,
};
use crate::plumbing::sync::SharedState;

type PromoKey = (String, String);
type CustomerUsageKey = (String, String, String);

#[derive(Debug, Default)]
struct PromoState {
    promos: HashMap<PromoKey, Promotion>,
    customer_uses: HashMap<CustomerUsageKey, u32>,
    customer_uses_order: VecDeque<CustomerUsageKey>,
}

impl PromoState {
    fn insert_customer_usage(&mut self, key: CustomerUsageKey, count: u32, add_delta: bool) {
        if let Some(cur) = self.customer_uses.get_mut(&key) {
            *cur = if add_delta {
                cur.saturating_add(count)
            } else {
                count
            };
            return;
        }
        while self.customer_uses.len() >= PartitionedPromotionStore::MAX_CUSTOMER_USAGE_ROWS {
            if let Some(evict) = self.customer_uses_order.pop_front() {
                self.customer_uses.remove(&evict);
            } else {
                break;
            }
        }
        self.customer_uses_order.push_back(key.clone());
        self.customer_uses.insert(key, count);
    }
}

/// Thread-safe promotion adapter enforcing atomic global and per-customer caps.
#[derive(Debug, Clone, Default)]
pub struct PartitionedPromotionStore {
    state: SharedState<PromoState>,
}

impl PartitionedPromotionStore {
    pub const MAX_CUSTOMER_USAGE_ROWS: usize = 65_536;

    pub fn new() -> Self {
        Self::default()
    }

    fn norm_code(code: &str) -> String {
        code.trim().to_ascii_uppercase()
    }
}

impl IPromotionStore for PartitionedPromotionStore {
    fn upsert_promotion(&self, mut promo: Promotion) -> Result<Promotion, CommerceError> {
        let code = Self::norm_code(&promo.code);
        if code.is_empty() || promo.tenant_id.trim().is_empty() {
            return Err(CommerceError::BadRequest(
                "promotion code and tenant_id must be non-empty".to_string(),
            ));
        }
        promo.code = code.clone();
        let mut guard = self.state.write();
        guard
            .promos
            .insert((promo.tenant_id.clone(), code), promo.clone());
        Ok(promo)
    }

    fn get_by_code(&self, tenant_id: &str, code: &str) -> Option<Promotion> {
        self.state
            .read()
            .promos
            .get(&(tenant_id.to_string(), Self::norm_code(code)))
            .cloned()
    }

    fn list_promotions(&self, tenant_id: &str) -> Vec<Promotion> {
        let guard = self.state.read();
        let mut out: Vec<Promotion> = guard
            .promos
            .iter()
            .filter(|((tid, _), _)| tid == tenant_id)
            .map(|(_, p)| p.clone())
            .collect();
        out.sort_by(|a, b| a.code.cmp(&b.code));
        out
    }

    fn consume_codes(
        &self,
        tenant_id: &str,
        codes: &[String],
        customer_key: &str,
    ) -> Result<(), CommerceError> {
        if codes.is_empty() {
            return Ok(());
        }
        let mut guard = self.state.write();
        let norm_codes: Vec<String> = codes.iter().map(|c| Self::norm_code(c)).collect();

        // Phase 1: Validate all caps before mutating any counter.
        for code in &norm_codes {
            let pkey = (tenant_id.to_string(), code.clone());
            let promo = guard.promos.get(&pkey).ok_or_else(|| {
                CommerceError::BadRequest(format!("promotion '{code}' not found"))
            })?;
            if let Some(max_total) = promo.max_uses_total {
                if promo.used_count >= max_total {
                    return Err(CommerceError::Conflict(format!(
                        "promotion '{code}' global redemption limit reached"
                    )));
                }
            }
            if let Some(max_cust) = promo.max_uses_per_customer {
                let ukey = (
                    tenant_id.to_string(),
                    code.clone(),
                    customer_key.to_string(),
                );
                let used = guard.customer_uses.get(&ukey).copied().unwrap_or(0);
                if used >= max_cust {
                    return Err(CommerceError::Conflict(format!(
                        "promotion '{code}' per-customer limit reached"
                    )));
                }
            }
        }

        // Phase 2: Increment counters atomically with deterministic FIFO eviction.
        for code in norm_codes {
            let pkey = (tenant_id.to_string(), code.clone());
            if let Some(promo) = guard.promos.get_mut(&pkey) {
                promo.used_count = promo.used_count.saturating_add(1);
            }
            let ukey = (tenant_id.to_string(), code, customer_key.to_string());
            guard.insert_customer_usage(ukey, 1, true);
        }
        Ok(())
    }

    fn customer_usage_count(&self, tenant_id: &str, code: &str, customer_key: &str) -> u32 {
        self.state
            .read()
            .customer_uses
            .get(&(
                tenant_id.to_string(),
                Self::norm_code(code),
                customer_key.to_string(),
            ))
            .copied()
            .unwrap_or(0)
    }

    fn export_customer_uses(&self) -> Vec<PromoCustomerUsageRecord> {
        let guard = self.state.read();
        let mut out: Vec<PromoCustomerUsageRecord> = guard
            .customer_uses
            .iter()
            .map(
                |((tenant_id, code, customer_key), &used_count)| PromoCustomerUsageRecord {
                    tenant_id: tenant_id.clone(),
                    code: code.clone(),
                    customer_key: customer_key.clone(),
                    used_count,
                },
            )
            .collect();
        out.sort_by(|a, b| {
            (&a.tenant_id, &a.code, &a.customer_key).cmp(&(&b.tenant_id, &b.code, &b.customer_key))
        });
        out
    }

    fn import_customer_uses(&self, rows: Vec<PromoCustomerUsageRecord>) -> usize {
        let mut guard = self.state.write();
        let mut restored = 0usize;
        for row in rows {
            let ukey = (row.tenant_id, Self::norm_code(&row.code), row.customer_key);
            guard.insert_customer_usage(ukey, row.used_count, false);
            restored += 1;
        }
        restored
    }
}
