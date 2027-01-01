// [LAYER: UI]
//! Quarantined HTTP Sub-Router for Creator Extensions (`/api/v1/extensions/*`).
//! Runs with its own isolated `ExtensionCoordinator` state, completely decoupled from
//! `CommerceKernel` and critical commerce checkout/inventory/ledger paths.

use axum::{
    extract::{Path, Query, State},
    http::{header, StatusCode},
    response::{IntoResponse, Response},
    routing::{delete, get, post},
    Json, Router,
};
use serde::Deserialize;

use crate::core::ExtensionCoordinator;
use crate::domain::error::CommerceError;
use crate::domain::extensions::{
    BioLinkItem, BioProfileConfig, ExtensionsPortableBundle, InstallExtensionInput,
    MicroAppListing, MusicAlbum, MusicTrack, PaidDmMessage,
};

fn extension_error_response(err: CommerceError) -> Response {
    let status = match err {
        CommerceError::BadRequest(_) => StatusCode::BAD_REQUEST,
        CommerceError::NotFound(_) => StatusCode::NOT_FOUND,
        CommerceError::Unauthorized(_) => StatusCode::UNAUTHORIZED,
        CommerceError::Forbidden(_) => StatusCode::FORBIDDEN,
        CommerceError::InvariantViolation(_) => StatusCode::UNPROCESSABLE_ENTITY,
        _ => StatusCode::INTERNAL_SERVER_ERROR,
    };
    (
        status,
        Json(serde_json::json!({
            "error": {
                "code": "extension_error",
                "message": err.to_string()
            }
        })),
    )
        .into_response()
}

#[derive(Deserialize)]
pub struct PublishMicroAppBody {
    pub app_id: Option<String>,
    pub title: String,
    pub runtime: Option<String>,
    pub version: Option<String>,
    pub entry_url: String,
    pub free_demo: Option<bool>,
}

#[derive(Deserialize)]
pub struct SaveBioProfileBody {
    pub display_title: String,
    pub nfc_tap_url: String,
    pub links: Vec<BioLinkItem>,
}

#[derive(Deserialize)]
pub struct SendPaidDmBody {
    pub sender_handle: String,
    pub recipient_handle: String,
    pub body: String,
    pub fee_minor: i64,
    pub currency: Option<String>,
}

#[derive(Deserialize)]
pub struct PublishMusicAlbumBody {
    pub album_id: Option<String>,
    pub title: String,
    pub artist: String,
    pub tracks: Vec<MusicTrack>,
}

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[derive(Deserialize)]
pub struct DirectoryQuery {
    pub category: Option<String>,
}

pub fn build_extensions_router(coordinator: ExtensionCoordinator) -> Router {
    Router::new()
        .route("/status", get(extension_status))
        .route("/directory", get(list_extension_directory))
        .route(
            "/portability/export",
            get(export_extensions_portable_bundle),
        )
        .route(
            "/portability/import",
            post(import_extensions_portable_bundle),
        )
        .route(
            "/stores/:slug/installed",
            get(list_installed_extensions).post(install_store_extension),
        )
        .route(
            "/stores/:slug/installed/:extension_id",
            delete(uninstall_store_extension),
        )
        .route(
            "/stores/:slug/micro-apps",
            get(list_micro_apps).post(publish_micro_app),
        )
        .route(
            "/stores/:slug/linktree-nfc",
            get(get_bio_profile).put(save_bio_profile),
        )
        .route(
            "/stores/:slug/paid-dms",
            get(list_paid_dms).post(send_paid_dm),
        )
        .route(
            "/stores/:slug/music",
            get(list_music_albums).post(publish_music_album),
        )
        .with_state(coordinator)
}

async fn extension_status(State(ext): State<ExtensionCoordinator>) -> impl IntoResponse {
    (StatusCode::OK, Json(ext.status()))
}

async fn export_extensions_portable_bundle(State(ext): State<ExtensionCoordinator>) -> Response {
    match ext.export_portable_bundle() {
        Ok(bundle) => (
            StatusCode::OK,
            [
                (header::CACHE_CONTROL, "no-store"),
                (
                    header::CONTENT_DISPOSITION,
                    "attachment; filename=\"meow96-extensions-v1.json\"",
                ),
            ],
            Json(bundle),
        )
            .into_response(),
        Err(err) => extension_error_response(err),
    }
}

async fn import_extensions_portable_bundle(
    State(ext): State<ExtensionCoordinator>,
    Json(bundle): Json<ExtensionsPortableBundle>,
) -> Response {
    match ext.import_portable_bundle(&bundle) {
        Ok(report) => (
            StatusCode::OK,
            [(header::CACHE_CONTROL, "no-store")],
            Json(report),
        )
            .into_response(),
        Err(err) => extension_error_response(err),
    }
}

async fn list_extension_directory(
    State(ext): State<ExtensionCoordinator>,
    Query(query): Query<DirectoryQuery>,
) -> impl IntoResponse {
    (
        StatusCode::OK,
        Json(ext.list_directory(query.category.as_deref())),
    )
}

async fn list_installed_extensions(
    State(ext): State<ExtensionCoordinator>,
    Path(slug): Path<String>,
) -> impl IntoResponse {
    (StatusCode::OK, Json(ext.list_installed(&slug)))
}

