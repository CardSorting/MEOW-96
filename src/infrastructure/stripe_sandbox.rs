// [LAYER: INFRASTRUCTURE]
//! Live Stripe Sandbox / Test-Mode `IPaymentGateway` Adapter using `reqwest` over TLS
//! with Idempotency-Key propagation, zero-redirect hardening, and bounded worker isolation.

#[cfg(feature = "external-http")]
use std::collections::{HashMap, VecDeque};
#[cfg(feature = "external-http")]
use std::sync::atomic::{AtomicU64, Ordering};
#[cfg(feature = "external-http")]
use std::sync::mpsc::{self, SyncSender};
#[cfg(feature = "external-http")]
use std::sync::Arc;
#[cfg(feature = "external-http")]
use std::time::Duration;

#[cfg(feature = "external-http")]
use chrono::Utc;
#[cfg(feature = "external-http")]
use reqwest::redirect::Policy;
use serde_json::Value;
#[cfg(feature = "external-http")]
use tokio::sync::Semaphore;

#[cfg(feature = "external-http")]
use crate::domain::interfaces::{
    apply_bps_half_up, ConnectChargeMode, Money, PaymentRoutingContext, PaymentStatus,
};
use crate::domain::interfaces::{
    CommerceError, CurrencyCode, IPaymentGateway, PaymentIntentRecord, PaymentRail,
    PaymentRefundRequest, PaymentSettlementRequest, PaymentSettlementResult,
};
#[cfg(feature = "external-http")]
use crate::plumbing::sync::SharedState;

#[cfg(feature = "external-http")]
const MAX_INFLIGHT_STRIPE_RPCS: usize = 256;
#[cfg(feature = "external-http")]
const MAX_CONCURRENT_STRIPE_HTTP: usize = 32;
#[cfg(feature = "external-http")]
const MAX_CACHED_RESULTS: usize = 4_096;

/// Configuration for the live Stripe Sandbox / API `IPaymentGateway`.
#[derive(Debug, Clone)]
pub struct StripeSandboxConfig {
    pub secret_key: String,
    pub api_base_url: String,
    pub timeout_ms: u64,
}

impl StripeSandboxConfig {
    /// Reads `MEOW96_STRIPE_SECRET_KEY` (and optional `MEOW96_STRIPE_API_BASE`) from environment.
    /// Returns `None` when not configured so the kernel safely defaults to `SimulatedPaymentGateway`.
    pub fn from_env() -> Option<Self> {
        let key = std::env::var("MEOW96_STRIPE_SECRET_KEY").ok()?;
        let secret_key = key.trim().to_string();
        if secret_key.is_empty() {
            return None;
        }
        let api_base_url = std::env::var("MEOW96_STRIPE_API_BASE")
            .ok()
            .map(|s| s.trim().trim_end_matches('/').to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "https://api.stripe.com".to_string());
        Some(Self {
            secret_key,
            api_base_url,
            timeout_ms: 5_000,
        })
    }
}

#[cfg(feature = "external-http")]
struct StripeHttpRequest {
    path: String,
    idempotency_key: String,
    stripe_account: Option<String>,
    form_fields: Vec<(String, String)>,
    reply: SyncSender<Result<(u16, Value), CommerceError>>,
}

#[cfg(feature = "external-http")]
#[derive(Default)]
struct BoundedStripeCache {
    intents: HashMap<(String, String), PaymentIntentRecord>,
    intents_order: VecDeque<(String, String)>,
    settlements: HashMap<(String, String), PaymentSettlementResult>,
    settlements_order: VecDeque<(String, String)>,
    refunds: HashMap<(String, String), String>,
    refunds_order: VecDeque<(String, String)>,
    charge_routing_by_ref: HashMap<String, (ConnectChargeMode, Option<String>)>,
    charge_routing_order: VecDeque<String>,
}

#[cfg(feature = "external-http")]
impl BoundedStripeCache {
    fn insert_routing(&mut self, key: String, val: (ConnectChargeMode, Option<String>)) {
        if !self.charge_routing_by_ref.contains_key(&key) {
            while self.charge_routing_by_ref.len() >= MAX_CACHED_RESULTS {
                if let Some(old) = self.charge_routing_order.pop_front() {
                    self.charge_routing_by_ref.remove(&old);
                } else {
                    break;
                }
            }
            self.charge_routing_order.push_back(key.clone());
        }
        self.charge_routing_by_ref.insert(key, val);
    }

