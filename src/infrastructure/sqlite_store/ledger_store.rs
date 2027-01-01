// [LAYER: INFRASTRUCTURE]
//! Persistent SQLite WAL implementation of `ILedgerStore` preserving cryptographic
//! SHA-256 hash-chained double-entry journals and auditable store-credit liabilities
//! with `prepare_cached` SQL and Opportunistic Group-Commit writes.

use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use uuid::Uuid;

use crate::domain::interfaces::{
    verify_journal_chain, CommerceError, CurrencyCode, EntrySide, ILedgerStore, JournalEntry,
    JournalLeg, LedgerAccount, LedgerSnapshotState, LedgerVerificationReport, StoreCreditEntry,
    StoreCreditTxKind,
};
use crate::infrastructure::sqlite_store::{serde_err, sqlite_err, SqliteStoreHandle};
use crate::plumbing::crypto::fast_prefixed_id;

/// Durable SQLite WAL financial ledger implementing `ILedgerStore`.
#[derive(Clone)]
pub struct SqliteLedgerStore {
    db: SqliteStoreHandle,
}

impl SqliteLedgerStore {
    pub fn new(db: SqliteStoreHandle) -> Self {
        Self { db }
    }
}

fn push_journal_conn(
    conn: &Connection,
    tenant_id: &str,
    reference_id: &str,
    currency: CurrencyCode,
    memo: String,
    legs: Vec<JournalLeg>,
) -> Result<JournalEntry, CommerceError> {
    let last: Option<(i64, String)> = {
        let mut stmt = conn
            .prepare_cached(
                "SELECT seq, entry_hash FROM meow96_ledger_journals
                 WHERE tenant_id = ?1 ORDER BY seq DESC LIMIT 1",
            )
            .map_err(|e| sqlite_err("prepare load ledger tip", e))?;
        stmt.query_row(params![tenant_id], |r| Ok((r.get(0)?, r.get(1)?)))
            .optional()
            .map_err(|e| sqlite_err("load ledger tip", e))?
    };
    let (seq, prev_hash) = match last {
        Some((s, h)) => ((s.max(0) as u64).saturating_add(1), h),
        None => (1, "genesis".to_string()),
    };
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
        entry_hash: entry_hash.clone(),
        created_at: Utc::now(),
    };
    let json = serde_json::to_string(&entry).map_err(|e| serde_err("serialize journal", e))?;
    let mut ins = conn
        .prepare_cached(
            "INSERT INTO meow96_ledger_journals (tenant_id, seq, entry_id, entry_hash, entry_json)
             VALUES (?1, ?2, ?3, ?4, ?5)",
        )
        .map_err(|e| sqlite_err("prepare insert journal", e))?;
    ins.execute(params![
        tenant_id,
        seq as i64,
        &entry.entry_id,
        &entry_hash,
        &json
    ])
    .map_err(|e| sqlite_err("insert journal", e))?;
    Ok(entry)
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

impl ILedgerStore for SqliteLedgerStore {
    fn append_entry(
        &self,
        tenant_id: &str,
        reference_id: &str,
        currency: CurrencyCode,
        memo: String,
        legs: Vec<JournalLeg>,
    ) -> Result<JournalEntry, CommerceError> {
        JournalEntry::validate_balanced(&legs)?;
        let tid = tenant_id.to_string();
        let rid = reference_id.to_string();
        self.db
            .exec_write(move |conn| push_journal_conn(conn, &tid, &rid, currency, memo, legs))
    }

    fn list_entries(&self, tenant_id: &str, limit: usize) -> Vec<JournalEntry> {
        let conn = self.db.lock_read();
        let cap = limit.clamp(1, 50_000) as i64;
        let Ok(mut stmt) = conn.prepare_cached(
            "SELECT entry_json FROM meow96_ledger_journals
             WHERE tenant_id = ?1 ORDER BY seq DESC LIMIT ?2",
        ) else {
            return Vec::new();
        };
        let Ok(rows) = stmt.query_map(params![tenant_id, cap], |r| r.get::<_, String>(0)) else {
            return Vec::new();
        };
        rows.filter_map(Result::ok)
            .filter_map(|j| serde_json::from_str(&j).ok())
            .collect()
    }

