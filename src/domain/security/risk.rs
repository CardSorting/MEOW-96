// [LAYER: DOMAIN]
//! Deterministic Multi-Tenant Commerce Risk & Payout Underwriting Engine (0% AI, 0% I/O).
//! Hyper-distilled from GALXAI's `connect_risk` scoring pillars into a pure integer rules engine.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::tenant::TenantStatus;
use crate::plumbing::crypto::sha256_hex;

pub const RISK_BLOCK_THRESHOLD: u32 = 70;
pub const RISK_REVIEW_THRESHOLD: u32 = 45;
pub const RISK_MONITOR_THRESHOLD: u32 = 20;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RiskDecision {
    Allow,
    Monitor,
    ManualReview,
    Block,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RiskOverrideAction {
    AllowOverride,
    ForceBlock,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RiskFinding {
    pub code: String,
    pub severity: String,
    pub weight: u32,
    pub hard_block: bool,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RiskOverrideRecord {
    pub tenant_id: String,
    pub action: RiskOverrideAction,
    pub reason: String,
    pub actor_id: String,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MerchantRiskInput {
    pub tenant_id: String,
    pub tenant_status: TenantStatus,
    pub total_orders: usize,
    pub refund_rate_bps: i64,
    pub open_exceptions_count: usize,
    pub dead_letter_outbox_count: usize,
    pub connect_payouts_enabled: bool,
    pub active_override: Option<RiskOverrideRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MerchantRiskAssessment {
    pub tenant_id: String,
    pub score: u32,
    pub decision: RiskDecision,
    pub hard_blocked: bool,
    pub override_applied: Option<RiskOverrideAction>,
    pub findings: Vec<RiskFinding>,
    pub evidence_sha256: String,
    pub evaluated_at: DateTime<Utc>,
}

fn collect_risk_findings(input: &MerchantRiskInput) -> Vec<RiskFinding> {
    let mut findings = Vec::new();
    if input.tenant_status != TenantStatus::Active {
        let hard = matches!(
            input.tenant_status,
            TenantStatus::Quarantined | TenantStatus::Suspended
        );
        findings.push(RiskFinding {
            code: "tenant_lifecycle_non_active".to_string(),
            severity: if hard { "critical" } else { "high" }.to_string(),
            weight: if hard { 100 } else { 35 },
            hard_block: hard,
            summary: format!(
                "Tenant status is {:?}; active standing required",
                input.tenant_status
            ),
        });
    }
    if input.total_orders > 0 && input.refund_rate_bps >= 3_000 {
        findings.push(RiskFinding {
            code: "excessive_refund_rate".to_string(),
            severity: "critical".to_string(),
            weight: 75,
            hard_block: true,
            summary: format!(
                "Refund rate {} bps exceeds 30% hard ceiling",
                input.refund_rate_bps
            ),
        });
    } else if input.total_orders > 0 && input.refund_rate_bps >= 1_500 {
        findings.push(RiskFinding {
            code: "elevated_refund_rate".to_string(),
            severity: "high".to_string(),
            weight: 45,
            hard_block: false,
            summary: format!(
                "Refund rate {} bps exceeds 15% review threshold",
                input.refund_rate_bps
            ),
        });
    }
    if input.open_exceptions_count >= 5 {
        findings.push(RiskFinding {
            code: "open_ops_exceptions_backlog".to_string(),
            severity: "medium".to_string(),
            weight: 25,
            hard_block: false,
            summary: format!(
                "{} unresolved operational exceptions",
                input.open_exceptions_count
            ),
        });
    }
    if input.dead_letter_outbox_count > 0 {
        findings.push(RiskFinding {
            code: "outbox_dead_letter_backlog".to_string(),
            severity: "medium".to_string(),
            weight: 20,
            hard_block: false,
            summary: format!(
                "{} dead-lettered commerce events",
                input.dead_letter_outbox_count
            ),
        });
    }
    if !input.connect_payouts_enabled {
        findings.push(RiskFinding {
            code: "connect_payouts_disabled".to_string(),
            severity: "high".to_string(),
            weight: 45,
            hard_block: false,
            summary: "Connect payouts are currently disabled on billing profile".to_string(),
        });
    }
    findings
}

/// Pure deterministic risk assessment with optional PlatformAdmin override and SHA-256 seal.
pub fn evaluate_merchant_risk(input: &MerchantRiskInput) -> MerchantRiskAssessment {
    let findings = collect_risk_findings(input);
    let score: u32 = findings
        .iter()
        .map(|f| f.weight)
        .fold(0u32, u32::saturating_add)
        .min(100);
    let hard_blocked = findings.iter().any(|f| f.hard_block);
    let base_decision = if hard_blocked || score >= RISK_BLOCK_THRESHOLD {
        RiskDecision::Block
    } else if score >= RISK_REVIEW_THRESHOLD {
        RiskDecision::ManualReview
    } else if score >= RISK_MONITOR_THRESHOLD {
        RiskDecision::Monitor
    } else {
        RiskDecision::Allow
    };

    let (decision, override_applied) = match input.active_override.as_ref() {
        Some(ov) if ov.action == RiskOverrideAction::ForceBlock => {
            (RiskDecision::Block, Some(ov.action))
        }
        Some(ov) if ov.action == RiskOverrideAction::AllowOverride => {
            (RiskDecision::Allow, Some(ov.action))
        }
        _ => (base_decision, None),
    };

    let canonical = format!(
        "{}|{}|{:?}|{}|{}|{}",
        input.tenant_id,
        score,
        decision,
        input.refund_rate_bps,
        input.open_exceptions_count,
        input.dead_letter_outbox_count
    );
    MerchantRiskAssessment {
        tenant_id: input.tenant_id.clone(),
        score,
        decision,
        hard_blocked,
        override_applied,
        findings,
        evidence_sha256: sha256_hex(canonical.as_bytes()),
        evaluated_at: Utc::now(),
    }
}
