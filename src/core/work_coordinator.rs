// [LAYER: CORE]
//! Fenced Endpoint Work Coordinator (`EndpointWorkCoordinator`):
//! - Monotonic `generation` + cryptographic `fencing_token` per idempotent work key
//! - Bounded verified-receipt replay cache (prevents duplicate charges or order creation)
//! - Explicit `ExternalMutating -> UncertainCompletion` protection (blocks blind retries after timeout)
//! - Tamper-evident SHA-256 hash-chained `EndpointWorkAuditEvent` ring.

use std::collections::{HashMap, VecDeque};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;

use parking_lot::Mutex;
use sha2::{Digest, Sha256};

use crate::domain::workload::{
    EndpointWorkAuditEvent, EndpointWorkReconciliation, EndpointWorkState, SideEffectClass,
    WorkloadLane, ENDPOINT_WORK_AUDIT_GENESIS_HASH, MAX_ENDPOINT_WORK_AUDIT_EVENTS,
};
use crate::plumbing::adaptive_math::compute_audit_chain_hash;
use crate::plumbing::crypto::{encode_hex_32, fmt_u64_stack, sha256_hex};
use crate::plumbing::now_ms;

const MAX_VERIFIED_RECEIPTS: usize = 2_048;
const VERIFIED_RECEIPT_TTL_MS: u64 = 15 * 60 * 1_000;
const MAX_UNCERTAIN_ENTRIES: usize = 512;
const MAX_GENERATIONS: usize = 16_384;

#[derive(Debug, Clone)]
pub struct EndpointWorkClaim {
    pub work_key: String,
    pub lane: WorkloadLane,
    pub tenant_id: String,
    pub side_effect_class: SideEffectClass,
    pub generation: u64,
    pub fencing_token: String,
    pub claimed_at_ms: u64,
}

#[derive(Debug, Clone)]
pub struct VerifiedWorkReceipt {
    pub work_key: String,
    pub lane: WorkloadLane,
    pub generation: u64,
    pub status_code: u16,
    pub body_json: String,
    pub payload_sha256: String,
    pub verified_at_ms: u64,
    pub expires_at_ms: u64,
}

#[derive(Debug, Clone)]
pub struct UncertainWorkEntry {
    pub work_key: String,
    pub lane: WorkloadLane,
    pub tenant_id: String,
    pub generation: u64,
    pub reason: String,
    pub recorded_at_ms: u64,
}

#[derive(Debug, Clone)]
pub enum BeginWorkDecision {
    Claimed(EndpointWorkClaim),
    Replay(Arc<VerifiedWorkReceipt>),
    UncertainNeedsReconcile(UncertainWorkEntry),
}

struct ActiveClaim {
    generation: u64,
    fencing_token: String,
}

struct CoordinatorInner {
    active_claims: HashMap<String, ActiveClaim>,
    generations: HashMap<String, u64>,
    generations_order: VecDeque<String>,
    verified: HashMap<String, Arc<VerifiedWorkReceipt>>,
    verified_order: VecDeque<(String, u64)>,
    uncertain: HashMap<String, UncertainWorkEntry>,
    uncertain_order: VecDeque<(String, u64)>,
    audit: VecDeque<EndpointWorkAuditEvent>,
    audit_next_seq: u64,
    audit_anchor_hash: String,
    audit_head_hash: String,
    claims_total: u64,
    verified_total: u64,
    replayed_total: u64,
    stale_commits_rejected: u64,
    uncertain_total: u64,
    uncertain_reconciled_total: u64,
}

impl Default for CoordinatorInner {
    fn default() -> Self {
        Self {
            active_claims: HashMap::new(),
            generations: HashMap::new(),
            generations_order: VecDeque::new(),
            verified: HashMap::new(),
            verified_order: VecDeque::new(),
            uncertain: HashMap::new(),
            uncertain_order: VecDeque::new(),
            audit: VecDeque::with_capacity(MAX_ENDPOINT_WORK_AUDIT_EVENTS),
            audit_next_seq: 1,
            audit_anchor_hash: ENDPOINT_WORK_AUDIT_GENESIS_HASH.to_string(),
            audit_head_hash: ENDPOINT_WORK_AUDIT_GENESIS_HASH.to_string(),
            claims_total: 0,
            verified_total: 0,
            replayed_total: 0,
            stale_commits_rejected: 0,
            uncertain_total: 0,
            uncertain_reconciled_total: 0,
        }
    }
}