    fn verify_tenant_chain(&self, tenant_id: &str) -> LedgerVerificationReport {
        let conn = self.db.lock_read();
        let entries: Vec<JournalEntry> = conn
            .prepare_cached(
                "SELECT entry_json FROM meow96_ledger_journals
                 WHERE tenant_id = ?1 ORDER BY seq ASC",
            )
            .ok()
            .and_then(|mut stmt| {
                stmt.query_map(params![tenant_id], |r| r.get::<_, String>(0))
                    .ok()
                    .map(|rows| {
                        rows.filter_map(Result::ok)
                            .filter_map(|j| serde_json::from_str(&j).ok())
                            .collect()
                    })
            })
            .unwrap_or_default();
        verify_journal_chain(&entries)
    }

    fn get_store_credit_balance(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        currency: &CurrencyCode,
    ) -> i64 {
        let conn = self.db.lock_read();
        conn.prepare_cached(
            "SELECT balance_minor FROM meow96_store_credits
             WHERE tenant_id = ?1 AND owner_scope = ?2 AND currency = ?3",
        )
        .and_then(|mut stmt| {
            stmt.query_row(params![tenant_id, owner_scope, currency.as_str()], |r| {
                r.get::<_, i64>(0)
            })
            .optional()
        })
        .ok()
        .flatten()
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
        let tid = tenant_id.to_string();
        let owner = owner_scope.to_string();
        let rid = reference_id.to_string();

        self.db.exec_write(move |conn| {
            let cur: i64 = {
                let mut stmt = conn
                    .prepare_cached(
                        "SELECT balance_minor FROM meow96_store_credits
                         WHERE tenant_id = ?1 AND owner_scope = ?2 AND currency = ?3",
                    )
                    .map_err(|e| sqlite_err("prepare load credit balance", e))?;
                stmt.query_row(params![&tid, &owner, currency.as_str()], |r| r.get(0))
                    .optional()
                    .map_err(|e| sqlite_err("load credit balance", e))?
                    .unwrap_or(0)
            };
            let next = cur
                .checked_add(delta_minor)
                .ok_or_else(|| CommerceError::BadRequest("store credit overflow".to_string()))?;
            if next < 0 {
                return Err(CommerceError::Conflict(format!(
                    "insufficient store credit: balance {cur}, requested debit {}",
                    -delta_minor
                )));
            }
            {
                let mut stmt = conn
                    .prepare_cached(
                        "INSERT INTO meow96_store_credits (tenant_id, owner_scope, currency, balance_minor)
                         VALUES (?1, ?2, ?3, ?4)
                         ON CONFLICT(tenant_id, owner_scope, currency)
                         DO UPDATE SET balance_minor = excluded.balance_minor",
                    )
                    .map_err(|e| sqlite_err("prepare upsert credit balance", e))?;
                stmt.execute(params![&tid, &owner, currency.as_str(), next])
                    .map_err(|e| sqlite_err("upsert credit balance", e))?;
            }

            let entry = StoreCreditEntry {
                entry_id: format!("sc_{}", Uuid::new_v4().simple()),
                tenant_id: tid.clone(),
                owner_scope: owner.clone(),
                currency,
                kind,
                delta_minor,
                balance_after_minor: next,
                reference_id: rid.clone(),
                memo: memo.clone(),
                reversed_by_entry_id: None,
                created_at: Utc::now(),
            };
            let json = serde_json::to_string(&entry)
                .map_err(|e| serde_err("serialize credit entry", e))?;
            {
                let mut stmt = conn
                    .prepare_cached(
                        "INSERT INTO meow96_store_credit_entries (tenant_id, entry_id, owner_scope, entry_json)
                         VALUES (?1, ?2, ?3, ?4)",
                    )
                    .map_err(|e| sqlite_err("prepare insert credit entry", e))?;
                stmt.execute(params![&tid, &entry.entry_id, &owner, &json])
                    .map_err(|e| sqlite_err("insert credit entry", e))?;
            }

            if emit_journal {
                let legs = build_credit_journal_legs(delta_minor);
                push_journal_conn(conn, &tid, &rid, currency, memo, legs)?;
            }
            Ok(entry)
        })
    }

