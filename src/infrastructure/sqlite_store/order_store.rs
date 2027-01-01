// [LAYER: INFRASTRUCTURE]
//! Persistent SQLite WAL implementation of `IOrderStore` with `prepare_cached`,
//! single-statement constraint-enforced inserts/updates, and Opportunistic Group-Commit writes.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;

use chrono::Utc;
use rusqlite::{params, ErrorCode, OptionalExtension};

use crate::domain::interfaces::{CommerceError, IOrderStore, Order, PaymentIntentRecord};
use crate::infrastructure::sqlite_store::{serde_err, sqlite_err, SqliteStoreHandle};

const MAX_WEBHOOK_DEDUP_ROWS: i64 = 16_384;

/// Durable SQLite WAL order, payment-intent, and webhook deduplication store.
#[derive(Clone)]
pub struct SqliteOrderStore {
    db: SqliteStoreHandle,
    dedup_claims: Arc<AtomicU64>,
}

impl SqliteOrderStore {
    pub fn new(db: SqliteStoreHandle) -> Self {
        Self {
            db,
            dedup_claims: Arc::new(AtomicU64::new(0)),
        }
    }
}

impl IOrderStore for SqliteOrderStore {
    fn insert_order(&self, mut order: Order) -> Result<Order, CommerceError> {
        order.version = 1;
        order.updated_at = Utc::now();
        let json = serde_json::to_string(&order).map_err(|e| serde_err("serialize order", e))?;
        let created_at = order.created_at.to_rfc3339();
        let updated_at = order.updated_at.to_rfc3339();

        self.db.exec_write(move |conn| {
            let mut stmt = conn
                .prepare_cached(
                    "INSERT INTO meow96_orders
                     (tenant_id, order_id, owner_scope, idempotency_key, payment_intent_id,
                      version, created_at, updated_at, order_json)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                )
                .map_err(|e| sqlite_err("prepare insert order", e))?;
            match stmt.execute(params![
                &order.tenant_id,
                &order.order_id,
                &order.owner_scope,
                &order.idempotency_key,
                &order.payment_intent_id,
                order.version as i64,
                &created_at,
                &updated_at,
                &json,
            ]) {
                Ok(_) => Ok(order),
                Err(rusqlite::Error::SqliteFailure(err, _))
                    if err.code == ErrorCode::ConstraintViolation =>
                {
                    // Disambiguate PK vs idempotency conflict ONLY on the rare collision path.
                    let dup_id: Option<String> = conn
                        .prepare_cached(
                            "SELECT order_id FROM meow96_orders
                             WHERE tenant_id = ?1 AND order_id = ?2",
                        )
                        .and_then(|mut s| {
                            s.query_row(params![&order.tenant_id, &order.order_id], |r| r.get(0))
                                .optional()
                        })
                        .map_err(|e| sqlite_err("check order exists", e))?;
                    if dup_id.is_some() {
                        return Err(CommerceError::Conflict(format!(
                            "order '{}' already exists",
                            order.order_id
                        )));
                    }
                    let idem_match: Option<String> = conn
                        .prepare_cached(
                            "SELECT order_id FROM meow96_orders
                             WHERE tenant_id = ?1 AND owner_scope = ?2 AND idempotency_key = ?3",
                        )
                        .and_then(|mut s| {
                            s.query_row(
                                params![
                                    &order.tenant_id,
                                    &order.owner_scope,
                                    &order.idempotency_key
                                ],
                                |r| r.get(0),
                            )
                            .optional()
                        })
                        .map_err(|e| sqlite_err("check idempotency", e))?;
                    if let Some(existing) = idem_match {
                        return Err(CommerceError::Conflict(format!(
                            "idempotency key already bound to order '{existing}'"
                        )));
                    }
                    Err(CommerceError::Conflict(format!(
                        "order '{}' constraint conflict",
                        order.order_id
                    )))
                }
                Err(e) => Err(sqlite_err("insert order", e)),
            }
        })
    }

