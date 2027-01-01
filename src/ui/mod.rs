// [LAYER: UI]
//! HTTP Axum Gateway & Error Mapping Layer (strictly routes through `core::CommerceKernel`).

mod admin_api;
mod analytics_entitlements_api;
mod breakwater_api;
mod bundles_notes_api;
pub mod error_map;
pub mod extensions;
mod gift_cards_api;
mod local_commerce_api;
mod ops_api;
mod payouts_api;
mod retention_api;
mod returns_credit_api;
mod risk_api;
pub mod router;
mod routes_api;
mod self_service_api;
mod setup_api;
mod shipping_api;
mod storefront_api;

pub use router::{build_router, build_router_with_extensions, build_router_with_profile};
