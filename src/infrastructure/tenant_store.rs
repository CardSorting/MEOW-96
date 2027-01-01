// [LAYER: INFRASTRUCTURE]
//! Multi-Tenant Registry, Slug Index, `[u8; 32]` Zero-Alloc Token Principal Map
//! with Privilege-Preserving Deterministic FIFO Eviction, and Quarantine Lifecycle Adapter.

use std::collections::{HashMap, VecDeque};

use chrono::Utc;

use crate::domain::interfaces::{
    CommerceError, DeploymentInstallationState, ITenantStore, Principal, Tenant, TenantRole,
    TenantStatus,
};
use crate::plumbing::crypto::sha256_bytes;
use crate::plumbing::sync::SharedState;

#[derive(Debug, Default)]
struct TenantState {
    by_id: HashMap<String, Tenant>,
    by_slug: HashMap<String, String>,
    /// Keyed by raw 32-byte SHA-256 digest (`0` hex String allocations on `resolve_token`).
    tokens: HashMap<[u8; 32], Principal>,
    token_order: VecDeque<[u8; 32]>,
    deployment: Option<DeploymentInstallationState>,
}

/// Thread-safe, bounded multi-tenant registry implementing `ITenantStore`.
#[derive(Debug, Clone, Default)]
pub struct TenantRegistryStore {
    state: SharedState<TenantState>,
}

impl TenantRegistryStore {
    pub const MAX_TENANTS: usize = 4_096;
    pub const MAX_TOKENS: usize = 32_768;

    pub fn new() -> Self {
        Self::default()
    }
}

impl ITenantStore for TenantRegistryStore {
    fn create_tenant(&self, mut tenant: Tenant) -> Result<Tenant, CommerceError> {
        let tid = tenant.tenant_id.trim().to_string();
        let slug = tenant.slug.trim().to_ascii_lowercase();
        if tid.is_empty() || slug.is_empty() {
            return Err(CommerceError::BadRequest(
                "tenant_id and slug must be non-empty".to_string(),
            ));
        }
        tenant.tenant_id = tid.clone();
        tenant.slug = slug.clone();

        let mut guard = self.state.write();
        if guard.by_id.len() >= Self::MAX_TENANTS {
            return Err(CommerceError::Overloaded {
                retry_after_secs: 5,
                message: "tenant registry capacity reached".to_string(),
            });
        }
        if guard.by_id.contains_key(&tid) {
            return Err(CommerceError::Conflict(format!(
                "tenant '{tid}' already exists"
            )));
        }
        if guard.by_slug.contains_key(&slug) {
            return Err(CommerceError::Conflict(format!(
                "tenant slug '{slug}' already registered"
            )));
        }
        guard.by_slug.insert(slug, tid.clone());
        guard.by_id.insert(tid, tenant.clone());
        Ok(tenant)
    }

    fn get_tenant(&self, tenant_id: &str) -> Result<Tenant, CommerceError> {
        self.state
            .read()
            .by_id
            .get(tenant_id)
            .cloned()
            .ok_or_else(|| CommerceError::NotFound(format!("tenant '{tenant_id}' not found")))
    }

    fn get_tenant_by_slug(&self, slug: &str) -> Result<Tenant, CommerceError> {
        let trimmed = slug.trim();
        let guard = self.state.read();
        let tid = if !trimmed.bytes().any(|b| b.is_ascii_uppercase()) {
            guard.by_slug.get(trimmed).ok_or_else(|| {
                CommerceError::NotFound(format!("store slug '{trimmed}' not found"))
            })?
        } else {
            let norm = trimmed.to_ascii_lowercase();
            guard
                .by_slug
                .get(&norm)
                .ok_or_else(|| CommerceError::NotFound(format!("store slug '{norm}' not found")))?
        };
        guard
            .by_id
            .get(tid)
            .cloned()
            .ok_or_else(|| CommerceError::NotFound(format!("tenant '{tid}' not found")))
    }

    fn list_tenants(&self) -> Vec<Tenant> {
        let guard = self.state.read();
        let mut out: Vec<Tenant> = guard.by_id.values().cloned().collect();
        out.sort_by(|a, b| a.tenant_id.cmp(&b.tenant_id));
        out
    }

    fn set_tenant_status(
        &self,
        tenant_id: &str,
        status: TenantStatus,
        reason: Option<String>,
    ) -> Result<Tenant, CommerceError> {
        let mut guard = self.state.write();
        let tenant = guard
            .by_id
            .get_mut(tenant_id)
            .ok_or_else(|| CommerceError::NotFound(format!("tenant '{tenant_id}' not found")))?;
        tenant.status = status;
        tenant.quarantine_reason = reason;
        tenant.updated_at = Utc::now();
        Ok(tenant.clone())
    }

    fn register_token(&self, token: &str, principal: Principal) {
        let token_digest = sha256_bytes(token.as_bytes());
        let mut guard = self.state.write();
        if let Some(existing) = guard.tokens.get_mut(&token_digest) {
            *existing = principal;
            return;
        }
        if guard.tokens.len() >= Self::MAX_TOKENS {
            // Deterministic FIFO eviction prioritizing unprivileged tokens over PlatformAdmin/TenantOwner.
            let mut spins = 0usize;
            let limit = guard.token_order.len();
            while guard.tokens.len() >= Self::MAX_TOKENS && spins < limit {
                let Some(cand) = guard.token_order.pop_front() else {
                    break;
                };
                let is_privileged = guard.tokens.get(&cand).is_some_and(|p| {
                    matches!(p.role, TenantRole::PlatformAdmin | TenantRole::TenantOwner)
                });
                if is_privileged {
                    guard.token_order.push_back(cand);
                    spins += 1;
                } else {
                    guard.tokens.remove(&cand);
                }
            }
            if guard.tokens.len() >= Self::MAX_TOKENS {
                if let Some(cand) = guard.token_order.pop_front() {
                    guard.tokens.remove(&cand);
                }
            }
        }
        guard.token_order.push_back(token_digest);
        guard.tokens.insert(token_digest, principal);
    }

    #[inline]
    fn resolve_token(&self, token: &str) -> Option<Principal> {
        let token_digest = sha256_bytes(token.as_bytes());
        self.state.read().tokens.get(&token_digest).cloned()
    }

    fn get_deployment_state(&self) -> Option<DeploymentInstallationState> {
        self.state.read().deployment.clone()
    }

    fn save_deployment_state(
        &self,
        state: DeploymentInstallationState,
    ) -> Result<DeploymentInstallationState, CommerceError> {
        self.state.write().deployment = Some(state.clone());
        Ok(state)
    }
}
