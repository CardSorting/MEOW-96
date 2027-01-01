// [LAYER: DOMAIN]
//! Shopping Cart Aggregate, Optimistic Versioning, Variant-Safe Line Matching,
//! Saved-for-Later, and Revalidation Contracts (0% I/O).

pub mod saved_for_later;
pub use saved_for_later::{
    sign_cart_recovery_token, verify_cart_recovery_token, SavedForLaterItem,
    MAX_SAVED_FOR_LATER_PER_BUYER,
};

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::money::{CurrencyCode, TaxClass};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CartStatus {
    #[default]
    Active,
    Converted,
    Merged,
    Abandoned,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CartLine {
    pub product_id: String,
    pub variant_id: Option<String>,
    pub sku: String,
    pub title: String,
    pub unit_price_minor: i64,
    pub quantity: i64,
    pub tax_class: TaxClass,
    pub is_digital: bool,
    pub offer_fingerprint: String,
}

impl CartLine {
    #[inline]
    pub fn line_total_minor(&self) -> i64 {
        self.unit_price_minor.saturating_mul(self.quantity.max(0))
    }

    #[inline]
    pub fn matches_sku(&self, product_id: &str, variant_id: Option<&str>) -> bool {
        self.product_id == product_id && self.variant_id.as_deref() == variant_id
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Cart {
    pub cart_id: String,
    pub tenant_id: String,
    pub owner_scope: String,
    pub is_guest: bool,
    pub version: u64,
    pub currency: CurrencyCode,
    pub items: Vec<CartLine>,
    pub promo_codes: Vec<String>,
    pub subtotal_minor: i64,
    pub item_count: i64,
    pub status: CartStatus,
    pub predecessor_cart_id: Option<String>,
    pub updated_at: DateTime<Utc>,
}

impl Cart {
    pub const MAX_LINES: usize = 50;
    pub const MAX_LINE_QTY: i64 = 999;

    pub fn new(
        cart_id: String,
        tenant_id: String,
        owner_scope: String,
        is_guest: bool,
        currency: CurrencyCode,
    ) -> Self {
        Self {
            cart_id,
            tenant_id,
            owner_scope,
            is_guest,
            version: 0,
            currency,
            items: Vec::new(),
            promo_codes: Vec::new(),
            subtotal_minor: 0,
            item_count: 0,
            status: CartStatus::Active,
            predecessor_cart_id: None,
            updated_at: Utc::now(),
        }
    }

    pub fn recompute_totals(&mut self) {
        let mut sub = 0i64;
        let mut cnt = 0i64;
        for line in &self.items {
            sub = sub.saturating_add(line.line_total_minor());
            cnt = cnt.saturating_add(line.quantity.max(0));
        }
        self.subtotal_minor = sub;
        self.item_count = cnt;
    }

    pub fn is_digital_only(&self) -> bool {
        !self.items.is_empty() && self.items.iter().all(|l| l.is_digital)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CartLineValidationStatus {
    CurrentValid,
    PriceChanged,
    InsufficientStock,
    OutOfStock,
    Unavailable,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CartLineValidation {
    pub product_id: String,
    pub variant_id: Option<String>,
    pub status: CartLineValidationStatus,
    pub expected_price_minor: i64,
    pub current_price_minor: Option<i64>,
    pub available_qty: i64,
    pub requested_qty: i64,
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CartRevalidationReport {
    pub overall_valid: bool,
    pub lines: Vec<CartLineValidation>,
    pub updated_subtotal_minor: i64,
}
