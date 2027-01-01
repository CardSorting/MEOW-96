// [LAYER: INFRASTRUCTURE]
//! Persistent SQLite WAL implementations of `ITenantStore`, `ICatalogStore`, and `IPromotionStore`
//! sharing `SqliteStoreHandle`'s WAL Read/Write Split Pool.

use chrono::Utc;
use rusqlite::{params, OptionalExtension};

use crate::domain::interfaces::{
    CommerceError, DeploymentInstallationState, ICatalogStore, IPromotionStore, ITenantStore,
    Principal, Product, PromoCustomerUsageRecord, Promotion, Tenant, TenantStatus,
};
use crate::infrastructure::sqlite_store::{serde_err, sqlite_err, SqliteStoreHandle};
use crate::plumbing::crypto::sha256_hex;

/// Durable SQLite WAL tenant & auth-token registry implementing `ITenantStore`.
#[derive(Clone)]
pub struct SqliteTenantStore {
    db: SqliteStoreHandle,
}

impl SqliteTenantStore {
    pub fn new(db: SqliteStoreHandle) -> Self {
        Self { db }
    }
}

impl ITenantStore for SqliteTenantStore {
    fn create_tenant(&self, mut tenant: Tenant) -> Result<Tenant, CommerceError> {
        let tid = tenant.tenant_id.trim().to_string();
        let slug = tenant.slug.trim().to_ascii_lowercase();
        if tid.is_empty() || slug.is_empty() {
            return Err(CommerceError::BadRequest(
                "tenant_id and slug must be non-empty".to_string(),
            ));
        }
        tenant.tenant_id = tid.clone();
        tenant.slug = slug.clone();

        let conn = self.db.lock_conn();
        let dup_id: Option<String> = conn
            .query_row(
                "SELECT tenant_id FROM meow96_tenants WHERE tenant_id = ?1",
                params![&tid],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| sqlite_err("check tenant id", e))?;
        if dup_id.is_some() {
            return Err(CommerceError::Conflict(format!(
                "tenant '{tid}' already exists"
            )));
        }
        let dup_slug: Option<String> = conn
            .query_row(
                "SELECT tenant_id FROM meow96_tenants WHERE slug = ?1",
                params![&slug],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| sqlite_err("check tenant slug", e))?;
        if dup_slug.is_some() {
            return Err(CommerceError::Conflict(format!(
                "tenant slug '{slug}' already registered"
            )));
        }
        let json = serde_json::to_string(&tenant).map_err(|e| serde_err("serialize tenant", e))?;
        conn.execute(
            "INSERT INTO meow96_tenants (tenant_id, slug, tenant_json) VALUES (?1, ?2, ?3)",
            params![&tid, &slug, &json],
        )
        .map_err(|e| sqlite_err("insert tenant", e))?;
        Ok(tenant)
    }

    fn get_tenant(&self, tenant_id: &str) -> Result<Tenant, CommerceError> {
        let conn = self.db.lock_read();
        let mut stmt = conn
            .prepare_cached("SELECT tenant_json FROM meow96_tenants WHERE tenant_id = ?1")
            .map_err(|e| sqlite_err("prepare get tenant", e))?;
        let raw: Option<String> = stmt
            .query_row(params![tenant_id], |r| r.get(0))
            .optional()
            .map_err(|e| sqlite_err("get tenant", e))?;
        let Some(json) = raw else {
            return Err(CommerceError::NotFound(format!(
                "tenant '{tenant_id}' not found"
            )));
        };
        serde_json::from_str(&json).map_err(|e| serde_err("deserialize tenant", e))
    }

