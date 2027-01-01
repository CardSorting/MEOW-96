// [LAYER: INFRASTRUCTURE]
//! Shared prepared-statement SQLite SQL row helpers for `SqliteInventoryStore`.

use std::sync::atomic::{AtomicU64, Ordering};

use chrono::{DateTime, Utc};
use rusqlite::{params, Connection, OptionalExtension};

use crate::domain::interfaces::{
    CommerceError, HoldStatus, InventoryMovement, MovementKind, SkuKey, StockBucket,
};
use crate::infrastructure::sqlite_store::{serde_err, sqlite_err};
use crate::plumbing::crypto::fast_prefixed_id;

const MAX_MOVEMENTS_STORED: i64 = 16_384;
static MOVEMENT_PRUNE_COUNTER: AtomicU64 = AtomicU64::new(0);

pub(crate) fn norm_variant(v: &Option<String>) -> &str {
    v.as_deref().map(str::trim).unwrap_or("")
}

pub(crate) fn unnorm_variant(v: String) -> Option<String> {
    if v.is_empty() {
        None
    } else {
        Some(v)
    }
}

pub(crate) fn status_to_str(s: HoldStatus) -> &'static str {
    match s {
        HoldStatus::Active => "active",
        HoldStatus::Committed => "committed",
        HoldStatus::Released => "released",
        HoldStatus::Expired => "expired",
    }
}

pub(crate) fn parse_dt(raw: &str) -> DateTime<Utc> {
    DateTime::parse_from_rfc3339(raw)
        .map(|d| d.with_timezone(&Utc))
        .unwrap_or_else(|_| Utc::now())
}

pub(crate) fn fetch_bucket_tx(
    conn: &Connection,
    key: &SkuKey,
) -> Result<Option<StockBucket>, CommerceError> {
    let vid = norm_variant(&key.variant_id);
    let mut stmt = conn
        .prepare_cached(
            "SELECT on_hand, reserved, committed_total, version, updated_at
             FROM meow96_stock_buckets
             WHERE tenant_id = ?1 AND product_id = ?2 AND variant_id = ?3 AND warehouse_id = ?4",
        )
        .map_err(|e| sqlite_err("prepare fetch stock bucket", e))?;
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
        .map_err(|e| sqlite_err("fetch stock bucket", e))?;
    Ok(row.map(
        |(on_hand, reserved, committed_total, version, updated_at)| StockBucket {
            key: key.clone(),
            on_hand,
            reserved,
            committed_total,
            version: version.max(0) as u64,
            updated_at: parse_dt(&updated_at),
        },
    ))
}

pub(crate) fn upsert_bucket_tx(conn: &Connection, b: &StockBucket) -> Result<(), CommerceError> {
    let vid = norm_variant(&b.key.variant_id);
    let mut stmt = conn
        .prepare_cached(
            "INSERT INTO meow96_stock_buckets
             (tenant_id, product_id, variant_id, warehouse_id, on_hand, reserved, committed_total, version, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
             ON CONFLICT(tenant_id, product_id, variant_id, warehouse_id) DO UPDATE SET
               on_hand = excluded.on_hand,
               reserved = excluded.reserved,
               committed_total = excluded.committed_total,
               version = excluded.version,
               updated_at = excluded.updated_at",
        )
        .map_err(|e| sqlite_err("prepare upsert stock bucket", e))?;
    stmt.execute(params![
        &b.key.tenant_id,
        &b.key.product_id,
        vid,
        &b.key.warehouse_id,
        b.on_hand,
        b.reserved,
        b.committed_total,
        b.version as i64,
        b.updated_at.to_rfc3339(),
    ])
    .map_err(|e| sqlite_err("upsert stock bucket", e))?;
    Ok(())
}

pub(crate) fn insert_movement_tx(
    conn: &Connection,
    key: SkuKey,
    kind: MovementKind,
    delta: i64,
    reference_id: Option<String>,
    actor_id: &str,
) -> Result<(), CommerceError> {
    let tenant_id = key.tenant_id.clone();
    let mov = InventoryMovement {
        movement_id: fast_prefixed_id("mov_"),
        key,
        kind,
        delta,
        reference_id,
        actor_id: actor_id.to_string(),
        created_at: Utc::now(),
    };
    let json = serde_json::to_string(&mov).map_err(|e| serde_err("serialize movement", e))?;
    let mut stmt = conn
        .prepare_cached(
            "INSERT INTO meow96_inventory_movements (tenant_id, movement_json) VALUES (?1, ?2)",
        )
        .map_err(|e| sqlite_err("prepare insert movement", e))?;
    stmt.execute(params![&tenant_id, &json])
        .map_err(|e| sqlite_err("insert movement", e))?;
    // Amortize bounded-ring cleanup to 1-in-64 writes (eliminating a table scan per checkout).
    if MOVEMENT_PRUNE_COUNTER.fetch_add(1, Ordering::Relaxed) & 63 == 0 {
        if let Ok(mut del) = conn.prepare_cached(
            "DELETE FROM meow96_inventory_movements
             WHERE seq <= (SELECT MAX(seq) - ?1 FROM meow96_inventory_movements)",
        ) {
            let _ = del.execute(params![MAX_MOVEMENTS_STORED]);
        }
    }
    Ok(())
}
