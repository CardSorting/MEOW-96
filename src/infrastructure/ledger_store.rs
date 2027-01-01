// [LAYER: INFRASTRUCTURE]
//! Double-Entry Hash-Chained Financial Ledger & Auditable Store Credit Liability Store.

use std::borrow::Borrow;
use std::collections::{HashMap, VecDeque};
use std::hash::{Hash, Hasher};

use chrono::Utc;
use uuid::Uuid;

use crate::domain::interfaces::{
    verify_journal_chain, CommerceError, CurrencyCode, EntrySide, ILedgerStore, JournalEntry,
    JournalLeg, LedgerAccount, LedgerSnapshotState, LedgerVerificationReport, StoreCreditEntry,
    StoreCreditTxKind,
};
use crate::plumbing::crypto::fast_prefixed_id;
use crate::plumbing::sync::SharedState;

trait CreditKeyLookup {
    fn as_parts(&self) -> (&str, &str, CurrencyCode);
}
impl PartialEq for dyn CreditKeyLookup + '_ {
    fn eq(&self, other: &Self) -> bool {
        self.as_parts() == other.as_parts()
    }
}
impl Eq for dyn CreditKeyLookup + '_ {}
impl Hash for dyn CreditKeyLookup + '_ {
    fn hash<H: Hasher>(&self, state: &mut H) {
        let (t, o, c) = self.as_parts();
        t.hash(state);
        o.hash(state);
        c.hash(state);
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct CreditKey(String, String, CurrencyCode);

impl CreditKeyLookup for CreditKey {
    fn as_parts(&self) -> (&str, &str, CurrencyCode) {
        (&self.0, &self.1, self.2)
    }
}
impl Hash for CreditKey {
    fn hash<H: Hasher>(&self, state: &mut H) {
        self.0.as_str().hash(state);
        self.1.as_str().hash(state);
        self.2.hash(state);
    }
}
impl<'a> Borrow<dyn CreditKeyLookup + 'a> for CreditKey {
    fn borrow(&self) -> &(dyn CreditKeyLookup + 'a) {
        self
    }
}

struct BorrowedCreditKey<'a>(&'a str, &'a str, CurrencyCode);
impl CreditKeyLookup for BorrowedCreditKey<'_> {
    fn as_parts(&self) -> (&str, &str, CurrencyCode) {
        (self.0, self.1, self.2)
    }
}

const MAX_CREDIT_ACCOUNTS: usize = 65_536;
const MAX_CREDIT_ENTRIES_PER_TENANT: usize = 32_768;

#[derive(Debug, Default)]
struct LedgerState {
    /// Per-tenant append-only hash-chained double-entry journals.
    journals: HashMap<String, Vec<JournalEntry>>,
    /// Tenant + Owner + Currency store credit liability balances (non-negative minor units).
    store_credits: HashMap<CreditKey, i64>,
    /// Bounded O(1) FIFO per-tenant auditable store-credit transaction history (VecDeque, zero memmove).
    credit_entries: HashMap<String, VecDeque<StoreCreditEntry>>,
}

/// Tamper-evident double-entry journal and store-credit liability ledger implementing `ILedgerStore`.
#[derive(Debug, Clone, Default)]
pub struct DoubleEntryLedgerStore {
    state: SharedState<LedgerState>,
}

impl DoubleEntryLedgerStore {
    pub fn new() -> Self {
        Self::default()
    }

    /// Test/audit hook to inspect raw journal count across all tenants.
    pub fn total_entries(&self) -> usize {
        self.state.read().journals.values().map(Vec::len).sum()
    }
}

