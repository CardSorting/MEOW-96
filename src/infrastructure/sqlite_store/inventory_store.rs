// [LAYER: INFRASTRUCTURE]
//! Persistent SQLite WAL implementation of `IInventoryStore` with Opportunistic Group-Commit,
//! `prepare_cached` SQL, Monotonic Fencing Tokens, and Conservation Proofs.

use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;

use chrono::{DateTime, Duration, Utc};
use rusqlite::{params, OptionalExtension};

use crate::domain::interfaces::{
    CommerceError, ConservationReport, HoldStatus, IInventoryStore, InventoryMovement,
    MovementKind, SkuKey, StockBucket, StockHold,
};
use crate::infrastructure::sqlite_store::inventory_sql::{
    fetch_bucket_tx, insert_movement_tx, norm_variant, parse_dt, status_to_str, unnorm_variant,
    upsert_bucket_tx,
};
use crate::infrastructure::sqlite_store::{sqlite_err, SqliteStoreHandle};
use crate::plumbing::crypto::fast_prefixed_id;

/// Durable SQLite WAL inventory store implementing `IInventoryStore`.
#[derive(Clone)]
pub struct SqliteInventoryStore {
    db: SqliteStoreHandle,
    next_fence: Arc<AtomicU64>,
    shard_tag: Option<usize>,
}

impl SqliteInventoryStore {
    pub fn new(db: SqliteStoreHandle) -> Self {
        Self::new_with_shard(db, None)
    }

    pub fn new_with_shard(db: SqliteStoreHandle, shard_tag: Option<usize>) -> Self {
        let max_fence: u64 = {
            let conn = db.lock_conn();
            conn.query_row(
                "SELECT COALESCE(MAX(fence_token), 0) FROM meow96_stock_holds",
                [],
                |r| r.get::<_, i64>(0),
            )
            .unwrap_or(0)
            .max(0) as u64
        };
        Self {
            db,
            next_fence: Arc::new(AtomicU64::new(max_fence.saturating_add(1))),
            shard_tag,
        }
    }

    fn format_hold_id(shard_tag: Option<usize>) -> String {
        match shard_tag {
            Some(idx) => {
                let prefix = format!("hld_s{idx}_");
                fast_prefixed_id(&prefix)
            }
            None => fast_prefixed_id("hld_"),
        }
    }
}

impl IInventoryStore for SqliteInventoryStore {
    fn set_stock(
        &self,
        key: SkuKey,
        on_hand: i64,
        actor_id: &str,
    ) -> Result<StockBucket, CommerceError> {
        if on_hand < 0 {
            return Err(CommerceError::BadRequest(
                "on_hand stock cannot be negative".to_string(),
            ));
        }
        let actor = actor_id.to_string();
        self.db.exec_write(move |conn| {
            let now = Utc::now();
            let (bucket, delta) = if let Some(mut existing) = fetch_bucket_tx(conn, &key)? {
                if on_hand < existing.reserved {
                    return Err(CommerceError::Conflict(format!(
                        "cannot set on_hand={} below active reserved={}",
                        on_hand, existing.reserved
                    )));
                }
                let d = on_hand - existing.on_hand;
                existing.on_hand = on_hand;
                existing.version = existing.version.saturating_add(1);
                existing.updated_at = now;
                (existing, d)
            } else {
                (
                    StockBucket {
                        key: key.clone(),
                        on_hand,
                        reserved: 0,
                        committed_total: 0,
                        version: 1,
                        updated_at: now,
                    },
                    on_hand,
                )
            };
            upsert_bucket_tx(conn, &bucket)?;
            insert_movement_tx(conn, key, MovementKind::Restock, delta, None, &actor)?;
            Ok(bucket)
        })
    }