fn stream_fencing_token(work_key: &str, generation: u64, fseq: u64) -> String {
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 20];
    hasher.update(work_key.as_bytes());
    hasher.update(b":");
    hasher.update(fmt_u64_stack(generation, &mut buf));
    hasher.update(b":");
    hasher.update(fmt_u64_stack(fseq, &mut buf));
    let digest: [u8; 32] = hasher.finalize().into();
    let hex = encode_hex_32(&digest);
    String::from_utf8(hex.to_vec()).expect("valid ascii hex")
}

impl CoordinatorInner {
    fn bump_generation_bounded(&mut self, work_key: &str) -> u64 {
        if let Some(g) = self.generations.get_mut(work_key) {
            *g = g.saturating_add(1);
            return *g;
        }
        // Evict oldest inactive generation keys so `generations` stays strictly bounded (`MAX_GENERATIONS`).
        let mut spins = 0usize;
        while self.generations.len() >= MAX_GENERATIONS && spins < self.generations_order.len() {
            let Some(old_key) = self.generations_order.pop_front() else {
                break;
            };
            if self.active_claims.contains_key(&old_key) || self.uncertain.contains_key(&old_key) {
                self.generations_order.push_back(old_key);
                spins += 1;
            } else {
                self.generations.remove(&old_key);
                break;
            }
        }
        self.generations_order.push_back(work_key.to_string());
        self.generations.insert(work_key.to_string(), 1);
        1
    }

    fn insert_verified_bounded(
        &mut self,
        work_key: String,
        generation: u64,
        receipt: Arc<VerifiedWorkReceipt>,
    ) {
        while self.verified.len() >= MAX_VERIFIED_RECEIPTS {
            let Some((old_key, old_gen)) = self.verified_order.pop_front() else {
                break;
            };
            if self
                .verified
                .get(&old_key)
                .is_some_and(|r| r.generation == old_gen)
            {
                self.verified.remove(&old_key);
            }
        }
        if self.verified_order.len() > MAX_VERIFIED_RECEIPTS.saturating_mul(2) {
            let verified = &self.verified;
            self.verified_order
                .retain(|(k, g)| verified.get(k).is_some_and(|r| r.generation == *g));
        }
        self.verified.insert(work_key.clone(), receipt);
        self.verified_order.push_back((work_key, generation));
    }
    fn append_audit(
        &mut self,
        lane: WorkloadLane,
        work_key: &str,
        action: &str,
        generation: u64,
        state: EndpointWorkState,
        detail: impl Into<String>,
    ) {
        let at_ms = now_ms();
        let detail_str: String = detail.into().chars().take(160).collect();
        let seq = self.audit_next_seq;
        let prev = self.audit_head_hash.clone();
        let hash = compute_audit_chain_hash(
            &prev,
            seq,
            at_ms,
            lane.as_str(),
            work_key,
            action,
            generation,
            state.as_str(),
            &detail_str,
        );
        self.audit_next_seq = self.audit_next_seq.saturating_add(1);
        self.audit_head_hash = hash.clone();
        if self.audit.len() >= MAX_ENDPOINT_WORK_AUDIT_EVENTS {
            if let Some(evicted) = self.audit.pop_front() {
                self.audit_anchor_hash = evicted.chain_hash;
            }
        }
        self.audit.push_back(EndpointWorkAuditEvent {
            seq,
            at_ms,
            lane,
            work_key: work_key.to_string(),
            action: action.to_string(),
            generation,
            state,
            detail: detail_str,
            prev_hash: prev,
            chain_hash: hash,
        });
    }
}

#[derive(Clone, Default)]
pub struct EndpointWorkCoordinator {
    inner: Arc<Mutex<CoordinatorInner>>,
    fence_seq: Arc<AtomicU64>,
}

