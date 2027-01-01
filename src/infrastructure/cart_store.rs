// [LAYER: INFRASTRUCTURE]
//! 64-Shard Cache-Padded Partitioned Shopping Cart Store (`ShardedCartStore`) with:
//! - `AtomicU64` occupied-shard bitmask (`TZCNT`/`BLSR` lock elision on sweeps & counts)
//! - Zero-allocation streaming FNV-1a shard routing & borrowed `(tenant_id, owner_scope)` lookups
//! - CAS optimistic versioning, bounded capacity eviction, and single-`Arc` shared state.

use std::borrow::Borrow;
use std::collections::HashMap;
use std::hash::{Hash, Hasher};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;

use chrono::Utc;
use parking_lot::RwLock;

use crate::domain::interfaces::{Cart, CommerceError, ICartStore};
use crate::plumbing::crypto::fnv1a_64_delimited;
use crate::plumbing::sync::CachePadded;

const NUM_SHARDS: usize = 64;
const DEFAULT_MAX_CARTS_PER_SHARD: usize = 512; // 32,768 bounded total active carts

/// Borrowed composite key trait enabling zero-allocation `HashMap` lookups by `(&str, &str)`.
trait CartPairKey {
    fn as_pair(&self) -> (&str, &str);
}

impl PartialEq for dyn CartPairKey + '_ {
    #[inline]
    fn eq(&self, other: &Self) -> bool {
        self.as_pair() == other.as_pair()
    }
}

impl Eq for dyn CartPairKey + '_ {}

impl Hash for dyn CartPairKey + '_ {
    #[inline]
    fn hash<H: Hasher>(&self, state: &mut H) {
        let (a, b) = self.as_pair();
        a.hash(state);
        b.hash(state);
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct OwnedCartKey(String, String);

impl CartPairKey for OwnedCartKey {
    #[inline]
    fn as_pair(&self) -> (&str, &str) {
        (&self.0, &self.1)
    }
}

impl Hash for OwnedCartKey {
    #[inline]
    fn hash<H: Hasher>(&self, state: &mut H) {
        self.0.as_str().hash(state);
        self.1.as_str().hash(state);
    }
}

impl<'a> Borrow<dyn CartPairKey + 'a> for OwnedCartKey {
    #[inline]
    fn borrow(&self) -> &(dyn CartPairKey + 'a) {
        self
    }
}

struct BorrowedCartKey<'a>(&'a str, &'a str);

impl CartPairKey for BorrowedCartKey<'_> {
    #[inline]
    fn as_pair(&self) -> (&str, &str) {
        (self.0, self.1)
    }
}

type CartShard = CachePadded<RwLock<HashMap<OwnedCartKey, Cart>>>;

struct CartStoreInner {
    shards: Box<[CartShard]>,
    active_shard_mask: AtomicU64,
    max_carts_per_shard: usize,
    reads_total: AtomicU64,
    writes_total: AtomicU64,
    cas_conflicts_total: AtomicU64,
    evictions_total: AtomicU64,
}

/// 64-shard concurrent cart store eliminating single-lock contention, false sharing,
/// and per-lookup composite key allocations during flash drops.
#[derive(Clone)]
pub struct ShardedCartStore {
    inner: Arc<CartStoreInner>,
}

impl Default for ShardedCartStore {
    fn default() -> Self {
        Self::new()
    }
}

impl ShardedCartStore {
    pub fn new() -> Self {
        Self::with_max_carts_per_shard(DEFAULT_MAX_CARTS_PER_SHARD)
    }

    pub fn with_max_carts_per_shard(max_carts_per_shard: usize) -> Self {
        let mut shards = Vec::with_capacity(NUM_SHARDS);
        for _ in 0..NUM_SHARDS {
            shards.push(CachePadded(RwLock::new(HashMap::new())));
        }
        Self {
            inner: Arc::new(CartStoreInner {
                shards: shards.into_boxed_slice(),
                active_shard_mask: AtomicU64::new(0),
                max_carts_per_shard: max_carts_per_shard.max(8),
                reads_total: AtomicU64::new(0),
                writes_total: AtomicU64::new(0),
                cas_conflicts_total: AtomicU64::new(0),
                evictions_total: AtomicU64::new(0),
            }),
        }
    }

