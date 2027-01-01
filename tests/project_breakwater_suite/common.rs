// [LAYER: UI]
#![allow(unused_imports, dead_code)]
//! Project Breakwater — Phase 4 Mandatory Adversarial Proof Suite & Latency Benchmark.
//! All amounts are synthetic test fixtures; passing tests NEVER flip any live switch.

pub(super) use std::sync::atomic::{AtomicUsize, Ordering};
pub(super) use std::sync::Arc;
pub(super) use std::time::Instant;

pub(super) use axum::body::Body;
pub(super) use axum::extract::{Path as AxumPath, State};
pub(super) use axum::http::{Request, StatusCode};
pub(super) use axum::routing::post;
pub(super) use axum::{Json, Router};
pub(super) use chrono::{Duration, Utc};
pub(super) use serde_json::json;
pub(super) use tokio::sync::Barrier;
pub(super) use tower::ServiceExt;
pub(super) use uuid::Uuid;

pub(super) use meow96::core::{
    ActivatePilotInput, AddCartItemInput, ApproveMerchantLiveInput, BreakwaterWebhookEvent,
    BreakwaterWebhookKind, CheckoutInput, CheckoutLiveContext, CommerceKernel, CreateTenantInput,
    ReconcileReservationInput, ReconcileResolution, RefundInput, SplitTenderOptions,
    UpdateTenantBillingInput, WebhookSignatureScheme,
};
pub(super) use meow96::domain::breakwater::{
    CaseAdjustmentKind, CaseAdjustmentRecord, CaseAdjustmentStatus, ConnectChargeMode,
    MerchantVerificationEvidence, PaymentExecutionMode, PaymentIncidentCase, PayoutAttribution,
    ReservationStatus, StorefrontOpeningFeeReceipt, StripeFeePayer, StripeLossLiabilityController,
    VelocityThresholds,
};
pub(super) use meow96::domain::catalog::{Product, ProductVariant};
pub(super) use meow96::domain::checkout::CheckoutAdmissionConfig;
pub(super) use meow96::domain::error::CommerceError;
pub(super) use meow96::domain::inventory::SkuKey;
pub(super) use meow96::domain::money::{CurrencyCode, TaxClass};
pub(super) use meow96::domain::order::FulfillmentStatus;
pub(super) use meow96::domain::payment::{PaymentRail, PaymentStatus};
pub(super) use meow96::domain::tenant::{Principal, SubscriptionStatus, TenantRole, TenantStatus};
pub(super) use meow96::infrastructure::{StripeSandboxConfig, StripeSandboxPaymentGateway};
pub(super) use meow96::plumbing::crypto::{hmac_sha256_hex, sha256_hex};
pub(super) use meow96::ui::build_router;
pub(super) use meow96::{build_kernel, build_kernel_with_options, KernelRuntimeOptions};

pub(super) fn admin_principal() -> Principal {
    Principal {
        tenant_id: "platform".to_string(),
        user_id: "ops_admin".to_string(),
        email: Some("ops@heav3ns.local".to_string()),
        role: TenantRole::PlatformAdmin,
        segment: None,
    }
}

pub(super) fn owner_principal(tenant_id: &str, user_id: &str, email: &str) -> Principal {
    Principal {
        tenant_id: tenant_id.to_string(),
        user_id: user_id.to_string(),
        email: Some(email.to_string()),
        role: TenantRole::TenantOwner,
        segment: None,
    }
}

