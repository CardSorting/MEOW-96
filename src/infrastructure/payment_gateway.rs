// [LAYER: INFRASTRUCTURE]
//! Unified Multi-Rail Payment Gateway Adapters (`Stripe`, `Crypto`, `StoreCredit`, `FreeOrder`)
//! with Idempotent Intent Deduplication, Fee Math, and Deterministic Ambiguous-Timeout Hooks.

use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;

use chrono::Utc;
use uuid::Uuid;

use crate::domain::interfaces::{
    apply_bps_half_up, CommerceError, ConnectChargeMode, CurrencyCode, IPaymentGateway, Money,
    PaymentExecutionMode, PaymentIntentRecord, PaymentRail, PaymentRefundRequest,
    PaymentRoutingContext, PaymentSettlementRequest, PaymentSettlementResult, PaymentStatus,
};
use crate::plumbing::sync::SharedState;

#[derive(Default)]
struct GatewayState {
    intents_by_idem: HashMap<(String, String), PaymentIntentRecord>,
    settlements_by_idem: HashMap<(String, String), PaymentSettlementResult>,
    refunds_by_idem: HashMap<(String, String), String>,
}

/// Deterministic, zero-external-network-flake payment gateway adapter supporting all rails.
#[derive(Clone)]
pub struct SimulatedPaymentGateway {
    rail: PaymentRail,
    fee_bps: i64,
    fixed_fee_minor: i64,
    state: SharedState<GatewayState>,
    settled_ok: Arc<AtomicU64>,
    ambiguous_total: Arc<AtomicU64>,
    refunds_total: Arc<AtomicU64>,
}

impl SimulatedPaymentGateway {
    pub fn new(rail: PaymentRail) -> Self {
        let (fee_bps, fixed_fee_minor) = match rail {
            PaymentRail::Stripe => (290, 30),
            PaymentRail::Crypto => (50, 0),
            PaymentRail::StoreCredit | PaymentRail::FreeOrder => (0, 0),
        };
        Self {
            rail,
            fee_bps,
            fixed_fee_minor,
            state: SharedState::default(),
            settled_ok: Arc::new(AtomicU64::new(0)),
            ambiguous_total: Arc::new(AtomicU64::new(0)),
            refunds_total: Arc::new(AtomicU64::new(0)),
        }
    }

    fn compute_fee(&self, amount_minor: i64) -> i64 {
        if amount_minor <= 0 {
            return 0;
        }
        apply_bps_half_up(amount_minor, self.fee_bps)
            .saturating_add(self.fixed_fee_minor)
            .min(amount_minor)
    }
}

impl IPaymentGateway for SimulatedPaymentGateway {
    fn rail(&self) -> PaymentRail {
        self.rail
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
        if amount_minor < 0 {
            return Err(CommerceError::BadRequest(
                "payment intent amount cannot be negative".to_string(),
            ));
        }
        let key = (tenant_id.to_string(), idempotency_key.to_string());
        let mut guard = self.state.write();
        if let Some(existing) = guard.intents_by_idem.get(&key) {
            return Ok(existing.clone());
        }
        let prefix = match self.rail {
            PaymentRail::Stripe => "pi_stripe",
            PaymentRail::Crypto => "pi_crypto",
            PaymentRail::StoreCredit => "pi_credit",
            PaymentRail::FreeOrder => "pi_free",
        };
        let now = Utc::now();
        let rec = PaymentIntentRecord {
            intent_id: format!("{prefix}_{}", Uuid::new_v4().simple()),
            tenant_id: tenant_id.to_string(),
            order_id: None,
            owner_scope: owner_scope.to_string(),
            rail: self.rail,
            amount: Money::new(amount_minor, *currency),
            status: PaymentStatus::Authorized,
            idempotency_key: idempotency_key.to_string(),
            cart_snapshot_hash: cart_snapshot_hash.to_string(),
            routing: PaymentRoutingContext::default(),
            created_at: now,
            updated_at: now,
        };
        guard.intents_by_idem.insert(key, rec.clone());
        Ok(rec)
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
        if routing.execution_mode == PaymentExecutionMode::Live
            && (routing.charge_mode == ConnectChargeMode::Unconfigured
                || routing
                    .destination_account_id
                    .as_deref()
                    .is_none_or(|d| d.trim().is_empty()))
        {
            return Err(CommerceError::Forbidden(
                "live payment intent requires configured charge_mode and destination_account_id; refusing platform-only fallback"
                    .to_string(),
            ));
        }
        let mut rec = self.create_intent(
            tenant_id,
            owner_scope,
            amount_minor,
            currency,
            idempotency_key,
            cart_snapshot_hash,
        )?;
        rec.routing = routing;
        let key = (tenant_id.to_string(), idempotency_key.to_string());
        self.state.write().intents_by_idem.insert(key, rec.clone());
        Ok(rec)
    }