    fn insert_intent(&mut self, key: (String, String), val: PaymentIntentRecord) {
        if !self.intents.contains_key(&key) {
            while self.intents.len() >= MAX_CACHED_RESULTS {
                if let Some(old) = self.intents_order.pop_front() {
                    self.intents.remove(&old);
                } else {
                    break;
                }
            }
            self.intents_order.push_back(key.clone());
        }
        self.intents.insert(key, val);
    }

    fn insert_settlement(&mut self, key: (String, String), val: PaymentSettlementResult) {
        if !self.settlements.contains_key(&key) {
            while self.settlements.len() >= MAX_CACHED_RESULTS {
                if let Some(old) = self.settlements_order.pop_front() {
                    self.settlements.remove(&old);
                } else {
                    break;
                }
            }
            self.settlements_order.push_back(key.clone());
        }
        self.settlements.insert(key, val);
    }

    fn insert_refund(&mut self, key: (String, String), val: String) {
        if !self.refunds.contains_key(&key) {
            while self.refunds.len() >= MAX_CACHED_RESULTS {
                if let Some(old) = self.refunds_order.pop_front() {
                    self.refunds.remove(&old);
                } else {
                    break;
                }
            }
            self.refunds_order.push_back(key.clone());
        }
        self.refunds.insert(key, val);
    }
}

/// Live Stripe REST API (`v1/payment_intents`, `v1/refunds`) adapter implementing `IPaymentGateway`.
#[cfg(feature = "external-http")]
#[derive(Clone)]
pub struct StripeSandboxPaymentGateway {
    api_base_url: String,
    rpc_tx: tokio::sync::mpsc::Sender<StripeHttpRequest>,
    cache: SharedState<BoundedStripeCache>,
    requests_ok: Arc<AtomicU64>,
    requests_err: Arc<AtomicU64>,
    refunds_total: Arc<AtomicU64>,
}

#[cfg(feature = "external-http")]
impl StripeSandboxPaymentGateway {
    pub fn new(cfg: StripeSandboxConfig) -> Result<Self, CommerceError> {
        if cfg.secret_key.trim().is_empty() {
            return Err(CommerceError::BadRequest(
                "Stripe secret_key cannot be empty".to_string(),
            ));
        }
        let base = cfg.api_base_url.trim_end_matches('/').to_string();
        let base_lower = base.to_ascii_lowercase();
        let is_safe_transport = base_lower.starts_with("https://")
            || base_lower.starts_with("http://127.0.0.1")
            || base_lower.starts_with("http://localhost")
            || base_lower.starts_with("http://[::1]");
        if !is_safe_transport {
            return Err(CommerceError::BadRequest(
                "Stripe api_base_url must use https:// (cleartext http:// is restricted to loopback test mocks)"
                    .to_string(),
            ));
        }
        let timeout = Duration::from_millis(cfg.timeout_ms.clamp(500, 30_000));
        let client = reqwest::Client::builder()
            .timeout(timeout)
            .redirect(Policy::none())
            .build()
            .map_err(|e| CommerceError::PaymentProvider(format!("stripe http client init: {e}")))?;

        let (rpc_tx, mut rpc_rx) =
            tokio::sync::mpsc::channel::<StripeHttpRequest>(MAX_INFLIGHT_STRIPE_RPCS);
        let secret = Arc::new(cfg.secret_key);
        let base_for_worker = Arc::new(base.clone());

        std::thread::Builder::new()
            .name("meow96-stripe-io".to_string())
            .spawn(move || {
                let Ok(rt) = tokio::runtime::Builder::new_current_thread()
                    .enable_all()
                    .build()
                else {
                    return;
                };
                rt.block_on(async move {
                    // Concurrent non-HoL execution (up to 32 simultaneous Stripe HTTP RPCs)
                    // instead of serial 1-at-a-time head-of-line blocking.
                    let sem = Arc::new(Semaphore::new(MAX_CONCURRENT_STRIPE_HTTP));
                    while let Some(req) = rpc_rx.recv().await {
                        let Ok(permit) = Arc::clone(&sem).acquire_owned().await else {
                            break;
                        };
                        let client = client.clone();
                        let secret = Arc::clone(&secret);
                        let base_url = Arc::clone(&base_for_worker);
                        tokio::spawn(async move {
                            let _permit = permit;
                            let url = format!("{base_url}{}", req.path);
                            let res = async {
                                let mut builder = client
                                    .post(&url)
                                    .bearer_auth(secret.as_str())
                                    .header("Idempotency-Key", &req.idempotency_key);
                                if let Some(ref acct) = req.stripe_account {
                                    builder = builder.header("Stripe-Account", acct);
                                }
                                let resp =
                                    builder.form(&req.form_fields).send().await.map_err(|e| {
                                        CommerceError::PaymentProvider(format!(
                                            "stripe network error: {e}"
                                        ))
                                    })?;
                                let status = resp.status().as_u16();
                                let body = resp.text().await.unwrap_or_default();
                                let parsed = serde_json::from_str::<Value>(&body)
                                    .unwrap_or_else(|_| serde_json::json!({ "raw": body }));
                                Ok((status, parsed))
                            }
                            .await;
                            let _ = req.reply.send(res);
                        });
                    }
                });
            })
            .map_err(|e| CommerceError::Internal(format!("spawn stripe io thread: {e}")))?;

        Ok(Self {
            api_base_url: base,
            rpc_tx,
            cache: SharedState::default(),
            requests_ok: Arc::new(AtomicU64::new(0)),
            requests_err: Arc::new(AtomicU64::new(0)),
            refunds_total: Arc::new(AtomicU64::new(0)),
        })
    }