    #[inline]
    pub fn shard_index(tenant_id: &str, owner_scope: &str) -> usize {
        (fnv1a_64_delimited(b':', &[tenant_id.as_bytes(), owner_scope.as_bytes()]) as usize)
            & (NUM_SHARDS - 1)
    }

    /// Visits ONLY occupied shards using hardware `TZCNT`/`BLSR` over `active_shard_mask`.
    pub fn active_cart_count(&self) -> usize {
        let mut mask = self.inner.active_shard_mask.load(Ordering::Acquire);
        let mut total = 0usize;
        while mask != 0 {
            let idx = mask.trailing_zeros() as usize;
            mask &= mask - 1;
            total += self.inner.shards[idx].0.read().len();
        }
        total
    }

    /// Exposes the occupied shard bitmask for diagnostics & T3 tests.
    #[inline]
    pub fn occupied_shard_mask(&self) -> u64 {
        self.inner.active_shard_mask.load(Ordering::Acquire)
    }
}

impl ICartStore for ShardedCartStore {
    fn get_cart(&self, tenant_id: &str, owner_scope: &str) -> Option<Cart> {
        self.inner.reads_total.fetch_add(1, Ordering::Relaxed);
        let idx = Self::shard_index(tenant_id, owner_scope);
        // Fast path: if shard bit is 0, no cart exists in this shard — skip RwLock completely!
        if (self.inner.active_shard_mask.load(Ordering::Acquire) & (1u64 << idx)) == 0 {
            return None;
        }
        let probe = BorrowedCartKey(tenant_id, owner_scope);
        self.inner.shards[idx]
            .0
            .read()
            .get(&probe as &dyn CartPairKey)
            .cloned()
    }

    fn save_cart(
        &self,
        mut cart: Cart,
        expected_version: Option<u64>,
    ) -> Result<Cart, CommerceError> {
        if cart.items.len() > Cart::MAX_LINES {
            return Err(CommerceError::BadRequest(format!(
                "cart exceeds maximum {} distinct line items",
                Cart::MAX_LINES
            )));
        }
        let idx = Self::shard_index(&cart.tenant_id, &cart.owner_scope);
        let mut shard = self.inner.shards[idx].0.write();

        let probe = BorrowedCartKey(&cart.tenant_id, &cart.owner_scope);
        if let Some(existing) = shard.get_mut(&probe as &dyn CartPairKey) {
            if let Some(expected) = expected_version {
                if existing.version != expected {
                    self.inner
                        .cas_conflicts_total
                        .fetch_add(1, Ordering::Relaxed);
                    return Err(CommerceError::Conflict(format!(
                        "cart version mismatch: expected {expected}, current {}",
                        existing.version
                    )));
                }
            }
            cart.version = existing.version.saturating_add(1);
            cart.recompute_totals();
            cart.updated_at = Utc::now();
            *existing = cart.clone();
            self.inner.writes_total.fetch_add(1, Ordering::Relaxed);
            return Ok(cart);
        }

        if let Some(expected) = expected_version {
            if expected != 0 {
                self.inner
                    .cas_conflicts_total
                    .fetch_add(1, Ordering::Relaxed);
                return Err(CommerceError::Conflict(format!(
                    "cart version mismatch: expected {expected}, current 0"
                )));
            }
        }
        if shard.len() >= self.inner.max_carts_per_shard {
            let evict = shard
                .iter()
                .min_by_key(|(_, c)| (!c.is_guest, c.updated_at))
                .map(|(k, _)| k.clone());
            if let Some(evict_key) = evict {
                shard.remove(&evict_key);
                self.inner.evictions_total.fetch_add(1, Ordering::Relaxed);
            }
        }
        let was_empty = shard.is_empty();
        cart.version = 1;
        cart.recompute_totals();
        cart.updated_at = Utc::now();
        let key = OwnedCartKey(cart.tenant_id.clone(), cart.owner_scope.clone());
        shard.insert(key, cart.clone());
        if was_empty {
            self.inner
                .active_shard_mask
                .fetch_or(1u64 << idx, Ordering::Release);
        }
        self.inner.writes_total.fetch_add(1, Ordering::Relaxed);
        Ok(cart)
    }

