// [LAYER: UI]
//! Project Breakwater Operator Control Plane & Signed Webhook HTTP Handlers
//! (strictly `PlatformAdmin`-gated except signed `/api/v1/webhooks/breakwater`).

use axum::{
    body::Bytes,
    extract::{Path, Query, State},
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post, put},
    Json, Router,
};
use serde::Deserialize;

use crate::core::{
    ActivatePilotInput, ApproveMerchantLiveInput, CommerceKernel, ReconcileReservationInput,
    WebhookSignatureScheme,
};
use crate::domain::breakwater::{CaseAdjustmentRecord, PaymentIncidentCase};
use crate::domain::error::CommerceError;
use crate::domain::workload::WorkloadLane;
use crate::ui::admin_api::require_platform_admin;
use crate::ui::error_map::{extract_header_str, map_error};

pub fn build_breakwater_router(kernel: CommerceKernel) -> Router {
    Router::new()
        .route("/api/v1/breakwater/status", get(breakwater_status_handler))
        .route("/api/v1/breakwater/policy", get(breakwater_policy_handler))
        .route("/api/v1/breakwater/audit", get(breakwater_audit_handler))
        .route(
            "/api/v1/breakwater/pilot",
            post(activate_breakwater_pilot_handler),
        )
        .route(
            "/api/v1/breakwater/rollback",
            post(rollback_breakwater_handler),
        )
        .route(
            "/api/v1/breakwater/stop/global",
            post(suspend_global_live_handler),
        )
        .route(
            "/api/v1/breakwater/merchants/:slug",
            get(get_merchant_breakwater_handler),
        )
        .route(
            "/api/v1/breakwater/merchants/:slug/approval",
            put(approve_merchant_live_handler),
        )
        .route(
            "/api/v1/breakwater/merchants/:slug/stop",
            post(suspend_seller_live_handler),
        )
        .route(
            "/api/v1/breakwater/merchants/:slug/quarantine",
            post(quarantine_seller_handler),
        )
        .route(
            "/api/v1/breakwater/reconcile/reservation",
            post(reconcile_reservation_handler),
        )
        .route(
            "/api/v1/breakwater/incidents",
            get(list_incidents_handler).post(upsert_incident_handler),
        )
        .route(
            "/api/v1/breakwater/incidents/:case_id/adjustments",
            post(append_incident_adjustment_handler),
        )
        .route(
            "/api/v1/breakwater/incidents/reconcile",
            get(reconcile_incidents_handler),
        )
        .route(
            "/api/v1/webhooks/breakwater",
            post(ingest_breakwater_webhook_handler),
        )
        .with_state(kernel)
}