fn push_journal_locked(
    journals: &mut HashMap<String, Vec<JournalEntry>>,
    tenant_id: &str,
    reference_id: &str,
    currency: CurrencyCode,
    memo: String,
    legs: Vec<JournalLeg>,
) -> JournalEntry {
    let chain = if let Some(existing) = journals.get_mut(tenant_id) {
        existing
    } else {
        journals.entry(tenant_id.to_string()).or_default()
    };
    let seq = (chain.len() as u64).saturating_add(1);
    let prev_hash = chain
        .last()
        .map(|e| e.entry_hash.clone())
        .unwrap_or_else(|| "genesis".to_string());
    let entry_hash =
        JournalEntry::compute_hash(seq, tenant_id, reference_id, &currency, &legs, &prev_hash);
    let entry = JournalEntry {
        entry_id: fast_prefixed_id("jrn_"),
        seq,
        tenant_id: tenant_id.to_string(),
        reference_id: reference_id.to_string(),
        currency,
        memo,
        legs,
        prev_hash,
        entry_hash,
        created_at: Utc::now(),
    };
    chain.push(entry.clone());
    entry
}

fn build_credit_journal_legs(delta_minor: i64) -> Vec<JournalLeg> {
    if delta_minor > 0 {
        vec![
            JournalLeg {
                account: LedgerAccount::CashClearing,
                side: EntrySide::Debit,
                amount_minor: delta_minor,
            },
            JournalLeg {
                account: LedgerAccount::StoreCreditLiability,
                side: EntrySide::Credit,
                amount_minor: delta_minor,
            },
        ]
    } else {
        let amt = delta_minor.saturating_neg();
        vec![
            JournalLeg {
                account: LedgerAccount::StoreCreditLiability,
                side: EntrySide::Debit,
                amount_minor: amt,
            },
            JournalLeg {
                account: LedgerAccount::CashClearing,
                side: EntrySide::Credit,
                amount_minor: amt,
            },
        ]
    }
}

impl ILedgerStore for DoubleEntryLedgerStore {
    fn append_entry(
        &self,
        tenant_id: &str,
        reference_id: &str,
        currency: CurrencyCode,
        memo: String,
        legs: Vec<JournalLeg>,
    ) -> Result<JournalEntry, CommerceError> {
        JournalEntry::validate_balanced(&legs)?;
        let mut guard = self.state.write();
        Ok(push_journal_locked(
            &mut guard.journals,
            tenant_id,
            reference_id,
            currency,
            memo,
            legs,
        ))
    }

    fn list_entries(&self, tenant_id: &str, limit: usize) -> Vec<JournalEntry> {
        let guard = self.state.read();
        let Some(chain) = guard.journals.get(tenant_id) else {
            return Vec::new();
        };
        chain
            .iter()
            .rev()
            .take(limit.clamp(1, 50_000))
            .cloned()
            .collect()
    }

    fn verify_tenant_chain(&self, tenant_id: &str) -> LedgerVerificationReport {
        let guard = self.state.read();
        let entries = guard
            .journals
            .get(tenant_id)
            .map(Vec::as_slice)
            .unwrap_or(&[]);
        verify_journal_chain(entries)
    }

    fn get_store_credit_balance(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        currency: &CurrencyCode,
    ) -> i64 {
        let probe = BorrowedCreditKey(tenant_id, owner_scope, *currency);
        self.state
            .read()
            .store_credits
            .get(&probe as &dyn CreditKeyLookup)
            .copied()
            .unwrap_or(0)
    }

    fn adjust_store_credit(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        currency: CurrencyCode,
        delta_minor: i64,
        reference_id: &str,
    ) -> Result<i64, CommerceError> {
        if delta_minor == 0 {
            return Ok(self.get_store_credit_balance(tenant_id, owner_scope, &currency));
        }
        let kind = if delta_minor > 0 {
            StoreCreditTxKind::Issue
        } else {
            StoreCreditTxKind::Redeem
        };
        let entry = self.record_store_credit_tx(
            tenant_id,
            owner_scope,
            currency,
            kind,
            delta_minor,
            reference_id,
            format!("store_credit_{kind:?}:{owner_scope}"),
            delta_minor > 0,
        )?;
        Ok(entry.balance_after_minor)
    }