    fn get_tenant_by_slug(&self, slug: &str) -> Result<Tenant, CommerceError> {
        let trimmed = slug.trim();
        let conn = self.db.lock_read();
        let mut stmt = conn
            .prepare_cached("SELECT tenant_json FROM meow96_tenants WHERE slug = ?1")
            .map_err(|e| sqlite_err("prepare get tenant by slug", e))?;
        let raw: Option<String> = if !trimmed.bytes().any(|b| b.is_ascii_uppercase()) {
            stmt.query_row(params![trimmed], |r| r.get(0))
                .optional()
                .map_err(|e| sqlite_err("get tenant by slug", e))?
        } else {
            let norm = trimmed.to_ascii_lowercase();
            stmt.query_row(params![&norm], |r| r.get(0))
                .optional()
                .map_err(|e| sqlite_err("get tenant by slug", e))?
        };
        let Some(json) = raw else {
            return Err(CommerceError::NotFound(format!(
                "store slug '{trimmed}' not found"
            )));
        };
        serde_json::from_str(&json).map_err(|e| serde_err("deserialize tenant", e))
    }

    fn list_tenants(&self) -> Vec<Tenant> {
        let conn = self.db.lock_read();
        let Ok(mut stmt) =
            conn.prepare_cached("SELECT tenant_json FROM meow96_tenants ORDER BY tenant_id ASC")
        else {
            return Vec::new();
        };
        let Ok(rows) = stmt.query_map([], |r| r.get::<_, String>(0)) else {
            return Vec::new();
        };
        rows.filter_map(Result::ok)
            .filter_map(|j| serde_json::from_str(&j).ok())
            .collect()
    }