    fn post_form(
        &self,
        path: &str,
        idempotency_key: &str,
        stripe_account: Option<String>,
        form_fields: Vec<(String, String)>,
    ) -> Result<Value, CommerceError> {
        let (reply_tx, reply_rx) = mpsc::sync_channel(1);
        self.rpc_tx
            .try_send(StripeHttpRequest {
                path: path.to_string(),
                idempotency_key: idempotency_key.to_string(),
                stripe_account,
                form_fields,
                reply: reply_tx,
            })
            .map_err(|_| {
                self.requests_err.fetch_add(1, Ordering::Relaxed);
                CommerceError::PaymentProvider("stripe gateway queue saturated".to_string())
            })?;
        let (status, json) = reply_rx.recv().map_err(|_| {
            self.requests_err.fetch_add(1, Ordering::Relaxed);
            CommerceError::PaymentProvider("stripe io worker unavailable".to_string())
        })??;
        if !(200..300).contains(&status) {
            self.requests_err.fetch_add(1, Ordering::Relaxed);
            let msg = json
                .get("error")
                .and_then(|e| e.get("message"))
                .and_then(Value::as_str)
                .unwrap_or("stripe api rejected request");
            return Err(CommerceError::PaymentProvider(format!(
                "stripe HTTP {status}: {msg}"
            )));
        }
        self.requests_ok.fetch_add(1, Ordering::Relaxed);
        Ok(json)
    }

    /// Creates a Hybrid Direct-Liability Stripe Connect account where Stripe (and the seller)
    /// own payment losses and fees (`controller[losses][payments]=stripe`, `controller[fees][payer]=account`,
    /// `controller[stripe_dashboard][type]=full`). NEVER uses legacy `type=express`.
    pub fn create_direct_liability_connect_account(
        &self,
        tenant_id: &str,
        email: Option<&str>,
        country: &str,
        idempotency_key: &str,
    ) -> Result<Value, CommerceError> {
        let country_code = if country.trim().is_empty() {
            "US"
        } else {
            country.trim()
        };
        let mut fields = vec![
            ("country".to_string(), country_code.to_ascii_uppercase()),
            (
                "controller[losses][payments]".to_string(),
                "stripe".to_string(),
            ),
            ("controller[fees][payer]".to_string(), "account".to_string()),
            (
                "controller[stripe_dashboard][type]".to_string(),
                "full".to_string(),
            ),
            (
                "capabilities[card_payments][requested]".to_string(),
                "true".to_string(),
            ),
            (
                "capabilities[transfers][requested]".to_string(),
                "true".to_string(),
            ),
            ("metadata[tenant_id]".to_string(), tenant_id.to_string()),
            (
                "metadata[liability_model]".to_string(),
                "hybrid_direct_stripe_losses".to_string(),
            ),
        ];
        if let Some(addr) = email.map(str::trim).filter(|s| !s.is_empty()) {
            fields.push(("email".to_string(), addr.to_string()));
        }
        self.post_form("/v1/accounts", idempotency_key, None, fields)
    }