    fn get_bucket(&self, key: &SkuKey) -> Option<StockBucket> {
        let conn = self.db.lock_read();
        let vid = norm_variant(&key.variant_id);
        let mut stmt = conn
            .prepare_cached(
                "SELECT on_hand, reserved, committed_total, version, updated_at
                 FROM meow96_stock_buckets
                 WHERE tenant_id = ?1 AND product_id = ?2 AND variant_id = ?3 AND warehouse_id = ?4",
            )
            .ok()?;
        let row = stmt
            .query_row(
                params![&key.tenant_id, &key.product_id, vid, &key.warehouse_id],
                |r| {
                    Ok((
                        r.get::<_, i64>(0)?,
                        r.get::<_, i64>(1)?,
                        r.get::<_, i64>(2)?,
                        r.get::<_, i64>(3)?,
                        r.get::<_, String>(4)?,
                    ))
                },
            )
            .optional()
            .ok()??;
        Some(StockBucket {
            key: key.clone(),
            on_hand: row.0,
            reserved: row.1,
            committed_total: row.2,
            version: row.3.max(0) as u64,
            updated_at: parse_dt(&row.4),
        })
    }

    fn available_for_sku(
        &self,
        tenant_id: &str,
        product_id: &str,
        variant_id: Option<&str>,
        warehouse_id: Option<&str>,
    ) -> (bool, i64, bool) {
        let conn = self.db.lock_read();
        let vid = variant_id.map(str::trim).unwrap_or("");
        let (found, total_avail) = if let Some(wh) = warehouse_id {
            let row = conn
                .prepare_cached(
                    "SELECT COUNT(*), COALESCE(SUM(MAX(0, on_hand - reserved)), 0)
                     FROM meow96_stock_buckets
                     WHERE tenant_id = ?1 AND product_id = ?2 AND variant_id = ?3 AND warehouse_id = ?4",
                )
                .and_then(|mut s| {
                    s.query_row(params![tenant_id, product_id, vid, wh], |r| {
                        Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?))
                    })
                })
                .unwrap_or((0, 0));
            (row.0 > 0, row.1)
        } else {
            let row = conn
                .prepare_cached(
                    "SELECT COUNT(*), COALESCE(SUM(MAX(0, on_hand - reserved)), 0)
                     FROM meow96_stock_buckets
                     WHERE tenant_id = ?1 AND product_id = ?2 AND variant_id = ?3",
                )
                .and_then(|mut s| {
                    s.query_row(params![tenant_id, product_id, vid], |r| {
                        Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?))
                    })
                })
                .unwrap_or((0, 0));
            (row.0 > 0, row.1)
        };
        (found, total_avail, found && total_avail > 0)
    }

    fn reserve_batch(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        order_id: Option<String>,
        items: &[(SkuKey, i64)],
        ttl_secs: i64,
        actor_id: &str,
    ) -> Result<Vec<StockHold>, CommerceError> {
        if items.is_empty() {
            return Ok(Vec::new());
        }
        // Single-SKU fast path avoids HashMap allocation (95%+ of checkout traffic).
        let ordered_items: Vec<(SkuKey, i64)> = if items.len() == 1 {
            let (k, qty) = &items[0];
            if k.tenant_id != tenant_id {
                return Err(CommerceError::CrossTenantViolation {
                    expected: tenant_id.to_string(),
                    actual: k.tenant_id.clone(),
                });
            }
            if *qty <= 0 {
                return Err(CommerceError::BadRequest(
                    "reservation quantity must be positive".to_string(),
                ));
            }
            vec![(k.clone(), *qty)]
        } else {
            let mut aggregated: HashMap<SkuKey, i64> = HashMap::with_capacity(items.len());
            for (k, qty) in items {
                if k.tenant_id != tenant_id {
                    return Err(CommerceError::CrossTenantViolation {
                        expected: tenant_id.to_string(),
                        actual: k.tenant_id.clone(),
                    });
                }
                if *qty <= 0 {
                    return Err(CommerceError::BadRequest(
                        "reservation quantity must be positive".to_string(),
                    ));
                }
                *aggregated.entry(k.clone()).or_insert(0) += *qty;
            }
            let mut v: Vec<(SkuKey, i64)> = aggregated.into_iter().collect();
            v.sort_by(|a, b| a.0.cmp(&b.0));
            v
        };

        let tid = tenant_id.to_string();
        let owner = owner_scope.to_string();
        let actor = actor_id.to_string();
        let next_fence = Arc::clone(&self.next_fence);
        let shard_tag = self.shard_tag;

        self.db.exec_write(move |conn| {
            let now = Utc::now();
            let expires_at = now + Duration::seconds(ttl_secs.clamp(15, 3_600));
            let expires_str = expires_at.to_rfc3339();
            let created_str = now.to_rfc3339();

            let mut buckets: Vec<(StockBucket, i64)> = Vec::with_capacity(ordered_items.len());
            for (key, qty) in ordered_items {
                let bucket = fetch_bucket_tx(conn, &key)?.ok_or_else(|| {
                    CommerceError::Conflict(format!(
                        "no stock bucket registered for {}",
                        key.stripe_key()
                    ))
                })?;
                if bucket.available() < qty {
                    return Err(CommerceError::Conflict(format!(
                        "insufficient stock for {}: requested {}, available {}",
                        key.stripe_key(),
                        qty,
                        bucket.available()
                    )));
                }
                buckets.push((bucket, qty));
            }

            let mut holds = Vec::with_capacity(buckets.len());
            for (mut bucket, qty) in buckets {
                bucket.reserved = bucket.reserved.saturating_add(qty);
                bucket.version = bucket.version.saturating_add(1);
                bucket.updated_at = now;
                bucket.verify_invariant()?;
                upsert_bucket_tx(conn, &bucket)?;

                let hold = StockHold {
                    hold_id: Self::format_hold_id(shard_tag),
                    fence_token: next_fence.fetch_add(1, Ordering::AcqRel),
                    tenant_id: tid.clone(),
                    owner_scope: owner.clone(),
                    order_id: order_id.clone(),
                    key: bucket.key.clone(),
                    quantity: qty,
                    status: HoldStatus::Active,
                    expires_at,
                    created_at: now,
                };
                {
                    let mut stmt = conn
                        .prepare_cached(
                            "INSERT INTO meow96_stock_holds
                             (hold_id, fence_token, tenant_id, owner_scope, order_id,
                              product_id, variant_id, warehouse_id, quantity, status, expires_at, created_at)
                             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
                        )
                        .map_err(|e| sqlite_err("prepare insert stock hold", e))?;
                    stmt.execute(params![
                        &hold.hold_id,
                        hold.fence_token as i64,
                        &hold.tenant_id,
                        &hold.owner_scope,
                        &hold.order_id,
                        &hold.key.product_id,
                        norm_variant(&hold.key.variant_id),
                        &hold.key.warehouse_id,
                        hold.quantity,
                        status_to_str(hold.status),
                        &expires_str,
                        &created_str,
                    ])
                    .map_err(|e| sqlite_err("insert stock hold", e))?;
                }
                insert_movement_tx(
                    conn,
                    bucket.key,
                    MovementKind::Hold,
                    -qty,
                    Some(hold.hold_id.clone()),
                    &actor,
                )?;
                holds.push(hold);
            }
            Ok(holds)
        })
    }

    fn commit_holds(
        &self,
        hold_ids: &[String],
        order_id: &str,
        actor_id: &str,
    ) -> Result<usize, CommerceError> {
        if hold_ids.is_empty() {
            return Ok(0);
        }
        let ids = hold_ids.to_vec();
        let oid = order_id.to_string();
        let actor = actor_id.to_string();

        self.db.exec_write(move |conn| {
            let now = Utc::now();
            let mut loaded: Vec<(String, SkuKey, i64)> = Vec::with_capacity(ids.len());
            {
                let mut sel = conn
                    .prepare_cached(
                        "SELECT tenant_id, product_id, variant_id, warehouse_id, quantity, status, expires_at
                         FROM meow96_stock_holds WHERE hold_id = ?1",
                    )
                    .map_err(|e| sqlite_err("prepare load hold for commit", e))?;
                for hid in &ids {
                    let row = sel
                        .query_row(params![hid], |r| {
                            Ok((
                                r.get::<_, String>(0)?,
                                r.get::<_, String>(1)?,
                                r.get::<_, String>(2)?,
                                r.get::<_, String>(3)?,
                                r.get::<_, i64>(4)?,
                                r.get::<_, String>(5)?,
                                r.get::<_, String>(6)?,
                            ))
                        })
                        .optional()
                        .map_err(|e| sqlite_err("load hold for commit", e))?;
                    let Some((tid, pid, vid, wh, qty, status, exp)) = row else {
                        return Err(CommerceError::NotFound(format!(
                            "stock hold '{hid}' not found"
                        )));
                    };
                    if status != "active" {
                        return Err(CommerceError::Conflict(format!(
                            "stock hold '{hid}' is not active (status={status})"
                        )));
                    }
                    if parse_dt(&exp) <= now {
                        return Err(CommerceError::Conflict(format!(
                            "stock hold '{hid}' expired before commit"
                        )));
                    }
                    loaded.push((
                        hid.clone(),
                        SkuKey::new(tid, pid, unnorm_variant(vid), wh),
                        qty,
                    ));
                }
            }

            let mut committed = 0usize;
            for (hid, key, qty) in loaded {
                {
                    let mut upd = conn
                        .prepare_cached(
                            "UPDATE meow96_stock_holds SET status = 'committed', order_id = ?1 WHERE hold_id = ?2",
                        )
                        .map_err(|e| sqlite_err("prepare mark hold committed", e))?;
                    upd.execute(params![&oid, &hid])
                        .map_err(|e| sqlite_err("mark hold committed", e))?;
                }
                if let Some(mut bucket) = fetch_bucket_tx(conn, &key)? {
                    bucket.reserved = bucket.reserved.saturating_sub(qty);
                    bucket.on_hand = bucket.on_hand.saturating_sub(qty);
                    bucket.committed_total = bucket.committed_total.saturating_add(qty);
                    bucket.version = bucket.version.saturating_add(1);
                    bucket.updated_at = now;
                    bucket.verify_invariant()?;
                    upsert_bucket_tx(conn, &bucket)?;
                }
                insert_movement_tx(
                    conn,
                    key,
                    MovementKind::Commit,
                    -qty,
                    Some(oid.clone()),
                    &actor,
                )?;
                committed += 1;
            }
            Ok(committed)
        })
    }

    fn release_holds(&self, hold_ids: &[String], actor_id: &str) -> Result<usize, CommerceError> {
        if hold_ids.is_empty() {
            return Ok(0);
        }
        let ids = hold_ids.to_vec();
        let actor = actor_id.to_string();

        self.db.exec_write(move |conn| {
            let now = Utc::now();
            let mut released = 0usize;
            for hid in ids {
                let row = {
                    let mut sel = conn
                        .prepare_cached(
                            "SELECT tenant_id, product_id, variant_id, warehouse_id, quantity, status
                             FROM meow96_stock_holds WHERE hold_id = ?1",
                        )
                        .map_err(|e| sqlite_err("prepare load hold for release", e))?;
                    sel.query_row(params![&hid], |r| {
                        Ok((
                            r.get::<_, String>(0)?,
                            r.get::<_, String>(1)?,
                            r.get::<_, String>(2)?,
                            r.get::<_, String>(3)?,
                            r.get::<_, i64>(4)?,
                            r.get::<_, String>(5)?,
                        ))
                    })
                    .optional()
                    .map_err(|e| sqlite_err("load hold for release", e))?
                };
                let Some((tid, pid, vid, wh, qty, status)) = row else {
                    continue;
                };
                if status != "active" {
                    continue;
                }
                {
                    let mut upd = conn
                        .prepare_cached(
                            "UPDATE meow96_stock_holds SET status = 'released' WHERE hold_id = ?1",
                        )
                        .map_err(|e| sqlite_err("prepare mark hold released", e))?;
                    upd.execute(params![&hid])
                        .map_err(|e| sqlite_err("mark hold released", e))?;
                }
                let key = SkuKey::new(tid, pid, unnorm_variant(vid), wh);
                if let Some(mut bucket) = fetch_bucket_tx(conn, &key)? {
                    bucket.reserved = bucket.reserved.saturating_sub(qty);
                    bucket.version = bucket.version.saturating_add(1);
                    bucket.updated_at = now;
                    upsert_bucket_tx(conn, &bucket)?;
                }
                insert_movement_tx(conn, key, MovementKind::Release, qty, Some(hid), &actor)?;
                released += 1;
            }
            Ok(released)
        })
    }

    fn restock_items(
        &self,
        items: &[(SkuKey, i64)],
        reference_id: &str,
        actor_id: &str,
    ) -> Result<(), CommerceError> {
        if items.is_empty() {
            return Ok(());
        }
        let owned = items.to_vec();
        let ref_id = reference_id.to_string();
        let actor = actor_id.to_string();

        self.db.exec_write(move |conn| {
            let now = Utc::now();
            for (key, qty) in owned {
                if qty <= 0 {
                    continue;
                }
                let mut bucket = fetch_bucket_tx(conn, &key)?.unwrap_or_else(|| StockBucket {
                    key: key.clone(),
                    on_hand: 0,
                    reserved: 0,
                    committed_total: 0,
                    version: 0,
                    updated_at: now,
                });
                bucket.on_hand = bucket.on_hand.saturating_add(qty);
                bucket.version = bucket.version.saturating_add(1);
                bucket.updated_at = now;
                upsert_bucket_tx(conn, &bucket)?;
                insert_movement_tx(
                    conn,
                    key,
                    MovementKind::RefundRestock,
                    qty,
                    Some(ref_id.clone()),
                    &actor,
                )?;
            }
            Ok(())
        })
    }

    fn transfer_stock(
        &self,
        from: &SkuKey,
        to: &SkuKey,
        quantity: i64,
        actor_id: &str,
    ) -> Result<(StockBucket, StockBucket), CommerceError> {
        if from.tenant_id != to.tenant_id {
            return Err(CommerceError::CrossTenantViolation {
                expected: from.tenant_id.clone(),
                actual: to.tenant_id.clone(),
            });
        }
        if from == to {
            return Err(CommerceError::BadRequest(
                "source and destination SKU keys must differ".to_string(),
            ));
        }
        if quantity <= 0 {
            return Err(CommerceError::BadRequest(
                "transfer quantity must be positive".to_string(),
            ));
        }
        let src_key = from.clone();
        let dst_key = to.clone();
        let actor = actor_id.to_string();

        self.db.exec_write(move |conn| {
            let now = Utc::now();
            let mut src = fetch_bucket_tx(conn, &src_key)?.ok_or_else(|| {
                CommerceError::NotFound(format!(
                    "source stock bucket {} missing",
                    src_key.stripe_key()
                ))
            })?;
            if src.available() < quantity {
                return Err(CommerceError::Conflict(format!(
                    "insufficient available stock in {}: have {}, need {}",
                    src_key.stripe_key(),
                    src.available(),
                    quantity
                )));
            }
            src.on_hand = src.on_hand.saturating_sub(quantity);
            src.version = src.version.saturating_add(1);
            src.updated_at = now;
            src.verify_invariant()?;
            upsert_bucket_tx(conn, &src)?;

            let mut dst = fetch_bucket_tx(conn, &dst_key)?.unwrap_or_else(|| StockBucket {
                key: dst_key.clone(),
                on_hand: 0,
                reserved: 0,
                committed_total: 0,
                version: 0,
                updated_at: now,
            });
            dst.on_hand = dst.on_hand.saturating_add(quantity);
            dst.version = dst.version.saturating_add(1);
            dst.updated_at = now;
            dst.verify_invariant()?;
            upsert_bucket_tx(conn, &dst)?;

            let ref_id = fast_prefixed_id("xfer_");
            insert_movement_tx(
                conn,
                src_key,
                MovementKind::TransferOut,
                -quantity,
                Some(ref_id.clone()),
                &actor,
            )?;
            insert_movement_tx(
                conn,
                dst_key,
                MovementKind::TransferIn,
                quantity,
                Some(ref_id),
                &actor,
            )?;
            Ok((src, dst))
        })
    }

    fn sweep_expired_holds(&self, now: DateTime<Utc>) -> usize {
        self.db
            .exec_write(move |conn| {
                let expired: Vec<(String, SkuKey, i64)> = {
                    let mut stmt = conn
                        .prepare_cached(
                            "SELECT hold_id, tenant_id, product_id, variant_id, warehouse_id, quantity, expires_at
                             FROM meow96_stock_holds
                             WHERE status = 'active' AND expires_at <= ?1",
                        )
                        .map_err(|e| sqlite_err("prepare sweep holds", e))?;
                    let now_rfc3339 = now.to_rfc3339();
                    let rows = stmt
                        .query_map(params![&now_rfc3339], |r| {
                            Ok((
                                r.get::<_, String>(0)?,
                                r.get::<_, String>(1)?,
                                r.get::<_, String>(2)?,
                                r.get::<_, String>(3)?,
                                r.get::<_, String>(4)?,
                                r.get::<_, i64>(5)?,
                                r.get::<_, String>(6)?,
                            ))
                        })
                        .map_err(|e| sqlite_err("query sweep holds", e))?;
                    rows.filter_map(Result::ok)
                        .filter(|(_, _, _, _, _, _, exp)| parse_dt(exp) <= now)
                        .map(|(hid, tid, pid, vid, wh, qty, _)| {
                            (hid, SkuKey::new(tid, pid, unnorm_variant(vid), wh), qty)
                        })
                        .collect()
                };

                let mut swept = 0usize;
                for (hid, key, qty) in expired {
                    if conn
                        .prepare_cached(
                            "UPDATE meow96_stock_holds SET status = 'expired' WHERE hold_id = ?1",
                        )
                        .and_then(|mut s| s.execute(params![&hid]))
                        .is_ok()
                    {
                        if let Ok(Some(mut b)) = fetch_bucket_tx(conn, &key) {
                            b.reserved = b.reserved.saturating_sub(qty);
                            b.version = b.version.saturating_add(1);
                            b.updated_at = now;
                            let _ = upsert_bucket_tx(conn, &b);
                        }
                        let _ = insert_movement_tx(
                            conn,
                            key,
                            MovementKind::ExpireRelease,
                            qty,
                            Some(hid),
                            "system:sweeper",
                        );
                        swept += 1;
                    }
                }
                Ok(swept)
            })
            .unwrap_or(0)
    }

    fn list_movements(&self, tenant_id: &str, limit: usize) -> Vec<InventoryMovement> {
        let conn = self.db.lock_read();
        let cap = limit.clamp(1, 500) as i64;
        let Ok(mut stmt) = conn.prepare_cached(
            "SELECT movement_json FROM meow96_inventory_movements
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

    fn verify_conservation(&self) -> ConservationReport {
        // Read buckets AND active holds on the SAME connection so conservation is atomic.
        let conn = self.db.lock_conn();
        let mut buckets = Vec::new();
        if let Ok(mut stmt) = conn.prepare_cached(
            "SELECT tenant_id, product_id, variant_id, warehouse_id,
                    on_hand, reserved, committed_total, version, updated_at
             FROM meow96_stock_buckets",
        ) {
            if let Ok(rows) = stmt.query_map([], |r| {
                Ok(StockBucket {
                    key: SkuKey::new(
                        r.get::<_, String>(0)?,
                        r.get::<_, String>(1)?,
                        unnorm_variant(r.get::<_, String>(2)?),
                        r.get::<_, String>(3)?,
                    ),
                    on_hand: r.get::<_, i64>(4)?,
                    reserved: r.get::<_, i64>(5)?,
                    committed_total: r.get::<_, i64>(6)?,
                    version: r.get::<_, i64>(7)? as u64,
                    updated_at: parse_dt(&r.get::<_, String>(8)?),
                })
            }) {
                buckets = rows.filter_map(Result::ok).collect();
            }
        }
        let mut active_by_key: HashMap<SkuKey, i64> = HashMap::new();
        let mut active_holds_checked = 0usize;
        if let Ok(mut stmt) = conn.prepare_cached(
            "SELECT tenant_id, product_id, variant_id, warehouse_id, quantity
             FROM meow96_stock_holds WHERE status = 'active'",
        ) {
            if let Ok(rows) = stmt.query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, i64>(4)?,
                ))
            }) {
                for (tid, pid, vid, wh, qty) in rows.filter_map(Result::ok) {
                    active_holds_checked += 1;
                    let k = SkuKey::new(tid, pid, unnorm_variant(vid), wh);
                    *active_by_key.entry(k).or_insert(0) += qty;
                }
            }
        }
        let mut violations = Vec::new();
        for bucket in &buckets {
            if let Err(err) = bucket.verify_invariant() {
                violations.push(err.to_string());
            }
            let expected = active_by_key.get(&bucket.key).copied().unwrap_or(0);
            if bucket.reserved != expected {
                violations.push(format!(
                    "hold sum mismatch for {}: bucket.reserved={} != sum(active_holds)={}",
                    bucket.key.stripe_key(),
                    bucket.reserved,
                    expected
                ));
            }
        }
        ConservationReport {
            healthy: violations.is_empty(),
            buckets_checked: buckets.len(),
            active_holds_checked,
            violations,
        }
    }

    fn export_buckets(&self) -> Vec<StockBucket> {
        let conn = self.db.lock_read();
        let Ok(mut stmt) = conn.prepare_cached(
            "SELECT tenant_id, product_id, variant_id, warehouse_id,
                    on_hand, reserved, committed_total, version, updated_at
             FROM meow96_stock_buckets",
        ) else {
            return Vec::new();
        };
        let Ok(rows) = stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, i64>(4)?,
                r.get::<_, i64>(5)?,
                r.get::<_, i64>(6)?,
                r.get::<_, i64>(7)?,
                r.get::<_, String>(8)?,
            ))
        }) else {
            return Vec::new();
        };
        rows.filter_map(Result::ok)
            .map(
                |(tid, pid, vid, wh, on_hand, reserved, committed_total, version, updated_at)| {
                    StockBucket {
                        key: SkuKey::new(tid, pid, unnorm_variant(vid), wh),
                        on_hand,
                        reserved,
                        committed_total,
                        version: version.max(0) as u64,
                        updated_at: parse_dt(&updated_at),
                    }
                },
            )
            .collect()
    }

    fn import_buckets(&self, buckets: Vec<StockBucket>) -> usize {
        self.db
            .exec_write(move |conn| {
                let mut count = 0usize;
                for mut b in buckets {
                    b.reserved = 0;
                    if upsert_bucket_tx(conn, &b).is_ok() {
                        count += 1;
                    }
                }
                Ok(count)
            })
            .unwrap_or(0)
    }
}
