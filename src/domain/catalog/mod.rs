// [LAYER: DOMAIN]
//! Multi-Tenant Product Catalog, Variants, Price Books, Bundles, and Pure Offer Resolution (0% I/O).

pub mod bundles;
pub use bundles::{
    validate_bundle_components, BundleComponent, ProductBundle, MAX_COMPONENTS_PER_BUNDLE,
};

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::money::{CurrencyCode, Money, TaxClass};
use crate::domain::CommerceError;

/// Variant of a catalog product (e.g. Size/Color) with independent SKU, pricing, and quantity bounds.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProductVariant {
    pub variant_id: String,
    pub sku: String,
    pub label: String,
    pub price_minor: i64,
    pub min_qty: i64,
    pub max_qty: Option<i64>,
    pub retired: bool,
    pub version: u64,
}

/// Market/storefront/segment-scoped price override.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PriceBookEntry {
    pub storefront_id: String,
    pub market: String,
    pub currency: CurrencyCode,
    pub segment: Option<String>,
    pub unit_price_minor: i64,
    pub priority: i32,
}

/// Storefront catalog product aggregate.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Product {
    pub product_id: String,
    pub tenant_id: String,
    pub sku: String,
    pub title: String,
    pub description: String,
    pub active: bool,
    pub is_digital: bool,
    pub track_inventory: bool,
    pub tax_class: TaxClass,
    pub base_price_minor: i64,
    pub currency: CurrencyCode,
    pub variants: Vec<ProductVariant>,
    pub price_books: Vec<PriceBookEntry>,
    pub version: u64,
    pub updated_at: DateTime<Utc>,
}

/// Buyer/storefront context used to resolve a deterministic offer snapshot.
#[derive(Debug, Clone)]
pub struct OfferContext {
    pub storefront_id: String,
    pub market: String,
    pub currency: CurrencyCode,
    pub customer_segment: Option<String>,
    pub variant_id: Option<String>,
    pub quantity: i64,
}

/// Deterministic resolved offer snapshot pinned into cart lines and checkout verification.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResolvedOffer {
    pub product_id: String,
    pub variant_id: Option<String>,
    pub sku: String,
    pub title: String,
    pub unit_price: Money,
    pub tax_class: TaxClass,
    pub is_digital: bool,
    pub track_inventory: bool,
    pub min_qty: i64,
    pub max_qty: Option<i64>,
    pub offer_key: String,
    pub product_version: u64,
}

/// Pure offer resolver selecting variant pricing and highest-priority matching price book entry.
pub fn resolve_offer(
    product: &Product,
    ctx: &OfferContext,
) -> Result<ResolvedOffer, CommerceError> {
    if !product.active {
        return Err(CommerceError::Conflict(format!(
            "product '{}' is inactive",
            product.product_id
        )));
    }
    if ctx.quantity <= 0 || ctx.quantity > 999 {
        return Err(CommerceError::BadRequest(
            "quantity must be between 1 and 999".to_string(),
        ));
    }

    let (mut base_minor, sku, title, chosen_var, min_qty, max_qty, var_ver) =
        if let Some(vid) = ctx.variant_id.as_deref().filter(|s| !s.trim().is_empty()) {
            let var = product
                .variants
                .iter()
                .find(|v| v.variant_id == vid && !v.retired)
                .ok_or_else(|| {
                    CommerceError::Conflict(format!("variant '{vid}' unavailable or retired"))
                })?;
            (
                var.price_minor,
                var.sku.clone(),
                format!("{} ({})", product.title, var.label),
                Some(var.variant_id.clone()),
                var.min_qty.max(1),
                var.max_qty,
                var.version,
            )
        } else {
            (
                product.base_price_minor,
                product.sku.clone(),
                product.title.clone(),
                None,
                1,
                None,
                product.version,
            )
        };

    if ctx.quantity < min_qty || max_qty.is_some_and(|mx| ctx.quantity > mx) {
        return Err(CommerceError::BadRequest(format!(
            "quantity {} violates bounds ({min_qty}..={})",
            ctx.quantity,
            max_qty.unwrap_or(999)
        )));
    }

    let matched_pb = product
        .price_books
        .iter()
        .filter(|pb| {
            (pb.storefront_id == ctx.storefront_id || pb.storefront_id == "*")
                && (pb.market.eq_ignore_ascii_case(&ctx.market) || pb.market == "*")
                && pb.currency == ctx.currency
                && (pb.segment.is_none() || pb.segment == ctx.customer_segment)
        })
        .min_by_key(|pb| {
            (
                std::cmp::Reverse(pb.priority),
                std::cmp::Reverse(pb.storefront_id != "*"),
                std::cmp::Reverse(pb.market != "*"),
                std::cmp::Reverse(pb.segment.is_some()),
            )
        });

    let resolved_currency = if let Some(pb) = matched_pb {
        base_minor = pb.unit_price_minor;
        pb.currency
    } else if ctx.currency == product.currency {
        product.currency
    } else {
        return Err(CommerceError::BadRequest(format!(
            "product '{}' has no offer in currency '{}'",
            product.product_id,
            ctx.currency.as_str()
        )));
    };

    let offer_key = format!(
        "ofr:{}:{}:{}:{}:{}:{}:v{}:vv{}",
        product.product_id,
        sku,
        ctx.storefront_id,
        ctx.market,
        resolved_currency.as_str(),
        base_minor,
        product.version,
        var_ver
    );

    Ok(ResolvedOffer {
        product_id: product.product_id.clone(),
        variant_id: chosen_var,
        sku,
        title,
        unit_price: Money::new(base_minor, resolved_currency),
        tax_class: product.tax_class,
        is_digital: product.is_digital,
        track_inventory: product.track_inventory,
        min_qty,
        max_qty,
        offer_key,
        product_version: product.version,
    })
}
