// [LAYER: INFRASTRUCTURE]
//! Multi-Tenant Partitioned SQLite WAL Pods (`SqlitePodCluster` — Shopify Pods / Turso
//! per-tenant shard architecture) eliminating cross-tenant single-writer contention.
//!
//! Each shard owns an independent SQLite WAL database file, Group-Commit writer, and
//! concurrent reader pool. Routing is deterministic via `fnv1a_64(tenant_id) % N`.

use std::collections::HashMap;
use std::sync::Arc;

use chrono::{DateTime, Utc};

use crate::domain::interfaces::{
    CommerceError, ConservationReport, CurrencyCode, ICatalogStore, IInventoryStore, ILedgerStore,
    IOrderStore, IPromotionStore, InventoryMovement, JournalEntry, JournalLeg, LedgerSnapshotState,
    LedgerVerificationReport, Order, PaymentIntentRecord, Product, PromoCustomerUsageRecord,
    Promotion, SkuKey, StockBucket, StockHold, StoreCreditEntry, StoreCreditTxKind,
};
use crate::infrastructure::sqlite_store::{
    SqliteCatalogStore, SqliteInventoryStore, SqliteLedgerStore, SqliteOrderStore,
    SqlitePromotionStore, SqliteStoreHandle,
};
use crate::plumbing::crypto::fnv1a_64;

#[inline]
fn tenant_shard_idx(tenant_id: &str, shard_count: usize) -> usize {
    (fnv1a_64(tenant_id.as_bytes()) as usize) % shard_count
}

fn parse_hold_shard_prefix(hold_id: &str, shard_count: usize) -> Option<usize> {
    let rest = hold_id.strip_prefix("hld_s")?;
    let sep = rest.find('_')?;
    let idx: usize = rest[..sep].parse().ok()?;
    (idx < shard_count).then_some(idx)
}

/// Multi-pod SQLite WAL cluster (`shard 0` at `base_path`, `shards 1..N` at `<base_path>.shard{k}`).
#[derive(Clone)]
pub struct SqlitePodCluster {
    handles: Arc<[SqliteStoreHandle]>,
}

impl SqlitePodCluster {
    pub fn open(
        base_path: &str,
        shard_count: usize,
        reader_pool_size: usize,
    ) -> Result<Self, CommerceError> {
        let count = shard_count.clamp(1, 16);
        let mut handles = Vec::with_capacity(count);
        for idx in 0..count {
            let path = if idx == 0 {
                base_path.to_string()
            } else {
                format!("{base_path}.shard{idx}")
            };
            handles.push(SqliteStoreHandle::open_with_reader_pool_size(
                &path,
                reader_pool_size,
            )?);
        }
        Ok(Self {
            handles: Arc::from(handles.into_boxed_slice()),
        })
    }

    /// Primary control-plane handle (shard 0) for global tenant/breakwater registries.
    pub fn control_handle(&self) -> SqliteStoreHandle {
        self.handles[0].clone()
    }

    pub fn shard_count(&self) -> usize {
        self.handles.len()
    }

    pub fn catalog_store(&self) -> ShardedSqliteCatalogStore {
        let shards: Vec<_> = self
            .handles
            .iter()
            .cloned()
            .map(SqliteCatalogStore::new)
            .collect();
        ShardedSqliteCatalogStore {
            shards: Arc::from(shards.into_boxed_slice()),
        }
    }

    pub fn promotion_store(&self) -> ShardedSqlitePromotionStore {
        let shards: Vec<_> = self
            .handles
            .iter()
            .cloned()
            .map(SqlitePromotionStore::new)
            .collect();
        ShardedSqlitePromotionStore {
            shards: Arc::from(shards.into_boxed_slice()),
        }
    }

    pub fn inventory_store(&self) -> ShardedSqliteInventoryStore {
        let shards: Vec<_> = self
            .handles
            .iter()
            .enumerate()
            .map(|(i, h)| SqliteInventoryStore::new_with_shard(h.clone(), Some(i)))
            .collect();
        ShardedSqliteInventoryStore {
            shards: Arc::from(shards.into_boxed_slice()),
        }
    }

