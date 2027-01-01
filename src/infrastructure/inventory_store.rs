// [LAYER: INFRASTRUCTURE]
//! Variant-Aware, Multi-Warehouse Inventory Store with `StripedLocks<64>::lock_keys_ordered`,
//! Atomic Multi-SKU Soft-Hold Leases, Monotonic Fencing Tokens, and Mathematical Conservation Proofs.

use std::borrow::Borrow;
use std::collections::{HashMap, VecDeque};
use std::hash::{Hash, Hasher};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;

use chrono::{DateTime, Duration, Utc};
use uuid::Uuid;

use crate::domain::interfaces::{
    CommerceError, ConservationReport, HoldStatus, IInventoryStore, InventoryMovement,
    MovementKind, SkuKey, StockBucket, StockHold,
};
use crate::plumbing::crypto::fast_prefixed_id;
use crate::plumbing::sync::{SharedState, StripedLocks};

const MAX_MOVEMENT_LOG: usize = 8_192;
const MAX_HOLD_HISTORY: usize = 16_384;

/// Borrowed composite SKU index key `(tenant_id, product_id, variant_id)` for O(1) `available_for_sku`.
trait SkuIndexLookup {
    fn as_tuple(&self) -> (&str, &str, Option<&str>);
}

impl PartialEq for dyn SkuIndexLookup + '_ {
    fn eq(&self, other: &Self) -> bool {
        self.as_tuple() == other.as_tuple()
    }
}
impl Eq for dyn SkuIndexLookup + '_ {}
impl Hash for dyn SkuIndexLookup + '_ {
    fn hash<H: Hasher>(&self, state: &mut H) {
        let (t, p, v) = self.as_tuple();
        t.hash(state);
        p.hash(state);
        v.hash(state);
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct OwnedSkuIndexKey(String, String, Option<String>);

impl SkuIndexLookup for OwnedSkuIndexKey {
    fn as_tuple(&self) -> (&str, &str, Option<&str>) {
        (&self.0, &self.1, self.2.as_deref())
    }
}
impl Hash for OwnedSkuIndexKey {
    fn hash<H: Hasher>(&self, state: &mut H) {
        self.0.as_str().hash(state);
        self.1.as_str().hash(state);
        self.2.as_deref().hash(state);
    }
}
impl<'a> Borrow<dyn SkuIndexLookup + 'a> for OwnedSkuIndexKey {
    fn borrow(&self) -> &(dyn SkuIndexLookup + 'a) {
        self
    }
}

struct BorrowedSkuIndexKey<'a>(&'a str, &'a str, Option<&'a str>);
impl SkuIndexLookup for BorrowedSkuIndexKey<'_> {
    fn as_tuple(&self) -> (&str, &str, Option<&str>) {
        (self.0, self.1, self.2)
    }
}

#[derive(Debug, Default)]
struct InventoryState {
    buckets: HashMap<SkuKey, StockBucket>,
    /// Secondary O(1) index from `(tenant, product, variant)` -> warehouses carrying that SKU.
    sku_warehouses: HashMap<OwnedSkuIndexKey, Vec<SkuKey>>,
    holds: HashMap<String, StockHold>,
    hold_order: VecDeque<String>,
    movements: VecDeque<InventoryMovement>,
}

impl InventoryState {
    fn index_bucket_key(&mut self, key: &SkuKey) {
        let probe = BorrowedSkuIndexKey(&key.tenant_id, &key.product_id, key.variant_id.as_deref());
        if let Some(list) = self.sku_warehouses.get_mut(&probe as &dyn SkuIndexLookup) {
            if !list.contains(key) {
                list.push(key.clone());
            }
        } else {
            self.sku_warehouses.insert(
                OwnedSkuIndexKey(
                    key.tenant_id.clone(),
                    key.product_id.clone(),
                    key.variant_id.clone(),
                ),
                vec![key.clone()],
            );
        }
    }
}

/// Partitioned inventory adapter eliminating global lock contention and AB-BA deadlocks.
#[derive(Debug, Clone)]
pub struct PartitionedInventoryStore {
    stripes: Arc<StripedLocks<64>>,
    state: SharedState<InventoryState>,
    next_fence: Arc<AtomicU64>,
}