    fn set_tenant_status(
        &self,
        tenant_id: &str,
        status: TenantStatus,
        reason: Option<String>,
    ) -> Result<Tenant, CommerceError> {
        let mut conn = self.db.lock_conn();
        let tx = conn
            .transaction()
            .map_err(|e| sqlite_err("begin set_tenant_status", e))?;
        let raw: Option<String> = tx
            .query_row(
                "SELECT tenant_json FROM meow96_tenants WHERE tenant_id = ?1",
                params![tenant_id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| sqlite_err("load tenant for status", e))?;
        let Some(json) = raw else {
            return Err(CommerceError::NotFound(format!(
                "tenant '{tenant_id}' not found"
            )));
        };
        let mut tenant: Tenant =
            serde_json::from_str(&json).map_err(|e| serde_err("deserialize tenant", e))?;
        tenant.status = status;
        tenant.quarantine_reason = reason;
        tenant.updated_at = Utc::now();
        let updated =
            serde_json::to_string(&tenant).map_err(|e| serde_err("serialize tenant", e))?;
        tx.execute(
            "UPDATE meow96_tenants SET tenant_json = ?1 WHERE tenant_id = ?2",
            params![&updated, tenant_id],
        )
        .map_err(|e| sqlite_err("update tenant status", e))?;
        tx.commit()
            .map_err(|e| sqlite_err("commit set_tenant_status", e))?;
        Ok(tenant)
    }

    fn register_token(&self, token: &str, principal: Principal) {
        if let Ok(json) = serde_json::to_string(&principal) {
            // Store strictly SHA-256 hashed Bearer tokens on disk (zero plaintext tokens at rest).
            let token_hash = sha256_hex(token.as_bytes());
            let conn = self.db.lock_conn();
            let _ = conn.execute(
                "INSERT INTO meow96_tokens (token, principal_json) VALUES (?1, ?2)
                 ON CONFLICT(token) DO UPDATE SET principal_json = excluded.principal_json",
                params![&token_hash, &json],
            );
        }
    }

    fn resolve_token(&self, token: &str) -> Option<Principal> {
        let token_hash = sha256_hex(token.as_bytes());
        let conn = self.db.lock_read();
        let mut stmt = conn
            .prepare_cached("SELECT principal_json FROM meow96_tokens WHERE token = ?1")
            .ok()?;
        let json: String = stmt
            .query_row(params![&token_hash], |r| r.get(0))
            .optional()
            .ok()??;
        serde_json::from_str(&json).ok()
    }

    fn get_deployment_state(&self) -> Option<DeploymentInstallationState> {
        let conn = self.db.lock_read();
        let json: String = conn
            .query_row(
                "SELECT config_json FROM meow96_deployment_config WHERE singleton_id = 1",
                [],
                |r| r.get(0),
            )
            .optional()
            .ok()??;
        serde_json::from_str(&json).ok()
    }

    fn save_deployment_state(
        &self,
        state: DeploymentInstallationState,
    ) -> Result<DeploymentInstallationState, CommerceError> {
        let json = serde_json::to_string(&state)
            .map_err(|e| serde_err("serialize deployment state", e))?;
        let now = Utc::now().to_rfc3339();
        let conn = self.db.lock_conn();
        conn.execute(
            "INSERT INTO meow96_deployment_config (singleton_id, config_json, updated_at)
             VALUES (1, ?1, ?2)
             ON CONFLICT(singleton_id) DO UPDATE SET
               config_json = excluded.config_json,
               updated_at  = excluded.updated_at",
            params![&json, &now],
        )
        .map_err(|e| sqlite_err("save deployment state", e))?;
        Ok(state)
    }
}

/// Durable SQLite WAL product catalog store implementing `ICatalogStore`.
#[derive(Clone)]
pub struct SqliteCatalogStore {
    db: SqliteStoreHandle,
}

impl SqliteCatalogStore {
    pub fn new(db: SqliteStoreHandle) -> Self {
        Self { db }
    }
}

impl ICatalogStore for SqliteCatalogStore {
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
        let mut conn = self.db.lock_conn();
        let tx = conn
            .transaction()
            .map_err(|e| sqlite_err("begin upsert_product", e))?;
        let cur_ver: Option<i64> = tx
            .query_row(
                "SELECT version FROM meow96_products WHERE tenant_id = ?1 AND product_id = ?2",
                params![&product.tenant_id, &product.product_id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| sqlite_err("select product version", e))?;
        product.version = cur_ver
            .map(|v| (v.max(0) as u64).saturating_add(1))
            .unwrap_or(1);
        product.updated_at = Utc::now();
        let json =
            serde_json::to_string(&product).map_err(|e| serde_err("serialize product", e))?;
        tx.execute(
            "INSERT INTO meow96_products (tenant_id, product_id, version, product_json)
             VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(tenant_id, product_id) DO UPDATE SET
               version = excluded.version,
               product_json = excluded.product_json",
            params![
                &product.tenant_id,
                &product.product_id,
                product.version as i64,
                &json
            ],
        )
        .map_err(|e| sqlite_err("upsert product", e))?;
        tx.commit()
            .map_err(|e| sqlite_err("commit upsert_product", e))?;
        Ok(product)
    }

    fn get_product(&self, tenant_id: &str, product_id: &str) -> Result<Product, CommerceError> {
        let conn = self.db.lock_read();
        let mut stmt = conn
            .prepare_cached(
                "SELECT product_json FROM meow96_products WHERE tenant_id = ?1 AND product_id = ?2",
            )
            .map_err(|e| sqlite_err("prepare get product", e))?;
        let raw: Option<String> = stmt
            .query_row(params![tenant_id, product_id], |r| r.get(0))
            .optional()
            .map_err(|e| sqlite_err("get product", e))?;
        let Some(json) = raw else {
            return Err(CommerceError::NotFound(format!(
                "product '{product_id}' not found for tenant '{tenant_id}'"
            )));
        };
        serde_json::from_str(&json).map_err(|e| serde_err("deserialize product", e))
    }

