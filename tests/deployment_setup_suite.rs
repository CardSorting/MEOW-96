// [LAYER: UI]
//! WordPress-Style Single-Tenant vs. Multi-Tenant Initial Deployment & Setup Verification Suite.

use std::sync::Arc;

use axum::body::Body;
use axum::http::{Method, Request, StatusCode};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use tokio::sync::Barrier;
use tower::ServiceExt;
use uuid::Uuid;

use meow96::domain::error::CommerceError;
use meow96::domain::tenant::{
    DeploymentMode, InitializeDeploymentInput, MULTI_TENANT_ACK_PHRASE, SINGLE_TENANT_ACK_PHRASE,
};
use meow96::ui::build_router;
use meow96::{build_kernel_with_options, KernelRuntimeOptions};

async fn send_json(
    app: &axum::Router,
    method: Method,
    uri: &str,
    bearer: Option<&str>,
    extra_headers: &[(&str, &str)],
    body: Option<Value>,
) -> (StatusCode, Value) {
    let mut builder = Request::builder().method(method).uri(uri);
    if let Some(tok) = bearer {
        builder = builder.header("authorization", format!("Bearer {tok}"));
    }
    for (k, v) in extra_headers {
        builder = builder.header(*k, *v);
    }
    let req = if let Some(v) = body {
        builder
            .header("content-type", "application/json")
            .body(Body::from(v.to_string()))
            .unwrap()
    } else {
        builder.body(Body::empty()).unwrap()
    };
    let resp = app.clone().oneshot(req).await.unwrap();
    let status = resp.status();
    let bytes = resp.into_body().collect().await.unwrap().to_bytes();
    let json = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    (status, json)
}