impl EndpointWorkCoordinator {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn begin(
        &self,
        lane: WorkloadLane,
        tenant_id: &str,
        work_key: &str,
        side_effect_class: SideEffectClass,
    ) -> BeginWorkDecision {
        let now = now_ms();
        let mut st = self.inner.lock();

        if let Some(receipt) = st.verified.get(work_key).cloned() {
            if now < receipt.expires_at_ms {
                st.replayed_total = st.replayed_total.saturating_add(1);
                st.append_audit(
                    lane,
                    work_key,
                    "replay",
                    receipt.generation,
                    EndpointWorkState::Replayed,
                    "verified receipt replayed",
                );
                return BeginWorkDecision::Replay(receipt);
            }
            st.verified.remove(work_key);
        }

        if let Some(unc) = st.uncertain.get(work_key).cloned() {
            return BeginWorkDecision::UncertainNeedsReconcile(unc);
        }

        let generation = st.bump_generation_bounded(work_key);
        let fseq = self.fence_seq.fetch_add(1, Ordering::AcqRel);
        let fencing_token = stream_fencing_token(work_key, generation, fseq);

        st.active_claims.insert(
            work_key.to_string(),
            ActiveClaim {
                generation,
                fencing_token: fencing_token.clone(),
            },
        );
        st.claims_total = st.claims_total.saturating_add(1);
        st.append_audit(
            lane,
            work_key,
            "claim",
            generation,
            EndpointWorkState::Claimed,
            format!("tenant={tenant_id}"),
        );

        BeginWorkDecision::Claimed(EndpointWorkClaim {
            work_key: work_key.to_string(),
            lane,
            tenant_id: tenant_id.to_string(),
            side_effect_class,
            generation,
            fencing_token,
            claimed_at_ms: now,
        })
    }

    pub fn commit_verified(
        &self,
        claim: &EndpointWorkClaim,
        status_code: u16,
        body_json: String,
    ) -> bool {
        let now = now_ms();
        // Compute SHA-256 OUTSIDE the global coordinator mutex so hashing never blocks concurrent claims.
        let payload_sha256 = sha256_hex(body_json.as_bytes());
        let mut st = self.inner.lock();
        let valid = st.active_claims.get(&claim.work_key).is_some_and(|a| {
            a.generation == claim.generation && a.fencing_token == claim.fencing_token
        });
        if !valid {
            st.stale_commits_rejected = st.stale_commits_rejected.saturating_add(1);
            return false;
        }
        st.active_claims.remove(&claim.work_key);

        let receipt = Arc::new(VerifiedWorkReceipt {
            work_key: claim.work_key.clone(),
            lane: claim.lane,
            generation: claim.generation,
            status_code,
            payload_sha256,
            body_json,
            verified_at_ms: now,
            expires_at_ms: now.saturating_add(VERIFIED_RECEIPT_TTL_MS),
        });

        st.insert_verified_bounded(claim.work_key.clone(), claim.generation, receipt);
        st.verified_total = st.verified_total.saturating_add(1);
        st.append_audit(
            claim.lane,
            &claim.work_key,
            "commit_verified",
            claim.generation,
            EndpointWorkState::Verified,
            format!("status={status_code}"),
        );
        true
    }

