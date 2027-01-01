// [LAYER: UI]
//! Multi-Tenant Product Bundles / Kits & Order Support Notes Axum HTTP Handlers.

use axum::{
    extract::{Path, State},
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    Json,
};

use crate::core::{
    AddBundleToCartInput, AppendOrderNoteInput, CommerceKernel, UpsertProductBundleInput,
};
use crate::ui::error_map::{map_error, require_principal, resolve_buyer_scope};

pub(crate) async fn list_bundles_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.list_product_bundles(&tenant.tenant_id) {
        Ok(list) => ([(header::CACHE_CONTROL, "no-store")], Json(list)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn upsert_bundle_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(input): Json<UpsertProductBundleInput>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.upsert_product_bundle(&principal, &tenant.tenant_id, input) {
        Ok(bundle) => (
            StatusCode::CREATED,
            [(header::CACHE_CONTROL, "no-store")],
            Json(bundle),
        )
            .into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn add_bundle_to_cart_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, bundle_id)): Path<(String, String)>,
    headers: HeaderMap,
    Json(input): Json<AddBundleToCartInput>,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let (owner_scope, is_guest, _, segment) =
        match resolve_buyer_scope(&kernel, &headers, &tenant.tenant_id) {
            Ok(v) => v,
            Err(e) => return map_error(e),
        };
    match kernel.add_bundle_to_cart(
        &tenant.tenant_id,
        &owner_scope,
        is_guest,
        segment,
        &bundle_id,
        input.quantity,
    ) {
        Ok(cart) => ([(header::CACHE_CONTROL, "no-store")], Json(cart)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn list_order_notes_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, order_id)): Path<(String, String)>,
    headers: HeaderMap,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.list_order_notes(&principal, &tenant.tenant_id, &order_id) {
        Ok(notes) => ([(header::CACHE_CONTROL, "no-store")], Json(notes)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn append_order_note_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, order_id)): Path<(String, String)>,
    headers: HeaderMap,
    Json(input): Json<AppendOrderNoteInput>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.append_order_note(&principal, &tenant.tenant_id, &order_id, input) {
        Ok(note) => (
            StatusCode::CREATED,
            [(header::CACHE_CONTROL, "no-store")],
            Json(note),
        )
            .into_response(),
        Err(e) => map_error(e),
    }
}