#[tokio::test]
async fn wordpress_style_single_to_multi_tenant_lifecycle_and_sqlite_restart_durability() {
    let db_path = std::env::temp_dir().join(format!(
        "meow96_deploy_setup_{}.sqlite",
        Uuid::new_v4().simple()
    ));
    let db_str = db_path.to_string_lossy().to_string();
    let bootstrap_secret = format!("setup_{}", Uuid::new_v4().simple());

    let kernel = build_kernel_with_options(KernelRuntimeOptions {
        sqlite_path: Some(db_str.clone()),
        breakwater_live_default: true,
        setup_token: Some(bootstrap_secret.clone()),
        internal_secret_configured: true,
        ..Default::default()
    })
    .expect("open sqlite kernel")
    .kernel;
    let app = build_router(kernel.clone());

    // 1. Uninstalled status exposes preflight checks + both mode obligation disclosures (zero secrets).
    let (st, status_json) =
        send_json(&app, Method::GET, "/api/v1/setup/status", None, &[], None).await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(status_json["installed"], false);
    assert_eq!(status_json["mode"], "single_tenant");
    assert_eq!(status_json["setup_token_required"], true);
    assert_eq!(status_json["live_payments_default_budget_minor"], 0);
    assert_eq!(status_json["mode_disclosures"].as_array().unwrap().len(), 2);
    assert!(status_json["preflight"].as_array().unwrap().len() >= 5);

    // 2. Missing MEOW96_SETUP_TOKEN fails closed with 401 Unauthorized.
    let (st, _) = send_json(
        &app,
        Method::POST,
        "/api/v1/setup/initialize",
        None,
        &[],
        Some(json!({
            "mode": "single_tenant",
            "site_name": "Mikan Coffee",
            "primary_store_slug": "mikan-coffee",
            "primary_store_name": "Mikan Coffee Roasters",
            "default_currency": "USD",
            "admin_user_id": "founder",
            "admin_email": "founder@mikan.example",
            "acknowledgement_phrase": SINGLE_TENANT_ACK_PHRASE
        })),
    )
    .await;
    assert_eq!(st, StatusCode::UNAUTHORIZED);

    // 3. Wrong obligation acknowledgement phrase fails with 400 Bad Request.
    let (st, _) = send_json(
        &app,
        Method::POST,
        "/api/v1/setup/initialize",
        None,
        &[("x-setup-token", &bootstrap_secret)],
        Some(json!({
            "mode": "single_tenant",
            "site_name": "Mikan Coffee",
            "primary_store_slug": "mikan-coffee",
            "primary_store_name": "Mikan Coffee Roasters",
            "default_currency": "USD",
            "admin_user_id": "founder",
            "admin_email": "founder@mikan.example",
            "acknowledgement_phrase": "I_DID_NOT_READ_IT"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::BAD_REQUEST);

    // 4. Valid Single-Tenant setup succeeds (201), issues one-time tokens, and permanently locks installer.
    let (st, receipt) = send_json(
        &app,
        Method::POST,
        "/api/v1/setup/initialize",
        None,
        &[("x-setup-token", &bootstrap_secret)],
        Some(json!({
            "mode": "single_tenant",
            "site_name": "Mikan Coffee",
            "primary_store_slug": "mikan-coffee",
            "primary_store_name": "Mikan Coffee Roasters",
            "default_currency": "USD",
            "admin_user_id": "founder",
            "admin_email": "founder@mikan.example",
            "acknowledgement_phrase": SINGLE_TENANT_ACK_PHRASE
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);
    assert_eq!(receipt["primary_store_slug"], "mikan-coffee");
    let admin_tok = receipt["admin_bearer_token"].as_str().unwrap().to_string();
    let owner_tok = receipt["store_owner_bearer_token"]
        .as_str()
        .unwrap()
        .to_string();
    assert!(admin_tok.starts_with("meow96_adm_"));
    assert!(owner_tok.starts_with("meow96_own_"));

    // 5. Re-running setup is permanently locked (409 Conflict).
    let (st, _) = send_json(
        &app,
        Method::POST,
        "/api/v1/setup/initialize",
        None,
        &[("x-setup-token", &bootstrap_secret)],
        Some(json!({
            "mode": "multi_tenant",
            "site_name": "Hijack",
            "primary_store_slug": "hijack",
            "primary_store_name": "Hijack",
            "admin_email": "evil@example.com",
            "acknowledgement_phrase": MULTI_TENANT_ACK_PHRASE
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CONFLICT);

    // 6. Single-Tenant mode strictly blocks creating a second store even for PlatformAdmin (403).
    let (st, _) = send_json(
        &app,
        Method::POST,
        "/api/v1/tenants",
        Some(&admin_tok),
        &[],
        Some(json!({
            "tenant_id": "ten_second",
            "slug": "second-shop",
            "display_name": "Second Shop"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::FORBIDDEN);

    // 7. Export Snapshot v4 and reopen fresh SQLite kernel (simulating full server restart).
    let snap = kernel.export_snapshot().expect("export snapshot v4");
    drop(app);
    drop(kernel);

    let restarted = build_kernel_with_options(KernelRuntimeOptions {
        sqlite_path: Some(db_str.clone()),
        breakwater_live_default: true,
        ..Default::default()
    })
    .expect("reopen sqlite kernel")
    .kernel;
    let restarted_app = build_router(restarted.clone());

    let (st, post_restart) = send_json(
        &restarted_app,
        Method::GET,
        "/api/v1/setup/status",
        None,
        &[],
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(post_restart["installed"], true);
    assert_eq!(post_restart["mode"], "single_tenant");
    assert_eq!(post_restart["allow_additional_tenants"], false);
    assert_eq!(post_restart["primary_store_slug"], "mikan-coffee");

    // Non-admin store owner CANNOT upgrade deployment mode (403).
    let (st, _) = send_json(
        &restarted_app,
        Method::PUT,
        "/api/v1/setup/mode",
        Some(&owner_tok),
        &[],
        Some(json!({
            "mode": "multi_tenant",
            "acknowledgement_phrase": MULTI_TENANT_ACK_PHRASE,
            "reason": "unauthorized_owner_attempt"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::FORBIDDEN);

    // PlatformAdmin intentionally upgrades Single-Tenant -> Multi-Tenant with explicit phrase.
    let (st, upgraded) = send_json(
        &restarted_app,
        Method::PUT,
        "/api/v1/setup/mode",
        Some(&admin_tok),
        &[],
        Some(json!({
            "mode": "multi_tenant",
            "acknowledgement_phrase": MULTI_TENANT_ACK_PHRASE,
            "reason": "operator_approved_marketplace_expansion"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(upgraded["mode"], "multi_tenant");

    // Creating a second tenant now succeeds (201).
    let (st, _) = send_json(
        &restarted_app,
        Method::POST,
        "/api/v1/tenants",
        Some(&admin_tok),
        &[],
        Some(json!({
            "tenant_id": "ten_second",
            "slug": "second-shop",
            "display_name": "Second Shop"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);

    // Downgrading back to Single-Tenant while 2 tenants exist fails with 409 Conflict.
    let (st, _) = send_json(
        &restarted_app,
        Method::PUT,
        "/api/v1/setup/mode",
        Some(&admin_tok),
        &[],
        Some(json!({
            "mode": "single_tenant",
            "acknowledgement_phrase": SINGLE_TENANT_ACK_PHRASE,
            "reason": "try_downgrade_with_two_stores"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CONFLICT);

    // Verify Snapshot v4 restore preserves Single-Tenant installation state in a fresh RAM kernel.
    let restored_ram = build_kernel_with_options(KernelRuntimeOptions::default())
        .unwrap()
        .kernel;
    restored_ram
        .restore_snapshot(&snap)
        .expect("restore snapshot v4");
    let ram_status = restored_ram.setup_status();
    assert!(ram_status.installed);
    assert_eq!(ram_status.mode, DeploymentMode::SingleTenant);
    assert!(!ram_status.allow_additional_tenants);

    let _ = std::fs::remove_file(&db_path);
    let _ = std::fs::remove_file(format!("{db_str}-wal"));
    let _ = std::fs::remove_file(format!("{db_str}-shm"));
}

#[tokio::test]
async fn concurrent_16_way_first_boot_setup_race_and_env_mode_pinning() {
    let kernel = build_kernel_with_options(KernelRuntimeOptions {
        deployment_mode: Some(DeploymentMode::SingleTenant),
        ..Default::default()
    })
    .unwrap()
    .kernel;

    // Env-pinned SingleTenant rejects mismatched MultiTenant initialization.
    let mismatch = kernel.initialize_deployment(InitializeDeploymentInput {
        mode: DeploymentMode::MultiTenant,
        site_name: "Pinned".into(),
        primary_store_slug: "pinned-store".into(),
        primary_store_name: "Pinned Store".into(),
        default_currency: "USD".into(),
        admin_user_id: "admin".into(),
        admin_email: "ops@pinned.example".into(),
        acknowledgement_phrase: MULTI_TENANT_ACK_PHRASE.into(),
        setup_token: None,
        blueprint_id: None,
    });
    assert!(matches!(mismatch, Err(CommerceError::BadRequest(_))));

    // 16-way concurrent initialization storm MUST admit strictly 1 winner and reject 15 (Conflict).
    let barrier = Arc::new(Barrier::new(16));
    let mut handles = Vec::with_capacity(16);
    for i in 0..16 {
        let k = kernel.clone();
        let b = Arc::clone(&barrier);
        handles.push(tokio::spawn(async move {
            b.wait().await;
            k.initialize_deployment(InitializeDeploymentInput {
                mode: DeploymentMode::SingleTenant,
                site_name: format!("Store {i}"),
                primary_store_slug: format!("store-{i}"),
                primary_store_name: format!("Store {i}"),
                default_currency: "USD".into(),
                admin_user_id: "admin".into(),
                admin_email: format!("ops{i}@example.com"),
                acknowledgement_phrase: SINGLE_TENANT_ACK_PHRASE.into(),
                setup_token: None,
                blueprint_id: None,
            })
        }));
    }
    let mut wins = 0usize;
    let mut conflicts = 0usize;
    for h in handles {
        match h.await.unwrap() {
            Ok(_) => wins += 1,
            Err(CommerceError::Conflict(_)) => conflicts += 1,
            Err(other) => panic!("unexpected setup race error: {other:?}"),
        }
    }
    assert_eq!(wins, 1, "strictly 1 first-boot installer call may win");
    assert_eq!(
        conflicts, 15,
        "all 15 losing installer calls must return Conflict"
    );
}

#[tokio::test]
async fn portability_org_com_roundtrip_tamper_rejection_and_reserved_slugs() {
    let source_kernel = build_kernel_with_options(KernelRuntimeOptions::default())
        .unwrap()
        .kernel;
    let source_app = build_router(source_kernel.clone());

    // 1. Reserved platform slugs MUST be rejected on setup to prevent route collisions.
    for reserved in [
        "admin",
        "api",
        "setup",
        "cloud",
        "open-source",
        "playground",
        "extend",
    ] {
        let (st, _) = send_json(
            &source_app,
            Method::POST,
            "/api/v1/setup/initialize",
            None,
            &[],
            Some(json!({
                "mode": "single_tenant",
                "site_name": "Reserved Test",
                "primary_store_slug": reserved,
                "primary_store_name": "Reserved Store",
                "default_currency": "USD",
                "admin_user_id": "admin",
                "admin_email": "ops@meow96.example",
                "acknowledgement_phrase": SINGLE_TENANT_ACK_PHRASE
            })),
        )
        .await;
        assert_eq!(
            st,
            StatusCode::BAD_REQUEST,
            "reserved slug '{reserved}' must be rejected"
        );
    }

    // 2. Initialize a valid Single-Tenant source node (.org self-hosted).
    let (st, receipt) = send_json(
        &source_app,
        Method::POST,
        "/api/v1/setup/initialize",
        None,
        &[],
        Some(json!({
            "mode": "single_tenant",
            "site_name": "Sovereign Tea House",
            "primary_store_slug": "sovereign-tea",
            "primary_store_name": "Sovereign Tea House",
            "default_currency": "USD",
            "admin_user_id": "founder",
            "admin_email": "founder@tea.example",
            "acknowledgement_phrase": SINGLE_TENANT_ACK_PHRASE
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);
    let admin_tok = receipt["admin_bearer_token"].as_str().unwrap().to_string();
    let owner_tok = receipt["store_owner_bearer_token"]
        .as_str()
        .unwrap()
        .to_string();

    // Seed a product and inventory on the source node.
    let (st, _) = send_json(
        &source_app,
        Method::POST,
        "/api/v1/stores/sovereign-tea/products",
        Some(&owner_tok),
        &[],
        Some(json!({
            "product_id": "prod_matcha",
            "tenant_id": "ten_sovereign_tea",
            "sku": "TEA-MATCHA-01",
            "title": "Ceremonial Uji Matcha",
            "description": "First-harvest shade-grown matcha",
            "currency": "USD",
            "base_price_minor": 3200,
            "tax_class": "standard",
            "is_digital": false,
            "track_inventory": true,
            "active": true,
            "variants": [],
            "price_books": [],
            "version": 1,
            "updated_at": "2026-12-30T00:00:00Z"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);

    let (st, _) = send_json(
        &source_app,
        Method::PUT,
        "/api/v1/stores/sovereign-tea/inventory",
        Some(&owner_tok),
        &[],
        Some(json!({
            "product_id": "prod_matcha",
            "warehouse_id": "wh_primary",
            "on_hand": 25
        })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);

    // 3. Public manifest exposes Apache-2.0, 4 Commerce Freedoms, and live conservation proof.
    let (st, manifest) = send_json(
        &source_app,
        Method::GET,
        "/api/v1/portability/manifest",
        None,
        &[],
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(manifest["license"], "Apache-2.0");
    assert_eq!(manifest["snapshot_schema_version"], 4);
    assert_eq!(manifest["inventory_conservation_healthy"], true);
    assert_eq!(
        manifest["four_commerce_freedoms"].as_array().unwrap().len(),
        4
    );

    // 4. Non-admin store owner CANNOT export portable bundle (403 Forbidden).
    let (st, _) = send_json(
        &source_app,
        Method::GET,
        "/api/v1/portability/export",
        Some(&owner_tok),
        &[],
        None,
    )
    .await;
    assert_eq!(st, StatusCode::FORBIDDEN);

    // 5. PlatformAdmin exports SHA-256-sealed Snapshot v4 bundle.
    let (st, bundle) = send_json(
        &source_app,
        Method::GET,
        "/api/v1/portability/export",
        Some(&admin_tok),
        &[],
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(bundle["schema_version"], 4);
    assert_eq!(bundle["sha256_checksum"].as_str().unwrap().len(), 64);

    // 6. Dry-run verify succeeds on untampered bundle and detects 1-byte tamper.
    let (st, verify_ok) = send_json(
        &source_app,
        Method::POST,
        "/api/v1/portability/verify",
        Some(&admin_tok),
        &[],
        Some(bundle.clone()),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(verify_ok["checksum_valid"], true);
    assert_eq!(verify_ok["ready_to_import"], true);
    assert_eq!(verify_ok["tenants_count"], 1);
    assert_eq!(verify_ok["products_count"], 1);

    let mut tampered = bundle.clone();
    let orig_payload = tampered["payload_json"].as_str().unwrap().to_string();
    tampered["payload_json"] =
        Value::String(orig_payload.replace("Ceremonial Uji Matcha", "Tampered Tea"));

    let (st, verify_bad) = send_json(
        &source_app,
        Method::POST,
        "/api/v1/portability/verify",
        Some(&admin_tok),
        &[],
        Some(tampered.clone()),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(verify_bad["checksum_valid"], false);
    assert_eq!(verify_bad["ready_to_import"], false);

    // 7. Fresh target node (.com Cloud or new VPS) rejects tampered import and restores valid bundle losslessly.
    let target_kernel = build_kernel_with_options(KernelRuntimeOptions::default())
        .unwrap()
        .kernel;
    let target_admin = "meow96_target_admin_token";
    target_kernel.register_token(
        target_admin,
        meow96::domain::tenant::Principal {
            tenant_id: "platform".to_string(),
            user_id: "target_ops".to_string(),
            email: Some("ops@target.example".to_string()),
            role: meow96::domain::tenant::TenantRole::PlatformAdmin,
            segment: None,
        },
    );
    let target_app = build_router(target_kernel);

    let (st, _) = send_json(
        &target_app,
        Method::POST,
        "/api/v1/portability/import",
        Some(target_admin),
        &[],
        Some(tampered),
    )
    .await;
    assert!(st.is_client_error() || st.is_server_error());

    let (st, imported) = send_json(
        &target_app,
        Method::POST,
        "/api/v1/portability/import",
        Some(target_admin),
        &[],
        Some(bundle),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(imported["tenants_restored"], 1);
    assert_eq!(imported["products_restored"], 1);
    assert_eq!(imported["inventory_conservation_healthy"], true);

    // Verify migrated storefront product is immediately live on target node.
    let (st, products) = send_json(
        &target_app,
        Method::GET,
        "/api/v1/stores/sovereign-tea/products",
        None,
        &[],
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(products.as_array().unwrap().len(), 1);
    assert_eq!(products[0]["product_id"], "prod_matcha");
}

#[tokio::test]
async fn vertical_commerce_blueprints_seed_atomically_on_setup_and_preserve_conservation() {
    let kernel = build_kernel_with_options(KernelRuntimeOptions::default())
        .unwrap()
        .kernel;
    let app = build_router(kernel.clone());

    // 1. Public blueprint catalog returns all 6 declarative vertical recipes.
    let (st, bps) = send_json(
        &app,
        Method::GET,
        "/api/v1/setup/blueprints",
        None,
        &[],
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    let bp_arr = bps.as_array().unwrap();
    assert_eq!(bp_arr.len(), 6);

    // 2. Invalid blueprint_id fails cleanly (400) without half-creating a tenant or locking setup.
    let (st, _) = send_json(
        &app,
        Method::POST,
        "/api/v1/setup/initialize",
        None,
        &[],
        Some(json!({
            "mode": "single_tenant",
            "site_name": "Bad Blueprint Shop",
            "primary_store_slug": "bad-bp-shop",
            "primary_store_name": "Bad BP Shop",
            "default_currency": "USD",
            "admin_user_id": "founder",
            "admin_email": "founder@bp.example",
            "acknowledgement_phrase": SINGLE_TENANT_ACK_PHRASE,
            "blueprint_id": "does-not-exist"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::BAD_REQUEST);
    assert!(!kernel.setup_status().installed);

    // 3. Valid blueprint_id seeds products, variants, conserved stock buckets, and promo atomically.
    let (st, receipt) = send_json(
        &app,
        Method::POST,
        "/api/v1/setup/initialize",
        None,
        &[],
        Some(json!({
            "mode": "single_tenant",
            "site_name": "Kanso Coffee Lab",
            "primary_store_slug": "kanso-coffee",
            "primary_store_name": "Kanso Coffee Lab",
            "default_currency": "USD",
            "admin_user_id": "founder",
            "admin_email": "founder@kanso.example",
            "acknowledgement_phrase": SINGLE_TENANT_ACK_PHRASE,
            "blueprint_id": "artisan-coffee-roaster"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);
    let applied = &receipt["blueprint_applied"];
    assert_eq!(applied["blueprint_id"], "artisan-coffee-roaster");
    assert_eq!(applied["products_seeded"], 2);
    assert_eq!(applied["stock_buckets_seeded"], 3);
    assert_eq!(applied["total_units_seeded"], 80);
    assert_eq!(applied["promotions_seeded"], 1);
    assert_eq!(applied["inventory_conservation_healthy"], true);

    let owner_tok = receipt["store_owner_bearer_token"]
        .as_str()
        .unwrap()
        .to_string();

    // Verify products are immediately live.
    let (st, prods) = send_json(
        &app,
        Method::GET,
        "/api/v1/stores/kanso-coffee/products",
        None,
        &[],
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(prods.as_array().unwrap().len(), 2);

    // 4. Applying an additional blueprint requires CatalogWrite permission (Customer rejected 403).
    kernel.register_token(
        "tok_cust_kanso",
        meow96::domain::tenant::Principal {
            tenant_id: "ten_kanso_coffee".to_string(),
            user_id: "cust_1".to_string(),
            email: Some("buyer@kanso.example".to_string()),
            role: meow96::domain::tenant::TenantRole::Customer,
            segment: None,
        },
    );
    let (st, _) = send_json(
        &app,
        Method::POST,
        "/api/v1/stores/kanso-coffee/blueprints/apply",
        Some("tok_cust_kanso"),
        &[],
        Some(json!({ "blueprint_id": "neighborhood-bakery-local" })),
    )
    .await;
    assert_eq!(st, StatusCode::FORBIDDEN);

    let (st, extra) = send_json(
        &app,
        Method::POST,
        "/api/v1/stores/kanso-coffee/blueprints/apply",
        Some(&owner_tok),
        &[],
        Some(json!({ "blueprint_id": "neighborhood-bakery-local" })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(extra["products_seeded"], 2);
    assert_eq!(extra["inventory_conservation_healthy"], true);
}
