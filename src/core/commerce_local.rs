// [LAYER: CORE]
//! Local Commerce Orchestration (BOPIS Store Pickup & Same-Day Local Delivery Quotes).

use chrono::Utc;
use serde::{Deserialize, Serialize};

use crate::core::commerce_kernel::CommerceKernel;
use crate::domain::error::CommerceError;
use crate::domain::fulfillment::{
    compute_local_delivery_quote, FulfillmentMode, LocalCommerceConfig, LocalDeliveryQuote,
    PickupLocation,
};
use crate::domain::tenant::{authorize, enforce_tenant_active, Permission, Principal};

#[derive(Debug, Clone, Deserialize)]
pub struct SaveLocalCommerceConfigInput {
    pub pickup_enabled: bool,
    pub local_delivery_enabled: bool,
    #[serde(default)]
    pub pickup_locations: Vec<PickupLocation>,
    pub delivery_radius_km: f64,
    pub base_delivery_fee_minor: i64,
    pub per_km_fee_minor: i64,
    #[serde(default)]
    pub free_delivery_over_minor: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct PublicLocalCommerceOptions {
    pub pickup_enabled: bool,
    pub local_delivery_enabled: bool,
    pub active_pickup_locations: Vec<PickupLocation>,
    pub delivery_radius_km: f64,
    pub free_delivery_over_minor: Option<i64>,
    pub currency: String,
}

impl CommerceKernel {
    pub fn get_local_commerce_config(
        &self,
        tenant_id: &str,
    ) -> Result<LocalCommerceConfig, CommerceError> {
        let tenant = self.tenants.get_tenant(tenant_id)?;
        Ok(self
            .ops
            .get_local_commerce_config(tenant_id)
            .unwrap_or_else(|| {
                LocalCommerceConfig::default_for_tenant(tenant_id, tenant.default_currency)
            }))
    }

    pub fn get_public_local_commerce_options(
        &self,
        tenant_id: &str,
    ) -> Result<PublicLocalCommerceOptions, CommerceError> {
        let cfg = self.get_local_commerce_config(tenant_id)?;
        Ok(PublicLocalCommerceOptions {
            pickup_enabled: cfg.pickup_enabled,
            local_delivery_enabled: cfg.local_delivery_enabled,
            active_pickup_locations: cfg
                .pickup_locations
                .into_iter()
                .filter(|l| l.active)
                .collect(),
            delivery_radius_km: cfg.delivery_radius_km,
            free_delivery_over_minor: cfg.free_delivery_over_minor,
            currency: cfg.currency.as_str().to_string(),
        })
    }

    pub fn save_local_commerce_config(
        &self,
        principal: &Principal,
        tenant_id: &str,
        input: SaveLocalCommerceConfigInput,
    ) -> Result<LocalCommerceConfig, CommerceError> {
        authorize(principal, tenant_id, Permission::CatalogWrite)?;
        let tenant = self.tenants.get_tenant(tenant_id)?;
        enforce_tenant_active(&tenant)?;
        if !input.delivery_radius_km.is_finite() || input.delivery_radius_km <= 0.0 {
            return Err(CommerceError::BadRequest(
                "delivery_radius_km must be positive".to_string(),
            ));
        }
        if input.base_delivery_fee_minor < 0 || input.per_km_fee_minor < 0 {
            return Err(CommerceError::BadRequest(
                "delivery fees must be non-negative".to_string(),
            ));
        }
        let cfg = LocalCommerceConfig {
            tenant_id: tenant_id.to_string(),
            pickup_enabled: input.pickup_enabled,
            local_delivery_enabled: input.local_delivery_enabled,
            pickup_locations: input.pickup_locations,
            delivery_radius_km: input.delivery_radius_km,
            base_delivery_fee_minor: input.base_delivery_fee_minor,
            per_km_fee_minor: input.per_km_fee_minor,
            free_delivery_over_minor: input.free_delivery_over_minor,
            currency: tenant.default_currency,
            updated_at: Utc::now(),
        };
        self.ops.save_local_commerce_config(cfg)
    }

    pub fn quote_local_delivery(
        &self,
        tenant_id: &str,
        distance_km: f64,
        order_subtotal_minor: i64,
    ) -> Result<LocalDeliveryQuote, CommerceError> {
        let tenant = self.tenants.get_tenant(tenant_id)?;
        enforce_tenant_active(&tenant)?;
        let cfg = self.get_local_commerce_config(tenant_id)?;
        let quote =
            compute_local_delivery_quote(&cfg, distance_km, order_subtotal_minor, Utc::now())?;
        self.ops.save_delivery_quote(quote)
    }

    /// Server-authoritative shipping fee resolver for BOPIS Store Pickup & Local Delivery quotes:
    /// - `Shipping`: uses `fallback_shipping_minor`
    /// - `StorePickup`: validates pickup enabled + active `pickup_location_id`, returns `0`
    /// - `LocalDelivery`: validates tenant-scoped, unexpired `delivery_quote_id`, returns exact `quote.fee_minor`.
    pub fn resolve_fulfillment_shipping_minor(
        &self,
        tenant_id: &str,
        mode: FulfillmentMode,
        pickup_location_id: Option<&str>,
        delivery_quote_id: Option<&str>,
        fallback_shipping_minor: i64,
    ) -> Result<i64, CommerceError> {
        match mode {
            FulfillmentMode::Shipping => Ok(fallback_shipping_minor.max(0)),
            FulfillmentMode::StorePickup => {
                let cfg = self.get_local_commerce_config(tenant_id)?;
                if !cfg.pickup_enabled {
                    return Err(CommerceError::BadRequest(
                        "store pickup (BOPIS) is not enabled for this store".to_string(),
                    ));
                }
                let loc_id = pickup_location_id
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .ok_or_else(|| {
                        CommerceError::BadRequest(
                            "pickup_location_id is required for store_pickup".to_string(),
                        )
                    })?;
                let active = cfg
                    .pickup_locations
                    .iter()
                    .any(|l| l.location_id == loc_id && l.active);
                if !active {
                    return Err(CommerceError::NotFound(format!(
                        "active pickup location '{loc_id}' not found"
                    )));
                }
                Ok(0)
            }
            FulfillmentMode::LocalDelivery => {
                let cfg = self.get_local_commerce_config(tenant_id)?;
                if !cfg.local_delivery_enabled {
                    return Err(CommerceError::BadRequest(
                        "local delivery is not enabled for this store".to_string(),
                    ));
                }
                let qid = delivery_quote_id
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .ok_or_else(|| {
                        CommerceError::BadRequest(
                            "delivery_quote_id is required for local_delivery".to_string(),
                        )
                    })?;
                let quote = self.ops.get_delivery_quote(tenant_id, qid).ok_or_else(|| {
                    CommerceError::NotFound(format!("delivery quote '{qid}' not found"))
                })?;
                if quote.expires_at <= Utc::now() {
                    return Err(CommerceError::Conflict(format!(
                        "delivery quote '{qid}' has expired; request a new quote"
                    )));
                }
                Ok(quote.fee_minor)
            }
        }
    }
}