    fn record_store_credit_tx(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        currency: CurrencyCode,
        kind: StoreCreditTxKind,
        delta_minor: i64,
        reference_id: &str,
        memo: String,
        emit_journal: bool,
    ) -> Result<StoreCreditEntry, CommerceError> {
        if delta_minor == 0 {
            return Err(CommerceError::BadRequest(
                "store credit delta_minor must be non-zero".to_string(),
            ));
        }
        let mut guard = self.state.write();
        let probe = BorrowedCreditKey(tenant_id, owner_scope, currency);
        let cur = guard
            .store_credits
            .get(&probe as &dyn CreditKeyLookup)
            .copied()
            .unwrap_or(0);
        let next = cur
            .checked_add(delta_minor)
            .ok_or_else(|| CommerceError::BadRequest("store credit overflow".to_string()))?;
        if next < 0 {
            return Err(CommerceError::Conflict(format!(
                "insufficient store credit: balance {cur}, requested debit {}",
                -delta_minor
            )));
        }
        if let Some(slot) = guard.store_credits.get_mut(&probe as &dyn CreditKeyLookup) {
            *slot = next;
        } else {
            if guard.store_credits.len() >= MAX_CREDIT_ACCOUNTS {
                let evict = guard
                    .store_credits
                    .iter()
                    .find(|(_, &bal)| bal == 0)
                    .map(|(k, _)| k.clone())
                    .or_else(|| {
                        guard
                            .store_credits
                            .iter()
                            .min_by_key(|(_, &bal)| bal)
                            .map(|(k, _)| k.clone())
                    });
                if let Some(evict) = evict {
                    guard.store_credits.remove(&evict);
                }
            }
            guard.store_credits.insert(
                CreditKey(tenant_id.to_string(), owner_scope.to_string(), currency),
                next,
            );
        }

        let entry = StoreCreditEntry {
            entry_id: format!("sc_{}", Uuid::new_v4().simple()),
            tenant_id: tenant_id.to_string(),
            owner_scope: owner_scope.to_string(),
            currency,
            kind,
            delta_minor,
            balance_after_minor: next,
            reference_id: reference_id.to_string(),
            memo: memo.clone(),
            reversed_by_entry_id: None,
            created_at: Utc::now(),
        };
        let history = guard
            .credit_entries
            .entry(tenant_id.to_string())
            .or_default();
        if history.len() >= MAX_CREDIT_ENTRIES_PER_TENANT {
            history.pop_front();
        }
        history.push_back(entry.clone());

        if emit_journal {
            let legs = build_credit_journal_legs(delta_minor);
            push_journal_locked(
                &mut guard.journals,
                tenant_id,
                reference_id,
                currency,
                memo,
                legs,
            );
        }
        Ok(entry)
    }

