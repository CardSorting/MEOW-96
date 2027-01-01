// [LAYER: DOMAIN]
//! Multi-Tenant Product Bundles / Kits Value Objects & Pure Validation (0% I/O).

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::error::CommerceError;
use crate::domain::money::CurrencyCode;

pub const MAX_COMPONENTS_PER_BUNDLE: usize = 32;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BundleComponent {
    pub product_id: String,
    pub variant_id: Option<String>,
    pub quantity: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProductBundle {
    pub bundle_id: String,
    pub tenant_id: String,
    pub sku: String,
    pub title: String,
    pub description: String,
    pub components: Vec<BundleComponent>,
    pub bundle_price_minor: i64,
    pub currency: CurrencyCode,
    pub active: bool,
    pub updated_at: DateTime<Utc>,
}

/// Validates bundle structure, positive component quantities, and non-negative pricing.
pub fn validate_bundle_components(
    components: &[BundleComponent],
    bundle_price_minor: i64,
) -> Result<(), CommerceError> {
    if components.is_empty() || components.len() > MAX_COMPONENTS_PER_BUNDLE {
        return Err(CommerceError::BadRequest(format!(
            "bundle must have between 1 and {MAX_COMPONENTS_PER_BUNDLE} components"
        )));
    }
    if bundle_price_minor < 0 {
        return Err(CommerceError::BadRequest(
            "bundle_price_minor must be non-negative".to_string(),
        ));
    }
    for comp in components {
        if comp.product_id.trim().is_empty() || comp.quantity <= 0 {
            return Err(CommerceError::BadRequest(
                "each bundle component requires a non-empty product_id and positive quantity"
                    .to_string(),
            ));
        }
    }
    Ok(())
}
