// [LAYER: DOMAIN]
//! Phase 3 Abuse Detection (Attempt Velocity, Card-Testing Bursts, Verified Self-Purchase Blocking),
//! Durable Raw Webhook Event Log & Non-Double-Counting Per-Charge Incident Case Ledger (0% I/O).

use std::collections::{BTreeMap, BTreeSet};

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::breakwater::ConnectChargeMode;
use crate::domain::money::CurrencyCode;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AttemptOutcome {
    Allowed,
    Declined,
    FailedConfirmation,
    BlockedByPolicy,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaymentAttemptRecord {
    pub attempt_id: String,
    pub tenant_id: String,
    pub linked_group_id: Option<String>,
    pub listing_id: Option<String>,
    pub owner_scope: String,
    pub buyer_user_id: Option<String>,
    pub buyer_email_canonical: Option<String>,
    pub session_id: Option<String>,
    pub client_ip_hash: Option<String>,
    pub payment_method_fingerprint: Option<String>,
    pub amount_minor: i64,
    pub outcome: AttemptOutcome,
    pub occurred_at: DateTime<Utc>,
}

/// Configurable velocity and card-testing thresholds (tuned separately from dollar limits).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct VelocityThresholds {
    pub window_secs: i64,
    pub max_attempts_global_window: usize,
    pub max_attempts_per_seller_window: usize,
    pub max_attempts_per_group_window: usize,
    pub max_attempts_per_session_window: usize,
    pub max_declines_per_seller_window: usize,
    pub max_declines_per_pm_window: usize,
    pub max_distinct_cards_per_listing_window: usize,
    pub rapid_sale_after_activation_secs: i64,
}