    pub fn order_store(&self) -> ShardedSqliteOrderStore {
        let shards: Vec<_> = self
            .handles
            .iter()
            .cloned()
            .map(SqliteOrderStore::new)
            .collect();
        ShardedSqliteOrderStore {
            shards: Arc::from(shards.into_boxed_slice()),
        }
    }

    pub fn ledger_store(&self) -> ShardedSqliteLedgerStore {
        let shards: Vec<_> = self
            .handles
            .iter()
            .cloned()
            .map(SqliteLedgerStore::new)
            .collect();
        ShardedSqliteLedgerStore {
            shards: Arc::from(shards.into_boxed_slice()),
        }
    }
}

#[derive(Clone)]
pub struct ShardedSqliteCatalogStore {
    shards: Arc<[SqliteCatalogStore]>,
}

impl ICatalogStore for ShardedSqliteCatalogStore {
    fn upsert_product(&self, product: Product) -> Result<Product, CommerceError> {
        let idx = tenant_shard_idx(&product.tenant_id, self.shards.len());
        self.shards[idx].upsert_product(product)
    }
    fn get_product(&self, tenant_id: &str, product_id: &str) -> Result<Product, CommerceError> {
        self.shards[tenant_shard_idx(tenant_id, self.shards.len())]
            .get_product(tenant_id, product_id)
    }
    fn list_products(&self, tenant_id: &str) -> Vec<Product> {
        self.shards[tenant_shard_idx(tenant_id, self.shards.len())].list_products(tenant_id)
    }
    fn count_products(&self, tenant_id: &str) -> usize {
        self.shards[tenant_shard_idx(tenant_id, self.shards.len())].count_products(tenant_id)
    }
}

#[derive(Clone)]
pub struct ShardedSqlitePromotionStore {
    shards: Arc<[SqlitePromotionStore]>,
}

impl IPromotionStore for ShardedSqlitePromotionStore {
    fn upsert_promotion(&self, promo: Promotion) -> Result<Promotion, CommerceError> {
        let idx = tenant_shard_idx(&promo.tenant_id, self.shards.len());
        self.shards[idx].upsert_promotion(promo)
    }
    fn get_by_code(&self, tenant_id: &str, code: &str) -> Option<Promotion> {
        self.shards[tenant_shard_idx(tenant_id, self.shards.len())].get_by_code(tenant_id, code)
    }
    fn list_promotions(&self, tenant_id: &str) -> Vec<Promotion> {
        self.shards[tenant_shard_idx(tenant_id, self.shards.len())].list_promotions(tenant_id)
    }
    fn consume_codes(
        &self,
        tenant_id: &str,
        codes: &[String],
        customer_key: &str,
    ) -> Result<(), CommerceError> {
        self.shards[tenant_shard_idx(tenant_id, self.shards.len())].consume_codes(
            tenant_id,
            codes,
            customer_key,
        )
    }
    fn customer_usage_count(&self, tenant_id: &str, code: &str, customer_key: &str) -> u32 {
        self.shards[tenant_shard_idx(tenant_id, self.shards.len())].customer_usage_count(
            tenant_id,
            code,
            customer_key,
        )
    }
    fn export_customer_uses(&self) -> Vec<PromoCustomerUsageRecord> {
        let mut all = Vec::new();
        for s in self.shards.iter() {
            all.extend(s.export_customer_uses());
        }
        all
    }
    fn import_customer_uses(&self, rows: Vec<PromoCustomerUsageRecord>) -> usize {
        let mut by_shard: HashMap<usize, Vec<PromoCustomerUsageRecord>> = HashMap::new();
        for r in rows {
            by_shard
                .entry(tenant_shard_idx(&r.tenant_id, self.shards.len()))
                .or_default()
                .push(r);
        }
        let mut total = 0usize;
        for (idx, group) in by_shard {
            total += self.shards[idx].import_customer_uses(group);
        }
        total
    }
}