    /// Strict Connect routing enforcement (Project Breakwater Phase 0/1):
    /// NEVER silently omit seller destination and fall back to a platform-only charge.
    fn resolve_connect_routing(
        routing: &PaymentRoutingContext,
        fields: &mut Vec<(String, String)>,
    ) -> Result<Option<String>, CommerceError> {
        let dest = routing
            .destination_account_id
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| {
                CommerceError::Forbidden(
                    "stripe gateway refused charge: missing destination Connect account (platform-only fallback forbidden)"
                        .to_string(),
                )
            })?;
        // Fortress v3/v4 Liability Delegation: mandate 3DS2 authentication on all live card charges
        // to shift unauthorized-card chargeback liability to the cardholder's issuing bank.
        fields.push((
            "payment_method_options[card][request_three_d_secure]".to_string(),
            "any".to_string(),
        ));
        if let Some(app_fee) = routing.application_fee_minor.filter(|&f| f > 0) {
            fields.push(("application_fee_amount".to_string(), app_fee.to_string()));
        }
        match routing.charge_mode {
            ConnectChargeMode::Unconfigured => Err(CommerceError::Forbidden(
                "stripe gateway refused charge: ConnectChargeMode is unconfigured".to_string(),
            )),
            ConnectChargeMode::DestinationCharge => {
                fields.push(("transfer_data[destination]".to_string(), dest.to_string()));
                Ok(None)
            }
            ConnectChargeMode::DirectChargeVerified => Ok(Some(dest.to_string())),
        }
    }

    fn compute_fee(amount_minor: i64) -> i64 {
        if amount_minor <= 0 {
            return 0;
        }
        apply_bps_half_up(amount_minor, 290)
            .saturating_add(30)
            .min(amount_minor)
    }
}

#[cfg(feature = "external-http")]
impl IPaymentGateway for StripeSandboxPaymentGateway {
    fn rail(&self) -> PaymentRail {
        PaymentRail::Stripe
    }

    fn is_external_provider(&self) -> bool {
        true
    }

    fn create_intent(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        amount_minor: i64,
        currency: &CurrencyCode,
        idempotency_key: &str,
        cart_snapshot_hash: &str,
    ) -> Result<PaymentIntentRecord, CommerceError> {
        self.create_intent_routed(
            tenant_id,
            owner_scope,
            amount_minor,
            currency,
            idempotency_key,
            cart_snapshot_hash,
            PaymentRoutingContext::default(),
        )
    }

    fn create_intent_routed(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        amount_minor: i64,
        currency: &CurrencyCode,
        idempotency_key: &str,
        cart_snapshot_hash: &str,
        routing: PaymentRoutingContext,
    ) -> Result<PaymentIntentRecord, CommerceError> {
        if amount_minor < 0 {
            return Err(CommerceError::BadRequest(
                "payment intent amount cannot be negative".to_string(),
            ));
        }
        let cache_key = (tenant_id.to_string(), idempotency_key.to_string());
        if let Some(existing) = self.cache.read().intents.get(&cache_key) {
            return Ok(existing.clone());
        }

        let mut fields = vec![
            ("amount".to_string(), amount_minor.to_string()),
            (
                "currency".to_string(),
                currency.as_str().to_ascii_lowercase(),
            ),
            ("metadata[tenant_id]".to_string(), tenant_id.to_string()),
            ("metadata[owner_scope]".to_string(), owner_scope.to_string()),
            (
                "metadata[cart_snapshot_hash]".to_string(),
                cart_snapshot_hash.to_string(),
            ),
        ];
        let stripe_acct = Self::resolve_connect_routing(&routing, &mut fields)?;
        let body = self.post_form("/v1/payment_intents", idempotency_key, stripe_acct, fields)?;
        let intent_id = body
            .get("id")
            .and_then(Value::as_str)
            .ok_or_else(|| {
                CommerceError::PaymentProvider("stripe response missing payment_intent id".into())
            })?
            .to_string();

        let now = Utc::now();
        let rec = PaymentIntentRecord {
            intent_id,
            tenant_id: tenant_id.to_string(),
            order_id: None,
            owner_scope: owner_scope.to_string(),
            rail: PaymentRail::Stripe,
            amount: Money::new(amount_minor, *currency),
            status: PaymentStatus::Authorized,
            idempotency_key: idempotency_key.to_string(),
            cart_snapshot_hash: cart_snapshot_hash.to_string(),
            routing,
            created_at: now,
            updated_at: now,
        };
        let mut guard = self.cache.write();
        guard.insert_routing(
            rec.intent_id.clone(),
            (
                rec.routing.charge_mode,
                rec.routing.destination_account_id.clone(),
            ),
        );
        guard.insert_intent(cache_key, rec.clone());
        Ok(rec)
    }