    fn reverse_store_credit_entry(
        &self,
        tenant_id: &str,
        entry_id: &str,
        actor_id: &str,
        reason: String,
    ) -> Result<StoreCreditEntry, CommerceError> {
        let tid = tenant_id.to_string();
        let eid = entry_id.to_string();
        let actor = actor_id.to_string();

        self.db.exec_write(move |conn| {
            let orig_raw: Option<String> = conn
                .prepare_cached(
                    "SELECT entry_json FROM meow96_store_credit_entries
                     WHERE tenant_id = ?1 AND entry_id = ?2",
                )
                .and_then(|mut s| s.query_row(params![&tid, &eid], |r| r.get(0)).optional())
                .map_err(|e| sqlite_err("load credit entry", e))?;
            let Some(raw) = orig_raw else {
                return Err(CommerceError::NotFound(format!(
                    "store credit entry '{eid}' not found"
                )));
            };
            let mut orig: StoreCreditEntry =
                serde_json::from_str(&raw).map_err(|e| serde_err("deserialize credit entry", e))?;
            if orig.reversed_by_entry_id.is_some() {
                return Err(CommerceError::Conflict(format!(
                    "store credit entry '{eid}' has already been reversed"
                )));
            }
            if orig.kind == StoreCreditTxKind::Reversal {
                return Err(CommerceError::BadRequest(
                    "cannot reverse a reversal entry".to_string(),
                ));
            }

            let rev_delta = orig.delta_minor.saturating_neg();
            let cur: i64 = conn
                .prepare_cached(
                    "SELECT balance_minor FROM meow96_store_credits
                     WHERE tenant_id = ?1 AND owner_scope = ?2 AND currency = ?3",
                )
                .and_then(|mut s| {
                    s.query_row(
                        params![&tid, &orig.owner_scope, orig.currency.as_str()],
                        |r| r.get(0),
                    )
                    .optional()
                })
                .map_err(|e| sqlite_err("load credit balance for reversal", e))?
                .unwrap_or(0);
            let next = cur
                .checked_add(rev_delta)
                .ok_or_else(|| CommerceError::BadRequest("store credit overflow".to_string()))?;
            if next < 0 {
                return Err(CommerceError::Conflict(format!(
                    "cannot reverse entry '{eid}': customer already spent credit (balance={cur}, needed={})",
                    -rev_delta
                )));
            }
            conn.prepare_cached(
                "INSERT INTO meow96_store_credits (tenant_id, owner_scope, currency, balance_minor)
                 VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(tenant_id, owner_scope, currency)
                 DO UPDATE SET balance_minor = excluded.balance_minor",
            )
            .and_then(|mut s| {
                s.execute(params![&tid, &orig.owner_scope, orig.currency.as_str(), next])
            })
            .map_err(|e| sqlite_err("update credit balance on reversal", e))?;

            let rev_id = format!("sc_{}", Uuid::new_v4().simple());
            orig.reversed_by_entry_id = Some(rev_id.clone());
            let orig_updated =
                serde_json::to_string(&orig).map_err(|e| serde_err("serialize orig entry", e))?;
            conn.prepare_cached(
                "UPDATE meow96_store_credit_entries SET entry_json = ?1
                 WHERE tenant_id = ?2 AND entry_id = ?3",
            )
            .and_then(|mut s| s.execute(params![&orig_updated, &tid, &eid]))
            .map_err(|e| sqlite_err("mark orig reversed", e))?;

            let memo = format!("reverse:{eid} by {actor}: {reason}");
            let rev_entry = StoreCreditEntry {
                entry_id: rev_id,
                tenant_id: tid.clone(),
                owner_scope: orig.owner_scope,
                currency: orig.currency,
                kind: StoreCreditTxKind::Reversal,
                delta_minor: rev_delta,
                balance_after_minor: next,
                reference_id: orig.reference_id.clone(),
                memo: memo.clone(),
                reversed_by_entry_id: None,
                created_at: Utc::now(),
            };
            let rev_json = serde_json::to_string(&rev_entry)
                .map_err(|e| serde_err("serialize rev entry", e))?;
            conn.prepare_cached(
                "INSERT INTO meow96_store_credit_entries (tenant_id, entry_id, owner_scope, entry_json)
                 VALUES (?1, ?2, ?3, ?4)",
            )
            .and_then(|mut s| {
                s.execute(params![
                    &tid,
                    &rev_entry.entry_id,
                    &rev_entry.owner_scope,
                    &rev_json
                ])
            })
            .map_err(|e| sqlite_err("insert rev entry", e))?;

            let legs = build_credit_journal_legs(rev_delta);
            push_journal_conn(conn, &tid, &orig.reference_id, orig.currency, memo, legs)?;
            Ok(rev_entry)
        })
    }