    fn reverse_store_credit_entry(
        &self,
        tenant_id: &str,
        entry_id: &str,
        actor_id: &str,
        reason: String,
    ) -> Result<StoreCreditEntry, CommerceError> {
        let mut guard = self.state.write();
        let (owner_scope, currency, rev_delta, reference_id) = {
            let history = guard.credit_entries.get(tenant_id).ok_or_else(|| {
                CommerceError::NotFound(format!("store credit entry '{entry_id}' not found"))
            })?;
            let orig = history
                .iter()
                .find(|e| e.entry_id == entry_id)
                .ok_or_else(|| {
                    CommerceError::NotFound(format!("store credit entry '{entry_id}' not found"))
                })?;
            if orig.reversed_by_entry_id.is_some() {
                return Err(CommerceError::Conflict(format!(
                    "store credit entry '{entry_id}' has already been reversed"
                )));
            }
            if orig.kind == StoreCreditTxKind::Reversal {
                return Err(CommerceError::BadRequest(
                    "cannot reverse a reversal entry".to_string(),
                ));
            }
            (
                orig.owner_scope.clone(),
                orig.currency,
                orig.delta_minor.saturating_neg(),
                orig.reference_id.clone(),
            )
        };

        let key = CreditKey(tenant_id.to_string(), owner_scope.clone(), currency);
        let cur = guard.store_credits.get(&key).copied().unwrap_or(0);
        let next = cur
            .checked_add(rev_delta)
            .ok_or_else(|| CommerceError::BadRequest("store credit overflow".to_string()))?;
        if next < 0 {
            return Err(CommerceError::Conflict(format!(
                "cannot reverse entry '{entry_id}': customer already spent credit (balance={cur}, needed={})",
                -rev_delta
            )));
        }
        guard.store_credits.insert(key, next);

        let rev_id = format!("sc_{}", Uuid::new_v4().simple());
        let memo = format!("reverse:{entry_id} by {actor_id}: {reason}");
        let rev_entry = StoreCreditEntry {
            entry_id: rev_id.clone(),
            tenant_id: tenant_id.to_string(),
            owner_scope,
            currency,
            kind: StoreCreditTxKind::Reversal,
            delta_minor: rev_delta,
            balance_after_minor: next,
            reference_id: reference_id.clone(),
            memo: memo.clone(),
            reversed_by_entry_id: None,
            created_at: Utc::now(),
        };
        if let Some(history) = guard.credit_entries.get_mut(tenant_id) {
            if let Some(orig) = history.iter_mut().find(|e| e.entry_id == entry_id) {
                orig.reversed_by_entry_id = Some(rev_id);
            }
            if history.len() >= MAX_CREDIT_ENTRIES_PER_TENANT {
                history.pop_front();
            }
            history.push_back(rev_entry.clone());
        }

        let legs = build_credit_journal_legs(rev_delta);
        push_journal_locked(
            &mut guard.journals,
            tenant_id,
            &reference_id,
            currency,
            memo,
            legs,
        );
        Ok(rev_entry)
    }

    fn list_store_credit_entries(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        limit: usize,
    ) -> Vec<StoreCreditEntry> {
        let guard = self.state.read();
        let Some(history) = guard.credit_entries.get(tenant_id) else {
            return Vec::new();
        };
        history
            .iter()
            .rev()
            .filter(|e| e.owner_scope == owner_scope)
            .take(limit.clamp(1, 200))
            .cloned()
            .collect()
    }

    fn export_ledger_state(&self) -> LedgerSnapshotState {
        let guard = self.state.read();
        let journals = guard
            .journals
            .values()
            .flat_map(|v| v.iter().cloned())
            .collect();
        let store_credits = guard
            .store_credits
            .iter()
            .map(|(CreditKey(t, o, c), &bal)| (t.clone(), o.clone(), c.as_str().to_string(), bal))
            .collect();
        let credit_entries = guard
            .credit_entries
            .values()
            .flat_map(|v| v.iter().cloned())
            .collect();
        LedgerSnapshotState {
            journals,
            store_credits,
            credit_entries,
        }
    }

    fn import_ledger_state(&self, snap: LedgerSnapshotState) {
        let mut guard = self.state.write();
        guard.journals.clear();
        for entry in snap.journals {
            guard
                .journals
                .entry(entry.tenant_id.clone())
                .or_default()
                .push(entry);
        }
        for chain in guard.journals.values_mut() {
            chain.sort_by_key(|e| e.seq);
        }
        guard.store_credits.clear();
        for (t, o, c, bal) in snap.store_credits {
            let curr = CurrencyCode::parse(&c).unwrap_or_else(|_| CurrencyCode::usd());
            guard.store_credits.insert(CreditKey(t, o, curr), bal);
        }
        guard.credit_entries.clear();
        for ce in snap.credit_entries {
            guard
                .credit_entries
                .entry(ce.tenant_id.clone())
                .or_default()
                .push_back(ce);
        }
    }
}
