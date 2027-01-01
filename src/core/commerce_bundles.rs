// [LAYER: CORE]
//! Multi-Tenant Product Bundles / Kits (Catalog + Atomic Component Add-to-Cart)
//! and Bounded Order Internal/Customer Support Notes on `CommerceKernel`.

use chrono::Utc;
use serde::Deserialize;
use uuid::Uuid;

use crate::core::commerce_kernel::{AddCartItemInput, CommerceKernel};
use crate::domain::cart::Cart;
use crate::domain::catalog::{validate_bundle_components, BundleComponent, ProductBundle};
use crate::domain::error::CommerceError;
use crate::domain::money::CurrencyCode;
use crate::domain::order::OrderNoteRecord;
use crate::domain::tenant::{authorize, enforce_tenant_active, Permission, Principal, TenantRole};

#[derive(Debug, Clone, Deserialize)]
pub struct UpsertProductBundleInput {
    #[serde(default)]
    pub bundle_id: Option<String>,
    pub sku: String,
    pub title: String,
    #[serde(default)]
    pub description: String,
    pub components: Vec<BundleComponent>,
    pub bundle_price_minor: i64,
    #[serde(default)]
    pub currency: Option<String>,
    #[serde(default = "default_active_true")]
    pub active: bool,
}

fn default_active_true() -> bool {
    true
}

#[derive(Debug, Clone, Deserialize)]
pub struct AddBundleToCartInput {
    #[serde(default = "default_bundle_qty")]
    pub quantity: i64,
}

fn default_bundle_qty() -> i64 {
    1
}

#[derive(Debug, Clone, Deserialize)]
pub struct AppendOrderNoteInput {
    pub body: String,
    #[serde(default = "default_active_true")]
    pub internal_only: bool,
}

impl CommerceKernel {
    /// Creates or updates a multi-SKU product bundle after verifying all referenced catalog SKUs exist.
    pub fn upsert_product_bundle(
        &self,
        principal: &Principal,
        tenant_id: &str,
        input: UpsertProductBundleInput,
    ) -> Result<ProductBundle, CommerceError> {
        authorize(principal, tenant_id, Permission::CatalogWrite)?;
        let tenant = self.tenants.get_tenant(tenant_id)?;
        validate_bundle_components(&input.components, input.bundle_price_minor)?;
        for comp in &input.components {
            let _ = self.catalog.get_product(tenant_id, &comp.product_id)?;
        }
        let currency = match input.currency.as_deref() {
            Some(c) => CurrencyCode::parse(c)?,
            None => tenant.default_currency,
        };
        let bundle = ProductBundle {
            bundle_id: input
                .bundle_id
                .filter(|s| !s.trim().is_empty())
                .unwrap_or_else(|| format!("bnd_{}", Uuid::new_v4().simple())),
            tenant_id: tenant_id.to_string(),
            sku: input.sku.trim().to_string(),
            title: input.title.trim().to_string(),
            description: input.description,
            components: input.components,
            bundle_price_minor: input.bundle_price_minor,
            currency,
            active: input.active,
            updated_at: Utc::now(),
        };
        self.ops.save_product_bundle(bundle)
    }

    pub fn list_product_bundles(
        &self,
        tenant_id: &str,
    ) -> Result<Vec<ProductBundle>, CommerceError> {
        let _ = self.tenants.get_tenant(tenant_id)?;
        Ok(self.ops.list_product_bundles(tenant_id))
    }

    /// Expands an active product bundle into component cart lines after verifying all components are active.
    pub fn add_bundle_to_cart(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        is_guest: bool,
        segment: Option<String>,
        bundle_id: &str,
        quantity: i64,
    ) -> Result<Cart, CommerceError> {
        let tenant = self.tenants.get_tenant(tenant_id)?;
        enforce_tenant_active(&tenant)?;
        if quantity <= 0 {
            return Err(CommerceError::BadRequest(
                "bundle quantity must be positive".to_string(),
            ));
        }
        let bundle = self.ops.get_product_bundle(tenant_id, bundle_id)?;
        if !bundle.active {
            return Err(CommerceError::Conflict(format!(
                "bundle '{bundle_id}' is inactive"
            )));
        }
        let mut latest_cart = None;
        for comp in bundle.components {
            let line_qty = comp.quantity.saturating_mul(quantity);
            latest_cart = Some(self.add_cart_item(
                tenant_id,
                owner_scope,
                is_guest,
                segment.clone(),
                AddCartItemInput {
                    product_id: comp.product_id,
                    variant_id: comp.variant_id,
                    quantity: line_qty,
                    storefront_id: "web".to_string(),
                    market: "US".to_string(),
                    currency: Some(bundle.currency.as_str().to_string()),
                    expected_version: None,
                },
            )?);
        }
        latest_cart
            .ok_or_else(|| CommerceError::BadRequest("bundle contains no components".to_string()))
    }

    /// Appends a bounded internal or customer-visible note onto an order (staff/owner only).
    pub fn append_order_note(
        &self,
        principal: &Principal,
        tenant_id: &str,
        order_id: &str,
        input: AppendOrderNoteInput,
    ) -> Result<OrderNoteRecord, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersWrite)?;
        let body = input.body.trim();
        if body.is_empty() || body.len() > 2_000 {
            return Err(CommerceError::BadRequest(
                "order note body must be 1..=2000 characters".to_string(),
            ));
        }
        let _ = self.orders.get_order(tenant_id, order_id)?;
        self.ops.append_order_note(OrderNoteRecord {
            note_id: format!("not_{}", Uuid::new_v4().simple()),
            tenant_id: tenant_id.to_string(),
            order_id: order_id.to_string(),
            author_id: principal.user_id.clone(),
            body: body.to_string(),
            internal_only: input.internal_only,
            created_at: Utc::now(),
        })
    }

    /// Lists notes on an order: staff/admin see all notes; order owner sees only customer-visible notes.
    pub fn list_order_notes(
        &self,
        principal: &Principal,
        tenant_id: &str,
        order_id: &str,
    ) -> Result<Vec<OrderNoteRecord>, CommerceError> {
        let order = self.orders.get_order(tenant_id, order_id)?;
        let is_staff = matches!(
            principal.role,
            TenantRole::PlatformAdmin | TenantRole::TenantOwner | TenantRole::TenantStaff
        ) && (principal.role == TenantRole::PlatformAdmin
            || principal.tenant_id == tenant_id);
        let is_owner = order.owner_scope == format!("user:{}", principal.user_id)
            && principal.tenant_id == tenant_id;
        if !is_staff && !is_owner {
            return Err(CommerceError::Forbidden(
                "caller cannot access notes for this order".to_string(),
            ));
        }
        Ok(self.ops.list_order_notes(tenant_id, order_id, is_staff))
    }
}