impl Default for VelocityThresholds {
    fn default() -> Self {
        Self {
            window_secs: 300,
            max_attempts_global_window: 50,
            max_attempts_per_seller_window: 15,
            max_attempts_per_group_window: 20,
            max_attempts_per_session_window: 8,
            max_declines_per_seller_window: 5,
            max_declines_per_pm_window: 3,
            max_distinct_cards_per_listing_window: 4,
            rapid_sale_after_activation_secs: 0,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FraudAction {
    Allow,
    ManualReview,
    BlockAttempt,
    QuarantineAndStop,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FraudEvaluationResult {
    pub action: FraudAction,
    pub signals: Vec<String>,
    pub shared_ip_review_only: bool,
}

struct WindowAttemptCounts {
    global_attempts: usize,
    seller_attempts: usize,
    group_attempts: usize,
    session_attempts: usize,
    seller_declines: usize,
    pm_declines: usize,
    listing_distinct_cards: usize,
}

fn is_decline(outcome: AttemptOutcome) -> bool {
    matches!(
        outcome,
        AttemptOutcome::Declined | AttemptOutcome::FailedConfirmation
    )
}

/// Single-pass fused velocity & card-testing window counter across two slices
/// (directly accepts `VecDeque::as_slices()`, `0` clone allocations).
fn count_window_metrics_slices(
    candidate: &PaymentAttemptRecord,
    head: &[PaymentAttemptRecord],
    tail: &[PaymentAttemptRecord],
    window_secs: i64,
) -> WindowAttemptCounts {
    let cutoff = candidate.occurred_at - chrono::Duration::seconds(window_secs.max(1));
    let mut global_attempts = 0usize;
    let mut seller_attempts = 0usize;
    let mut group_attempts = 0usize;
    let mut session_attempts = 0usize;
    let mut seller_declines = 0usize;
    let mut pm_declines = 0usize;
    let mut cards: BTreeSet<&str> = BTreeSet::new();

    let cand_group = candidate.linked_group_id.as_deref();
    let cand_session = candidate.session_id.as_deref();
    let cand_pm = candidate.payment_method_fingerprint.as_deref();
    let cand_listing = candidate.listing_id.as_deref();

    for a in head.iter().chain(tail.iter()) {
        if a.occurred_at < cutoff {
            continue;
        }
        global_attempts += 1;
        let decline = is_decline(a.outcome);
        let same_tenant = a.tenant_id == candidate.tenant_id;
        if same_tenant {
            seller_attempts += 1;
            if decline {
                seller_declines += 1;
            }
            if cand_listing.is_some() && a.listing_id.as_deref() == cand_listing {
                if let Some(pm) = a.payment_method_fingerprint.as_deref() {
                    cards.insert(pm);
                }
            }
        }
        if cand_group.is_some() && a.linked_group_id.as_deref() == cand_group {
            group_attempts += 1;
        }
        if cand_session.is_some() && a.session_id.as_deref() == cand_session {
            session_attempts += 1;
        }
        if decline && cand_pm.is_some() && a.payment_method_fingerprint.as_deref() == cand_pm {
            pm_declines += 1;
        }
    }

    let listing_distinct_cards = if cand_listing.is_some() {
        if let Some(pm) = cand_pm {
            cards.insert(pm);
        }
        cards.len()
    } else {
        0
    };

    WindowAttemptCounts {
        global_attempts,
        seller_attempts,
        group_attempts,
        session_attempts,
        seller_declines,
        pm_declines,
        listing_distinct_cards,
    }
}

fn escalate_action(current: FraudAction, next: FraudAction) -> FraudAction {
    match (current, next) {
        (FraudAction::QuarantineAndStop, _) | (_, FraudAction::QuarantineAndStop) => {
            FraudAction::QuarantineAndStop
        }
        (FraudAction::BlockAttempt, _) | (_, FraudAction::BlockAttempt) => {
            FraudAction::BlockAttempt
        }
        (FraudAction::ManualReview, _) | (_, FraudAction::ManualReview) => {
            FraudAction::ManualReview
        }
        _ => FraudAction::Allow,
    }
}

/// Pure deterministic fraud & card-testing evaluator:
/// - Blocks verified seller self-purchases during pilot.
/// - Limits attempts & declines separately from dollars across global, group, seller, session, PM.
/// - Escalates bursts of distinct cards on one listing & repeated declines followed by success.
/// - Routes weak links (shared IP with unrelated seller) to review WITHOUT permanent ban!
#[allow(clippy::too_many_arguments)]
pub fn evaluate_attempt_fraud(
    candidate: &PaymentAttemptRecord,
    recent_attempts: &[PaymentAttemptRecord],
    thresholds: &VelocityThresholds,
    seller_owner_user_ids: &[String],
    seller_owner_emails_canonical: &[String],
    seller_shared_ip_hashes: &[String],
    seller_activated_at: Option<DateTime<Utc>>,
) -> FraudEvaluationResult {
    evaluate_attempt_fraud_slices(
        candidate,
        recent_attempts,
        &[],
        thresholds,
        seller_owner_user_ids,
        seller_owner_emails_canonical,
        seller_shared_ip_hashes,
        seller_activated_at,
    )
}

/// Zero-clone slice-pair variant directly accepting `VecDeque::as_slices()`.
#[allow(clippy::too_many_arguments)]
pub fn evaluate_attempt_fraud_slices(
    candidate: &PaymentAttemptRecord,
    recent_head: &[PaymentAttemptRecord],
    recent_tail: &[PaymentAttemptRecord],
    thresholds: &VelocityThresholds,
    seller_owner_user_ids: &[String],
    seller_owner_emails_canonical: &[String],
    seller_shared_ip_hashes: &[String],
    seller_activated_at: Option<DateTime<Utc>>,
) -> FraudEvaluationResult {
    let user_self_match = candidate
        .buyer_user_id
        .as_deref()
        .is_some_and(|u| seller_owner_user_ids.iter().any(|o| o == u));
    let email_self_match = candidate
        .buyer_email_canonical
        .as_deref()
        .is_some_and(|e| seller_owner_emails_canonical.iter().any(|o| o == e));
    if user_self_match || email_self_match {
        return FraudEvaluationResult {
            action: FraudAction::QuarantineAndStop,
            signals: vec!["verified_seller_self_purchase".to_string()],
            shared_ip_review_only: false,
        };
    }

    let mut signals = Vec::new();
    let mut action = FraudAction::Allow;
    let shared_ip_review_only = candidate
        .client_ip_hash
        .as_deref()
        .is_some_and(|h| seller_shared_ip_hashes.iter().any(|s| s == h));
    if shared_ip_review_only {
        signals.push("shared_network_weak_link_review".to_string());
        action = escalate_action(action, FraudAction::ManualReview);
    }

    let m =
        count_window_metrics_slices(candidate, recent_head, recent_tail, thresholds.window_secs);
    let checks: [(bool, &str, usize, FraudAction); 7] = [
        (
            thresholds.max_distinct_cards_per_listing_window > 0
                && m.listing_distinct_cards > thresholds.max_distinct_cards_per_listing_window,
            "card_testing_burst_listing",
            m.listing_distinct_cards,
            FraudAction::QuarantineAndStop,
        ),
        (
            thresholds.max_declines_per_seller_window > 0
                && m.seller_declines >= thresholds.max_declines_per_seller_window,
            "seller_decline_burst",
            m.seller_declines,
            FraudAction::QuarantineAndStop,
        ),
        (
            thresholds.max_declines_per_pm_window > 0
                && m.pm_declines >= thresholds.max_declines_per_pm_window,
            "payment_method_decline_burst",
            m.pm_declines,
            FraudAction::BlockAttempt,
        ),
        (
            thresholds.max_attempts_global_window > 0
                && m.global_attempts >= thresholds.max_attempts_global_window,
            "global_attempt_velocity_exceeded",
            m.global_attempts,
            FraudAction::BlockAttempt,
        ),
        (
            thresholds.max_attempts_per_seller_window > 0
                && m.seller_attempts >= thresholds.max_attempts_per_seller_window,
            "seller_attempt_velocity_exceeded",
            m.seller_attempts,
            FraudAction::BlockAttempt,
        ),
        (
            thresholds.max_attempts_per_group_window > 0
                && m.group_attempts >= thresholds.max_attempts_per_group_window,
            "linked_group_attempt_velocity_exceeded",
            m.group_attempts,
            FraudAction::BlockAttempt,
        ),
        (
            thresholds.max_attempts_per_session_window > 0
                && m.session_attempts >= thresholds.max_attempts_per_session_window,
            "session_attempt_velocity_exceeded",
            m.session_attempts,
            FraudAction::BlockAttempt,
        ),
    ];
    for (triggered, label, val, next_act) in checks {
        if triggered {
            signals.push(format!("{label}:{val}"));
            action = escalate_action(action, next_act);
        }
    }

    if thresholds.rapid_sale_after_activation_secs > 0 {
        if let Some(act_at) = seller_activated_at {
            let age_secs = candidate
                .occurred_at
                .signed_duration_since(act_at)
                .num_seconds();
            if (0..=thresholds.rapid_sale_after_activation_secs).contains(&age_secs) {
                signals.push(format!("immediate_sale_after_activation:{age_secs}s"));
                action = escalate_action(action, FraudAction::ManualReview);
            }
        }
    }

    FraudEvaluationResult {
        action,
        signals,
        shared_ip_review_only,
    }
}

/// Durable raw webhook receipt persisted BEFORE processing/acknowledgment.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DurableWebhookLogRecord {
    pub event_id: String,
    pub provider: String,
    pub tenant_id: Option<String>,
    pub account_id: Option<String>,
    pub event_type: String,
    pub payload_sha256: String,
    pub raw_payload_json: String,
    pub received_at: DateTime<Utc>,
    pub processed: bool,
    pub effect_summary: Option<String>,
}

/// Payment observed from provider webhook/reconciliation with no corresponding local order.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UnmatchedPaymentRecord {
    pub record_id: String,
    pub provider_event_id: String,
    pub tenant_id: Option<String>,
    pub account_id: Option<String>,
    pub provider_ref: String,
    pub amount_minor: i64,
    pub currency: CurrencyCode,
    pub observed_at: DateTime<Utc>,
    pub notes: String,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PayoutAttribution {
    #[default]
    Unknown,
    HeldOnConnect,
    InTransit,
    PaidOut,
}

impl PayoutAttribution {
    #[inline]
    pub const fn as_key_str(self) -> &'static str {
        match self {
            Self::Unknown => "unknown",
            Self::HeldOnConnect => "heldonconnect",
            Self::InTransit => "intransit",
            Self::PaidOut => "paidout",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CaseAdjustmentKind {
    Refund,
    TransferReversal,
    DisputeOpened,
    DisputeWon,
    DisputeLost,
    PlatformBalanceDebit,
    PlatformFee,
    RecoveryCredit,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CaseAdjustmentStatus {
    Pending,
    Succeeded,
    Failed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CaseAdjustmentRecord {
    pub adjustment_id: String,
    pub kind: CaseAdjustmentKind,
    pub status: CaseAdjustmentStatus,
    pub amount_minor: i64,
    pub currency: CurrencyCode,
    pub provider_ref: Option<String>,
    pub dispute_deadline_utc: Option<DateTime<Utc>>,
    pub occurred_at: DateTime<Utc>,
    pub notes: String,
}

/// One restricted per-charge incident case record (Phase 3 & Executive Order Article II).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaymentIncidentCase {
    pub case_id: String,
    pub created_at_utc: DateTime<Utc>,
    pub charge_at_utc: DateTime<Utc>,
    pub tenant_id: String,
    pub listing_id: Option<String>,
    pub connected_account_ref: Option<String>,
    pub charge_type: ConnectChargeMode,
    pub payment_intent_ref: String,
    pub charge_ref: Option<String>,
    pub transfer_ref: Option<String>,
    pub payout_attribution: PayoutAttribution,
    pub currency: CurrencyCode,
    /// Unique captured principal for THIS charge (counted ONCE; never add transfer or payout to this).
    pub gross_captured_minor: i64,
    /// Movement-only: transferred to connected account.
    pub transferred_minor: i64,
    /// Movement-only: paid out from connected account.
    pub paid_out_minor: i64,
    pub balance_transaction_ids: Vec<String>,
    pub adjustments: Vec<CaseAdjustmentRecord>,
    pub dispute_id: Option<String>,
    pub dispute_deadline_utc: Option<DateTime<Utc>>,
    pub owner: String,
    pub next_action: String,
    pub updated_at_utc: DateTime<Utc>,
}

impl PaymentIncidentCase {
    pub fn succeeded_refunds_minor(&self) -> i64 {
        self.adjustments
            .iter()
            .filter(|a| {
                a.kind == CaseAdjustmentKind::Refund && a.status == CaseAdjustmentStatus::Succeeded
            })
            .map(|a| a.amount_minor)
            .fold(0i64, i64::saturating_add)
    }

    pub fn succeeded_reversals_minor(&self) -> i64 {
        self.adjustments
            .iter()
            .filter(|a| {
                a.kind == CaseAdjustmentKind::TransferReversal
                    && a.status == CaseAdjustmentStatus::Succeeded
            })
            .map(|a| a.amount_minor)
            .fold(0i64, i64::saturating_add)
    }

    pub fn failed_reversals_minor(&self) -> i64 {
        self.adjustments
            .iter()
            .filter(|a| {
                a.kind == CaseAdjustmentKind::TransferReversal
                    && a.status == CaseAdjustmentStatus::Failed
            })
            .map(|a| a.amount_minor)
            .fold(0i64, i64::saturating_add)
    }

    pub fn fees_minor(&self) -> i64 {
        self.adjustments
            .iter()
            .filter(|a| {
                a.kind == CaseAdjustmentKind::PlatformFee
                    && a.status == CaseAdjustmentStatus::Succeeded
            })
            .map(|a| a.amount_minor)
            .fold(0i64, i64::saturating_add)
    }

    pub fn posted_platform_debits_minor(&self) -> i64 {
        self.adjustments
            .iter()
            .filter(|a| {
                a.kind == CaseAdjustmentKind::PlatformBalanceDebit
                    && a.status == CaseAdjustmentStatus::Succeeded
            })
            .map(|a| a.amount_minor)
            .fold(0i64, i64::saturating_add)
    }

    pub fn confirmed_recoveries_minor(&self) -> i64 {
        self.adjustments
            .iter()
            .filter(|a| {
                matches!(
                    a.kind,
                    CaseAdjustmentKind::TransferReversal | CaseAdjustmentKind::RecoveryCredit
                ) && a.status == CaseAdjustmentStatus::Succeeded
            })
            .map(|a| a.amount_minor)
            .fold(0i64, i64::saturating_add)
    }

    pub fn open_dispute_minor(&self) -> i64 {
        let closed = self.adjustments.iter().any(|a| {
            matches!(
                a.kind,
                CaseAdjustmentKind::DisputeWon | CaseAdjustmentKind::DisputeLost
            ) && a.status == CaseAdjustmentStatus::Succeeded
        });
        if closed {
            return 0;
        }
        self.adjustments
            .iter()
            .filter(|a| a.kind == CaseAdjustmentKind::DisputeOpened)
            .map(|a| a.amount_minor)
            .max()
            .unwrap_or(0)
    }

    /// Remaining unrecovered principal exposure on this charge (never double-counted).
    pub fn unrecovered_principal_minor(&self) -> i64 {
        let obligations = self
            .succeeded_refunds_minor()
            .saturating_add(self.open_dispute_minor())
            .min(self.gross_captured_minor);
        obligations
            .saturating_sub(self.confirmed_recoveries_minor())
            .max(0)
    }
}

/// Executive reconciliation summary strictly separating gross capture, funds movement, debits,
/// fees, confirmed recoveries, and remaining contingent risk (ZERO triple-counting).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IncidentReconciliationSummary {
    pub unique_charge_cases: usize,
    pub reported_gross_minor: i64,
    pub reconciled_gross_captured_minor: i64,
    pub variance_vs_reported_minor: i64,
    pub seller_transferred_movement_minor: i64,
    pub seller_paid_out_movement_minor: i64,
    pub succeeded_refunds_minor: i64,
    pub succeeded_reversals_minor: i64,
    pub failed_reversals_minor: i64,
    pub open_disputes_count: usize,
    pub open_disputes_minor: i64,
    pub earliest_dispute_deadline_utc: Option<DateTime<Utc>>,
    pub actual_posted_platform_debits_minor: i64,
    pub fees_minor: i64,
    pub confirmed_recoveries_minor: i64,
    pub unrecovered_exposure_minor: i64,
    pub net_posted_impact_minor: i64,
    pub payout_attribution_breakdown: BTreeMap<String, i64>,
}

/// Pure non-double-counting incident ledger reconciliation across unique per-charge cases.
pub fn reconcile_incident_cases(
    cases: &[PaymentIncidentCase],
    reported_gross_minor: i64,
) -> IncidentReconciliationSummary {
    let mut seen_intents: BTreeSet<&str> = BTreeSet::new();
    let mut gross_captured = 0i64;
    let mut transferred = 0i64;
    let mut paid_out = 0i64;
    let mut refunds = 0i64;
    let mut reversals_ok = 0i64;
    let mut reversals_failed = 0i64;
    let mut open_disputes_count = 0usize;
    let mut open_disputes_minor = 0i64;
    let mut earliest_deadline: Option<DateTime<Utc>> = None;
    let mut posted_debits = 0i64;
    let mut fees = 0i64;
    let mut recoveries = 0i64;
    let mut unrecovered = 0i64;
    let mut payout_breakdown: BTreeMap<String, i64> = BTreeMap::new();

    for c in cases {
        if !seen_intents.insert(c.payment_intent_ref.as_str()) {
            continue;
        }
        gross_captured = gross_captured.saturating_add(c.gross_captured_minor.max(0));
        transferred = transferred.saturating_add(c.transferred_minor.max(0));
        paid_out = paid_out.saturating_add(c.paid_out_minor.max(0));

        // Single fused pass over adjustments (eliminates 8-10 repeated linear scans per case).
        let mut c_refunds = 0i64;
        let mut c_rev_ok = 0i64;
        let mut c_rev_fail = 0i64;
        let mut c_debits = 0i64;
        let mut c_fees = 0i64;
        let mut c_recoveries = 0i64;
        let mut c_dispute_closed = false;
        let mut c_dispute_open_max = 0i64;

        for a in &c.adjustments {
            match (a.kind, a.status) {
                (CaseAdjustmentKind::Refund, CaseAdjustmentStatus::Succeeded) => {
                    c_refunds = c_refunds.saturating_add(a.amount_minor);
                }
                (CaseAdjustmentKind::TransferReversal, CaseAdjustmentStatus::Succeeded) => {
                    c_rev_ok = c_rev_ok.saturating_add(a.amount_minor);
                    c_recoveries = c_recoveries.saturating_add(a.amount_minor);
                }
                (CaseAdjustmentKind::TransferReversal, CaseAdjustmentStatus::Failed) => {
                    c_rev_fail = c_rev_fail.saturating_add(a.amount_minor);
                }
                (CaseAdjustmentKind::RecoveryCredit, CaseAdjustmentStatus::Succeeded) => {
                    c_recoveries = c_recoveries.saturating_add(a.amount_minor);
                }
                (CaseAdjustmentKind::PlatformBalanceDebit, CaseAdjustmentStatus::Succeeded) => {
                    c_debits = c_debits.saturating_add(a.amount_minor);
                }
                (CaseAdjustmentKind::PlatformFee, CaseAdjustmentStatus::Succeeded) => {
                    c_fees = c_fees.saturating_add(a.amount_minor);
                }
                (
                    CaseAdjustmentKind::DisputeWon | CaseAdjustmentKind::DisputeLost,
                    CaseAdjustmentStatus::Succeeded,
                ) => {
                    c_dispute_closed = true;
                }
                (CaseAdjustmentKind::DisputeOpened, _) => {
                    c_dispute_open_max = c_dispute_open_max.max(a.amount_minor);
                }
                _ => {}
            }
        }
        let disp = if c_dispute_closed {
            0
        } else {
            c_dispute_open_max
        };
        let c_unrecovered = c_refunds
            .saturating_add(disp)
            .min(c.gross_captured_minor)
            .saturating_sub(c_recoveries)
            .max(0);

        refunds = refunds.saturating_add(c_refunds);
        reversals_ok = reversals_ok.saturating_add(c_rev_ok);
        reversals_failed = reversals_failed.saturating_add(c_rev_fail);
        if disp > 0 {
            open_disputes_count += 1;
            open_disputes_minor = open_disputes_minor.saturating_add(disp);
            if let Some(dl) = c.dispute_deadline_utc {
                earliest_deadline = Some(match earliest_deadline {
                    Some(cur) => cur.min(dl),
                    None => dl,
                });
            }
        }
        posted_debits = posted_debits.saturating_add(c_debits);
        fees = fees.saturating_add(c_fees);
        recoveries = recoveries.saturating_add(c_recoveries);
        unrecovered = unrecovered.saturating_add(c_unrecovered);
        let key = c.payout_attribution.as_key_str();
        if let Some(slot) = payout_breakdown.get_mut(key) {
            *slot += c.gross_captured_minor.max(0);
        } else {
            payout_breakdown.insert(key.to_string(), c.gross_captured_minor.max(0));
        }
    }

    let net_posted = posted_debits
        .saturating_add(fees)
        .saturating_sub(recoveries);

    IncidentReconciliationSummary {
        unique_charge_cases: seen_intents.len(),
        reported_gross_minor,
        reconciled_gross_captured_minor: gross_captured,
        variance_vs_reported_minor: gross_captured.saturating_sub(reported_gross_minor),
        seller_transferred_movement_minor: transferred,
        seller_paid_out_movement_minor: paid_out,
        succeeded_refunds_minor: refunds,
        succeeded_reversals_minor: reversals_ok,
        failed_reversals_minor: reversals_failed,
        open_disputes_count,
        open_disputes_minor,
        earliest_dispute_deadline_utc: earliest_deadline,
        actual_posted_platform_debits_minor: posted_debits,
        fees_minor: fees,
        confirmed_recoveries_minor: recoveries,
        unrecovered_exposure_minor: unrecovered,
        net_posted_impact_minor: net_posted,
        payout_attribution_breakdown: payout_breakdown,
    }
}
