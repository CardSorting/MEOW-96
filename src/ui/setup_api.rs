// [LAYER: UI]
//! WordPress-Style Initial Deployment Setup, Single/Multi-Tenant Mode Control,
//! and Cryptographically Sealed `.org` <-> `.com` Portability HTTP Handlers.

use axum::{
    extract::{Path, State},
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post, put},
    Json, Router,
};
use serde::Deserialize;

use crate::core::CommerceKernel;
use crate::domain::error::CommerceError;
use crate::domain::interfaces::DurableSnapshotEnvelope;
use crate::domain::tenant::{InitializeDeploymentInput, UpdateDeploymentModeInput};
use crate::ui::admin_api::require_platform_admin;
use crate::ui::error_map::{extract_client_ip, extract_header_str, map_error, require_principal};

pub fn build_setup_router(kernel: CommerceKernel) -> Router {
    Router::new()
        .route("/api/v1/setup/status", get(setup_status_handler))
        .route("/api/v1/setup/blueprints", get(setup_blueprints_handler))
        .route("/api/v1/setup/initialize", post(setup_initialize_handler))
        .route("/api/v1/setup/mode", put(setup_update_mode_handler))
        .route(
            "/api/v1/stores/:slug/blueprints/apply",
            post(apply_blueprint_handler),
        )
        .route(
            "/api/v1/portability/manifest",
            get(portability_manifest_handler),
        )
        .route(
            "/api/v1/portability/export",
            get(portability_export_handler),
        )
        .route(
            "/api/v1/portability/verify",
            post(portability_verify_handler)
                .layer(axum::extract::DefaultBodyLimit::max(16 * 1024 * 1024)),
        )
        .route(
            "/api/v1/portability/import",
            post(portability_import_handler)
                .layer(axum::extract::DefaultBodyLimit::max(16 * 1024 * 1024)),
        )
        .with_state(kernel)
}

#[derive(Deserialize)]
struct ApplyBlueprintBody {
    blueprint_id: String,
}

async fn setup_blueprints_handler(State(kernel): State<CommerceKernel>) -> Response {
    Json(kernel.list_blueprints()).into_response()
}

async fn apply_blueprint_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(body): Json<ApplyBlueprintBody>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    match kernel.apply_blueprint_to_store(&principal, &slug, &body.blueprint_id) {
        Ok(outcome) => ([(header::CACHE_CONTROL, "no-store")], Json(outcome)).into_response(),
        Err(e) => map_error(e),
    }
}

async fn setup_status_handler(State(kernel): State<CommerceKernel>) -> Response {
    (
        [(header::CACHE_CONTROL, "no-store")],
        Json(kernel.setup_status()),
    )
        .into_response()
}

async fn setup_initialize_handler(
    State(kernel): State<CommerceKernel>,
    headers: HeaderMap,
    Json(mut input): Json<InitializeDeploymentInput>,
) -> Response {
    let ip_key = extract_client_ip(&headers).unwrap_or_else(|| "local".to_string());
    if let Err(retry) =
        kernel
            .rate_limiter()
            .check_and_record(&format!("setup_init:{ip_key}"), 10, 60)
    {
        return map_error(CommerceError::RateLimited {
            retry_after_secs: retry,
            message: "too many deployment initialization attempts; retry shortly".to_string(),
        });
    }
    if input.setup_token.is_none() {
        input.setup_token = extract_header_str(&headers, "x-setup-token");
    }
    match kernel.initialize_deployment(input) {
        Ok(outcome) => (
            StatusCode::CREATED,
            [(header::CACHE_CONTROL, "no-store")],
            Json(outcome),
        )
            .into_response(),
        Err(e) => map_error(e),
    }
}

async fn setup_update_mode_handler(
    State(kernel): State<CommerceKernel>,
    headers: HeaderMap,
    Json(input): Json<UpdateDeploymentModeInput>,
) -> Response {
    let principal = match require_platform_admin(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    match kernel.update_deployment_mode(&principal, input) {
        Ok(state) => ([(header::CACHE_CONTROL, "no-store")], Json(state)).into_response(),
        Err(e) => map_error(e),
    }
}

async fn portability_manifest_handler(
    State(kernel): State<CommerceKernel>,
    headers: HeaderMap,
) -> Response {
    let ip_key = extract_client_ip(&headers).unwrap_or_else(|| "local".to_string());
    if let Err(retry) = kernel.rate_limiter().check_and_record_parts(
        &[b"portability_manifest", ip_key.as_bytes()],
        30,
        60,
    ) {
        return map_error(CommerceError::RateLimited {
            retry_after_secs: retry,
            message: "too many portability manifest requests; retry shortly".to_string(),
        });
    }
    (
        [(header::CACHE_CONTROL, "no-store")],
        Json(kernel.portability_manifest()),
    )
        .into_response()
}

async fn portability_export_handler(
    State(kernel): State<CommerceKernel>,
    headers: HeaderMap,
) -> Response {
    let principal = match require_platform_admin(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let ip_key = extract_client_ip(&headers).unwrap_or_else(|| "local".to_string());
    if let Err(retry) =
        kernel
            .rate_limiter()
            .check_and_record(&format!("portability_export:{ip_key}"), 15, 60)
    {
        return map_error(CommerceError::RateLimited {
            retry_after_secs: retry,
            message: "too many portability exports; retry shortly".to_string(),
        });
    }
    match kernel.export_portable_bundle(&principal) {
        Ok(bundle) => (
            [
                (header::CACHE_CONTROL, "no-store"),
                (
                    header::CONTENT_DISPOSITION,
                    "attachment; filename=\"meow96-portable-v4.json\"",
                ),
            ],
            Json(bundle),
        )
            .into_response(),
        Err(e) => map_error(e),
    }
}

async fn portability_verify_handler(
    State(kernel): State<CommerceKernel>,
    headers: HeaderMap,
    Json(envelope): Json<DurableSnapshotEnvelope>,
) -> Response {
    let principal = match require_platform_admin(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    match kernel.verify_portable_bundle(&principal, &envelope) {
        Ok(report) => ([(header::CACHE_CONTROL, "no-store")], Json(report)).into_response(),
        Err(e) => map_error(e),
    }
}

async fn portability_import_handler(
    State(kernel): State<CommerceKernel>,
    headers: HeaderMap,
    Json(envelope): Json<DurableSnapshotEnvelope>,
) -> Response {
    let principal = match require_platform_admin(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    match kernel.import_portable_bundle(&principal, &envelope) {
        Ok(outcome) => ([(header::CACHE_CONTROL, "no-store")], Json(outcome)).into_response(),
        Err(e) => map_error(e),
    }
}
