// [LAYER: UI]
//! Integration & isolation verification for the quarantined Creator Extensions subsystem
//! (micro-apps/games, Linktree NFC, paid DMs, music streaming).

use axum::{
    body::Body,
    http::{Request, StatusCode},
};
use http_body_util::BodyExt;
use meow96::{
    build_kernel,
    domain::{
        checkout::CheckoutAdmissionConfig,
        extensions::{ExtensionQuarantineStatus, MicroAppListing},
    },
    ui::build_router,
};
use serde_json::json;
use tower::ServiceExt;

#[tokio::test]
async fn quarantined_extensions_operate_independently_of_commerce_kernel() {
    let kernel = build_kernel(CheckoutAdmissionConfig::default());
    let app = build_router(kernel);

    // 1. Verify transparent quarantine status reports zero coupling to CommerceKernel.
    let status_res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/api/v1/extensions/status")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(status_res.status(), StatusCode::OK);
    let body_bytes = status_res.into_body().collect().await.unwrap().to_bytes();
    let status: ExtensionQuarantineStatus = serde_json::from_slice(&body_bytes).unwrap();
    assert!(status.isolated);
    assert!(!status.coupled_to_commerce_kernel);
    assert_eq!(status.features.len(), 4);

    // 2. Micro-Apps / Games publish & list
    let app_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/extensions/stores/mikan-lab/micro-apps")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({
                        "title": "Neko Synth Arcade",
                        "runtime": "wasm-html5",
                        "version": "1.2.0",
                        "entry_url": "https://cdn.meow96.shop/apps/neko-synth/index.html",
                        "free_demo": true
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(app_res.status(), StatusCode::CREATED);
    let created_bytes = app_res.into_body().collect().await.unwrap().to_bytes();
    let created: MicroAppListing = serde_json::from_slice(&created_bytes).unwrap();
    assert_eq!(created.title, "Neko Synth Arcade");

    // 3. Linktree NFC / Link-in-Bio save & read
    let bio_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("PUT")
                .uri("/api/v1/extensions/stores/mikan-lab/linktree-nfc")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({
                        "display_title": "Mikan Studio Links",
                        "nfc_tap_url": "https://meow96.shop/store/mikan-lab/bio?via=nfc",
                        "links": [
                            { "id": "l1", "label": "Shop Drops", "url": "https://meow96.shop/store/mikan-lab", "nfc_enabled": true }
                        ]
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(bio_res.status(), StatusCode::OK);

    // 4. Paid DMs send & list
    let dm_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/extensions/stores/mikan-lab/paid-dms")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({
                        "sender_handle": "@fan-1",
                        "recipient_handle": "@mikan",
                        "body": "Commission inquiry for chibi sticker pack!",
                        "fee_minor": 500,
                        "currency": "USD"
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(dm_res.status(), StatusCode::CREATED);

    // 5. Music Streaming album publish & list
    let music_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/extensions/stores/mikan-lab/music")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({
                        "title": "Creme & Tangerine Lo-Fi",
                        "artist": "Mikan Beats",
                        "tracks": [
                            {
                                "track_id": "t1",
                                "title": "96 BPM Espresso",
                                "duration_sec": 184,
                                "preview_sec": 30,
                                "stream_url": "https://cdn.meow96.shop/audio/96bpm.mp3"
                            }
                        ]
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(music_res.status(), StatusCode::CREATED);

    // 6. Verify updated quarantine counters + critical commerce healthz stays unaffected.
    let status_after = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/api/v1/extensions/status")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    let after_bytes = status_after.into_body().collect().await.unwrap().to_bytes();
    let after: ExtensionQuarantineStatus = serde_json::from_slice(&after_bytes).unwrap();
    assert_eq!(after.micro_apps_count, 1);
    assert_eq!(after.linktree_profiles_count, 1);
    assert_eq!(after.paid_dms_count, 1);
    assert_eq!(after.music_albums_count, 1);

    let health_res = app
        .oneshot(
            Request::builder()
                .uri("/healthz")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(health_res.status(), StatusCode::OK);
}

#[tokio::test]
async fn quarantined_extension_directory_and_store_install_lifecycle() {
    let kernel = build_kernel(CheckoutAdmissionConfig::default());
    let app = build_router(kernel);

    // 1. Directory returns verified zero-kernel-coupling manifests with SHA-256 digests.
    let dir_res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/api/v1/extensions/directory")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(dir_res.status(), StatusCode::OK);
    let dir_bytes = dir_res.into_body().collect().await.unwrap().to_bytes();
    let manifests: Vec<meow96::domain::extensions::ExtensionManifest> =
        serde_json::from_slice(&dir_bytes).unwrap();
    assert!(manifests.len() >= 6);
    for m in &manifests {
        assert!(m.zero_kernel_coupling);
        assert_eq!(m.sha256_manifest_digest.len(), 64);
        assert!(m
            .forbidden_surfaces
            .iter()
            .any(|s| s == "commerce_kernel_locks"));
        assert!(m
            .forbidden_surfaces
            .iter()
            .any(|s| s == "double_entry_ledger"));
    }

    // 2. Category filter narrows directory cleanly.
    let creator_res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/api/v1/extensions/directory?category=creator")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(creator_res.status(), StatusCode::OK);
    let creator_bytes = creator_res.into_body().collect().await.unwrap().to_bytes();
    let creator_manifests: Vec<meow96::domain::extensions::ExtensionManifest> =
        serde_json::from_slice(&creator_bytes).unwrap();
    assert!(!creator_manifests.is_empty());
    assert!(creator_manifests.iter().all(|m| m.category == "creator"));

    // 3. Installing an unknown extension ID fails closed with 404 Not Found.
    let bad_install = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/extensions/stores/mikan-lab/installed")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({ "extension_id": "untrusted-php-plugin" }).to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(bad_install.status(), StatusCode::NOT_FOUND);

    // 4. Installing a verified directory extension succeeds, lists, and cleanly uninstalls.
    let ok_install = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/extensions/stores/mikan-lab/installed")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({ "extension_id": "meow96-linktree-nfc", "enabled": true }).to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(ok_install.status(), StatusCode::CREATED);

    let list_res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/api/v1/extensions/stores/mikan-lab/installed")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    let list_bytes = list_res.into_body().collect().await.unwrap().to_bytes();
    let installed: Vec<meow96::domain::extensions::InstalledExtensionRecord> =
        serde_json::from_slice(&list_bytes).unwrap();
    assert_eq!(installed.len(), 1);
    assert_eq!(installed[0].extension_id, "meow96-linktree-nfc");

    let del_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("DELETE")
                .uri("/api/v1/extensions/stores/mikan-lab/installed/meow96-linktree-nfc")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(del_res.status(), StatusCode::OK);

    // 5. Live-mode extension install write guard fails closed without Bearer auth (401).
    let live_kernel = meow96::build_kernel_with_options(meow96::KernelRuntimeOptions {
        breakwater_live_default: true,
        ..Default::default()
    })
    .unwrap()
    .kernel;
    let live_app = build_router(live_kernel);
    let unauth_install = live_app
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/extensions/stores/mikan-lab/installed")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({ "extension_id": "meow96-micro-apps" }).to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(unauth_install.status(), StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn sqlite_extensions_restart_durability_cross_tenant_rbac_and_sha256_portability() {
    use meow96::core::CreateTenantInput;
    use meow96::domain::tenant::{Principal, TenantRole};
    use meow96::ui::build_router_with_extensions;
    use uuid::Uuid;

    let ext_db = std::env::temp_dir().join(format!(
        "meow96_ext_isolated_{}.extensions.sqlite",
        Uuid::new_v4().simple()
    ));
    let ext_db_str = ext_db.to_string_lossy().to_string();

    let kernel = meow96::build_kernel_with_options(meow96::KernelRuntimeOptions {
        breakwater_live_default: true,
        ..Default::default()
    })
    .unwrap()
    .kernel;

    for (tid, slug) in [("ten_a", "shop-a"), ("ten_b", "shop-b")] {
        kernel
            .create_tenant(CreateTenantInput {
                tenant_id: tid.to_string(),
                slug: slug.to_string(),
                display_name: slug.to_string(),
                default_currency: "USD".to_string(),
                default_tax_bps: 0,
                tax_rules: Vec::new(),
                shipping_taxable: false,
                platform_fee_bps: 0,
                webhook_secret: None,
                quota: None,
            })
            .unwrap();
    }
    kernel.register_token(
        "tok_admin",
        Principal {
            tenant_id: "platform".into(),
            user_id: "adm".into(),
            email: None,
            role: TenantRole::PlatformAdmin,
            segment: None,
        },
    );
    kernel.register_token(
        "tok_owner_a",
        Principal {
            tenant_id: "ten_a".into(),
            user_id: "own_a".into(),
            email: None,
            role: TenantRole::TenantOwner,
            segment: None,
        },
    );
    kernel.register_token(
        "tok_owner_b",
        Principal {
            tenant_id: "ten_b".into(),
            user_id: "own_b".into(),
            email: None,
            role: TenantRole::TenantOwner,
            segment: None,
        },
    );
    kernel.register_token(
        "tok_cust_a",
        Principal {
            tenant_id: "ten_a".into(),
            user_id: "cust_a".into(),
            email: None,
            role: TenantRole::Customer,
            segment: None,
        },
    );

    let ext1 = meow96::build_extension_coordinator_with_sqlite(Some(&ext_db_str)).unwrap();
    let app1 = build_router_with_extensions(kernel.clone(), ext1);

    // 1. Customer of shop-a is blocked (403 Forbidden).
    let cust_res = app1
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/extensions/stores/shop-a/installed")
                .header("authorization", "Bearer tok_cust_a")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({ "extension_id": "meow96-linktree-nfc" }).to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(cust_res.status(), StatusCode::FORBIDDEN);

    // 2. Owner of shop-b CANNOT mutate shop-a extensions (CrossTenantViolation -> 403).
    let cross_res = app1
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/extensions/stores/shop-a/installed")
                .header("authorization", "Bearer tok_owner_b")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({ "extension_id": "meow96-linktree-nfc" }).to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(cross_res.status(), StatusCode::FORBIDDEN);

    // 3. Owner of shop-a installs extension and saves NFC bio profile durably.
    let ok_res = app1
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/extensions/stores/shop-a/installed")
                .header("authorization", "Bearer tok_owner_a")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({ "extension_id": "meow96-linktree-nfc", "enabled": true }).to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(ok_res.status(), StatusCode::CREATED);

    let bio_res = app1
        .clone()
        .oneshot(
            Request::builder()
                .method("PUT")
                .uri("/api/v1/extensions/stores/shop-a/linktree-nfc")
                .header("authorization", "Bearer tok_owner_a")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({
                        "display_title": "Shop A NFC",
                        "nfc_tap_url": "https://meow96.shop/store/shop-a/bio?via=nfc",
                        "links": [
                            { "id": "l1", "label": "Catalog", "url": "https://meow96.shop/store/shop-a", "nfc_enabled": true }
                        ]
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(bio_res.status(), StatusCode::OK);

    // Non-admin CANNOT export extension portability bundle (403).
    let non_admin_exp = app1
        .clone()
        .oneshot(
            Request::builder()
                .uri("/api/v1/extensions/portability/export")
                .header("authorization", "Bearer tok_owner_a")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(non_admin_exp.status(), StatusCode::FORBIDDEN);

    // Drop router & SQLite store and reopen from disk (proving full restart durability).
    drop(app1);
    let ext2 = meow96::build_extension_coordinator_with_sqlite(Some(&ext_db_str)).unwrap();
    let app2 = build_router_with_extensions(kernel.clone(), ext2);

    let list_after = app2
        .clone()
        .oneshot(
            Request::builder()
                .uri("/api/v1/extensions/stores/shop-a/installed")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    let list_bytes = list_after.into_body().collect().await.unwrap().to_bytes();
    let installed: Vec<meow96::domain::extensions::InstalledExtensionRecord> =
        serde_json::from_slice(&list_bytes).unwrap();
    assert_eq!(installed.len(), 1);
    assert_eq!(installed[0].extension_id, "meow96-linktree-nfc");

    // 4. PlatformAdmin exports SHA-256 extension bundle, verifies tamper rejection, and imports into fresh node.
    let exp_res = app2
        .clone()
        .oneshot(
            Request::builder()
                .uri("/api/v1/extensions/portability/export")
                .header("authorization", "Bearer tok_admin")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(exp_res.status(), StatusCode::OK);
    let exp_bytes = exp_res.into_body().collect().await.unwrap().to_bytes();
    let bundle: meow96::domain::extensions::ExtensionsPortableBundle =
        serde_json::from_slice(&exp_bytes).unwrap();
    assert_eq!(bundle.sha256_checksum.len(), 64);

    let target_app = build_router_with_extensions(kernel, meow96::build_extension_coordinator());
    let mut tampered = bundle.clone();
    tampered.payload_json = tampered.payload_json.replace("Shop A NFC", "Tampered NFC");
    let bad_imp = target_app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/extensions/portability/import")
                .header("authorization", "Bearer tok_admin")
                .header("content-type", "application/json")
                .body(Body::from(serde_json::to_string(&tampered).unwrap()))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(bad_imp.status(), StatusCode::UNPROCESSABLE_ENTITY);

    let ok_imp = target_app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/extensions/portability/import")
                .header("authorization", "Bearer tok_admin")
                .header("content-type", "application/json")
                .body(Body::from(serde_json::to_string(&bundle).unwrap()))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(ok_imp.status(), StatusCode::OK);
    let imp_bytes = ok_imp.into_body().collect().await.unwrap().to_bytes();
    let report: meow96::domain::extensions::ExtensionsRestoreReport =
        serde_json::from_slice(&imp_bytes).unwrap();
    assert_eq!(report.installed_restored, 1);
    assert_eq!(report.bio_profiles_restored, 1);

    let _ = std::fs::remove_file(&ext_db);
    let _ = std::fs::remove_file(format!("{ext_db_str}-wal"));
    let _ = std::fs::remove_file(format!("{ext_db_str}-shm"));
}