    fn cancel_intent(
        &self,
        _tenant_id: &str,
        intent_id: &str,
        idempotency_key: &str,
    ) -> Result<bool, CommerceError> {
        let stripe_acct = match self
            .cache
            .read()
            .charge_routing_by_ref
            .get(intent_id)
            .cloned()
        {
            Some((ConnectChargeMode::DirectChargeVerified, Some(acct))) => Some(acct),
            _ => None,
        };
        let body = self.post_form(
            &format!("/v1/payment_intents/{intent_id}/cancel"),
            idempotency_key,
            stripe_acct,
            vec![("cancellation_reason".to_string(), "abandoned".to_string())],
        )?;
        let status = body.get("status").and_then(Value::as_str).unwrap_or("");
        Ok(status == "canceled")
    }

    fn settle(
        &self,
        req: &PaymentSettlementRequest,
    ) -> Result<PaymentSettlementResult, CommerceError> {
        if req.amount.minor < 0 {
            return Err(CommerceError::BadRequest(
                "settlement amount cannot be negative".to_string(),
            ));
        }
        let cache_key = (req.tenant_id.clone(), req.idempotency_key.clone());
        if let Some(existing) = self.cache.read().settlements.get(&cache_key) {
            return Ok(existing.clone());
        }
        if req.simulate_timeout {
            return Ok(PaymentSettlementResult {
                provider_ref: req
                    .existing_intent_id
                    .clone()
                    .unwrap_or_else(|| "pi_timeout_pending".to_string()),
                status: PaymentStatus::Ambiguous,
                settled_minor: 0,
                fee_minor: 0,
            });
        }

        let (path, mut fields) = if let Some(ref pi_id) = req.existing_intent_id {
            (
                format!("/v1/payment_intents/{pi_id}/confirm"),
                vec![("payment_method".to_string(), "pm_card_visa".to_string())],
            )
        } else {
            (
                "/v1/payment_intents".to_string(),
                vec![
                    ("amount".to_string(), req.amount.minor.to_string()),
                    (
                        "currency".to_string(),
                        req.amount.currency.as_str().to_ascii_lowercase(),
                    ),
                    ("confirm".to_string(), "true".to_string()),
                    ("payment_method".to_string(), "pm_card_visa".to_string()),
                    ("metadata[tenant_id]".to_string(), req.tenant_id.clone()),
                    ("metadata[order_id]".to_string(), req.order_id.clone()),
                ],
            )
        };
        let stripe_acct = if req.existing_intent_id.is_some() {
            match req.routing.charge_mode {
                ConnectChargeMode::DirectChargeVerified => {
                    req.routing.destination_account_id.clone()
                }
                ConnectChargeMode::DestinationCharge => None,
                ConnectChargeMode::Unconfigured => {
                    return Err(CommerceError::Forbidden(
                        "stripe gateway refused confirm: ConnectChargeMode is unconfigured"
                            .to_string(),
                    ));
                }
            }
        } else {
            Self::resolve_connect_routing(&req.routing, &mut fields)?
        };

        let body = self.post_form(&path, &req.idempotency_key, stripe_acct, fields)?;
        let provider_ref = body
            .get("id")
            .and_then(Value::as_str)
            .map(ToString::to_string)
            .or_else(|| req.existing_intent_id.clone())
            .ok_or_else(|| {
                CommerceError::PaymentProvider("stripe settle response missing id".to_string())
            })?;
        let stripe_status = body
            .get("status")
            .and_then(Value::as_str)
            .unwrap_or("succeeded");
        let (status, settled_minor, fee_minor) = match stripe_status {
            "succeeded" | "captured" => (
                PaymentStatus::Captured,
                req.amount.minor,
                Self::compute_fee(req.amount.minor),
            ),
            "processing" | "requires_capture" => (PaymentStatus::Authorized, 0, 0),
            _ => (PaymentStatus::Ambiguous, 0, 0),
        };
        let out = PaymentSettlementResult {
            provider_ref,
            status,
            settled_minor,
            fee_minor,
        };
        let mut guard = self.cache.write();
        guard.insert_routing(
            out.provider_ref.clone(),
            (
                req.routing.charge_mode,
                req.routing.destination_account_id.clone(),
            ),
        );
        guard.insert_settlement(cache_key, out.clone());
        Ok(out)
    }