    fn cancel_intent(
        &self,
        tenant_id: &str,
        intent_id: &str,
        _idempotency_key: &str,
    ) -> Result<bool, CommerceError> {
        let mut guard = self.state.write();
        if let Some(rec) = guard
            .intents_by_idem
            .values_mut()
            .find(|i| i.tenant_id == tenant_id && i.intent_id == intent_id)
        {
            if matches!(
                rec.status,
                PaymentStatus::Created | PaymentStatus::Authorized
            ) {
                rec.status = PaymentStatus::Voided;
                rec.updated_at = Utc::now();
                return Ok(true);
            }
        }
        Ok(false)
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
        if req.routing.execution_mode == PaymentExecutionMode::Live
            && (req.routing.charge_mode == ConnectChargeMode::Unconfigured
                || req
                    .routing
                    .destination_account_id
                    .as_deref()
                    .is_none_or(|d| d.trim().is_empty()))
        {
            return Err(CommerceError::Forbidden(
                "live settlement requires configured charge_mode and destination_account_id; refusing platform-only fallback"
                    .to_string(),
            ));
        }
        let key = (req.tenant_id.clone(), req.idempotency_key.clone());
        let mut guard = self.state.write();
        if let Some(existing) = guard.settlements_by_idem.get(&key) {
            return Ok(existing.clone());
        }
        let provider_ref = req
            .existing_intent_id
            .clone()
            .unwrap_or_else(|| format!("chg_{}", Uuid::new_v4().simple()));

        if req.simulate_timeout {
            self.ambiguous_total.fetch_add(1, Ordering::Relaxed);
            let res = PaymentSettlementResult {
                provider_ref,
                status: PaymentStatus::Ambiguous,
                settled_minor: 0,
                fee_minor: 0,
            };
            guard.settlements_by_idem.insert(key, res.clone());
            return Ok(res);
        }

        let fee = self.compute_fee(req.amount.minor);
        self.settled_ok.fetch_add(1, Ordering::Relaxed);
        let res = PaymentSettlementResult {
            provider_ref,
            status: PaymentStatus::Captured,
            settled_minor: req.amount.minor,
            fee_minor: fee,
        };
        guard.settlements_by_idem.insert(key, res.clone());
        Ok(res)
    }

    fn refund(&self, req: &PaymentRefundRequest) -> Result<String, CommerceError> {
        if req.amount.minor <= 0 {
            return Err(CommerceError::BadRequest(
                "refund amount must be positive".to_string(),
            ));
        }
        let key = (req.tenant_id.clone(), req.idempotency_key.clone());
        let mut guard = self.state.write();
        if let Some(existing) = guard.refunds_by_idem.get(&key) {
            return Ok(existing.clone());
        }
        let ref_id = format!("re_{}", Uuid::new_v4().simple());
        self.refunds_total.fetch_add(1, Ordering::Relaxed);
        guard.refunds_by_idem.insert(key, ref_id.clone());
        Ok(ref_id)
    }

    fn telemetry_json(&self) -> serde_json::Value {
        serde_json::json!({
            "rail": self.rail,
            "settled_ok": self.settled_ok.load(Ordering::Relaxed),
            "ambiguous_total": self.ambiguous_total.load(Ordering::Relaxed),
            "refunds_total": self.refunds_total.load(Ordering::Relaxed),
        })
    }
}

/// Multi-rail payment gateway router holding concrete `Arc<dyn IPaymentGateway>` adapters.
#[derive(Clone)]
pub struct PaymentGatewayRegistry {
    gateways: Arc<HashMap<PaymentRail, Arc<dyn IPaymentGateway>>>,
}

impl Default for PaymentGatewayRegistry {
    fn default() -> Self {
        Self::simulated_all()
    }
}

impl PaymentGatewayRegistry {
    pub fn simulated_all() -> Self {
        let mut map: HashMap<PaymentRail, Arc<dyn IPaymentGateway>> = HashMap::new();
        for rail in [
            PaymentRail::Stripe,
            PaymentRail::Crypto,
            PaymentRail::StoreCredit,
            PaymentRail::FreeOrder,
        ] {
            map.insert(rail, Arc::new(SimulatedPaymentGateway::new(rail)));
        }
        Self {
            gateways: Arc::new(map),
        }
    }

    pub fn get(&self, rail: PaymentRail) -> Result<Arc<dyn IPaymentGateway>, CommerceError> {
        self.gateways
            .get(&rail)
            .cloned()
            .ok_or_else(|| CommerceError::PaymentProvider(format!("rail {rail:?} not configured")))
    }

    pub fn telemetry_json(&self) -> serde_json::Value {
        let mut out = serde_json::Map::new();
        for (rail, gw) in self.gateways.iter() {
            out.insert(
                format!("{rail:?}").to_ascii_lowercase(),
                gw.telemetry_json(),
            );
        }
        serde_json::Value::Object(out)
    }
}
