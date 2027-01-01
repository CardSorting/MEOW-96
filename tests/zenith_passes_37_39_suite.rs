// [LAYER: UI]
//! Passes 37-39 End-to-End Verification Suite:
//! - Pass 37 (CAP-40): Deterministic Merchant Risk Assessment & PlatformAdmin Risk Override
//! - Pass 38 (CAP-41): SSRF-Guarded Outbound Webhook Endpoint Subscriptions & Zero-Plaintext Secret
//! - Pass 39 (CAP-42): Snapshot v4 Durability for Webhook Endpoints & Risk Overrides

use axum::body::Body;
use axum::http::{header, Request, StatusCode};
use http_body_util::BodyExt;
use tower::ServiceExt;

use meow96::core::{CommerceKernel, CreateTenantInput};
use meow96::domain::checkout::CheckoutAdmissionConfig;
use meow96::domain::tenant::{Principal, TenantRole};
use meow96::ui::build_router;
use meow96::{build_kernel, build_kernel_with_snapshot_store};

fn seed_store() -> CommerceKernel {
    let kernel = build_kernel(CheckoutAdmissionConfig::default());
    kernel.register_token(
        "tok_admin",
        Principal {
            tenant_id: "t_platform".to_string(),
            user_id: "admin_1".to_string(),
            email: Some("admin@meow96.dev".to_string()),
            role: TenantRole::PlatformAdmin,
            segment: None,
        },
    );
    kernel.register_token(
        "tok_owner",
        Principal {
            tenant_id: "t_alpha".to_string(),
            user_id: "owner_1".to_string(),
            email: Some("owner@alpha.dev".to_string()),
            role: TenantRole::TenantOwner,
            segment: None,
        },
    );
    kernel
        .create_tenant(CreateTenantInput {
            tenant_id: "t_alpha".to_string(),
            slug: "alpha".to_string(),
            display_name: "Alpha Risk & Hooks".to_string(),
            default_currency: "USD".to_string(),
            default_tax_bps: 800,
            tax_rules: vec![],
            shipping_taxable: false,
            platform_fee_bps: 250,
            webhook_secret: Some("whsec_alpha_p37".to_string()),
            quota: None,
        })
        .unwrap();
    kernel
}

async fn send_json(
    app: &axum::Router,
    method: &str,
    uri: &str,
    token: &str,
    body: Option<serde_json::Value>,
) -> (StatusCode, serde_json::Value) {
    let builder = Request::builder()
        .method(method)
        .uri(uri)
        .header(header::AUTHORIZATION, format!("Bearer {token}"));
    let req = if let Some(b) = body {
        builder
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(b.to_string()))
            .unwrap()
    } else {
        builder.body(Body::empty()).unwrap()
    };
    let resp = app.clone().oneshot(req).await.unwrap();
    let status = resp.status();
    let bytes = resp.into_body().collect().await.unwrap().to_bytes();
    let json = serde_json::from_slice(&bytes).unwrap_or(serde_json::Value::Null);
    (status, json)
}