    pub fn mark_uncertain(&self, claim: &EndpointWorkClaim, reason: impl Into<String>) {
        let now = now_ms();
        let reason_str = reason.into();
        let mut st = self.inner.lock();
        st.active_claims.remove(&claim.work_key);
        while st.uncertain.len() >= MAX_UNCERTAIN_ENTRIES {
            let Some((old_key, old_gen)) = st.uncertain_order.pop_front() else {
                break;
            };
            if st
                .uncertain
                .get(&old_key)
                .is_some_and(|u| u.generation == old_gen)
            {
                st.uncertain.remove(&old_key);
            }
        }
        if st.uncertain_order.len() > MAX_UNCERTAIN_ENTRIES.saturating_mul(2) {
            let inner = &mut *st;
            let uncertain = &inner.uncertain;
            inner
                .uncertain_order
                .retain(|(k, g)| uncertain.get(k).is_some_and(|u| u.generation == *g));
        }
        st.uncertain.insert(
            claim.work_key.clone(),
            UncertainWorkEntry {
                work_key: claim.work_key.clone(),
                lane: claim.lane,
                tenant_id: claim.tenant_id.clone(),
                generation: claim.generation,
                reason: reason_str.clone(),
                recorded_at_ms: now,
            },
        );
        st.uncertain_order
            .push_back((claim.work_key.clone(), claim.generation));
        st.uncertain_total = st.uncertain_total.saturating_add(1);
        st.append_audit(
            claim.lane,
            &claim.work_key,
            "uncertain_completion",
            claim.generation,
            EndpointWorkState::UncertainCompletion,
            reason_str,
        );
    }

    pub fn reconcile_uncertain(&self, work_key: &str, status_code: u16, body_json: String) -> bool {
        let now = now_ms();
        let payload_sha256 = sha256_hex(body_json.as_bytes());
        let mut st = self.inner.lock();
        let Some(unc) = st.uncertain.remove(work_key) else {
            return false;
        };
        let receipt = Arc::new(VerifiedWorkReceipt {
            work_key: work_key.to_string(),
            lane: unc.lane,
            generation: unc.generation,
            status_code,
            payload_sha256,
            body_json,
            verified_at_ms: now,
            expires_at_ms: now.saturating_add(VERIFIED_RECEIPT_TTL_MS),
        });
        st.insert_verified_bounded(work_key.to_string(), unc.generation, receipt);
        st.uncertain_reconciled_total = st.uncertain_reconciled_total.saturating_add(1);
        st.append_audit(
            unc.lane,
            work_key,
            "reconciled",
            unc.generation,
            EndpointWorkState::Reconciled,
            format!("reconciled status={status_code}"),
        );
        true
    }

    pub fn abort_claim(&self, claim: &EndpointWorkClaim, reason: &str) {
        let mut st = self.inner.lock();
        if st
            .active_claims
            .get(&claim.work_key)
            .is_some_and(|a| a.generation == claim.generation)
        {
            st.active_claims.remove(&claim.work_key);
        }
        st.append_audit(
            claim.lane,
            &claim.work_key,
            "abort",
            claim.generation,
            EndpointWorkState::Failed,
            reason,
        );
    }

    pub fn reconciliation_snapshot(&self) -> EndpointWorkReconciliation {
        // Clone audit events briefly under lock, then verify the 512-event SHA-256 chain OUTSIDE lock.
        let (mut snap, anchor, events) = {
            let st = self.inner.lock();
            let snap = EndpointWorkReconciliation {
                active_claims: st.active_claims.len(),
                verified_receipts: st.verified.len(),
                uncertain_pending: st.uncertain.len(),
                claims_total: st.claims_total,
                verified_total: st.verified_total,
                replayed_total: st.replayed_total,
                stale_commits_rejected: st.stale_commits_rejected,
                uncertain_total: st.uncertain_total,
                uncertain_reconciled_total: st.uncertain_reconciled_total,
                audit_events_retained: st.audit.len(),
                audit_chain_valid: true,
            };
            let anchor = st.audit_anchor_hash.clone();
            let events: Vec<EndpointWorkAuditEvent> = st.audit.iter().cloned().collect();
            (snap, anchor, events)
        };
        let mut expected_prev: &str = anchor.as_str();
        for ev in &events {
            if ev.prev_hash != expected_prev {
                snap.audit_chain_valid = false;
                break;
            }
            let recomputed = compute_audit_chain_hash(
                &ev.prev_hash,
                ev.seq,
                ev.at_ms,
                ev.lane.as_str(),
                &ev.work_key,
                &ev.action,
                ev.generation,
                ev.state.as_str(),
                &ev.detail,
            );
            if ev.chain_hash != recomputed {
                snap.audit_chain_valid = false;
                break;
            }
            expected_prev = ev.chain_hash.as_str();
        }
        snap
    }
}
