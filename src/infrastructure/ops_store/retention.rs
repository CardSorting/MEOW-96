// [LAYER: INFRASTRUCTURE]
//! Bounded Buyer Saved-for-Later Shelf storage helpers for `PartitionedOpsStore`.

use crate::domain::interfaces::{CommerceError, SavedForLaterItem, MAX_SAVED_FOR_LATER_PER_BUYER};

use super::{PartitionedOpsStore, MAX_SAVED_FOR_LATER};

impl PartitionedOpsStore {
    pub(super) fn upsert_saved_for_later_impl(
        &self,
        item: SavedForLaterItem,
    ) -> Result<SavedForLaterItem, CommerceError> {
        let key = (item.tenant_id.clone(), item.item_id.clone());
        let mut guard = self.state.write();
        if !guard.saved_for_later.contains_key(&key) {
            let buyer_count = guard
                .saved_for_later
                .values()
                .filter(|s| s.tenant_id == item.tenant_id && s.owner_scope == item.owner_scope)
                .count();
            if buyer_count >= MAX_SAVED_FOR_LATER_PER_BUYER {
                return Err(CommerceError::Conflict(format!(
                    "saved-for-later limit ({MAX_SAVED_FOR_LATER_PER_BUYER}) reached"
                )));
            }
            while guard.saved_for_later.len() >= MAX_SAVED_FOR_LATER {
                if let Some(evict) = guard.saved_for_later_order.pop_front() {
                    guard.saved_for_later.remove(&evict);
                } else {
                    break;
                }
            }
            guard.saved_for_later_order.push_back(key.clone());
        }
        guard.saved_for_later.insert(key, item.clone());
        Ok(item)
    }

    pub(super) fn list_saved_for_later_impl(
        &self,
        tenant_id: &str,
        owner_scope: &str,
    ) -> Vec<SavedForLaterItem> {
        let guard = self.state.read();
        let mut out: Vec<SavedForLaterItem> = guard
            .saved_for_later
            .values()
            .filter(|s| s.tenant_id == tenant_id && s.owner_scope == owner_scope)
            .cloned()
            .collect();
        out.sort_by(|a, b| b.saved_at.cmp(&a.saved_at));
        out
    }

    pub(super) fn delete_saved_for_later_impl(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        item_id: &str,
    ) -> Result<SavedForLaterItem, CommerceError> {
        let key = (tenant_id.to_string(), item_id.to_string());
        let mut guard = self.state.write();
        let Some(existing) = guard.saved_for_later.get(&key) else {
            return Err(CommerceError::NotFound(format!(
                "saved-for-later item '{item_id}' not found"
            )));
        };
        if existing.owner_scope != owner_scope {
            return Err(CommerceError::Forbidden(
                "cannot modify another buyer's saved-for-later item".to_string(),
            ));
        }
        let state = &mut *guard;
        let removed = state.saved_for_later.remove(&key).unwrap();
        if state.saved_for_later_order.len()
            > state.saved_for_later.len().saturating_mul(2).max(128)
        {
            let map = &state.saved_for_later;
            state.saved_for_later_order.retain(|k| map.contains_key(k));
        }
        Ok(removed)
    }
}
