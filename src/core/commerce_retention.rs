// [LAYER: CORE]
//! Buyer Saved-for-Later Shelf, Signed Abandoned-Cart Recovery Tokens,
//! Multi-Currency Storefront Price-Book CRUD, and Customer LTV CRM Directory on `CommerceKernel`.

use chrono::Utc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::core::commerce_kernel::{AddCartItemInput, CommerceKernel};
use crate::domain::cart::{
    sign_cart_recovery_token, verify_cart_recovery_token, Cart, SavedForLaterItem,
};
use crate::domain::catalog::{PriceBookEntry, Product};
use crate::domain::error::CommerceError;
use crate::domain::order::{compute_customer_ltv_directory, CustomerLtvSummary};
use crate::domain::tenant::{authorize, enforce_tenant_active, Permission, Principal};

#[derive(Debug, Clone, Deserialize)]
pub struct SaveForLaterInput {
    pub product_id: String,
    #[serde(default)]
    pub variant_id: Option<String>,
    #[serde(default = "default_qty_one")]
    pub quantity: i64,
}

fn default_qty_one() -> i64 {
    1
}

#[derive(Debug, Clone, Deserialize)]
pub struct IssueCartRecoveryInput {
    pub source_owner_scope: String,
    #[serde(default = "default_recovery_ttl")]
    pub ttl_secs: i64,
}

fn default_recovery_ttl() -> i64 {
    86_400
}

#[derive(Debug, Clone, Serialize)]
pub struct CartRecoveryLinkOutcome {
    pub tenant_id: String,
    pub source_owner_scope: String,
    pub recovery_token: String,
    pub expires_at_unix: i64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct RecoverCartInput {
    pub source_owner_scope: String,
    pub recovery_token: String,
    #[serde(default)]
    pub promo_code: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct UpdatePriceBooksInput {
    pub price_books: Vec<PriceBookEntry>,
}

impl CommerceKernel {
    pub fn save_item_for_later(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        input: SaveForLaterInput,
    ) -> Result<SavedForLaterItem, CommerceError> {
        let tenant = self.tenants.get_tenant(tenant_id)?;
        enforce_tenant_active(&tenant)?;
        let _ = self.catalog.get_product(tenant_id, &input.product_id)?;
        if input.quantity <= 0 {
            return Err(CommerceError::BadRequest(
                "quantity must be positive".to_string(),
            ));
        }
        self.ops.upsert_saved_for_later(SavedForLaterItem {
            item_id: format!("sfl_{}", Uuid::new_v4().simple()),
            tenant_id: tenant_id.to_string(),
            owner_scope: owner_scope.to_string(),
            product_id: input.product_id,
            variant_id: input.variant_id,
            quantity: input.quantity,
            saved_at: Utc::now(),
        })
    }

    pub fn list_saved_for_later(
        &self,
        tenant_id: &str,
        owner_scope: &str,
    ) -> Result<Vec<SavedForLaterItem>, CommerceError> {
        let _ = self.tenants.get_tenant(tenant_id)?;
        Ok(self.ops.list_saved_for_later(tenant_id, owner_scope))
    }

    pub fn delete_saved_for_later(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        item_id: &str,
    ) -> Result<(), CommerceError> {
        let _ = self
            .ops
            .delete_saved_for_later(tenant_id, owner_scope, item_id)?;
        Ok(())
    }

    /// Atomically removes a Saved-for-Later item and adds it into the buyer's active cart.
    pub fn move_saved_for_later_to_cart(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        is_guest: bool,
        segment: Option<String>,
        item_id: &str,
    ) -> Result<Cart, CommerceError> {
        let item = self
            .ops
            .delete_saved_for_later(tenant_id, owner_scope, item_id)?;
        self.add_cart_item(
            tenant_id,
            owner_scope,
            is_guest,
            segment,
            AddCartItemInput {
                product_id: item.product_id,
                variant_id: item.variant_id,
                quantity: item.quantity,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: None,
                expected_version: None,
            },
        )
    }

    /// Issues an HMAC-SHA256 signed recovery token for an abandoned cart (merchant staff/owner).
    pub fn issue_cart_recovery_token(
        &self,
        principal: &Principal,
        tenant_id: &str,
        input: IssueCartRecoveryInput,
    ) -> Result<CartRecoveryLinkOutcome, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersWrite)?;
        let tenant = self.tenants.get_tenant(tenant_id)?;
        let source = self
            .carts
            .get_cart(tenant_id, &input.source_owner_scope)
            .ok_or_else(|| {
                CommerceError::NotFound(format!(
                    "cart for '{}' not found",
                    input.source_owner_scope
                ))
            })?;
        if source.items.is_empty() {
            return Err(CommerceError::BadRequest(
                "cannot issue recovery token for an empty cart".to_string(),
            ));
        }
        let ttl = input.ttl_secs.clamp(60, 604_800);
        let expires_at_unix = Utc::now().timestamp().saturating_add(ttl);
        let recovery_token = sign_cart_recovery_token(
            &tenant.webhook_secret,
            tenant_id,
            &input.source_owner_scope,
            expires_at_unix,
        );
        Ok(CartRecoveryLinkOutcome {
            tenant_id: tenant_id.to_string(),
            source_owner_scope: input.source_owner_scope,
            recovery_token,
            expires_at_unix,
        })
    }