pub(super) fn seed_seller_store(
    kernel: &CommerceKernel,
    tenant_id: &str,
    slug: &str,
    price_minor: i64,
    stock: i64,
    is_digital: bool,
) -> Principal {
    kernel
        .create_tenant(CreateTenantInput {
            tenant_id: tenant_id.to_string(),
            slug: slug.to_string(),
            display_name: format!("Store {slug}"),
            default_currency: "USD".to_string(),
            default_tax_bps: 0, // 0% tax for clean exact synthetic dollar fixtures
            tax_rules: Vec::new(),
            shipping_taxable: false,
            platform_fee_bps: 250,
            webhook_secret: Some(format!("whsec_{slug}")),
            quota: None,
        })
        .expect("create tenant");
    let owner = owner_principal(
        tenant_id,
        &format!("owner_{slug}"),
        &format!("owner.{slug}@googlemail.com"),
    );
    kernel
        .upsert_product(
            &owner,
            Product {
                product_id: format!("prod_{slug}"),
                tenant_id: tenant_id.to_string(),
                sku: format!("SKU-{slug}"),
                title: format!("Item {slug}"),
                description: "Synthetic Breakwater fixture".to_string(),
                currency: CurrencyCode::usd(),
                base_price_minor: price_minor,
                tax_class: TaxClass::Standard,
                is_digital,
                track_inventory: !is_digital,
                active: true,
                variants: vec![ProductVariant {
                    variant_id: "var_default".to_string(),
                    sku: format!("SKU-{slug}-DEF"),
                    label: "Default".to_string(),
                    price_minor,
                    min_qty: 1,
                    max_qty: Some(100),
                    retired: false,
                    version: 1,
                }],
                price_books: Vec::new(),
                version: 1,
                updated_at: Utc::now(),
            },
        )
        .expect("upsert product");
    if !is_digital {
        kernel
            .set_stock(
                &owner,
                SkuKey::new(
                    tenant_id,
                    format!("prod_{slug}"),
                    Some("var_default".to_string()),
                    "wh_1",
                ),
                stock,
            )
            .expect("set stock");
    }
    owner
}

#[allow(clippy::too_many_arguments)]
pub(super) fn enable_connect_and_approve(
    kernel: &CommerceKernel,
    admin: &Principal,
    tenant_id: &str,
    slug: &str,
    connect_acct: &str,
    linked_group_id: Option<&str>,
    seller_budget_minor: i64,
    max_order_minor: i64,
    fulfillment_ref: &str,
) {
    kernel
        .update_tenant_billing_profile(
            admin,
            tenant_id,
            UpdateTenantBillingInput {
                plan_tier: Default::default(),
                subscription_status: SubscriptionStatus::Active,
                connect_account_id: Some(connect_acct.to_string()),
                connect_charges_enabled: true,
                connect_payouts_enabled: true,
                cancel_at_period_end: false,
            },
        )
        .expect("set billing profile");
    kernel
        .approve_merchant_live_payments(
            admin,
            tenant_id,
            ApproveMerchantLiveInput {
                approved_connect_account_id: connect_acct.to_string(),
                charge_mode: ConnectChargeMode::DestinationCharge,
                losses_controller: StripeLossLiabilityController::PlatformOwned,
                fee_payer: StripeFeePayer::Platform,
                can_accept_live_payments: true,
                can_receive_platform_payouts: false,
                linked_group_id: linked_group_id.map(ToString::to_string),
                owner_user_ids: vec![format!("owner_{slug}")],
                owner_emails: vec![format!("owner.{slug}@googlemail.com")],
                seller_budget_minor,
                max_order_minor,
                approved_product_ids: vec![format!("prod_{slug}")],
                verification_evidence: MerchantVerificationEvidence {
                    business_verified: true,
                    product_verified: true,
                    pricing_verified: true,
                    fulfillment_evidence_ref: Some(fulfillment_ref.to_string()),
                    notes: "synthetic pilot verification".to_string(),
                },
                opening_fee_receipt: Some(StorefrontOpeningFeeReceipt {
                    payment_ref: format!("pi_open_{slug}"),
                    paid_minor: 4_900,
                    currency: CurrencyCode::usd(),
                    settled: true,
                    disputed: false,
                    settled_at: Utc::now() - Duration::days(10),
                }),
                reason: "pilot approval".to_string(),
            },
        )
        .expect("approve merchant");
}

pub(super) fn add_item_to_cart(
    kernel: &CommerceKernel,
    tenant_id: &str,
    slug: &str,
    owner_scope: &str,
) {
    kernel
        .add_cart_item(
            tenant_id,
            owner_scope,
            owner_scope.starts_with("guest:"),
            None,
            AddCartItemInput {
                product_id: format!("prod_{slug}"),
                variant_id: Some("var_default".to_string()),
                quantity: 1,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: None,
            },
        )
        .expect("add cart item");
}

pub(super) fn sign_meow96_webhook(secret: &str, timestamp_secs: i64, raw: &[u8]) -> String {
    let mut msg = format!("{timestamp_secs}.").into_bytes();
    msg.extend_from_slice(raw);
    hmac_sha256_hex(secret.as_bytes(), &msg)
}