    fn delete_cart(&self, tenant_id: &str, owner_scope: &str) {
        let idx = Self::shard_index(tenant_id, owner_scope);
        if (self.inner.active_shard_mask.load(Ordering::Acquire) & (1u64 << idx)) == 0 {
            return;
        }
        let mut shard = self.inner.shards[idx].0.write();
        let probe = BorrowedCartKey(tenant_id, owner_scope);
        shard.remove(&probe as &dyn CartPairKey);
        if shard.is_empty() {
            self.inner
                .active_shard_mask
                .fetch_and(!(1u64 << idx), Ordering::Release);
        }
    }

    fn sweep_stale(&self, max_guest_idle_secs: u64, max_member_idle_secs: u64) -> (usize, usize) {
        let now = Utc::now();
        let mut guests_swept = 0usize;
        let mut members_swept = 0usize;
        let mut mask = self.inner.active_shard_mask.load(Ordering::Acquire);
        while mask != 0 {
            let idx = mask.trailing_zeros() as usize;
            mask &= mask - 1;
            let mut guard = self.inner.shards[idx].0.write();
            guard.retain(|_, cart| {
                let age = now
                    .signed_duration_since(cart.updated_at)
                    .num_seconds()
                    .max(0) as u64;
                if cart.is_guest && age >= max_guest_idle_secs {
                    guests_swept += 1;
                    false
                } else if !cart.is_guest && age >= max_member_idle_secs {
                    members_swept += 1;
                    false
                } else {
                    true
                }
            });
            if guard.is_empty() {
                self.inner
                    .active_shard_mask
                    .fetch_and(!(1u64 << idx), Ordering::Release);
            }
        }
        (guests_swept, members_swept)
    }

    fn list_abandoned_carts(&self, tenant_id: &str, min_idle_secs: u64, limit: usize) -> Vec<Cart> {
        let now = Utc::now();
        let mut out = Vec::new();
        let mut mask = self.inner.active_shard_mask.load(Ordering::Acquire);
        while mask != 0 {
            let idx = mask.trailing_zeros() as usize;
            mask &= mask - 1;
            let guard = self.inner.shards[idx].0.read();
            for cart in guard.values() {
                if cart.tenant_id != tenant_id || cart.items.is_empty() {
                    continue;
                }
                let age = now
                    .signed_duration_since(cart.updated_at)
                    .num_seconds()
                    .max(0) as u64;
                if age >= min_idle_secs {
                    out.push(cart.clone());
                }
            }
        }
        out.sort_by(|a, b| b.subtotal_minor.cmp(&a.subtotal_minor));
        out.truncate(limit.clamp(1, 200));
        out
    }

    fn stats_json(&self) -> serde_json::Value {
        serde_json::json!({
            "shards": NUM_SHARDS,
            "max_carts_per_shard": self.inner.max_carts_per_shard,
            "active_carts": self.active_cart_count(),
            "occupied_shards": self.inner.active_shard_mask.load(Ordering::Relaxed).count_ones(),
            "reads_total": self.inner.reads_total.load(Ordering::Relaxed),
            "writes_total": self.inner.writes_total.load(Ordering::Relaxed),
            "cas_conflicts_total": self.inner.cas_conflicts_total.load(Ordering::Relaxed),
            "evictions_total": self.inner.evictions_total.load(Ordering::Relaxed),
        })
    }
}
