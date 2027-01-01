// [LAYER: UI]
//! Zero-Trust Tenant Admin, Catalog/Inventory/Promotion Control, Ledger & SRE HTTP Handlers.

use std::fmt::Write;

use axum::{
    extract::{Path, Query, State},
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde::{Deserialize, Serialize};

use crate::core::{CommerceKernel, CreateTenantInput};
use crate::domain::catalog::Product;
use crate::domain::error::CommerceError;
use crate::domain::inventory::SkuKey;
use crate::domain::promotion::Promotion;
use crate::domain::tenant::{Principal, TenantRole, TenantStatus};
use crate::domain::workload::WorkloadLane;
use crate::plumbing::crypto::constant_time_eq;
use crate::ui::error_map::{extract_header_ref, map_error, require_principal};

#[derive(Serialize)]
struct HealthzResponse {
    status: &'static str,
    service: &'static str,
    version: &'static str,
}

pub(crate) fn require_platform_admin(
    kernel: &CommerceKernel,
    headers: &HeaderMap,
) -> Result<Principal, CommerceError> {
    let principal = require_principal(kernel, headers)?;
    if principal.role != TenantRole::PlatformAdmin {
        return Err(CommerceError::Forbidden(
            "platform_admin role required".to_string(),
        ));
    }
    Ok(principal)
}

pub(crate) fn authorize_internal_or_platform_admin(
    kernel: &CommerceKernel,
    headers: &HeaderMap,
) -> Result<(), CommerceError> {
    if let Ok(secret) = std::env::var("MEOW96_INTERNAL_SECRET") {
        let trimmed = secret.trim();
        if !trimmed.is_empty() {
            if let Some(provided) = extract_header_ref(headers, "x-internal-secret") {
                if constant_time_eq(trimmed.as_bytes(), provided.as_bytes()) {
                    return Ok(());
                }
            }
        }
    }
    require_platform_admin(kernel, headers).map(|_| ())
}

pub(crate) fn require_sre_read_auth_when_live(
    kernel: &CommerceKernel,
    headers: &HeaderMap,
) -> Result<(), CommerceError> {
    let internal_configured = std::env::var("MEOW96_INTERNAL_SECRET")
        .ok()
        .is_some_and(|s| !s.trim().is_empty());
    if kernel.default_execution_mode() == crate::domain::breakwater::PaymentExecutionMode::Live
        || internal_configured
    {
        return authorize_internal_or_platform_admin(kernel, headers);
    }
    Ok(())
}

pub(crate) async fn healthz() -> impl IntoResponse {
    Json(HealthzResponse {
        status: "ok",
        service: "meow96-commerce-kernel",
        version: env!("CARGO_PKG_VERSION"),
    })
}

pub(crate) async fn prometheus_metrics(
    State(kernel): State<CommerceKernel>,
    headers: HeaderMap,
) -> Response {
    if let Err(e) = require_sre_read_auth_when_live(&kernel, &headers) {
        return map_error(e);
    }
    let d = kernel.diagnostics();
    let containment = kernel.get_containment_policy();
    let mut out = String::with_capacity(2048);
    out.push_str("# HELP meow96_lane_active Active requests per commerce bulkhead lane.\n");
    out.push_str("# TYPE meow96_lane_active gauge\n");
    for l in &d.lanes {
        let name = l.lane.as_str();
        let _ = writeln!(out, "meow96_lane_active{{lane=\"{name}\"}} {}", l.active);
        let _ = writeln!(
            out,
            "meow96_lane_admitted_total{{lane=\"{name}\"}} {}",
            l.admitted_total
        );
        let _ = writeln!(
            out,
            "meow96_lane_rejected_total{{lane=\"{name}\"}} {}",
            l.rejected_total
        );
        let _ = writeln!(
            out,
            "meow96_lane_coalesced_total{{lane=\"{name}\"}} {}",
            l.coalesced_total
        );
    }
    out.push_str("# TYPE meow96_checkout_active gauge\n");
    let _ = writeln!(
        out,
        "meow96_checkout_active {}",
        d.checkout_admission.global_active
    );
    out.push_str("# TYPE meow96_checkout_express_admitted_total counter\n");
    let _ = writeln!(
        out,
        "meow96_checkout_express_admitted_total {}",
        d.checkout_admission.admitted_express_total
    );
    out.push_str("# TYPE meow96_inventory_conservation_healthy gauge\n");
    let _ = writeln!(
        out,
        "meow96_inventory_conservation_healthy {}",
        if d.inventory_conservation.healthy {
            1
        } else {
            0
        }
    );
    out.push_str("# TYPE meow96_containment_emergency_shed_percent gauge\n");
    let _ = writeln!(
        out,
        "meow96_containment_emergency_shed_percent {}",
        containment.emergency_shed_percent
    );
    (
        [
            (
                header::CONTENT_TYPE,
                "text/plain; version=0.0.4; charset=utf-8",
            ),
            (header::CACHE_CONTROL, "no-store"),
        ],
        out,
    )
        .into_response()
}

pub(crate) async fn sre_diagnostics(
    State(kernel): State<CommerceKernel>,
    headers: HeaderMap,
) -> Response {
    if let Err(e) = require_sre_read_auth_when_live(&kernel, &headers) {
        return map_error(e);
    }
    (
        [(header::CACHE_CONTROL, "no-store")],
        Json(kernel.diagnostics()),
    )
        .into_response()
}

pub(crate) async fn sre_governance(
    State(kernel): State<CommerceKernel>,
    headers: HeaderMap,
) -> Response {
    if let Err(e) = authorize_internal_or_platform_admin(&kernel, &headers) {
        return map_error(e);
    }
    let root = std::env::var("MEOW96_WORKSPACE_ROOT").unwrap_or_else(|_| ".".to_string());
    let engine_ver = kernel.governance_engine_version();
    match tokio::task::spawn_blocking(move || kernel.governance_doctor(&root)).await {
        Ok(Ok(report)) => (
            [(header::CACHE_CONTROL, "no-store")],
            Json(serde_json::json!({
                "meow_joy_version": engine_ver,
                "doctor": report,
            })),
        )
            .into_response(),
        Ok(Err(e)) => map_error(e),
        Err(e) => map_error(CommerceError::Internal(format!(
            "governance worker join error: {e}"
        ))),
    }
}

#[derive(Deserialize)]
pub(crate) struct SweepReq {
    #[serde(default = "default_guest_idle")]
    max_guest_idle_secs: u64,
    #[serde(default = "default_member_idle")]
    max_member_idle_secs: u64,
}
fn default_guest_idle() -> u64 {
    3_600
}
fn default_member_idle() -> u64 {
    86_400
}

pub(crate) async fn sre_sweep(
    State(kernel): State<CommerceKernel>,
    headers: HeaderMap,
    req: Option<Json<SweepReq>>,
) -> Response {
    if let Err(e) = authorize_internal_or_platform_admin(&kernel, &headers) {
        return map_error(e);
    }
    let (g, m) = req
        .map(|Json(r)| (r.max_guest_idle_secs, r.max_member_idle_secs))
        .unwrap_or((3_600, 86_400));
    match tokio::task::spawn_blocking(move || kernel.run_maintenance_sweep(g, m)).await {
        Ok(rep) => Json(rep).into_response(),
        Err(e) => map_error(CommerceError::Internal(format!("sweep join error: {e}"))),
    }
}

pub(crate) async fn sre_export_snapshot(
    State(kernel): State<CommerceKernel>,
    headers: HeaderMap,
) -> Response {
    if let Err(e) = require_platform_admin(&kernel, &headers) {
        return map_error(e);
    }
    match tokio::task::spawn_blocking(move || kernel.persist_configured_snapshot()).await {
        Ok(Ok((env, persisted))) => (
            [(header::CACHE_CONTROL, "no-store")],
            Json(serde_json::json!({
                "schema_version": env.schema_version,
                "captured_at": env.captured_at,
                "sha256_checksum": env.sha256_checksum,
                "payload_bytes": env.payload_json.len(),
                "persisted": persisted,
            })),
        )
            .into_response(),
        Ok(Err(e)) => map_error(e),
        Err(e) => map_error(CommerceError::Internal(format!(
            "snapshot worker join error: {e}"
        ))),
    }
}

pub(crate) async fn create_tenant(
    State(kernel): State<CommerceKernel>,
    headers: HeaderMap,
    Json(input): Json<CreateTenantInput>,
) -> Response {
    if let Err(e) = require_platform_admin(&kernel, &headers) {
        return map_error(e);
    }
    match kernel.create_tenant(input) {
        Ok(t) => (StatusCode::CREATED, Json(t)).into_response(),
        Err(e) => map_error(e),
    }
}

fn redact_tenant_secret(
    mut tenant: crate::domain::tenant::Tenant,
) -> crate::domain::tenant::Tenant {
    let last4: String = tenant
        .webhook_secret
        .chars()
        .rev()
        .take(4)
        .collect::<String>()
        .chars()
        .rev()
        .collect();
    tenant.webhook_secret = format!("whsec_****{last4}");
    tenant
}

pub(crate) async fn list_tenants(
    State(kernel): State<CommerceKernel>,
    headers: HeaderMap,
) -> Response {
    if let Err(e) = require_platform_admin(&kernel, &headers) {
        return map_error(e);
    }
    let redacted: Vec<_> = kernel
        .list_tenants()
        .into_iter()
        .map(redact_tenant_secret)
        .collect();
    ([(header::CACHE_CONTROL, "no-store")], Json(redacted)).into_response()
}

#[derive(Deserialize)]
pub(crate) struct TenantStatusReq {
    status: TenantStatus,
    #[serde(default)]
    reason: Option<String>,
}

pub(crate) async fn set_tenant_status(
    State(kernel): State<CommerceKernel>,
    Path(tenant_id): Path<String>,
    headers: HeaderMap,
    Json(req): Json<TenantStatusReq>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    match kernel.set_tenant_status(&principal, &tenant_id, req.status, req.reason) {
        Ok(t) => (
            [(header::CACHE_CONTROL, "no-store")],
            Json(redact_tenant_secret(t)),
        )
            .into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize, Default)]
pub(crate) struct ListProductsQuery {
    #[serde(default)]
    q: Option<String>,
    #[serde(default)]
    active_only: bool,
    #[serde(default = "default_page_limit")]
    limit: usize,
    #[serde(default)]
    offset: usize,
}
fn default_page_limit() -> usize {
    100
}

pub(crate) async fn list_products(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    Query(q): Query<ListProductsQuery>,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let _permit = match kernel
        .isolation()
        .acquire(WorkloadLane::CatalogRead, &tenant.tenant_id)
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
    match kernel.search_products(
        &tenant.tenant_id,
        q.q.as_deref(),
        q.active_only,
        q.limit,
        q.offset,
    ) {
        Ok(products) => Json(products).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn get_product_detail(
    State(kernel): State<CommerceKernel>,
    Path((slug, product_id)): Path<(String, String)>,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.get_product_detail(&tenant.tenant_id, &product_id) {
        Ok(p) => Json(p).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize, Default)]
pub(crate) struct AvailabilityQuery {
    #[serde(default)]
    warehouse_id: Option<String>,
}

pub(crate) async fn get_product_availability(
    State(kernel): State<CommerceKernel>,
    Path((slug, product_id)): Path<(String, String)>,
    Query(q): Query<AvailabilityQuery>,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.get_product_availability(&tenant.tenant_id, &product_id, q.warehouse_id.as_deref())
    {
        Ok(rep) => Json(rep).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn upsert_product(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(mut product): Json<Product>,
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
    product.tenant_id = tenant.tenant_id;
    match kernel.upsert_product(&principal, product) {
        Ok(p) => (StatusCode::CREATED, Json(p)).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
pub(crate) struct SetStockReq {
    product_id: String,
    #[serde(default)]
    variant_id: Option<String>,
    #[serde(default = "default_wh")]
    warehouse_id: String,
    on_hand: i64,
}
fn default_wh() -> String {
    "wh_primary".to_string()
}

pub(crate) async fn set_inventory(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(req): Json<SetStockReq>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let key = SkuKey::new(
        &tenant.tenant_id,
        req.product_id,
        req.variant_id,
        req.warehouse_id,
    );
    match kernel.set_stock(&principal, key, req.on_hand) {
        Ok(b) => Json(b).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
pub(crate) struct TransferStockReq {
    product_id: String,
    #[serde(default)]
    variant_id: Option<String>,
    from_warehouse_id: String,
    to_warehouse_id: String,
    quantity: i64,
}

pub(crate) async fn transfer_inventory(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(req): Json<TransferStockReq>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let from = SkuKey::new(
        &tenant.tenant_id,
        &req.product_id,
        req.variant_id.clone(),
        &req.from_warehouse_id,
    );
    let to = SkuKey::new(
        &tenant.tenant_id,
        &req.product_id,
        req.variant_id,
        &req.to_warehouse_id,
    );
    match kernel.transfer_stock(&principal, &from, &to, req.quantity) {
        Ok((s, d)) => Json(serde_json::json!({ "from": s, "to": d })).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn upsert_promotion(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(mut promo): Json<Promotion>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    promo.tenant_id = tenant.tenant_id;
    match kernel.upsert_promotion(&principal, promo) {
        Ok(p) => (StatusCode::CREATED, Json(p)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn list_ledger(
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
    match kernel.list_journal_entries(&principal, &tenant.tenant_id, 200) {
        Ok(entries) => ([(header::CACHE_CONTROL, "no-store")], Json(entries)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn verify_ledger(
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
    match kernel.verify_ledger_chain(&principal, &tenant.tenant_id) {
        Ok(rep) => ([(header::CACHE_CONTROL, "no-store")], Json(rep)).into_response(),
        Err(e) => map_error(e),
    }
}