    fn update_order(
        &self,
        mut order: Order,
        expected_version: u64,
    ) -> Result<Order, CommerceError> {
        order.version = expected_version.saturating_add(1);
        order.updated_at = Utc::now();
        let json = serde_json::to_string(&order).map_err(|e| serde_err("serialize order", e))?;
        let updated_at = order.updated_at.to_rfc3339();

        self.db.exec_write(move |conn| {
            // Single-statement optimistic CAS update; only query version on 0-row conflict/missing.
            let mut stmt = conn
                .prepare_cached(
                    "UPDATE meow96_orders
                     SET payment_intent_id = ?1, version = ?2, updated_at = ?3, order_json = ?4
                     WHERE tenant_id = ?5 AND order_id = ?6 AND version = ?7",
                )
                .map_err(|e| sqlite_err("prepare update order", e))?;
            let rows = stmt
                .execute(params![
                    &order.payment_intent_id,
                    order.version as i64,
                    &updated_at,
                    &json,
                    &order.tenant_id,
                    &order.order_id,
                    expected_version as i64,
                ])
                .map_err(|e| sqlite_err("update order", e))?;
            if rows > 0 {
                return Ok(order);
            }
            let current_ver: Option<i64> = conn
                .prepare_cached(
                    "SELECT version FROM meow96_orders WHERE tenant_id = ?1 AND order_id = ?2",
                )
                .and_then(|mut s| {
                    s.query_row(params![&order.tenant_id, &order.order_id], |r| r.get(0))
                        .optional()
                })
                .map_err(|e| sqlite_err("select order version", e))?;
            match current_ver {
                None => Err(CommerceError::NotFound(format!(
                    "order '{}' not found",
                    order.order_id
                ))),
                Some(cur) => Err(CommerceError::Conflict(format!(
                    "order '{}' version conflict: expected {expected_version}, got {cur}",
                    order.order_id
                ))),
            }
        })
    }

    fn get_order(&self, tenant_id: &str, order_id: &str) -> Result<Order, CommerceError> {
        let conn = self.db.lock_read();
        let mut stmt = conn
            .prepare_cached(
                "SELECT order_json FROM meow96_orders WHERE tenant_id = ?1 AND order_id = ?2",
            )
            .map_err(|e| sqlite_err("prepare get order", e))?;
        let raw: Option<String> = stmt
            .query_row(params![tenant_id, order_id], |r| r.get(0))
            .optional()
            .map_err(|e| sqlite_err("get order", e))?;
        let Some(json) = raw else {
            return Err(CommerceError::NotFound(format!(
                "order '{order_id}' not found"
            )));
        };
        serde_json::from_str(&json).map_err(|e| serde_err("deserialize order", e))
    }

    fn find_by_idempotency(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        idempotency_key: &str,
    ) -> Option<Order> {
        let conn = self.db.lock_read();
        let mut stmt = conn
            .prepare_cached(
                "SELECT order_json FROM meow96_orders
                 WHERE tenant_id = ?1 AND owner_scope = ?2 AND idempotency_key = ?3",
            )
            .ok()?;
        let json: String = stmt
            .query_row(params![tenant_id, owner_scope, idempotency_key], |r| {
                r.get(0)
            })
            .optional()
            .ok()??;
        serde_json::from_str(&json).ok()
    }

    fn find_by_payment_intent(&self, tenant_id: &str, payment_intent_id: &str) -> Option<Order> {
        let conn = self.db.lock_read();
        let mut stmt = conn
            .prepare_cached(
                "SELECT order_json FROM meow96_orders
                 WHERE tenant_id = ?1 AND payment_intent_id = ?2
                 LIMIT 1",
            )
            .ok()?;
        let json: String = stmt
            .query_row(params![tenant_id, payment_intent_id], |r| r.get(0))
            .optional()
            .ok()??;
        serde_json::from_str(&json).ok()
    }