#[derive(Clone)]
pub struct ShardedSqliteInventoryStore {
    shards: Arc<[SqliteInventoryStore]>,
}

impl IInventoryStore for ShardedSqliteInventoryStore {
    fn set_stock(
        &self,
        key: SkuKey,
        on_hand: i64,
        actor_id: &str,
    ) -> Result<StockBucket, CommerceError> {
        let idx = tenant_shard_idx(&key.tenant_id, self.shards.len());
        self.shards[idx].set_stock(key, on_hand, actor_id)
    }
    fn get_bucket(&self, key: &SkuKey) -> Option<StockBucket> {
        self.shards[tenant_shard_idx(&key.tenant_id, self.shards.len())].get_bucket(key)
    }
    fn available_for_sku(
        &self,
        tenant_id: &str,
        product_id: &str,
        variant_id: Option<&str>,
        warehouse_id: Option<&str>,
    ) -> (bool, i64, bool) {
        self.shards[tenant_shard_idx(tenant_id, self.shards.len())].available_for_sku(
            tenant_id,
            product_id,
            variant_id,
            warehouse_id,
        )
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
        self.shards[tenant_shard_idx(tenant_id, self.shards.len())].reserve_batch(
            tenant_id,
            owner_scope,
            order_id,
            items,
            ttl_secs,
            actor_id,
        )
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
        // Fast O(1) route when all hold IDs carry the same shard prefix (always true for a tenant).
        if let Some(first_idx) = parse_hold_shard_prefix(&hold_ids[0], self.shards.len()) {
            if hold_ids
                .iter()
                .all(|h| parse_hold_shard_prefix(h, self.shards.len()) == Some(first_idx))
            {
                return self.shards[first_idx].commit_holds(hold_ids, order_id, actor_id);
            }
        }
        let mut by_shard: HashMap<usize, Vec<String>> = HashMap::new();
        for hid in hold_ids {
            let idx = parse_hold_shard_prefix(hid, self.shards.len()).unwrap_or(0);
            by_shard.entry(idx).or_default().push(hid.clone());
        }
        let mut total = 0usize;
        for (idx, group) in by_shard {
            total += self.shards[idx].commit_holds(&group, order_id, actor_id)?;
        }
        Ok(total)
    }
    fn release_holds(&self, hold_ids: &[String], actor_id: &str) -> Result<usize, CommerceError> {
        if hold_ids.is_empty() {
            return Ok(0);
        }
        if let Some(first_idx) = parse_hold_shard_prefix(&hold_ids[0], self.shards.len()) {
            if hold_ids
                .iter()
                .all(|h| parse_hold_shard_prefix(h, self.shards.len()) == Some(first_idx))
            {
                return self.shards[first_idx].release_holds(hold_ids, actor_id);
            }
        }
        let mut total = 0usize;
        for s in self.shards.iter() {
            total += s.release_holds(hold_ids, actor_id)?;
        }
        Ok(total)
    }
    fn restock_items(
        &self,
        items: &[(SkuKey, i64)],
        reference_id: &str,
        actor_id: &str,
    ) -> Result<(), CommerceError> {
        let mut by_shard: HashMap<usize, Vec<(SkuKey, i64)>> = HashMap::new();
        for (k, q) in items {
            by_shard
                .entry(tenant_shard_idx(&k.tenant_id, self.shards.len()))
                .or_default()
                .push((k.clone(), *q));
        }
        for (idx, group) in by_shard {
            self.shards[idx].restock_items(&group, reference_id, actor_id)?;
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
        self.shards[tenant_shard_idx(&from.tenant_id, self.shards.len())]
            .transfer_stock(from, to, quantity, actor_id)
    }
    fn sweep_expired_holds(&self, now: DateTime<Utc>) -> usize {
        self.shards.iter().map(|s| s.sweep_expired_holds(now)).sum()
    }
    fn list_movements(&self, tenant_id: &str, limit: usize) -> Vec<InventoryMovement> {
        self.shards[tenant_shard_idx(tenant_id, self.shards.len())].list_movements(tenant_id, limit)
    }
    fn verify_conservation(&self) -> ConservationReport {
        let mut buckets_checked = 0usize;
        let mut active_holds_checked = 0usize;
        let mut violations = Vec::new();
        for s in self.shards.iter() {
            let r = s.verify_conservation();
            buckets_checked += r.buckets_checked;
            active_holds_checked += r.active_holds_checked;
            violations.extend(r.violations);
        }
        ConservationReport {
            healthy: violations.is_empty(),
            buckets_checked,
            active_holds_checked,
            violations,
        }
    }
    fn export_buckets(&self) -> Vec<StockBucket> {
        let mut all = Vec::new();
        for s in self.shards.iter() {
            all.extend(s.export_buckets());
        }
        all
    }
    fn import_buckets(&self, buckets: Vec<StockBucket>) -> usize {
        let mut by_shard: HashMap<usize, Vec<StockBucket>> = HashMap::new();
        for b in buckets {
            by_shard
                .entry(tenant_shard_idx(&b.key.tenant_id, self.shards.len()))
                .or_default()
                .push(b);
        }
        let mut total = 0usize;
        for (idx, group) in by_shard {
            total += self.shards[idx].import_buckets(group);
        }
        total
    }
}

#[derive(Clone)]
pub struct ShardedSqliteOrderStore {
    shards: Arc<[SqliteOrderStore]>,
}

impl IOrderStore for ShardedSqliteOrderStore {
    fn insert_order(&self, order: Order) -> Result<Order, CommerceError> {
        let idx = tenant_shard_idx(&order.tenant_id, self.shards.len());
        self.shards[idx].insert_order(order)
    }
    fn update_order(&self, order: Order, expected_version: u64) -> Result<Order, CommerceError> {
        let idx = tenant_shard_idx(&order.tenant_id, self.shards.len());
        self.shards[idx].update_order(order, expected_version)
    }
    fn get_order(&self, tenant_id: &str, order_id: &str) -> Result<Order, CommerceError> {
        self.shards[tenant_shard_idx(tenant_id, self.shards.len())].get_order(tenant_id, order_id)
    }
    fn find_by_idempotency(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        idempotency_key: &str,
    ) -> Option<Order> {
        self.shards[tenant_shard_idx(tenant_id, self.shards.len())].find_by_idempotency(
            tenant_id,
            owner_scope,
            idempotency_key,
        )
    }
    fn find_by_payment_intent(&self, tenant_id: &str, payment_intent_id: &str) -> Option<Order> {
        self.shards[tenant_shard_idx(tenant_id, self.shards.len())]
            .find_by_payment_intent(tenant_id, payment_intent_id)
    }
    fn list_orders_for_owner(&self, tenant_id: &str, owner_scope: &str) -> Vec<Order> {
        self.shards[tenant_shard_idx(tenant_id, self.shards.len())]
            .list_orders_for_owner(tenant_id, owner_scope)
    }
    fn list_orders(&self, tenant_id: &str, limit: usize) -> Vec<Order> {
        self.shards[tenant_shard_idx(tenant_id, self.shards.len())].list_orders(tenant_id, limit)
    }
    fn export_all_orders(&self, tenant_id: &str) -> Vec<Order> {
        self.shards[tenant_shard_idx(tenant_id, self.shards.len())].export_all_orders(tenant_id)
    }
    fn save_payment_intent(&self, intent: PaymentIntentRecord) -> Result<(), CommerceError> {
        let idx = tenant_shard_idx(&intent.tenant_id, self.shards.len());
        self.shards[idx].save_payment_intent(intent)
    }
    fn get_payment_intent(&self, tenant_id: &str, intent_id: &str) -> Option<PaymentIntentRecord> {
        self.shards[tenant_shard_idx(tenant_id, self.shards.len())]
            .get_payment_intent(tenant_id, intent_id)
    }
    fn claim_webhook_event(&self, event_id: &str) -> bool {
        let idx = (fnv1a_64(event_id.as_bytes()) as usize) % self.shards.len();
        self.shards[idx].claim_webhook_event(event_id)
    }
}

#[derive(Clone)]
pub struct ShardedSqliteLedgerStore {
    shards: Arc<[SqliteLedgerStore]>,
}

impl ILedgerStore for ShardedSqliteLedgerStore {
    fn append_entry(
        &self,
        tenant_id: &str,
        reference_id: &str,
        currency: CurrencyCode,
        memo: String,
        legs: Vec<JournalLeg>,
    ) -> Result<JournalEntry, CommerceError> {
        self.shards[tenant_shard_idx(tenant_id, self.shards.len())].append_entry(
            tenant_id,
            reference_id,
            currency,
            memo,
            legs,
        )
    }
    fn list_entries(&self, tenant_id: &str, limit: usize) -> Vec<JournalEntry> {
        self.shards[tenant_shard_idx(tenant_id, self.shards.len())].list_entries(tenant_id, limit)
    }
    fn verify_tenant_chain(&self, tenant_id: &str) -> LedgerVerificationReport {
        self.shards[tenant_shard_idx(tenant_id, self.shards.len())].verify_tenant_chain(tenant_id)
    }
    fn get_store_credit_balance(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        currency: &CurrencyCode,
    ) -> i64 {
        self.shards[tenant_shard_idx(tenant_id, self.shards.len())].get_store_credit_balance(
            tenant_id,
            owner_scope,
            currency,
        )
    }
    fn adjust_store_credit(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        currency: CurrencyCode,
        delta_minor: i64,
        reference_id: &str,
    ) -> Result<i64, CommerceError> {
        self.shards[tenant_shard_idx(tenant_id, self.shards.len())].adjust_store_credit(
            tenant_id,
            owner_scope,
            currency,
            delta_minor,
            reference_id,
        )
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
        self.shards[tenant_shard_idx(tenant_id, self.shards.len())].record_store_credit_tx(
            tenant_id,
            owner_scope,
            currency,
            kind,
            delta_minor,
            reference_id,
            memo,
            emit_journal,
        )
    }
    fn reverse_store_credit_entry(
        &self,
        tenant_id: &str,
        entry_id: &str,
        actor_id: &str,
        reason: String,
    ) -> Result<StoreCreditEntry, CommerceError> {
        self.shards[tenant_shard_idx(tenant_id, self.shards.len())]
            .reverse_store_credit_entry(tenant_id, entry_id, actor_id, reason)
    }
    fn list_store_credit_entries(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        limit: usize,
    ) -> Vec<StoreCreditEntry> {
        self.shards[tenant_shard_idx(tenant_id, self.shards.len())].list_store_credit_entries(
            tenant_id,
            owner_scope,
            limit,
        )
    }
    fn export_ledger_state(&self) -> LedgerSnapshotState {
        let mut combined = LedgerSnapshotState::default();
        for s in self.shards.iter() {
            let st = s.export_ledger_state();
            combined.journals.extend(st.journals);
            combined.store_credits.extend(st.store_credits);
            combined.credit_entries.extend(st.credit_entries);
        }
        combined
    }
    fn import_ledger_state(&self, state: LedgerSnapshotState) {
        let mut by_shard: Vec<LedgerSnapshotState> =
            vec![LedgerSnapshotState::default(); self.shards.len()];
        for j in state.journals {
            let idx = tenant_shard_idx(&j.tenant_id, self.shards.len());
            by_shard[idx].journals.push(j);
        }
        for sc in state.store_credits {
            let idx = tenant_shard_idx(&sc.0, self.shards.len());
            by_shard[idx].store_credits.push(sc);
        }
        for ce in state.credit_entries {
            let idx = tenant_shard_idx(&ce.tenant_id, self.shards.len());
            by_shard[idx].credit_entries.push(ce);
        }
        for (s, part) in self.shards.iter().zip(by_shard) {
            s.import_ledger_state(part);
        }
    }
}
