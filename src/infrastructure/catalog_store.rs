// [LAYER: INFRASTRUCTURE]
//! Tenant-Partitioned Product Catalog Store with Monotonic Product Versioning.

use std::collections::HashMap;

use chrono::Utc;

use crate::domain::interfaces::{CommerceError, ICatalogStore, Product};
use crate::plumbing::sync::SharedState;

type CatalogKey = (String, String);

/// Tenant-scoped catalog store implementing `ICatalogStore`.
#[derive(Debug, Clone, Default)]
pub struct InMemoryCatalogStore {
    products: SharedState<HashMap<CatalogKey, Product>>,
}

impl InMemoryCatalogStore {
    pub fn new() -> Self {
        Self::default()
    }
}

impl ICatalogStore for InMemoryCatalogStore {
    fn upsert_product(&self, mut product: Product) -> Result<Product, CommerceError> {
        if product.tenant_id.trim().is_empty() || product.product_id.trim().is_empty() {
            return Err(CommerceError::BadRequest(
                "tenant_id and product_id are required".to_string(),
            ));
        }
        if product.base_price_minor < 0 {
            return Err(CommerceError::BadRequest(
                "base_price_minor must be non-negative".to_string(),
            ));
        }
        let mut guard = self.products.write();
        let key = (product.tenant_id.clone(), product.product_id.clone());
        let next_ver = guard
            .get(&key)
            .map(|p| p.version.saturating_add(1))
            .unwrap_or(1);
        product.version = next_ver;
        product.updated_at = Utc::now();
        guard.insert(key, product.clone());
        Ok(product)
    }

    fn get_product(&self, tenant_id: &str, product_id: &str) -> Result<Product, CommerceError> {
        self.products
            .read()
            .get(&(tenant_id.to_string(), product_id.to_string()))
            .cloned()
            .ok_or_else(|| {
                CommerceError::NotFound(format!(
                    "product '{product_id}' not found for tenant '{tenant_id}'"
                ))
            })
    }

    fn list_products(&self, tenant_id: &str) -> Vec<Product> {
        let guard = self.products.read();
        let mut out: Vec<Product> = guard
            .iter()
            .filter(|((tid, _), _)| tid == tenant_id)
            .map(|(_, p)| p.clone())
            .collect();
        out.sort_by(|a, b| a.product_id.cmp(&b.product_id));
        out
    }

    fn count_products(&self, tenant_id: &str) -> usize {
        self.products
            .read()
            .keys()
            .filter(|(tid, _)| tid == tenant_id)
            .count()
    }
}
