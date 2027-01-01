// [LAYER: UI]
//! Digital Entitlements, Merchant Analytics, and Formula-Safe CSV Export Axum HTTP Handlers.

use axum::{
    extract::{Path, Query, State},
    http::{header, HeaderMap},
    response::{IntoResponse, Response},
    Json,
};
use serde::Deserialize;

use crate::core::CommerceKernel;
use crate::ui::error_map::{map_error, require_principal, resolve_buyer_scope};

pub(crate) async fn list_my_entitlements_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let (owner_scope, _, _, _) = match resolve_buyer_scope(&kernel, &headers, &tenant.tenant_id) {
        Ok(v) => v,
        Err(e) => return map_error(e),
    };
    match kernel.list_customer_entitlements(&tenant.tenant_id, &owner_scope) {
        Ok(list) => ([(header::CACHE_CONTROL, "no-store")], Json(list)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn list_order_entitlements_handler(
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
    match kernel.list_order_entitlements(&principal, &tenant.tenant_id, &order_id) {
        Ok(list) => ([(header::CACHE_CONTROL, "no-store")], Json(list)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn redeem_entitlement_download_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, entitlement_id)): Path<(String, String)>,
    headers: HeaderMap,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let (owner_scope, _, _, _) = match resolve_buyer_scope(&kernel, &headers, &tenant.tenant_id) {
        Ok(v) => v,
        Err(e) => return map_error(e),
    };
    match kernel.redeem_digital_download(&tenant.tenant_id, &entitlement_id, &owner_scope) {
        Ok(ent) => ([(header::CACHE_CONTROL, "no-store")], Json(ent)).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
pub(crate) struct AnalyticsQuery {
    #[serde(default = "default_low_stock")]
    low_stock_threshold: i64,
}
fn default_low_stock() -> i64 {
    5
}

pub(crate) async fn merchant_analytics_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    Query(q): Query<AnalyticsQuery>,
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
    match kernel.get_merchant_analytics(&principal, &tenant.tenant_id, q.low_stock_threshold) {
        Ok(report) => ([(header::CACHE_CONTROL, "no-store")], Json(report)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn export_orders_csv_handler(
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
    match kernel.export_orders_csv_report(&principal, &tenant.tenant_id, 500) {
        Ok(csv) => (
            [
                (header::CONTENT_TYPE, "text/csv; charset=utf-8"),
                (
                    header::CONTENT_DISPOSITION,
                    "attachment; filename=\"orders.csv\"",
                ),
                (header::CACHE_CONTROL, "no-store"),
            ],
            csv,
        )
            .into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
pub(crate) struct AbandonedCartsQuery {
    #[serde(default = "default_min_idle")]
    min_idle_secs: u64,
}
fn default_min_idle() -> u64 {
    900
}

pub(crate) async fn list_abandoned_carts_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    Query(q): Query<AbandonedCartsQuery>,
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
    match kernel.list_abandoned_carts(&principal, &tenant.tenant_id, q.min_idle_secs, 100) {
        Ok(list) => ([(header::CACHE_CONTROL, "no-store")], Json(list)).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize, Default)]
pub(crate) struct OutboxEventsQuery {
    #[serde(default)]
    only_unacked: bool,
}

pub(crate) async fn list_outbox_events_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    Query(q): Query<OutboxEventsQuery>,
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
    match kernel.list_outbox_events(&principal, &tenant.tenant_id, q.only_unacked, 200) {
        Ok(events) => ([(header::CACHE_CONTROL, "no-store")], Json(events)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn ack_outbox_event_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, event_id)): Path<(String, String)>,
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
    match kernel.ack_outbox_event(&principal, &tenant.tenant_id, &event_id) {
        Ok(ev) => ([(header::CACHE_CONTROL, "no-store")], Json(ev)).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
pub(crate) struct NackOutboxPayload {
    error_message: String,
}

pub(crate) async fn nack_outbox_event_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, event_id)): Path<(String, String)>,
    headers: HeaderMap,
    Json(body): Json<NackOutboxPayload>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.nack_outbox_event(&principal, &tenant.tenant_id, &event_id, body.error_message) {
        Ok(ev) => ([(header::CACHE_CONTROL, "no-store")], Json(ev)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn replay_outbox_event_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, event_id)): Path<(String, String)>,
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
    match kernel.replay_outbox_event(&principal, &tenant.tenant_id, &event_id) {
        Ok(ev) => ([(header::CACHE_CONTROL, "no-store")], Json(ev)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn get_order_receipt_handler(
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
    match kernel.get_order_receipt(&principal, &tenant.tenant_id, &order_id) {
        Ok(receipt) => ([(header::CACHE_CONTROL, "no-store")], Json(receipt)).into_response(),
        Err(e) => map_error(e),
    }
}