    fn list_store_credit_entries(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        limit: usize,
    ) -> Vec<StoreCreditEntry> {
        let conn = self.db.lock_read();
        let cap = limit.clamp(1, 200) as i64;
        let Ok(mut stmt) = conn.prepare_cached(
            "SELECT entry_json FROM meow96_store_credit_entries
             WHERE tenant_id = ?1 AND owner_scope = ?2
             ORDER BY seq DESC LIMIT ?3",
        ) else {
            return Vec::new();
        };
        let Ok(rows) = stmt.query_map(params![tenant_id, owner_scope, cap], |r| {
            r.get::<_, String>(0)
        }) else {
            return Vec::new();
        };
        rows.filter_map(Result::ok)
            .filter_map(|j| serde_json::from_str(&j).ok())
            .collect()
    }

    fn export_ledger_state(&self) -> LedgerSnapshotState {
        let conn = self.db.lock_read();
        let journals = conn
            .prepare_cached(
                "SELECT entry_json FROM meow96_ledger_journals ORDER BY tenant_id, seq ASC",
            )
            .ok()
            .and_then(|mut s| {
                s.query_map([], |r| r.get::<_, String>(0)).ok().map(|rows| {
                    rows.filter_map(Result::ok)
                        .filter_map(|j| serde_json::from_str(&j).ok())
                        .collect()
                })
            })
            .unwrap_or_default();
        let store_credits = conn
            .prepare_cached(
                "SELECT tenant_id, owner_scope, currency, balance_minor FROM meow96_store_credits",
            )
            .ok()
            .and_then(|mut s| {
                s.query_map([], |r| {
                    Ok((
                        r.get::<_, String>(0)?,
                        r.get::<_, String>(1)?,
                        r.get::<_, String>(2)?,
                        r.get::<_, i64>(3)?,
                    ))
                })
                .ok()
                .map(|rows| rows.filter_map(Result::ok).collect())
            })
            .unwrap_or_default();
        let credit_entries = conn
            .prepare_cached("SELECT entry_json FROM meow96_store_credit_entries ORDER BY seq ASC")
            .ok()
            .and_then(|mut s| {
                s.query_map([], |r| r.get::<_, String>(0)).ok().map(|rows| {
                    rows.filter_map(Result::ok)
                        .filter_map(|j| serde_json::from_str(&j).ok())
                        .collect()
                })
            })
            .unwrap_or_default();
        LedgerSnapshotState {
            journals,
            store_credits,
            credit_entries,
        }
    }

    fn import_ledger_state(&self, state: LedgerSnapshotState) {
        let _ = self.db.exec_write(move |conn| {
            let _ = conn.execute("DELETE FROM meow96_ledger_journals", []);
            let _ = conn.execute("DELETE FROM meow96_store_credits", []);
            let _ = conn.execute("DELETE FROM meow96_store_credit_entries", []);

            for entry in state.journals {
                if let Ok(json) = serde_json::to_string(&entry) {
                    let _ = conn
                        .prepare_cached(
                            "INSERT INTO meow96_ledger_journals (tenant_id, seq, entry_id, entry_hash, entry_json)
                             VALUES (?1, ?2, ?3, ?4, ?5)",
                        )
                        .and_then(|mut s| {
                            s.execute(params![
                                &entry.tenant_id,
                                entry.seq as i64,
                                &entry.entry_id,
                                &entry.entry_hash,
                                &json
                            ])
                        });
                }
            }
            for (t, o, c, bal) in state.store_credits {
                let _ = conn
                    .prepare_cached(
                        "INSERT INTO meow96_store_credits (tenant_id, owner_scope, currency, balance_minor)
                         VALUES (?1, ?2, ?3, ?4)",
                    )
                    .and_then(|mut s| s.execute(params![t, o, c, bal]));
            }
            for ce in state.credit_entries {
                if let Ok(json) = serde_json::to_string(&ce) {
                    let _ = conn
                        .prepare_cached(
                            "INSERT INTO meow96_store_credit_entries (tenant_id, entry_id, owner_scope, entry_json)
                             VALUES (?1, ?2, ?3, ?4)",
                        )
                        .and_then(|mut s| {
                            s.execute(params![&ce.tenant_id, &ce.entry_id, &ce.owner_scope, &json])
                        });
                }
            }
            Ok(())
        });
    }
}