impl Default for PartitionedInventoryStore {
    fn default() -> Self {
        Self::new()
    }
}

impl PartitionedInventoryStore {
    pub fn new() -> Self {
        Self {
            stripes: Arc::new(StripedLocks::<64>::new()),
            state: SharedState::default(),
            next_fence: Arc::new(AtomicU64::new(1)),
        }
    }

    fn push_movement(
        state: &mut InventoryState,
        key: SkuKey,
        kind: MovementKind,
        delta: i64,
        reference_id: Option<String>,
        actor_id: &str,
    ) {
        if state.movements.len() >= MAX_MOVEMENT_LOG {
            state.movements.pop_front();
        }
        state.movements.push_back(InventoryMovement {
            movement_id: fast_prefixed_id("mov_"),
            key,
            kind,
            delta,
            reference_id,
            actor_id: actor_id.to_string(),
            created_at: Utc::now(),
        });
    }

    fn record_hold_bounded(state: &mut InventoryState, hold: StockHold) {
        let id = hold.hold_id.clone();
        state.holds.insert(id.clone(), hold);
        state.hold_order.push_back(id);
        let mut rotated = 0usize;
        let max_rotations = state.hold_order.len();
        while state.holds.len() > MAX_HOLD_HISTORY && rotated < max_rotations {
            let Some(oldest) = state.hold_order.pop_front() else {
                break;
            };
            // Never evict an Active hold; rotate past it so completed holds behind it ARE evicted.
            if let Some(h) = state.holds.get(&oldest) {
                if h.status == HoldStatus::Active {
                    state.hold_order.push_back(oldest);
                    rotated += 1;
                    continue;
                }
            }
            state.holds.remove(&oldest);
        }
    }
}