#[tokio::test]
async fn passes_37_39_risk_engine_ssrf_webhook_endpoints_and_snapshot_v4() {
    let kernel = seed_store();
    let app = build_router(kernel.clone());

    // 1. Clean tenant starts at score 0 / decision "allow".
    let (st_r1, r1) = send_json(
        &app,
        "GET",
        "/api/v1/stores/alpha/risk/assessment",
        "tok_owner",
        None,
    )
    .await;
    assert_eq!(st_r1, StatusCode::OK);
    assert_eq!(r1["score"], 0);
    assert_eq!(r1["decision"], "allow");
    assert_eq!(r1["evidence_sha256"].as_str().unwrap().len(), 64);

    // Disable Connect payouts (PlatformAdmin manages Connect readiness) -> score jumps to 45 / decision "manual_review".
    let (st_bp, _) = send_json(
        &app,
        "PUT",
        "/api/v1/stores/alpha/billing/profile",
        "tok_admin",
        Some(serde_json::json!({
            "plan_tier": "starter",
            "subscription_status": "active",
            "connect_charges_enabled": true,
            "connect_payouts_enabled": false
        })),
    )
    .await;
    assert_eq!(st_bp, StatusCode::OK);

    let (st_r2, r2) = send_json(
        &app,
        "GET",
        "/api/v1/stores/alpha/risk/assessment",
        "tok_owner",
        None,
    )
    .await;
    assert_eq!(st_r2, StatusCode::OK);
    assert_eq!(r2["score"], 45);
    assert_eq!(r2["decision"], "manual_review");

    // TenantOwner cannot set risk override (403); PlatformAdmin can force_block -> decision "block".
    let (st_ov_forbid, _) = send_json(
        &app,
        "POST",
        "/api/v1/stores/alpha/risk/override",
        "tok_owner",
        Some(serde_json::json!({ "action": "allow_override", "reason": "self-approve" })),
    )
    .await;
    assert_eq!(st_ov_forbid, StatusCode::FORBIDDEN);

    let (st_ov_ok, _) = send_json(
        &app,
        "POST",
        "/api/v1/stores/alpha/risk/override",
        "tok_admin",
        Some(serde_json::json!({ "action": "force_block", "reason": "compliance_hold" })),
    )
    .await;
    assert_eq!(st_ov_ok, StatusCode::OK);

    let (_, r3) = send_json(
        &app,
        "GET",
        "/api/v1/stores/alpha/risk/assessment",
        "tok_owner",
        None,
    )
    .await;
    assert_eq!(r3["decision"], "block");
    assert_eq!(r3["override_applied"], "force_block");

    // 2. Pass 38: SSRF target URL validation rejects cleartext HTTP, metadata IP, localhost, and private IPs.
    let cred_hostile = format!("https://{}:{}@hooks.merchant.com/events", "u", "p");
    for hostile in [
        "http://hooks.merchant.com/events",
        "https://169.254.169.254/latest/meta-data",
        "https://127.0.0.1:8080/internal",
        "https://10.0.0.5/hook",
        cred_hostile.as_str(),
    ] {
        let (st_bad, _) = send_json(
            &app,
            "POST",
            "/api/v1/stores/alpha/webhooks/endpoints",
            "tok_owner",
            Some(serde_json::json!({
                "target_url": hostile,
                "subscribed_events": ["order_confirmed"]
            })),
        )
        .await;
        assert_eq!(
            st_bad,
            StatusCode::BAD_REQUEST,
            "hostile URL must be blocked: {hostile}"
        );
    }

    // Valid HTTPS endpoint succeeds, returns one-time signing_secret, and list omits secret_hash.
    let (st_wh, wh) = send_json(
        &app,
        "POST",
        "/api/v1/stores/alpha/webhooks/endpoints",
        "tok_owner",
        Some(serde_json::json!({
            "target_url": "https://hooks.alpha-merchant.com/commerce",
            "subscribed_events": ["order_confirmed", "order_refunded"]
        })),
    )
    .await;
    assert_eq!(st_wh, StatusCode::CREATED);
    assert!(wh["signing_secret"].as_str().unwrap().starts_with("whsec_"));
    let endpoint_id = wh["endpoint"]["endpoint_id"].as_str().unwrap().to_string();

    let (st_list, list) = send_json(
        &app,
        "GET",
        "/api/v1/stores/alpha/webhooks/endpoints",
        "tok_owner",
        None,
    )
    .await;
    assert_eq!(st_list, StatusCode::OK);
    assert_eq!(list.as_array().unwrap().len(), 1);
    assert!(list[0].get("secret_hash").is_none());

    // 3. Pass 39: Snapshot v4 persists webhook_endpoints & risk_overrides across restart.
    let snap = kernel.export_snapshot().unwrap();
    let restored = build_kernel_with_snapshot_store(CheckoutAdmissionConfig::default(), None);
    let rep = restored.restore_snapshot(&snap).unwrap();
    assert_eq!(rep.webhook_endpoints_restored, 1);
    assert_eq!(rep.risk_overrides_restored, 1);

    // Delete endpoint succeeds with 204.
    let (st_del, _) = send_json(
        &app,
        "DELETE",
        &format!("/api/v1/stores/alpha/webhooks/endpoints/{endpoint_id}"),
        "tok_owner",
        None,
    )
    .await;
    assert_eq!(st_del, StatusCode::NO_CONTENT);
}
