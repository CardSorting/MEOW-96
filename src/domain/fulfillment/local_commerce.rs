// [LAYER: DOMAIN]
//! Local Commerce Fulfillment Domain: BOPIS Store Pickup & Same-Day Local Delivery Quotes (0% I/O).

use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::domain::error::CommerceError;
use crate::domain::money::CurrencyCode;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FulfillmentMode {
    #[default]
    Shipping,
    StorePickup,
    LocalDelivery,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PickupLocation {
    pub location_id: String,
    pub name: String,
    pub address_line1: String,
    pub city: String,
    pub region: Option<String>,
    pub postal_code: String,
    pub country: String,
    pub hours_summary: String,
    pub prep_time_mins: u32,
    pub active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalCommerceConfig {
    pub tenant_id: String,
    pub pickup_enabled: bool,
    pub local_delivery_enabled: bool,
    pub pickup_locations: Vec<PickupLocation>,
    pub delivery_radius_km: f64,
    pub base_delivery_fee_minor: i64,
    pub per_km_fee_minor: i64,
    pub free_delivery_over_minor: Option<i64>,
    pub currency: CurrencyCode,
    pub updated_at: DateTime<Utc>,
}

impl LocalCommerceConfig {
    pub fn default_for_tenant(tenant_id: &str, currency: CurrencyCode) -> Self {
        Self {
            tenant_id: tenant_id.to_string(),
            pickup_enabled: false,
            local_delivery_enabled: false,
            pickup_locations: Vec::new(),
            delivery_radius_km: 15.0,
            base_delivery_fee_minor: 599,
            per_km_fee_minor: 100,
            free_delivery_over_minor: None,
            currency,
            updated_at: Utc::now(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalDeliveryQuote {
    pub quote_id: String,
    pub tenant_id: String,
    pub mode: FulfillmentMode,
    pub distance_km: f64,
    pub fee_minor: i64,
    pub currency: CurrencyCode,
    pub eta_mins: u32,
    pub expires_at: DateTime<Utc>,
}

/// Pure deterministic same-day local delivery quote engine with distance-radius bounds
/// and free-delivery threshold evaluation.
pub fn compute_local_delivery_quote(
    cfg: &LocalCommerceConfig,
    distance_km: f64,
    order_subtotal_minor: i64,
    now: DateTime<Utc>,
) -> Result<LocalDeliveryQuote, CommerceError> {
    if !cfg.local_delivery_enabled {
        return Err(CommerceError::BadRequest(
            "local delivery is not enabled for this store".to_string(),
        ));
    }
    if !distance_km.is_finite() || distance_km < 0.0 {
        return Err(CommerceError::BadRequest(
            "distance_km must be a non-negative finite number".to_string(),
        ));
    }
    if distance_km > cfg.delivery_radius_km {
        return Err(CommerceError::BadRequest(format!(
            "destination ({distance_km:.1} km) exceeds store delivery radius ({:.1} km)",
            cfg.delivery_radius_km
        )));
    }
    let free = cfg
        .free_delivery_over_minor
        .is_some_and(|threshold| order_subtotal_minor >= threshold);
    let fee_minor = if free {
        0
    } else {
        let distance_fee = (distance_km * (cfg.per_km_fee_minor.max(0) as f64)).round() as i64;
        cfg.base_delivery_fee_minor
            .max(0)
            .saturating_add(distance_fee.max(0))
    };
    let eta_mins = 25u32.saturating_add((distance_km * 3.0).ceil() as u32);
    Ok(LocalDeliveryQuote {
        quote_id: format!("ldq_{}", Uuid::new_v4().simple()),
        tenant_id: cfg.tenant_id.clone(),
        mode: FulfillmentMode::LocalDelivery,
        distance_km,
        fee_minor,
        currency: cfg.currency,
        eta_mins,
        expires_at: now + Duration::minutes(15),
    })
}
