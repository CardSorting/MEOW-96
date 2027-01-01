// [LAYER: DOMAIN]
//! Multi-Tenant BYOC (Bring Your Own Credentials) Carrier Shipping Vault,
//! Deterministic Multi-Carrier Rate Quoting, and Purchased Label Value Objects (0% I/O).

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::money::CurrencyCode;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CarrierProvider {
    Easypost,
    Shippo,
    Shipengine,
    Manual,
}

/// Zero-plaintext-at-rest merchant carrier credential record (stores HMAC-SHA256 digest + last4 only).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ByocShippingConfig {
    pub tenant_id: String,
    pub provider: CarrierProvider,
    pub account_label: String,
    pub api_key_hash: String,
    pub key_last4: String,
    pub origin_postal_code: String,
    pub origin_country: String,
    pub sandbox_mode: bool,
    pub updated_at: DateTime<Utc>,
}

/// Safe public/admin summary DTO (never exposes API key hash or plaintext).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ByocShippingConfigSummary {
    pub configured: bool,
    pub tenant_id: String,
    pub provider: Option<CarrierProvider>,
    pub account_label: Option<String>,
    pub key_last4: Option<String>,
    pub origin_postal_code: Option<String>,
    pub origin_country: Option<String>,
    pub sandbox_mode: bool,
    pub updated_at: Option<DateTime<Utc>>,
}

impl ByocShippingConfigSummary {
    pub fn unconfigured(tenant_id: &str) -> Self {
        Self {
            configured: false,
            tenant_id: tenant_id.to_string(),
            provider: None,
            account_label: None,
            key_last4: None,
            origin_postal_code: None,
            origin_country: None,
            sandbox_mode: true,
            updated_at: None,
        }
    }

    pub fn from_config(cfg: &ByocShippingConfig) -> Self {
        Self {
            configured: true,
            tenant_id: cfg.tenant_id.clone(),
            provider: Some(cfg.provider),
            account_label: Some(cfg.account_label.clone()),
            key_last4: Some(cfg.key_last4.clone()),
            origin_postal_code: Some(cfg.origin_postal_code.clone()),
            origin_country: Some(cfg.origin_country.clone()),
            sandbox_mode: cfg.sandbox_mode,
            updated_at: Some(cfg.updated_at),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ShippingRateQuote {
    pub rate_id: String,
    pub provider: CarrierProvider,
    pub carrier: String,
    pub service_level: String,
    pub amount_minor: i64,
    pub currency: CurrencyCode,
    pub estimated_days: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PurchasedShippingLabel {
    pub label_id: String,
    pub tenant_id: String,
    pub order_id: String,
    pub shipment_id: String,
    pub idempotency_key: String,
    pub provider: CarrierProvider,
    pub carrier: String,
    pub service_level: String,
    pub tracking_number: String,
    pub label_url: String,
    pub rate_minor: i64,
    pub currency: CurrencyCode,
    pub created_at: DateTime<Utc>,
}

/// Extracts the last 4 visible characters of a carrier API key for masked display.
pub fn mask_key_last4(raw: &str) -> String {
    let trimmed = raw.trim();
    let chars: Vec<char> = trimmed.chars().collect();
    if chars.len() <= 4 {
        "****".to_string()
    } else {
        chars[chars.len() - 4..].iter().collect()
    }
}

/// Pure integer minor-unit carrier rate quote calculation (domestic vs international + weight tier).
pub fn compute_carrier_rates(
    cfg: &ByocShippingConfig,
    weight_grams: u32,
    dest_country: &str,
    currency: CurrencyCode,
) -> Vec<ShippingRateQuote> {
    let weight_units = (i64::from(weight_grams.max(100)) + 499) / 500;
    let is_intl = !cfg.origin_country.eq_ignore_ascii_case(dest_country.trim());
    let intl_surcharge: i64 = if is_intl { 1_800 } else { 0 };
    let ground_minor = 695 + (weight_units * 125) + intl_surcharge;
    let express_minor = 1_495 + (weight_units * 225) + (intl_surcharge * 2);
    let overnight_minor = 2_995 + (weight_units * 350) + (intl_surcharge * 3);

    vec![
        ShippingRateQuote {
            rate_id: format!(
                "rate_ground_{weight_units}_{}",
                if is_intl { "intl" } else { "dom" }
            ),
            provider: cfg.provider,
            carrier: "USPS".to_string(),
            service_level: "Standard Ground".to_string(),
            amount_minor: ground_minor,
            currency,
            estimated_days: if is_intl { 9 } else { 5 },
        },
        ShippingRateQuote {
            rate_id: format!(
                "rate_express_{weight_units}_{}",
                if is_intl { "intl" } else { "dom" }
            ),
            provider: cfg.provider,
            carrier: "UPS".to_string(),
            service_level: "2-Day Express".to_string(),
            amount_minor: express_minor,
            currency,
            estimated_days: if is_intl { 4 } else { 2 },
        },
        ShippingRateQuote {
            rate_id: format!(
                "rate_overnight_{weight_units}_{}",
                if is_intl { "intl" } else { "dom" }
            ),
            provider: cfg.provider,
            carrier: "FedEx".to_string(),
            service_level: "Overnight Priority".to_string(),
            amount_minor: overnight_minor,
            currency,
            estimated_days: if is_intl { 2 } else { 1 },
        },
    ]
}