    fn list_orders_for_owner(&self, tenant_id: &str, owner_scope: &str) -> Vec<Order> {
        let conn = self.db.lock_read();
        let Ok(mut stmt) = conn.prepare_cached(
            "SELECT order_json FROM meow96_orders
             WHERE tenant_id = ?1 AND owner_scope = ?2
             ORDER BY created_at DESC",
        ) else {
            return Vec::new();
        };
        let Ok(rows) = stmt.query_map(params![tenant_id, owner_scope], |r| r.get::<_, String>(0))
        else {
            return Vec::new();
        };
        rows.filter_map(Result::ok)
            .filter_map(|j| serde_json::from_str(&j).ok())
            .collect()
    }

    fn list_orders(&self, tenant_id: &str, limit: usize) -> Vec<Order> {
        let conn = self.db.lock_read();
        let cap = limit.clamp(1, 500) as i64;
        let Ok(mut stmt) = conn.prepare_cached(
            "SELECT order_json FROM meow96_orders
             WHERE tenant_id = ?1
             ORDER BY created_at DESC
             LIMIT ?2",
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

    fn export_all_orders(&self, tenant_id: &str) -> Vec<Order> {
        let conn = self.db.lock_read();
        let Ok(mut stmt) = conn.prepare_cached(
            "SELECT order_json FROM meow96_orders
             WHERE tenant_id = ?1
             ORDER BY created_at ASC",
        ) else {
            return Vec::new();
        };
        let Ok(rows) = stmt.query_map(params![tenant_id], |r| r.get::<_, String>(0)) else {
            return Vec::new();
        };
        rows.filter_map(Result::ok)
            .filter_map(|j| serde_json::from_str(&j).ok())
            .collect()
    }

    fn save_payment_intent(&self, intent: PaymentIntentRecord) -> Result<(), CommerceError> {
        let json =
            serde_json::to_string(&intent).map_err(|e| serde_err("serialize payment intent", e))?;
        self.db.exec_write(move |conn| {
            let mut stmt = conn
                .prepare_cached(
                    "INSERT INTO meow96_payment_intents (tenant_id, intent_id, intent_json)
                     VALUES (?1, ?2, ?3)
                     ON CONFLICT(tenant_id, intent_id) DO UPDATE SET intent_json = excluded.intent_json",
                )
                .map_err(|e| sqlite_err("prepare save payment intent", e))?;
            stmt.execute(params![&intent.tenant_id, &intent.intent_id, &json])
                .map_err(|e| sqlite_err("save payment intent", e))?;
            Ok(())
        })
    }

    fn get_payment_intent(&self, tenant_id: &str, intent_id: &str) -> Option<PaymentIntentRecord> {
        let conn = self.db.lock_read();
        let mut stmt = conn
            .prepare_cached(
                "SELECT intent_json FROM meow96_payment_intents
                 WHERE tenant_id = ?1 AND intent_id = ?2",
            )
            .ok()?;
        let json: String = stmt
            .query_row(params![tenant_id, intent_id], |r| r.get(0))
            .optional()
            .ok()??;
        serde_json::from_str(&json).ok()
    }

    fn claim_webhook_event(&self, event_id: &str) -> bool {
        let ev = event_id.to_string();
        let now = Utc::now().timestamp_millis();
        let claims = Arc::clone(&self.dedup_claims);
        self.db
            .exec_write(move |conn| {
                let inserted = conn
                    .prepare_cached(
                        "INSERT OR IGNORE INTO meow96_webhook_dedup (event_id, claimed_at) VALUES (?1, ?2)",
                    )
                    .and_then(|mut stmt| stmt.execute(params![&ev, now]))
                    .unwrap_or(0);
                if inserted > 0 {
                    let n = claims.fetch_add(1, Ordering::Relaxed);
                    if n & 63 == 0 {
                        if let Ok(mut del) = conn.prepare_cached(
                            "DELETE FROM meow96_webhook_dedup
                             WHERE event_id IN (
                               SELECT event_id FROM meow96_webhook_dedup
                               ORDER BY claimed_at DESC
                               LIMIT -1 OFFSET ?1
                             )",
                        ) {
                            let _ = del.execute(params![MAX_WEBHOOK_DEDUP_ROWS]);
                        }
                    }
                    Ok(true)
                } else {
                    Ok(false)
                }
            })
            .unwrap_or(false)
    }
}