    fn refund(&self, req: &PaymentRefundRequest) -> Result<String, CommerceError> {
        if req.amount.minor <= 0 {
            return Err(CommerceError::BadRequest(
                "refund amount must be positive".to_string(),
            ));
        }
        let cache_key = (req.tenant_id.clone(), req.idempotency_key.clone());
        if let Some(existing) = self.cache.read().refunds.get(&cache_key) {
            return Ok(existing.clone());
        }
        let cached_routing = self
            .cache
            .read()
            .charge_routing_by_ref
            .get(&req.provider_ref)
            .cloned();
        let (stripe_acct, mut fields) = match cached_routing {
            Some((ConnectChargeMode::DirectChargeVerified, Some(acct))) => (
                Some(acct),
                vec![
                    ("payment_intent".to_string(), req.provider_ref.clone()),
                    ("amount".to_string(), req.amount.minor.to_string()),
                    // Direct Charge refund executes directly on the seller's Stripe account
                    // (Stripe-Account header) — no transfer exists to reverse, and the platform
                    // keeps its application fee unless explicitly refunded.
                    ("refund_application_fee".to_string(), "false".to_string()),
                ],
            ),
            _ => (
                None,
                vec![
                    ("payment_intent".to_string(), req.provider_ref.clone()),
                    ("amount".to_string(), req.amount.minor.to_string()),
                    // Critical liability protection: pull refunded funds back from the seller's
                    // connected account on Destination Charges instead of letting the seller keep
                    // the transfer while debiting the platform's balance.
                    ("reverse_transfer".to_string(), "true".to_string()),
                    ("refund_application_fee".to_string(), "false".to_string()),
                ],
            ),
        };
        fields.push(("metadata[tenant_id]".to_string(), req.tenant_id.clone()));
        fields.push(("metadata[order_id]".to_string(), req.order_id.clone()));
        let body = self.post_form("/v1/refunds", &req.idempotency_key, stripe_acct, fields)?;
        let ref_id = body
            .get("id")
            .and_then(Value::as_str)
            .ok_or_else(|| {
                CommerceError::PaymentProvider("stripe refund response missing id".to_string())
            })?
            .to_string();
        self.refunds_total.fetch_add(1, Ordering::Relaxed);
        let mut guard = self.cache.write();
        guard.insert_refund(cache_key, ref_id.clone());
        Ok(ref_id)
    }

    fn telemetry_json(&self) -> Value {
        serde_json::json!({
            "rail": self.rail(),
            "mode": "stripe_sandbox_http",
            "api_base_url": self.api_base_url,
            "requests_ok": self.requests_ok.load(Ordering::Relaxed),
            "requests_err": self.requests_err.load(Ordering::Relaxed),
            "refunds_total": self.refunds_total.load(Ordering::Relaxed),
        })
    }
}

/// Micro-edge stub used when `external-http` (`reqwest`/TLS) is compiled out.
#[cfg(not(feature = "external-http"))]
#[derive(Clone)]
pub struct StripeSandboxPaymentGateway;

#[cfg(not(feature = "external-http"))]
impl StripeSandboxPaymentGateway {
    pub fn new(_cfg: StripeSandboxConfig) -> Result<Self, CommerceError> {
        Err(CommerceError::Internal(
            "EXTERNAL_HTTP_FEATURE_DISABLED: rebuild MEOW96 with --features external-http (or constrained/full) to enable Stripe HTTP gateway".to_string(),
        ))
    }
}

#[cfg(not(feature = "external-http"))]
impl IPaymentGateway for StripeSandboxPaymentGateway {
    fn rail(&self) -> PaymentRail {
        PaymentRail::Stripe
    }

    fn create_intent(
        &self,
        _tenant_id: &str,
        _owner_scope: &str,
        _amount_minor: i64,
        _currency: &CurrencyCode,
        _idempotency_key: &str,
        _cart_snapshot_hash: &str,
    ) -> Result<PaymentIntentRecord, CommerceError> {
        Err(CommerceError::Internal(
            "EXTERNAL_HTTP_FEATURE_DISABLED".to_string(),
        ))
    }

    fn settle(
        &self,
        _req: &PaymentSettlementRequest,
    ) -> Result<PaymentSettlementResult, CommerceError> {
        Err(CommerceError::Internal(
            "EXTERNAL_HTTP_FEATURE_DISABLED".to_string(),
        ))
    }

    fn refund(&self, _req: &PaymentRefundRequest) -> Result<String, CommerceError> {
        Err(CommerceError::Internal(
            "EXTERNAL_HTTP_FEATURE_DISABLED".to_string(),
        ))
    }

    fn telemetry_json(&self) -> Value {
        serde_json::json!({
            "rail": self.rail(),
            "mode": "external_http_disabled",
        })
    }
}
