// [LAYER: INFRASTRUCTURE]
//! Bounded Multi-Tenant Product Bundles & Order Support Notes helpers for `PartitionedOpsStore`.

use crate::domain::interfaces::{
    CommerceError, OrderNoteRecord, ProductBundle, MAX_NOTES_PER_ORDER,
};

use super::{PartitionedOpsStore, MAX_ORDER_NOTES, MAX_PRODUCT_BUNDLES};

impl PartitionedOpsStore {
    pub(super) fn save_product_bundle_impl(
        &self,
        bundle: ProductBundle,
    ) -> Result<ProductBundle, CommerceError> {
        let key = (bundle.tenant_id.clone(), bundle.bundle_id.clone());
        let mut guard = self.state.write();
        if !guard.product_bundles.contains_key(&key) {
            while guard.product_bundles.len() >= MAX_PRODUCT_BUNDLES {
                if let Some(evict) = guard.product_bundle_order.pop_front() {
                    guard.product_bundles.remove(&evict);
                } else {
                    break;
                }
            }
            guard.product_bundle_order.push_back(key.clone());
        }
        guard.product_bundles.insert(key, bundle.clone());
        Ok(bundle)
    }

    pub(super) fn get_product_bundle_impl(
        &self,
        tenant_id: &str,
        bundle_id: &str,
    ) -> Result<ProductBundle, CommerceError> {
        self.state
            .read()
            .product_bundles
            .get(&(tenant_id.to_string(), bundle_id.to_string()))
            .cloned()
            .ok_or_else(|| CommerceError::NotFound(format!("bundle '{bundle_id}' not found")))
    }

    pub(super) fn list_product_bundles_impl(&self, tenant_id: &str) -> Vec<ProductBundle> {
        let guard = self.state.read();
        let mut out: Vec<ProductBundle> = guard
            .product_bundles
            .values()
            .filter(|b| b.tenant_id == tenant_id)
            .cloned()
            .collect();
        out.sort_by(|a, b| a.bundle_id.cmp(&b.bundle_id));
        out
    }

    pub(super) fn append_order_note_impl(
        &self,
        note: OrderNoteRecord,
    ) -> Result<OrderNoteRecord, CommerceError> {
        let key = (note.tenant_id.clone(), note.note_id.clone());
        let mut guard = self.state.write();
        let per_order = guard
            .order_notes
            .values()
            .filter(|n| n.tenant_id == note.tenant_id && n.order_id == note.order_id)
            .count();
        if per_order >= MAX_NOTES_PER_ORDER {
            return Err(CommerceError::Conflict(format!(
                "order note limit ({MAX_NOTES_PER_ORDER}) reached for order '{}'",
                note.order_id
            )));
        }
        while guard.order_notes.len() >= MAX_ORDER_NOTES {
            if let Some(evict) = guard.order_note_order.pop_front() {
                guard.order_notes.remove(&evict);
            } else {
                break;
            }
        }
        guard.order_note_order.push_back(key.clone());
        guard.order_notes.insert(key, note.clone());
        Ok(note)
    }

    pub(super) fn list_order_notes_impl(
        &self,
        tenant_id: &str,
        order_id: &str,
        include_internal: bool,
    ) -> Vec<OrderNoteRecord> {
        let guard = self.state.read();
        let mut out: Vec<OrderNoteRecord> = guard
            .order_notes
            .values()
            .filter(|n| {
                n.tenant_id == tenant_id
                    && n.order_id == order_id
                    && (include_internal || !n.internal_only)
            })
            .cloned()
            .collect();
        out.sort_by(|a, b| a.created_at.cmp(&b.created_at));
        out
    }
}