    fn list_products(&self, tenant_id: &str) -> Vec<Product> {
        let conn = self.db.lock_read();
        let Ok(mut stmt) = conn.prepare_cached(
            "SELECT product_json FROM meow96_products
             WHERE tenant_id = ?1 ORDER BY product_id ASC",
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

    fn count_products(&self, tenant_id: &str) -> usize {
        let conn = self.db.lock_read();
        conn.prepare_cached("SELECT COUNT(*) FROM meow96_products WHERE tenant_id = ?1")
            .and_then(|mut s| s.query_row(params![tenant_id], |r| r.get::<_, i64>(0)))
            .unwrap_or(0)
            .max(0) as usize
    }
}

/// Durable SQLite WAL promotion & per-customer redemption cap store implementing `IPromotionStore`.
#[derive(Clone)]
pub struct SqlitePromotionStore {
    db: SqliteStoreHandle,
}

impl SqlitePromotionStore {
    pub fn new(db: SqliteStoreHandle) -> Self {
        Self { db }
    }

    fn norm_code(code: &str) -> String {
        code.trim().to_ascii_uppercase()
    }
}

impl IPromotionStore for SqlitePromotionStore {
    fn upsert_promotion(&self, mut promo: Promotion) -> Result<Promotion, CommerceError> {
        let code = Self::norm_code(&promo.code);
        if code.is_empty() || promo.tenant_id.trim().is_empty() {
            return Err(CommerceError::BadRequest(
                "promotion code and tenant_id must be non-empty".to_string(),
            ));
        }
        promo.code = code.clone();
        let json = serde_json::to_string(&promo).map_err(|e| serde_err("serialize promo", e))?;
        let conn = self.db.lock_conn();
        conn.execute(
            "INSERT INTO meow96_promotions (tenant_id, code, promo_json) VALUES (?1, ?2, ?3)
             ON CONFLICT(tenant_id, code) DO UPDATE SET promo_json = excluded.promo_json",
            params![&promo.tenant_id, &code, &json],
        )
        .map_err(|e| sqlite_err("upsert promo", e))?;
        Ok(promo)
    }

    fn get_by_code(&self, tenant_id: &str, code: &str) -> Option<Promotion> {
        let conn = self.db.lock_read();
        let mut stmt = conn
            .prepare_cached(
                "SELECT promo_json FROM meow96_promotions WHERE tenant_id = ?1 AND code = ?2",
            )
            .ok()?;
        let json: String = stmt
            .query_row(params![tenant_id, Self::norm_code(code)], |r| r.get(0))
            .optional()
            .ok()??;
        serde_json::from_str(&json).ok()
    }

    fn list_promotions(&self, tenant_id: &str) -> Vec<Promotion> {
        let conn = self.db.lock_read();
        let Ok(mut stmt) = conn.prepare_cached(
            "SELECT promo_json FROM meow96_promotions WHERE tenant_id = ?1 ORDER BY code ASC",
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

    fn consume_codes(
        &self,
        tenant_id: &str,
        codes: &[String],
        customer_key: &str,
    ) -> Result<(), CommerceError> {
        if codes.is_empty() {
            return Ok(());
        }
        let mut conn = self.db.lock_conn();
        let tx = conn
            .transaction()
            .map_err(|e| sqlite_err("begin consume_codes", e))?;
        let norm_codes: Vec<String> = codes.iter().map(|c| Self::norm_code(c)).collect();
        let mut loaded: Vec<Promotion> = Vec::with_capacity(norm_codes.len());

        for code in &norm_codes {
            let raw: Option<String> = tx
                .query_row(
                    "SELECT promo_json FROM meow96_promotions WHERE tenant_id = ?1 AND code = ?2",
                    params![tenant_id, code],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| sqlite_err("load promo", e))?;
            let Some(json) = raw else {
                return Err(CommerceError::BadRequest(format!(
                    "promotion '{code}' not found"
                )));
            };
            let promo: Promotion =
                serde_json::from_str(&json).map_err(|e| serde_err("deserialize promo", e))?;
            if let Some(max_total) = promo.max_uses_total {
                if promo.used_count >= max_total {
                    return Err(CommerceError::Conflict(format!(
                        "promotion '{code}' global redemption limit reached"
                    )));
                }
            }
            if let Some(max_cust) = promo.max_uses_per_customer {
                let used: u32 = tx
                    .query_row(
                        "SELECT used_count FROM meow96_promo_customer_uses
                         WHERE tenant_id = ?1 AND code = ?2 AND customer_key = ?3",
                        params![tenant_id, code, customer_key],
                        |r| r.get::<_, i64>(0),
                    )
                    .optional()
                    .map_err(|e| sqlite_err("load customer promo use", e))?
                    .unwrap_or(0)
                    .max(0) as u32;
                if used >= max_cust {
                    return Err(CommerceError::Conflict(format!(
                        "promotion '{code}' per-customer limit reached"
                    )));
                }
            }
            loaded.push(promo);
        }

        for mut promo in loaded {
            promo.used_count = promo.used_count.saturating_add(1);
            let json =
                serde_json::to_string(&promo).map_err(|e| serde_err("serialize promo", e))?;
            tx.execute(
                "UPDATE meow96_promotions SET promo_json = ?1 WHERE tenant_id = ?2 AND code = ?3",
                params![&json, tenant_id, &promo.code],
            )
            .map_err(|e| sqlite_err("update promo count", e))?;
            tx.execute(
                "INSERT INTO meow96_promo_customer_uses (tenant_id, code, customer_key, used_count)
                 VALUES (?1, ?2, ?3, 1)
                 ON CONFLICT(tenant_id, code, customer_key)
                 DO UPDATE SET used_count = used_count + 1",
                params![tenant_id, &promo.code, customer_key],
            )
            .map_err(|e| sqlite_err("upsert customer promo use", e))?;
        }
        tx.commit()
            .map_err(|e| sqlite_err("commit consume_codes", e))?;
        Ok(())
    }

    fn customer_usage_count(&self, tenant_id: &str, code: &str, customer_key: &str) -> u32 {
        let conn = self.db.lock_read();
        conn.prepare_cached(
            "SELECT used_count FROM meow96_promo_customer_uses
             WHERE tenant_id = ?1 AND code = ?2 AND customer_key = ?3",
        )
        .and_then(|mut s| {
            s.query_row(
                params![tenant_id, Self::norm_code(code), customer_key],
                |r| r.get::<_, i64>(0),
            )
            .optional()
        })
        .ok()
        .flatten()
        .unwrap_or(0)
        .max(0) as u32
    }

    fn export_customer_uses(&self) -> Vec<PromoCustomerUsageRecord> {
        let conn = self.db.lock_read();
        let Ok(mut stmt) = conn.prepare(
            "SELECT tenant_id, code, customer_key, used_count
             FROM meow96_promo_customer_uses
             ORDER BY tenant_id, code, customer_key ASC",
        ) else {
            return Vec::new();
        };
        let Ok(rows) = stmt.query_map([], |r| {
            Ok(PromoCustomerUsageRecord {
                tenant_id: r.get(0)?,
                code: r.get(1)?,
                customer_key: r.get(2)?,
                used_count: r.get::<_, i64>(3)?.max(0) as u32,
            })
        }) else {
            return Vec::new();
        };
        rows.filter_map(Result::ok).collect()
    }

    fn import_customer_uses(&self, rows: Vec<PromoCustomerUsageRecord>) -> usize {
        let mut conn = self.db.lock_conn();
        let Ok(tx) = conn.transaction() else {
            return 0;
        };
        let mut restored = 0usize;
        for row in rows {
            if tx
                .execute(
                    "INSERT INTO meow96_promo_customer_uses
                     (tenant_id, code, customer_key, used_count)
                     VALUES (?1, ?2, ?3, ?4)
                     ON CONFLICT(tenant_id, code, customer_key)
                     DO UPDATE SET used_count = excluded.used_count",
                    params![
                        row.tenant_id,
                        Self::norm_code(&row.code),
                        row.customer_key,
                        row.used_count as i64
                    ],
                )
                .is_ok()
            {
                restored += 1;
            }
        }
        let _ = tx.commit();
        restored
    }
}