impl IInventoryStore for PartitionedInventoryStore {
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
        let _stripe = self.stripes.lock_key(&key.stripe_key());
        let mut guard = self.state.write();
        let now = Utc::now();
        let (bucket, delta) = if let Some(existing) = guard.buckets.get_mut(&key) {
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
            (existing.clone(), d)
        } else {
            let b = StockBucket {
                key: key.clone(),
                on_hand,
                reserved: 0,
                committed_total: 0,
                version: 1,
                updated_at: now,
            };
            guard.buckets.insert(key.clone(), b.clone());
            guard.index_bucket_key(&key);
            (b, on_hand)
        };
        Self::push_movement(
            &mut guard,
            key,
            MovementKind::Restock,
            delta,
            None,
            actor_id,
        );
        Ok(bucket)
    }

    fn get_bucket(&self, key: &SkuKey) -> Option<StockBucket> {
        self.state.read().buckets.get(key).cloned()
    }

    fn available_for_sku(
        &self,
        tenant_id: &str,
        product_id: &str,
        variant_id: Option<&str>,
        warehouse_id: Option<&str>,
    ) -> (bool, i64, bool) {
        let guard = self.state.read();
        let norm_vid = variant_id.map(str::trim).filter(|s| !s.is_empty());
        let probe = BorrowedSkuIndexKey(tenant_id, product_id, norm_vid);
        let Some(keys) = guard.sku_warehouses.get(&probe as &dyn SkuIndexLookup) else {
            return (false, 0, false);
        };
        let mut found = false;
        let mut total_avail = 0i64;
        for k in keys {
            if warehouse_id.is_none_or(|w| k.warehouse_id == w) {
                if let Some(b) = guard.buckets.get(k) {
                    found = true;
                    total_avail = total_avail.saturating_add(b.available());
                }
            }
        }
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

        // Single-SKU fast path (95%+ of checkout traffic): zero HashMap, zero Vec<String> stripe keys,
        // zero getrandom() syscalls.
        if items.len() == 1 {
            let (key, qty) = (&items[0].0, items[0].1);
            if key.tenant_id != tenant_id {
                return Err(CommerceError::CrossTenantViolation {
                    expected: tenant_id.to_string(),
                    actual: key.tenant_id.clone(),
                });
            }
            if qty <= 0 {
                return Err(CommerceError::BadRequest(
                    "reservation quantity must be positive".to_string(),
                ));
            }
            let _stripe_guard = self.stripes.lock_parts(&[
                key.tenant_id.as_bytes(),
                key.product_id.as_bytes(),
                key.variant_id.as_deref().unwrap_or("_").as_bytes(),
                key.warehouse_id.as_bytes(),
            ]);
            let mut guard = self.state.write();
            let now = Utc::now();
            let expires_at = now + Duration::seconds(ttl_secs.clamp(15, 3_600));
            let bucket = guard.buckets.get_mut(key).ok_or_else(|| {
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
            bucket.reserved = bucket.reserved.saturating_add(qty);
            bucket.version = bucket.version.saturating_add(1);
            bucket.updated_at = now;
            bucket.verify_invariant()?;

            let hold = StockHold {
                hold_id: fast_prefixed_id("hld_"),
                fence_token: self.next_fence.fetch_add(1, Ordering::AcqRel),
                tenant_id: tenant_id.to_string(),
                owner_scope: owner_scope.to_string(),
                order_id,
                key: key.clone(),
                quantity: qty,
                status: HoldStatus::Active,
                expires_at,
                created_at: now,
            };
            Self::push_movement(
                &mut guard,
                key.clone(),
                MovementKind::Hold,
                -qty,
                Some(hold.hold_id.clone()),
                actor_id,
            );
            Self::record_hold_bounded(&mut guard, hold.clone());
            return Ok(vec![hold]);
        }

        // Multi-SKU path: aggregate duplicate SKU lines before locking in deterministic ascending order.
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

        let mut ordered_items: Vec<(SkuKey, i64)> = aggregated.into_iter().collect();
        ordered_items.sort_by(|a, b| a.0.cmp(&b.0));

        // Deterministic ascending stripe-lock acquisition makes AB-BA deadlocks impossible.
        let stripe_keys: Vec<String> = ordered_items.iter().map(|(k, _)| k.stripe_key()).collect();
        let _guards = self.stripes.lock_keys_ordered(&stripe_keys);

        let mut guard = self.state.write();
        let now = Utc::now();
        let expires_at = now + Duration::seconds(ttl_secs.clamp(15, 3_600));

        // Phase 1: Validate ALL SKUs before mutating ANY bucket (all-or-nothing atomicity).
        for (key, qty) in &ordered_items {
            let bucket = guard.buckets.get(key).ok_or_else(|| {
                CommerceError::Conflict(format!(
                    "no stock bucket registered for {}",
                    key.stripe_key()
                ))
            })?;
            if bucket.available() < *qty {
                return Err(CommerceError::Conflict(format!(
                    "insufficient stock for {}: requested {}, available {}",
                    key.stripe_key(),
                    qty,
                    bucket.available()
                )));
            }
        }

        // Phase 2: Reserve all buckets and issue monotonic fenced holds.
        let mut holds = Vec::with_capacity(ordered_items.len());
        for (key, qty) in ordered_items {
            let bucket = guard.buckets.get_mut(&key).expect("validated in phase 1");
            bucket.reserved = bucket.reserved.saturating_add(qty);
            bucket.version = bucket.version.saturating_add(1);
            bucket.updated_at = now;
            bucket.verify_invariant()?;

            let hold = StockHold {
                hold_id: fast_prefixed_id("hld_"),
                fence_token: self.next_fence.fetch_add(1, Ordering::AcqRel),
                tenant_id: tenant_id.to_string(),
                owner_scope: owner_scope.to_string(),
                order_id: order_id.clone(),
                key: key.clone(),
                quantity: qty,
                status: HoldStatus::Active,
                expires_at,
                created_at: now,
            };
            Self::push_movement(
                &mut guard,
                key,
                MovementKind::Hold,
                -qty,
                Some(hold.hold_id.clone()),
                actor_id,
            );
            Self::record_hold_bounded(&mut guard, hold.clone());
            holds.push(hold);
        }

        Ok(holds)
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
        let mut guard = self.state.write();
        let now = Utc::now();

        // Pre-validate all holds so commit is atomic.
        for hid in hold_ids {
            let h = guard
                .holds
                .get(hid)
                .ok_or_else(|| CommerceError::NotFound(format!("stock hold '{hid}' not found")))?;
            if h.status != HoldStatus::Active {
                return Err(CommerceError::Conflict(format!(
                    "stock hold '{hid}' is not active (status={:?})",
                    h.status
                )));
            }
            if h.expires_at <= now {
                return Err(CommerceError::Conflict(format!(
                    "stock hold '{hid}' expired before commit"
                )));
            }
        }

        let mut committed = 0usize;
        for hid in hold_ids {
            let (key, qty) = {
                let h = guard.holds.get_mut(hid).expect("validated");
                h.status = HoldStatus::Committed;
                h.order_id = Some(order_id.to_string());
                (h.key.clone(), h.quantity)
            };
            if let Some(bucket) = guard.buckets.get_mut(&key) {
                bucket.reserved = bucket.reserved.saturating_sub(qty);
                bucket.on_hand = bucket.on_hand.saturating_sub(qty);
                bucket.committed_total = bucket.committed_total.saturating_add(qty);
                bucket.version = bucket.version.saturating_add(1);
                bucket.updated_at = now;
                bucket.verify_invariant()?;
            }
            Self::push_movement(
                &mut guard,
                key,
                MovementKind::Commit,
                -qty,
                Some(order_id.to_string()),
                actor_id,
            );
            committed += 1;
        }
        Ok(committed)
    }

    fn release_holds(&self, hold_ids: &[String], actor_id: &str) -> Result<usize, CommerceError> {
        if hold_ids.is_empty() {
            return Ok(0);
        }
        let mut guard = self.state.write();
        let now = Utc::now();
        let mut released = 0usize;
        for hid in hold_ids {
            let maybe_release = guard.holds.get_mut(hid).and_then(|h| {
                if h.status == HoldStatus::Active {
                    h.status = HoldStatus::Released;
                    Some((h.key.clone(), h.quantity))
                } else {
                    None
                }
            });
            if let Some((key, qty)) = maybe_release {
                if let Some(bucket) = guard.buckets.get_mut(&key) {
                    bucket.reserved = bucket.reserved.saturating_sub(qty);
                    bucket.version = bucket.version.saturating_add(1);
                    bucket.updated_at = now;
                }
                Self::push_movement(
                    &mut guard,
                    key,
                    MovementKind::Release,
                    qty,
                    Some(hid.clone()),
                    actor_id,
                );
                released += 1;
            }
        }
        Ok(released)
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
        let keys: Vec<String> = items.iter().map(|(k, _)| k.stripe_key()).collect();
        let _guards = self.stripes.lock_keys_ordered(&keys);
        let mut guard = self.state.write();
        let now = Utc::now();
        for (key, qty) in items {
            if *qty <= 0 {
                continue;
            }
            let mut inserted_new = false;
            let entry = guard.buckets.entry(key.clone()).or_insert_with(|| {
                inserted_new = true;
                StockBucket {
                    key: key.clone(),
                    on_hand: 0,
                    reserved: 0,
                    committed_total: 0,
                    version: 0,
                    updated_at: now,
                }
            });
            entry.on_hand = entry.on_hand.saturating_add(*qty);
            entry.version = entry.version.saturating_add(1);
            entry.updated_at = now;
            if inserted_new {
                guard.index_bucket_key(key);
            }
            Self::push_movement(
                &mut guard,
                key.clone(),
                MovementKind::RefundRestock,
                *qty,
                Some(reference_id.to_string()),
                actor_id,
            );
        }
        Ok(())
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
        let _guards = self
            .stripes
            .lock_keys_ordered(&[from.stripe_key(), to.stripe_key()]);
        let mut guard = self.state.write();
        let now = Utc::now();
        {
            let src = guard.buckets.get(from).ok_or_else(|| {
                CommerceError::NotFound(format!(
                    "source stock bucket {} missing",
                    from.stripe_key()
                ))
            })?;
            if src.available() < quantity {
                return Err(CommerceError::Conflict(format!(
                    "insufficient available stock in {}: have {}, need {}",
                    from.stripe_key(),
                    src.available(),
                    quantity
                )));
            }
        }
        let src_out = {
            let src = guard.buckets.get_mut(from).expect("validated");
            src.on_hand = src.on_hand.saturating_sub(quantity);
            src.version = src.version.saturating_add(1);
            src.updated_at = now;
            src.verify_invariant()?;
            src.clone()
        };
        let dst_out = {
            let mut inserted_new = false;
            let dst = guard.buckets.entry(to.clone()).or_insert_with(|| {
                inserted_new = true;
                StockBucket {
                    key: to.clone(),
                    on_hand: 0,
                    reserved: 0,
                    committed_total: 0,
                    version: 0,
                    updated_at: now,
                }
            });
            dst.on_hand = dst.on_hand.saturating_add(quantity);
            dst.version = dst.version.saturating_add(1);
            dst.updated_at = now;
            dst.verify_invariant()?;
            let cloned = dst.clone();
            if inserted_new {
                guard.index_bucket_key(to);
            }
            cloned
        };
        let ref_id = format!("xfer_{}", Uuid::new_v4().simple());
        Self::push_movement(
            &mut guard,
            from.clone(),
            MovementKind::TransferOut,
            -quantity,
            Some(ref_id.clone()),
            actor_id,
        );
        Self::push_movement(
            &mut guard,
            to.clone(),
            MovementKind::TransferIn,
            quantity,
            Some(ref_id),
            actor_id,
        );
        Ok((src_out, dst_out))
    }

    fn sweep_expired_holds(&self, now: DateTime<Utc>) -> usize {
        let mut guard = self.state.write();
        let expired_ids: Vec<String> = guard
            .holds
            .iter()
            .filter(|(_, h)| h.status == HoldStatus::Active && h.expires_at <= now)
            .map(|(id, _)| id.clone())
            .collect();
        let mut swept = 0usize;
        for hid in expired_ids {
            if let Some((key, qty)) = guard.holds.get_mut(&hid).map(|h| {
                h.status = HoldStatus::Expired;
                (h.key.clone(), h.quantity)
            }) {
                if let Some(b) = guard.buckets.get_mut(&key) {
                    b.reserved = b.reserved.saturating_sub(qty);
                    b.version = b.version.saturating_add(1);
                    b.updated_at = now;
                }
                Self::push_movement(
                    &mut guard,
                    key,
                    MovementKind::ExpireRelease,
                    qty,
                    Some(hid),
                    "system:sweeper",
                );
                swept += 1;
            }
        }
        swept
    }

    fn list_movements(&self, tenant_id: &str, limit: usize) -> Vec<InventoryMovement> {
        let guard = self.state.read();
        guard
            .movements
            .iter()
            .rev()
            .filter(|m| m.key.tenant_id == tenant_id)
            .take(limit.clamp(1, 500))
            .cloned()
            .collect()
    }

    fn verify_conservation(&self) -> ConservationReport {
        let guard = self.state.read();
        let mut violations = Vec::new();
        let mut active_by_key: HashMap<SkuKey, i64> = HashMap::new();
        let mut active_holds_checked = 0usize;

        for h in guard.holds.values() {
            if h.status == HoldStatus::Active {
                active_holds_checked += 1;
                *active_by_key.entry(h.key.clone()).or_insert(0) += h.quantity;
            }
        }

        for (key, bucket) in &guard.buckets {
            if let Err(err) = bucket.verify_invariant() {
                violations.push(err.to_string());
            }
            let expected_reserved = active_by_key.get(key).copied().unwrap_or(0);
            if bucket.reserved != expected_reserved {
                violations.push(format!(
                    "hold sum mismatch for {}: bucket.reserved={} != sum(active_holds)={}",
                    key.stripe_key(),
                    bucket.reserved,
                    expected_reserved
                ));
            }
        }

        ConservationReport {
            healthy: violations.is_empty(),
            buckets_checked: guard.buckets.len(),
            active_holds_checked,
            violations,
        }
    }

    fn export_buckets(&self) -> Vec<StockBucket> {
        self.state.read().buckets.values().cloned().collect()
    }

    fn import_buckets(&self, buckets: Vec<StockBucket>) -> usize {
        let mut guard = self.state.write();
        let mut count = 0usize;
        for mut b in buckets {
            // Ephemeral in-flight checkout holds do not survive process crashes;
            // reset reserved = 0 while preserving exact committed on_hand stock.
            b.reserved = 0;
            let key = b.key.clone();
            guard.buckets.insert(key.clone(), b);
            guard.index_bucket_key(&key);
            count += 1;
        }
        count
    }
}