    /// Verifies a signed recovery token and restores items into the caller's active cart.
    pub fn recover_abandoned_cart(
        &self,
        tenant_id: &str,
        target_owner_scope: &str,
        is_guest: bool,
        segment: Option<String>,
        input: RecoverCartInput,
    ) -> Result<Cart, CommerceError> {
        let tenant = self.tenants.get_tenant(tenant_id)?;
        enforce_tenant_active(&tenant)?;
        if !verify_cart_recovery_token(
            &tenant.webhook_secret,
            tenant_id,
            &input.source_owner_scope,
            &input.recovery_token,
            Utc::now().timestamp(),
        ) {
            return Err(CommerceError::Unauthorized(
                "invalid or expired cart recovery token".to_string(),
            ));
        }
        let source = self
            .carts
            .get_cart(tenant_id, &input.source_owner_scope)
            .ok_or_else(|| {
                CommerceError::NotFound("abandoned cart no longer exists".to_string())
            })?;
        let mut latest_cart = None;
        for line in source.items {
            latest_cart = Some(self.add_cart_item(
                tenant_id,
                target_owner_scope,
                is_guest,
                segment.clone(),
                AddCartItemInput {
                    product_id: line.product_id,
                    variant_id: line.variant_id,
                    quantity: line.quantity,
                    storefront_id: "web".to_string(),
                    market: "US".to_string(),
                    currency: Some(source.currency.as_str().to_string()),
                    expected_version: None,
                },
            )?);
        }
        let mut cart = latest_cart.ok_or_else(|| {
            CommerceError::BadRequest("abandoned cart contained no items".to_string())
        })?;
        if let Some(code) = input.promo_code.filter(|c| !c.trim().is_empty()) {
            let norm = code.trim().to_ascii_uppercase();
            if !cart.promo_codes.contains(&norm) {
                cart.promo_codes.push(norm);
                cart = self.carts.save_cart(cart, None)?;
            }
        }
        Ok(cart)
    }

    /// Replaces multi-currency/market storefront price books on an existing catalog product.
    pub fn update_product_price_books(
        &self,
        principal: &Principal,
        tenant_id: &str,
        product_id: &str,
        input: UpdatePriceBooksInput,
    ) -> Result<Product, CommerceError> {
        authorize(principal, tenant_id, Permission::CatalogWrite)?;
        for pb in &input.price_books {
            if pb.unit_price_minor < 0 {
                return Err(CommerceError::BadRequest(
                    "price book unit_price_minor must be non-negative".to_string(),
                ));
            }
        }
        let mut product = self.catalog.get_product(tenant_id, product_id)?;
        product.price_books = input.price_books;
        product.version = product.version.saturating_add(1);
        product.updated_at = Utc::now();
        let saved = self.catalog.upsert_product(product)?;
        let _ = self.breakwater.invalidate_merchant_approval(
            tenant_id,
            &format!("material_price_book_change:{product_id}"),
            &principal.user_id,
        );
        Ok(saved)
    }

    /// Returns a deterministic LTV-sorted merchant customer CRM directory.
    pub fn list_customers_ltv(
        &self,
        principal: &Principal,
        tenant_id: &str,
        limit: usize,
    ) -> Result<Vec<CustomerLtvSummary>, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersReadAll)?;
        let tenant = self.tenants.get_tenant(tenant_id)?;
        let orders = self.orders.export_all_orders(tenant_id);
        let currency = tenant.default_currency;
        Ok(compute_customer_ltv_directory(
            tenant_id,
            &orders,
            |owner| {
                self.ledger
                    .get_store_credit_balance(tenant_id, owner, &currency)
            },
            limit,
        ))
    }
}
