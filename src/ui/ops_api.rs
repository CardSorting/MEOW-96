// [LAYER: UI]
//! Extracted Carrier Shipments, Operational Exceptions, Batch Catalog Ingestion,
//! and On-Demand Inventory Reservation Expiry Axum HTTP handlers.

use axum::{
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde::Deserialize;

use crate::core::{BatchProductItemInput, CommerceKernel};
use crate::domain::error::CommerceError;
use crate::domain::fulfillment::ShipmentStatus;
use crate::domain::security::UpdateContainmentRequest;
use crate::domain::workload::WorkloadLane;
use crate::ui::error_map::{map_error, require_principal};

pub(crate) async fn get_containment_handler(
    State(kernel): State<CommerceKernel>,
    headers: HeaderMap,
) -> Response {
    if let Err(e) = crate::ui::admin_api::require_sre_read_auth_when_live(&kernel, &headers) {
        return map_error(e);
    }
    (
        [(axum::http::header::CACHE_CONTROL, "no-store")],
        Json(kernel.get_containment_policy()),
    )
        .into_response()
}

pub(crate) async fn update_containment_handler(
    State(kernel): State<CommerceKernel>,
    headers: HeaderMap,
    Json(req): Json<UpdateContainmentRequest>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    match kernel.update_containment_policy(&principal, req) {
        Ok(pol) => Json(pol).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn get_fee_schedule_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.get_fee_schedule(&tenant.tenant_id) {
        Ok(sched) => Json(sched).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
pub(crate) struct BatchProductsReq {
    items: Vec<BatchProductItemInput>,
}

pub(crate) async fn batch_products_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(req): Json<BatchProductsReq>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let _permit = match kernel
        .isolation()
        .acquire(WorkloadLane::AdminControl, &tenant.tenant_id)
        .await
    {
        Ok(p) => p,
        Err(rej) => {
            return map_error(CommerceError::Overloaded {
                retry_after_secs: rej.retry_after_secs,
                message: rej.message,
            });
        }
    };
    match kernel.batch_upsert_products(&principal, &tenant.tenant_id, req.items) {
        Ok(res) => Json(res).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn expire_reservations_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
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
    match kernel.expire_inventory_reservations(&principal, &tenant.tenant_id) {
        Ok(res) => Json(res).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize, Default)]
pub(crate) struct RecoverStaleReq {
    #[serde(default = "default_stale_secs")]
    stale_after_secs: i64,
}
fn default_stale_secs() -> i64 {
    900
}

pub(crate) async fn recover_stale_orders_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    req: Option<Json<RecoverStaleReq>>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let secs = req
        .map(|Json(r)| r.stale_after_secs)
        .unwrap_or_else(default_stale_secs);
    match kernel.recover_stale_ambiguous_orders(&principal, &tenant.tenant_id, secs) {
        Ok(rep) => ([(axum::http::header::CACHE_CONTROL, "no-store")], Json(rep)).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
pub(crate) struct RecordDisputeReq {
    dispute_id: String,
    amount_minor: i64,
    reason: String,
}

pub(crate) async fn record_order_dispute_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, order_id)): Path<(String, String)>,
    headers: HeaderMap,
    Json(req): Json<RecordDisputeReq>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.record_order_dispute(
        &principal,
        &tenant.tenant_id,
        &order_id,
        &req.dispute_id,
        req.amount_minor,
        &req.reason,
    ) {
        Ok(exc) => (StatusCode::CREATED, Json(exc)).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
pub(crate) struct ResolveDisputeReq {
    won: bool,
    #[serde(default)]
    loss_amount_minor: Option<i64>,
    #[serde(default = "default_dispute_note")]
    note: String,
}
fn default_dispute_note() -> String {
    "dispute_resolved".to_string()
}

pub(crate) async fn resolve_order_dispute_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, order_id)): Path<(String, String)>,
    headers: HeaderMap,
    Json(req): Json<ResolveDisputeReq>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.resolve_order_dispute(
        &principal,
        &tenant.tenant_id,
        &order_id,
        req.won,
        req.loss_amount_minor,
        req.note,
    ) {
        Ok(ord) => Json(ord).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
pub(crate) struct CreateShipmentReq {
    carrier: String,
    tracking_number: String,
}

pub(crate) async fn create_shipment_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, order_id)): Path<(String, String)>,
    headers: HeaderMap,
    Json(req): Json<CreateShipmentReq>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.create_shipment(
        &principal,
        &tenant.tenant_id,
        &order_id,
        req.carrier,
        req.tracking_number,
    ) {
        Ok(shp) => (StatusCode::CREATED, Json(shp)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn list_order_shipments_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, order_id)): Path<(String, String)>,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    Json(kernel.list_order_shipments(&tenant.tenant_id, &order_id)).into_response()
}

#[derive(Deserialize)]
pub(crate) struct ShipmentEventReq {
    status: ShipmentStatus,
    #[serde(default)]
    location: Option<String>,
    detail: String,
}

pub(crate) async fn record_shipment_event_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, shipment_id)): Path<(String, String)>,
    headers: HeaderMap,
    Json(req): Json<ShipmentEventReq>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.record_shipment_event(
        &principal,
        &tenant.tenant_id,
        &shipment_id,
        req.status,
        req.location,
        req.detail,
    ) {
        Ok(shp) => Json(shp).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
pub(crate) struct ListExceptionsQuery {
    #[serde(default)]
    only_open: bool,
}

pub(crate) async fn list_exceptions_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    Query(q): Query<ListExceptionsQuery>,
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
    match kernel.list_exceptions(&principal, &tenant.tenant_id, q.only_open, 100) {
        Ok(list) => Json(list).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
pub(crate) struct ResolveExceptionReq {
    resolution_note: String,
}

pub(crate) async fn resolve_exception_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, exception_id)): Path<(String, String)>,
    headers: HeaderMap,
    Json(req): Json<ResolveExceptionReq>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.resolve_exception(
        &principal,
        &tenant.tenant_id,
        &exception_id,
        req.resolution_note,
    ) {
        Ok(exc) => Json(exc).into_response(),
        Err(e) => map_error(e),
    }
}