async fn breakwater_status_handler(
    State(kernel): State<CommerceKernel>,
    headers: HeaderMap,
) -> Response {
    let principal = match require_platform_admin(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    match kernel.breakwater_status(&principal) {
        Ok(summary) => ([(header::CACHE_CONTROL, "no-store")], Json(summary)).into_response(),
        Err(e) => map_error(e),
    }
}

async fn breakwater_policy_handler(
    State(kernel): State<CommerceKernel>,
    headers: HeaderMap,
) -> Response {
    let principal = match require_platform_admin(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    match kernel.breakwater_policy(&principal) {
        Ok(pol) => ([(header::CACHE_CONTROL, "no-store")], Json(pol)).into_response(),
        Err(e) => map_error(e),
    }
}

async fn breakwater_audit_handler(
    State(kernel): State<CommerceKernel>,
    headers: HeaderMap,
) -> Response {
    let principal = match require_platform_admin(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    match kernel.breakwater_audit_log(&principal, 200) {
        Ok(entries) => ([(header::CACHE_CONTROL, "no-store")], Json(entries)).into_response(),
        Err(e) => map_error(e),
    }
}

async fn activate_breakwater_pilot_handler(
    State(kernel): State<CommerceKernel>,
    headers: HeaderMap,
    Json(input): Json<ActivatePilotInput>,
) -> Response {
    let principal = match require_platform_admin(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    match kernel.activate_breakwater_pilot(&principal, input) {
        Ok(pol) => ([(header::CACHE_CONTROL, "no-store")], Json(pol)).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
struct ReasonReq {
    reason: String,
}

async fn rollback_breakwater_handler(
    State(kernel): State<CommerceKernel>,
    headers: HeaderMap,
    Json(req): Json<ReasonReq>,
) -> Response {
    let principal = match require_platform_admin(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    match kernel.rollback_breakwater_to_zero(&principal, req.reason) {
        Ok(pol) => ([(header::CACHE_CONTROL, "no-store")], Json(pol)).into_response(),
        Err(e) => map_error(e),
    }
}

async fn suspend_global_live_handler(
    State(kernel): State<CommerceKernel>,
    headers: HeaderMap,
    Json(req): Json<ReasonReq>,
) -> Response {
    let principal = match require_platform_admin(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    match kernel.suspend_global_live_payments(&principal, req.reason) {
        Ok(rep) => ([(header::CACHE_CONTROL, "no-store")], Json(rep)).into_response(),
        Err(e) => map_error(e),
    }
}

async fn get_merchant_breakwater_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
) -> Response {
    let principal = match require_platform_admin(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.get_merchant_breakwater_auth(&principal, &tenant.tenant_id) {
        Ok(rec) => ([(header::CACHE_CONTROL, "no-store")], Json(rec)).into_response(),
        Err(e) => map_error(e),
    }
}

async fn approve_merchant_live_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(input): Json<ApproveMerchantLiveInput>,
) -> Response {
    let principal = match require_platform_admin(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.approve_merchant_live_payments(&principal, &tenant.tenant_id, input) {
        Ok(rec) => ([(header::CACHE_CONTROL, "no-store")], Json(rec)).into_response(),
        Err(e) => map_error(e),
    }
}

async fn suspend_seller_live_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(req): Json<ReasonReq>,
) -> Response {
    let principal = match require_platform_admin(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.suspend_seller_live_payments(&principal, &tenant.tenant_id, req.reason) {
        Ok(rep) => ([(header::CACHE_CONTROL, "no-store")], Json(rep)).into_response(),
        Err(e) => map_error(e),
    }
}

async fn quarantine_seller_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(req): Json<ReasonReq>,
) -> Response {
    let principal = match require_platform_admin(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.quarantine_seller_for_fraud(&principal, &tenant.tenant_id, req.reason) {
        Ok(rep) => ([(header::CACHE_CONTROL, "no-store")], Json(rep)).into_response(),
        Err(e) => map_error(e),
    }
}

async fn reconcile_reservation_handler(
    State(kernel): State<CommerceKernel>,
    headers: HeaderMap,
    Json(input): Json<ReconcileReservationInput>,
) -> Response {
    let principal = match require_platform_admin(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    match kernel.reconcile_exposure_reservation(&principal, input) {
        Ok(res) => ([(header::CACHE_CONTROL, "no-store")], Json(res)).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize, Default)]
struct IncidentListQuery {
    #[serde(default)]
    tenant_id: Option<String>,
}

async fn list_incidents_handler(
    State(kernel): State<CommerceKernel>,
    Query(q): Query<IncidentListQuery>,
    headers: HeaderMap,
) -> Response {
    let principal = match require_platform_admin(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    match kernel.list_incident_cases(&principal, q.tenant_id.as_deref()) {
        Ok(cases) => ([(header::CACHE_CONTROL, "no-store")], Json(cases)).into_response(),
        Err(e) => map_error(e),
    }
}

async fn upsert_incident_handler(
    State(kernel): State<CommerceKernel>,
    headers: HeaderMap,
    Json(case): Json<PaymentIncidentCase>,
) -> Response {
    let principal = match require_platform_admin(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    match kernel.upsert_incident_case(&principal, case) {
        Ok(saved) => (
            StatusCode::CREATED,
            [(header::CACHE_CONTROL, "no-store")],
            Json(saved),
        )
            .into_response(),
        Err(e) => map_error(e),
    }
}

async fn append_incident_adjustment_handler(
    State(kernel): State<CommerceKernel>,
    Path(case_id): Path<String>,
    headers: HeaderMap,
    Json(adj): Json<CaseAdjustmentRecord>,
) -> Response {
    let principal = match require_platform_admin(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    match kernel.append_incident_adjustment(&principal, &case_id, adj) {
        Ok((case, duplicate)) => (
            [(header::CACHE_CONTROL, "no-store")],
            Json(serde_json::json!({ "case": case, "duplicate": duplicate })),
        )
            .into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize, Default)]
struct ReconcileQuery {
    #[serde(default)]
    reported_gross_minor: i64,
}

async fn reconcile_incidents_handler(
    State(kernel): State<CommerceKernel>,
    Query(q): Query<ReconcileQuery>,
    headers: HeaderMap,
) -> Response {
    let principal = match require_platform_admin(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    match kernel.reconcile_incident_ledger(&principal, q.reported_gross_minor) {
        Ok(rep) => ([(header::CACHE_CONTROL, "no-store")], Json(rep)).into_response(),
        Err(e) => map_error(e),
    }
}

async fn ingest_breakwater_webhook_handler(
    State(kernel): State<CommerceKernel>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    const MAX_WEBHOOK_BODY_BYTES: usize = 256 * 1024;
    if body.len() > MAX_WEBHOOK_BODY_BYTES {
        return (
            StatusCode::PAYLOAD_TOO_LARGE,
            Json(serde_json::json!({
                "error": { "code": "payload_too_large", "message": "webhook exceeds 256 KiB" }
            })),
        )
            .into_response();
    }
    let (sig, scheme) = if let Some(s) = extract_header_str(&headers, "stripe-signature") {
        (s, WebhookSignatureScheme::StripeV1)
    } else if let Some(s) = extract_header_str(&headers, "x-meow96-signature") {
        (s, WebhookSignatureScheme::Meow96Sha256)
    } else {
        return map_error(CommerceError::Unauthorized(
            "missing Stripe-Signature or X-Meow96-Signature header".to_string(),
        ));
    };
    let _permit = match kernel
        .isolation()
        .acquire(WorkloadLane::PaymentWebhook, "breakwater_webhooks")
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
    match kernel.ingest_breakwater_webhook(&body, &sig, scheme) {
        Ok(out) => ([(header::CACHE_CONTROL, "no-store")], Json(out)).into_response(),
        Err(e) => map_error(e),
    }
}