async fn install_store_extension(
    State(ext): State<ExtensionCoordinator>,
    Path(slug): Path<String>,
    Json(body): Json<InstallExtensionInput>,
) -> impl IntoResponse {
    match ext.install_extension(&slug, body, now_ms()) {
        Ok(record) => (StatusCode::CREATED, Json(record)).into_response(),
        Err(err) => extension_error_response(err),
    }
}

async fn uninstall_store_extension(
    State(ext): State<ExtensionCoordinator>,
    Path((slug, extension_id)): Path<(String, String)>,
) -> impl IntoResponse {
    match ext.uninstall_extension(&slug, &extension_id) {
        Ok(removed) => (
            StatusCode::OK,
            Json(serde_json::json!({
                "slug": slug,
                "extension_id": extension_id,
                "removed": removed,
            })),
        )
            .into_response(),
        Err(err) => extension_error_response(err),
    }
}

async fn list_micro_apps(
    State(ext): State<ExtensionCoordinator>,
    Path(slug): Path<String>,
) -> impl IntoResponse {
    (StatusCode::OK, Json(ext.list_micro_apps(&slug)))
}

async fn publish_micro_app(
    State(ext): State<ExtensionCoordinator>,
    Path(slug): Path<String>,
    Json(body): Json<PublishMicroAppBody>,
) -> impl IntoResponse {
    let listing = MicroAppListing {
        app_id: body
            .app_id
            .unwrap_or_else(|| format!("app_{}", uuid::Uuid::new_v4())),
        slug,
        title: body.title,
        runtime: body.runtime.unwrap_or_else(|| "wasm-html5".to_string()),
        version: body.version.unwrap_or_else(|| "1.0.0".to_string()),
        entry_url: body.entry_url,
        free_demo: body.free_demo.unwrap_or(true),
        published_at_ms: now_ms(),
    };
    match ext.publish_micro_app(listing) {
        Ok(saved) => (StatusCode::CREATED, Json(saved)).into_response(),
        Err(err) => extension_error_response(err),
    }
}

async fn get_bio_profile(
    State(ext): State<ExtensionCoordinator>,
    Path(slug): Path<String>,
) -> impl IntoResponse {
    match ext.get_bio_profile(&slug) {
        Some(profile) => (StatusCode::OK, Json(profile)).into_response(),
        None => (
            StatusCode::OK,
            Json(BioProfileConfig {
                slug,
                display_title: String::new(),
                nfc_tap_url: String::new(),
                links: Vec::new(),
                updated_at_ms: 0,
            }),
        )
            .into_response(),
    }
}

async fn save_bio_profile(
    State(ext): State<ExtensionCoordinator>,
    Path(slug): Path<String>,
    Json(body): Json<SaveBioProfileBody>,
) -> impl IntoResponse {
    let profile = BioProfileConfig {
        slug,
        display_title: body.display_title,
        nfc_tap_url: body.nfc_tap_url,
        links: body.links,
        updated_at_ms: now_ms(),
    };
    match ext.save_bio_profile(profile) {
        Ok(saved) => (StatusCode::OK, Json(saved)).into_response(),
        Err(err) => extension_error_response(err),
    }
}

async fn list_paid_dms(
    State(ext): State<ExtensionCoordinator>,
    Path(slug): Path<String>,
) -> impl IntoResponse {
    (StatusCode::OK, Json(ext.list_paid_dms(&slug)))
}

async fn send_paid_dm(
    State(ext): State<ExtensionCoordinator>,
    Path(slug): Path<String>,
    Json(body): Json<SendPaidDmBody>,
) -> impl IntoResponse {
    let msg = PaidDmMessage {
        message_id: format!("dm_{}", uuid::Uuid::new_v4()),
        slug,
        sender_handle: body.sender_handle,
        recipient_handle: body.recipient_handle,
        body: body.body,
        fee_minor: body.fee_minor,
        currency: body.currency.unwrap_or_else(|| "USD".to_string()),
        created_at_ms: now_ms(),
    };
    match ext.send_paid_dm(msg) {
        Ok(saved) => (StatusCode::CREATED, Json(saved)).into_response(),
        Err(err) => extension_error_response(err),
    }
}

async fn list_music_albums(
    State(ext): State<ExtensionCoordinator>,
    Path(slug): Path<String>,
) -> impl IntoResponse {
    (StatusCode::OK, Json(ext.list_music_albums(&slug)))
}

async fn publish_music_album(
    State(ext): State<ExtensionCoordinator>,
    Path(slug): Path<String>,
    Json(body): Json<PublishMusicAlbumBody>,
) -> impl IntoResponse {
    let album = MusicAlbum {
        album_id: body
            .album_id
            .unwrap_or_else(|| format!("alb_{}", uuid::Uuid::new_v4())),
        slug,
        title: body.title,
        artist: body.artist,
        tracks: body.tracks,
        published_at_ms: now_ms(),
    };
    match ext.publish_music_album(album) {
        Ok(saved) => (StatusCode::CREATED, Json(saved)).into_response(),
        Err(err) => extension_error_response(err),
    }
}
