// [LAYER: INFRASTRUCTURE]
//! Native in-process MEOW-JOY Rust library adapter implementing `IGovernanceAuditor`.
//! In `constrained` / `micro-edge` builds (`--no-default-features`), the heavy OXC/Rayon
//! static analyzer is stripped out and callers receive an explicit offload error.

use crate::domain::interfaces::{CommerceError, IGovernanceAuditor};

/// Native MEOW-JOY governance auditor (or constrained offload stub when `governance-auditor` is disabled).
#[derive(Debug, Clone, Default)]
pub struct MeowJoyAuditor;

impl MeowJoyAuditor {
    pub fn new() -> Self {
        Self
    }
}

#[cfg(feature = "governance-auditor")]
impl IGovernanceAuditor for MeowJoyAuditor {
    fn engine_version(&self) -> &'static str {
        meow_joy::engine_version()
    }

    fn workspace_doctor_json(&self, root_dir: &str) -> Result<serde_json::Value, CommerceError> {
        let report = meow_joy::workspace_doctor(root_dir, None, None, true)
            .map_err(CommerceError::Internal)?;
        serde_json::to_value(report).map_err(|e| CommerceError::Internal(e.to_string()))
    }

    fn audit_zenith_json(&self, root_dir: &str) -> Result<serde_json::Value, CommerceError> {
        let opts = meow_joy::domain::models::AuditOptions {
            theme: Some(meow_joy::domain::models::Theme::Zenith),
            ..meow_joy::domain::models::AuditOptions::default()
        };
        let report = meow_joy::audit_project(root_dir, &opts).map_err(CommerceError::Internal)?;
        serde_json::to_value(report).map_err(|e| CommerceError::Internal(e.to_string()))
    }

    fn trust_scan_json(&self, root_dir: &str) -> Result<serde_json::Value, CommerceError> {
        let report = meow_joy::trust_scan(
            root_dir,
            meow_joy::domain::trust_models::TrustMode::FullAudit,
            &[],
            false,
            None,
            None,
        )
        .map_err(CommerceError::Internal)?;
        serde_json::to_value(report).map_err(|e| CommerceError::Internal(e.to_string()))
    }

    fn docs_check_json(&self, root_dir: &str) -> Result<serde_json::Value, CommerceError> {
        let report = meow_joy::docs_check(root_dir, None).map_err(CommerceError::Internal)?;
        serde_json::to_value(report).map_err(|e| CommerceError::Internal(e.to_string()))
    }
}

#[cfg(not(feature = "governance-auditor"))]
impl IGovernanceAuditor for MeowJoyAuditor {
    fn engine_version(&self) -> &'static str {
        "meow-joy-constrained-offload"
    }

    fn workspace_doctor_json(&self, _root_dir: &str) -> Result<serde_json::Value, CommerceError> {
        Err(CommerceError::Internal(
            "GOVERNANCE_OFFLOAD_REQUIRED: governance-auditor feature disabled in constrained/micro-edge build".to_string(),
        ))
    }

    fn audit_zenith_json(&self, _root_dir: &str) -> Result<serde_json::Value, CommerceError> {
        Err(CommerceError::Internal(
            "GOVERNANCE_OFFLOAD_REQUIRED: governance-auditor feature disabled in constrained/micro-edge build".to_string(),
        ))
    }

    fn trust_scan_json(&self, _root_dir: &str) -> Result<serde_json::Value, CommerceError> {
        Err(CommerceError::Internal(
            "GOVERNANCE_OFFLOAD_REQUIRED: governance-auditor feature disabled in constrained/micro-edge build".to_string(),
        ))
    }

    fn docs_check_json(&self, _root_dir: &str) -> Result<serde_json::Value, CommerceError> {
        Err(CommerceError::Internal(
            "GOVERNANCE_OFFLOAD_REQUIRED: governance-auditor feature disabled in constrained/micro-edge build".to_string(),
        ))
    }
}
