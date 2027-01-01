// [LAYER: DOMAIN]
//! Composable Promotion & Coupon Engine (PercentOff, FixedOff, FreeShipping, BuyXGetY),
//! stackability rules, and deterministic evaluation (0% I/O).

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::cart::CartLine;
use crate::domain::error::CommerceError;
use crate::domain::money::CurrencyCode;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum PromotionRule {
    PercentOff {
        bps: i64,
    },
    FixedOff {
        amount_minor: i64,
    },
    FreeShipping,
    BuyXGetY {
        product_id: String,
        buy_qty: i64,
        free_qty: i64,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Promotion {
    pub code: String,
    pub tenant_id: String,
    pub currency: CurrencyCode,
    pub rule: PromotionRule,
    pub min_subtotal_minor: i64,
    pub max_discount_minor: Option<i64>,
    pub stackable: bool,
    pub active: bool,
    pub max_uses_total: Option<u32>,
    pub max_uses_per_customer: Option<u32>,
    pub used_count: u32,
    pub starts_at: Option<DateTime<Utc>>,
    pub expires_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppliedPromotion {
    pub code: String,
    pub discount_minor: i64,
    pub free_shipping: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PromotionEvaluation {
    pub applied: Vec<AppliedPromotion>,
    pub total_discount_minor: i64,
    pub free_shipping: bool,
}

fn rule_sort_order(rule: &PromotionRule) -> u8 {
    match rule {
        PromotionRule::BuyXGetY { .. } => 0,
        PromotionRule::FixedOff { .. } => 1,
        PromotionRule::PercentOff { .. } => 2,
        PromotionRule::FreeShipping => 3,
    }
}

fn validate_promo_window_and_caps(
    promo: &Promotion,
    customer_uses: u32,
    subtotal_minor: i64,
    currency: &CurrencyCode,
    now: DateTime<Utc>,
) -> Result<(), CommerceError> {
    if !promo.active {
        return Err(CommerceError::BadRequest(format!(
            "promotion '{}' is inactive",
            promo.code
        )));
    }
    if promo.currency != *currency {
        return Err(CommerceError::CurrencyMismatch {
            expected: promo.currency.as_str().to_string(),
            actual: currency.as_str().to_string(),
        });
    }
    if promo.starts_at.is_some_and(|s| now < s) {
        return Err(CommerceError::BadRequest(format!(
            "promotion '{}' is not yet active",
            promo.code
        )));
    }
    if promo.expires_at.is_some_and(|e| now > e) {
        return Err(CommerceError::BadRequest(format!(
            "promotion '{}' has expired",
            promo.code
        )));
    }
    if let Some(max_total) = promo.max_uses_total {
        if promo.used_count >= max_total {
            return Err(CommerceError::BadRequest(format!(
                "promotion '{}' global redemption limit ({max_total}) reached",
                promo.code
            )));
        }
    }
    if let Some(max_cust) = promo.max_uses_per_customer {
        if customer_uses >= max_cust {
            return Err(CommerceError::BadRequest(format!(
                "promotion '{}' per-customer limit ({max_cust}) reached",
                promo.code
            )));
        }
    }
    if subtotal_minor < promo.min_subtotal_minor {
        return Err(CommerceError::BadRequest(format!(
            "promotion '{}' requires minimum subtotal of {} minor units",
            promo.code, promo.min_subtotal_minor
        )));
    }
    Ok(())
}

fn compute_buy_x_get_y_discount(
    lines: &[CartLine],
    product_id: &str,
    buy_qty: i64,
    free_qty: i64,
) -> i64 {
    let bq = buy_qty.max(1);
    let fq = free_qty.max(0);
    let group = bq.saturating_add(fq);
    if group <= 0 {
        return 0;
    }
    let mut total_qty = 0i64;
    let mut lowest_price: Option<i64> = None;
    for line in lines {
        if line.product_id == product_id && line.quantity > 0 {
            total_qty = total_qty.saturating_add(line.quantity);
            lowest_price = Some(match lowest_price {
                Some(prev) => prev.min(line.unit_price_minor),
                None => line.unit_price_minor,
            });
        }
    }
    let free_units = (total_qty / group).saturating_mul(fq);
    free_units.saturating_mul(lowest_price.unwrap_or(0))
}

fn compute_rule_discount(
    rule: &PromotionRule,
    lines: &[CartLine],
    remaining_subtotal: i64,
) -> (i64, bool) {
    match rule {
        PromotionRule::PercentOff { bps } => {
            let clamped = (*bps).clamp(0, 10_000);
            let disc =
                ((i128::from(remaining_subtotal) * i128::from(clamped) + 5_000) / 10_000) as i64;
            (disc, false)
        }
        PromotionRule::FixedOff { amount_minor } => ((*amount_minor).max(0), false),
        PromotionRule::FreeShipping => (0, true),
        PromotionRule::BuyXGetY {
            product_id,
            buy_qty,
            free_qty,
        } => (
            compute_buy_x_get_y_discount(lines, product_id, *buy_qty, *free_qty),
            false,
        ),
    }
}

/// Evaluates one or more promotions deterministically (BuyXGetY -> Fixed -> Percent -> FreeShipping),
/// enforcing active window, global/per-customer caps, currency parity, and stackability rules.
pub fn evaluate_promotions(
    promos: &[(&Promotion, u32)],
    lines: &[CartLine],
    subtotal_minor: i64,
    currency: &CurrencyCode,
    now: DateTime<Utc>,
) -> Result<PromotionEvaluation, CommerceError> {
    if promos.is_empty() {
        return Ok(PromotionEvaluation {
            applied: Vec::new(),
            total_discount_minor: 0,
            free_shipping: false,
        });
    }
    if promos.len() > 1 && promos.iter().any(|(p, _)| !p.stackable) {
        return Err(CommerceError::BadRequest(
            "cannot combine non-stackable promotion codes".to_string(),
        ));
    }

    let mut ordered: Vec<(&Promotion, u32)> = promos.to_vec();
    ordered.sort_by_key(|(p, _)| rule_sort_order(&p.rule));

    let mut remaining_subtotal = subtotal_minor.max(0);
    let mut total_discount = 0i64;
    let mut free_shipping = false;
    let mut applied = Vec::with_capacity(ordered.len());

    for (promo, customer_uses) in ordered {
        validate_promo_window_and_caps(promo, customer_uses, subtotal_minor, currency, now)?;
        let (mut disc, grants_free_ship) =
            compute_rule_discount(&promo.rule, lines, remaining_subtotal);
        free_shipping |= grants_free_ship;
        if let Some(cap) = promo.max_discount_minor {
            disc = disc.min(cap.max(0));
        }
        disc = disc.min(remaining_subtotal).max(0);
        remaining_subtotal = remaining_subtotal.saturating_sub(disc);
        total_discount = total_discount.saturating_add(disc);
        applied.push(AppliedPromotion {
            code: promo.code.clone(),
            discount_minor: disc,
            free_shipping: grants_free_ship,
        });
    }

    Ok(PromotionEvaluation {
        applied,
        total_discount_minor: total_discount,
        free_shipping,
    })
}
