// [LAYER: CORE]
//! Shopping Cart Coalesced Reads, CAS Optimistic Mutations, Guest-to-Member Merge,
//! Live Revalidation, and O(1) Lock-Free Variant-Aware Sold-Out Preflight for `CommerceKernel`.

use std::collections::HashMap;
use std::sync::Arc;

use chrono::Utc;
use uuid::Uuid;

use crate::core::commerce_kernel::{AddCartItemInput, CommerceKernel, SyncCartInput};
use crate::domain::cart::{
    Cart, CartLine, CartLineValidation, CartLineValidationStatus, CartRevalidationReport,
};
use crate::domain::catalog::{resolve_offer, OfferContext};
use crate::domain::error::CommerceError;
use crate::domain::money::CurrencyCode;
use crate::domain::promotion::{evaluate_promotions, Promotion, PromotionEvaluation};
use crate::domain::tenant::enforce_tenant_active;
use crate::domain::workload::WorkloadLane;
use crate::plumbing::crypto::canonical_email_identity;

impl CommerceKernel {
    /// Lock-free O(1) Variant-Aware Sold-Out Preflight:
    /// Deflects provably sold-out carts BEFORE consuming `CheckoutAdmission` or `WorkloadLane::Checkout`.
    pub fn preflight_cart_stock(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        warehouse_id: Option<&str>,
    ) -> Result<(), CommerceError> {
        let Some(cart) = self.carts.get_cart(tenant_id, owner_scope) else {
            return Ok(());
        };
        if cart.items.is_empty() {
            return Ok(());
        }
        let mut needed: HashMap<(&str, Option<&str>), i64> = HashMap::new();
        for line in &cart.items {
            if line.is_digital {
                continue;
            }
            *needed
                .entry((line.product_id.as_str(), line.variant_id.as_deref()))
                .or_insert(0) += line.quantity.max(1);
        }
        for ((pid, vid), qty) in needed {
            let (found, avail, has_stock) =
                self.inventory
                    .available_for_sku(tenant_id, pid, vid, warehouse_id);
            if found && avail < qty && !has_stock {
                return Err(CommerceError::Conflict(format!(
                    "sold_out_preflight: {pid}:{} out of stock (available {avail}, requested {qty})",
                    vid.unwrap_or("_")
                )));
            }
        }
        Ok(())
    }

    /// Coalesced single-flight cart read (deduplicates bursty identical tab refreshes).
    pub async fn get_or_init_cart(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        is_guest: bool,
    ) -> Result<Cart, CommerceError> {
        let flight_key = format!("cart:{tenant_id}:{owner_scope}");
        let tenants = Arc::clone(&self.tenants);
        let carts = Arc::clone(&self.carts);
        let iso = self.isolation.clone();
        let tid = tenant_id.to_string();
        let owner = owner_scope.to_string();

        let (cart, _outcome) = self
            .cart_read_flight
            .run_or_join_with_timeout(
                &flight_key,
                std::time::Duration::from_secs(5),
                CommerceError::Internal("cart read leader cancelled".to_string()),
                CommerceError::Overloaded {
                    retry_after_secs: 1,
                    message: "cart read coalescer timed out".to_string(),
                },
                CommerceError::Overloaded {
                    retry_after_secs: 1,
                    message: "cart read coalescer saturated".to_string(),
                },
                move || iso.record_coalesced(WorkloadLane::CartRead),
                move || async move {
                    let tenant = tenants.get_tenant(&tid)?;
                    let c = carts.get_cart(&tid, &owner).unwrap_or_else(|| {
                        Cart::new(
                            format!("crt_{}", Uuid::new_v4().simple()),
                            tid.clone(),
                            owner.clone(),
                            is_guest,
                            tenant.default_currency,
                        )
                    });
                    Ok(Arc::new(c))
                },
            )
            .await?;
        Ok((*cart).clone())
    }

    pub fn add_cart_item(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        is_guest: bool,
        segment: Option<String>,
        input: AddCartItemInput,
    ) -> Result<Cart, CommerceError> {
        self.containment.read().enforce_cart_write(tenant_id)?;
        let tenant = self.tenants.get_tenant(tenant_id)?;
        enforce_tenant_active(&tenant)?;
        let currency = match input.currency {
            Some(ref c) => CurrencyCode::parse(c)?,
            None => tenant.default_currency,
        };
        let product = self.catalog.get_product(tenant_id, &input.product_id)?;
        let mut cart = self
            .carts
            .get_cart(tenant_id, owner_scope)
            .unwrap_or_else(|| {
                Cart::new(
                    format!("crt_{}", Uuid::new_v4().simple()),
                    tenant_id.to_string(),
                    owner_scope.to_string(),
                    is_guest,
                    currency,
                )
            });
        if cart.currency != currency && !cart.items.is_empty() {
            return Err(CommerceError::CurrencyMismatch {
                expected: cart.currency.as_str().to_string(),
                actual: currency.as_str().to_string(),
            });
        }
        cart.currency = currency;

        let existing_qty = cart
            .items
            .iter()
            .find(|l| l.matches_sku(&input.product_id, input.variant_id.as_deref()))
            .map(|l| l.quantity)
            .unwrap_or(0);
        let new_qty = existing_qty.saturating_add(input.quantity);
        if new_qty <= 0 {
            cart.items
                .retain(|l| !l.matches_sku(&input.product_id, input.variant_id.as_deref()));
            return self.carts.save_cart(cart, input.expected_version);
        }
        if new_qty > Cart::MAX_LINE_QTY {
            return Err(CommerceError::BadRequest(format!(
                "cart line quantity {new_qty} exceeds maximum {}",
                Cart::MAX_LINE_QTY
            )));
        }
        if existing_qty == 0 && cart.items.len() >= Cart::MAX_LINES {
            return Err(CommerceError::BadRequest(format!(
                "cart exceeds maximum {} distinct lines",
                Cart::MAX_LINES
            )));
        }

        let offer = resolve_offer(
            &product,
            &OfferContext {
                storefront_id: input.storefront_id,
                market: input.market,
                currency,
                customer_segment: segment,
                variant_id: input.variant_id.clone(),
                quantity: new_qty,
            },
        )?;

        if let Some(line) = cart
            .items
            .iter_mut()
            .find(|l| l.matches_sku(&offer.product_id, offer.variant_id.as_deref()))
        {
            line.quantity = new_qty;
            line.unit_price_minor = offer.unit_price.minor;
            line.title = offer.title;
            line.sku = offer.sku;
            line.offer_fingerprint = offer.offer_key;
        } else {
            cart.items.push(CartLine {
                product_id: offer.product_id,
                variant_id: offer.variant_id,
                sku: offer.sku,
                title: offer.title,
                unit_price_minor: offer.unit_price.minor,
                quantity: new_qty,
                tax_class: offer.tax_class,
                is_digital: offer.is_digital,
                offer_fingerprint: offer.offer_key,
            });
        }
        self.carts.save_cart(cart, input.expected_version)
    }

    pub fn sync_cart(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        is_guest: bool,
        segment: Option<String>,
        input: SyncCartInput,
    ) -> Result<Cart, CommerceError> {
        let tenant = self.tenants.get_tenant(tenant_id)?;
        enforce_tenant_active(&tenant)?;
        let currency = match input.currency {
            Some(ref c) => CurrencyCode::parse(c)?,
            None => tenant.default_currency,
        };
        let mut cart = self
            .carts
            .get_cart(tenant_id, owner_scope)
            .unwrap_or_else(|| {
                Cart::new(
                    format!("crt_{}", Uuid::new_v4().simple()),
                    tenant_id.to_string(),
                    owner_scope.to_string(),
                    is_guest,
                    currency,
                )
            });
        if input.items.len() > Cart::MAX_LINES {
            return Err(CommerceError::BadRequest(format!(
                "cart sync exceeds maximum {} lines",
                Cart::MAX_LINES
            )));
        }
        if input.promo_codes.len() > 10 {
            return Err(CommerceError::BadRequest(
                "cart sync exceeds maximum 10 promo codes".to_string(),
            ));
        }
        cart.currency = currency;
        cart.items.clear();
        for item in input.items {
            if item.quantity <= 0 {
                continue;
            }
            if item.quantity > Cart::MAX_LINE_QTY {
                return Err(CommerceError::BadRequest(format!(
                    "cart line quantity {} exceeds maximum {}",
                    item.quantity,
                    Cart::MAX_LINE_QTY
                )));
            }
            let product = self.catalog.get_product(tenant_id, &item.product_id)?;
            let offer = resolve_offer(
                &product,
                &OfferContext {
                    storefront_id: input.storefront_id.clone(),
                    market: input.market.clone(),
                    currency,
                    customer_segment: segment.clone(),
                    variant_id: item.variant_id.clone(),
                    quantity: item.quantity,
                },
            )?;
            cart.items.push(CartLine {
                product_id: offer.product_id,
                variant_id: offer.variant_id,
                sku: offer.sku,
                title: offer.title,
                unit_price_minor: offer.unit_price.minor,
                quantity: item.quantity,
                tax_class: offer.tax_class,
                is_digital: offer.is_digital,
                offer_fingerprint: offer.offer_key,
            });
        }
        cart.promo_codes = input
            .promo_codes
            .into_iter()
            .map(|c| c.trim().to_ascii_uppercase())
            .filter(|c| !c.is_empty())
            .collect();
        self.carts.save_cart(cart, input.expected_version)
    }

    /// Idempotently merges a guest cart into an authenticated customer cart.
    pub fn merge_guest_cart(
        &self,
        tenant_id: &str,
        guest_scope: &str,
        member_scope: &str,
    ) -> Result<Cart, CommerceError> {
        let tenant = self.tenants.get_tenant(tenant_id)?;
        enforce_tenant_active(&tenant)?;
        let Some(guest_cart) = self.carts.get_cart(tenant_id, guest_scope) else {
            return Ok(self
                .carts
                .get_cart(tenant_id, member_scope)
                .unwrap_or_else(|| {
                    Cart::new(
                        format!("crt_{}", Uuid::new_v4().simple()),
                        tenant_id.to_string(),
                        member_scope.to_string(),
                        false,
                        tenant.default_currency,
                    )
                }));
        };
        let mut member = self
            .carts
            .get_cart(tenant_id, member_scope)
            .unwrap_or_else(|| {
                Cart::new(
                    format!("crt_{}", Uuid::new_v4().simple()),
                    tenant_id.to_string(),
                    member_scope.to_string(),
                    false,
                    guest_cart.currency,
                )
            });

        if member.predecessor_cart_id.as_deref() == Some(guest_cart.cart_id.as_str()) {
            self.carts.delete_cart(tenant_id, guest_scope);
            return Ok(member);
        }
        if !member.items.is_empty() && member.currency != guest_cart.currency {
            return Err(CommerceError::CurrencyMismatch {
                expected: member.currency.as_str().to_string(),
                actual: guest_cart.currency.as_str().to_string(),
            });
        }

        for gline in guest_cart.items {
            if let Some(existing) = member
                .items
                .iter_mut()
                .find(|l| l.matches_sku(&gline.product_id, gline.variant_id.as_deref()))
            {
                existing.quantity = existing
                    .quantity
                    .saturating_add(gline.quantity)
                    .min(Cart::MAX_LINE_QTY);
            } else if member.items.len() < Cart::MAX_LINES {
                member.items.push(gline);
            }
        }
        for code in guest_cart.promo_codes {
            if !member.promo_codes.contains(&code) {
                member.promo_codes.push(code);
            }
        }
        member.predecessor_cart_id = Some(guest_cart.cart_id);
        let saved = self.carts.save_cart(member, None)?;
        self.carts.delete_cart(tenant_id, guest_scope);
        Ok(saved)
    }

    /// Revalidates every cart line against live catalog prices, variants, and warehouse stock.
    pub fn revalidate_cart(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        warehouse_id: Option<&str>,
        storefront_id: &str,
        market: &str,
        segment: Option<String>,
    ) -> Result<CartRevalidationReport, CommerceError> {
        let cart = self
            .carts
            .get_cart(tenant_id, owner_scope)
            .ok_or_else(|| CommerceError::NotFound("active cart not found".to_string()))?;
        let mut validations = Vec::with_capacity(cart.items.len());
        let mut overall_valid = true;
        let mut updated_subtotal = 0i64;

        for line in &cart.items {
            let Ok(product) = self.catalog.get_product(tenant_id, &line.product_id) else {
                overall_valid = false;
                validations.push(CartLineValidation {
                    product_id: line.product_id.clone(),
                    variant_id: line.variant_id.clone(),
                    status: CartLineValidationStatus::Unavailable,
                    expected_price_minor: line.unit_price_minor,
                    current_price_minor: None,
                    available_qty: 0,
                    requested_qty: line.quantity,
                    reason: Some("product removed from catalog".to_string()),
                });
                continue;
            };
            let offer = match resolve_offer(
                &product,
                &OfferContext {
                    storefront_id: storefront_id.to_string(),
                    market: market.to_string(),
                    currency: cart.currency,
                    customer_segment: segment.clone(),
                    variant_id: line.variant_id.clone(),
                    quantity: line.quantity,
                },
            ) {
                Ok(o) => o,
                Err(e) => {
                    overall_valid = false;
                    validations.push(CartLineValidation {
                        product_id: line.product_id.clone(),
                        variant_id: line.variant_id.clone(),
                        status: CartLineValidationStatus::Unavailable,
                        expected_price_minor: line.unit_price_minor,
                        current_price_minor: None,
                        available_qty: 0,
                        requested_qty: line.quantity,
                        reason: Some(e.to_string()),
                    });
                    continue;
                }
            };

            let (tracked, avail_qty) = if offer.track_inventory {
                let (found, avail, _) = self.inventory.available_for_sku(
                    tenant_id,
                    &line.product_id,
                    line.variant_id.as_deref(),
                    warehouse_id,
                );
                (true, if found { avail } else { 0 })
            } else {
                (false, Cart::MAX_LINE_QTY)
            };

            let (status, reason) = if tracked && avail_qty <= 0 {
                overall_valid = false;
                (
                    CartLineValidationStatus::OutOfStock,
                    Some("item is currently out of stock".to_string()),
                )
            } else if tracked && avail_qty < line.quantity {
                overall_valid = false;
                (
                    CartLineValidationStatus::InsufficientStock,
                    Some(format!("only {avail_qty} units remaining")),
                )
            } else if offer.unit_price.minor != line.unit_price_minor {
                overall_valid = false;
                (
                    CartLineValidationStatus::PriceChanged,
                    Some(format!(
                        "price changed from {} to {}",
                        line.unit_price_minor, offer.unit_price.minor
                    )),
                )
            } else {
                (CartLineValidationStatus::CurrentValid, None)
            };

            updated_subtotal = updated_subtotal
                .saturating_add(offer.unit_price.minor.saturating_mul(line.quantity));
            validations.push(CartLineValidation {
                product_id: line.product_id.clone(),
                variant_id: line.variant_id.clone(),
                status,
                expected_price_minor: line.unit_price_minor,
                current_price_minor: Some(offer.unit_price.minor),
                available_qty: avail_qty,
                requested_qty: line.quantity,
                reason,
            });
        }

        Ok(CartRevalidationReport {
            overall_valid,
            lines: validations,
            updated_subtotal_minor: updated_subtotal,
        })
    }

    /// Sets exact quantity for a cart line (`PUT /cart/items/:product_id`); `quantity <= 0` removes it.
    pub fn update_cart_item(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        is_guest: bool,
        segment: Option<String>,
        input: AddCartItemInput,
    ) -> Result<Cart, CommerceError> {
        let tenant = self.tenants.get_tenant(tenant_id)?;
        enforce_tenant_active(&tenant)?;
        let mut cart = self
            .carts
            .get_cart(tenant_id, owner_scope)
            .unwrap_or_else(|| {
                Cart::new(
                    format!("crt_{}", Uuid::new_v4().simple()),
                    tenant_id.to_string(),
                    owner_scope.to_string(),
                    is_guest,
                    tenant.default_currency,
                )
            });
        if input.quantity <= 0 {
            cart.items
                .retain(|l| !l.matches_sku(&input.product_id, input.variant_id.as_deref()));
            return self.carts.save_cart(cart, input.expected_version);
        }
        let currency = match input.currency {
            Some(ref c) => CurrencyCode::parse(c)?,
            None => cart.currency,
        };
        let product = self.catalog.get_product(tenant_id, &input.product_id)?;
        let offer = resolve_offer(
            &product,
            &OfferContext {
                storefront_id: input.storefront_id,
                market: input.market,
                currency,
                customer_segment: segment,
                variant_id: input.variant_id.clone(),
                quantity: input.quantity,
            },
        )?;
        if let Some(line) = cart
            .items
            .iter_mut()
            .find(|l| l.matches_sku(&offer.product_id, offer.variant_id.as_deref()))
        {
            line.quantity = input.quantity;
            line.unit_price_minor = offer.unit_price.minor;
            line.offer_fingerprint = offer.offer_key;
        } else {
            cart.items.push(CartLine {
                product_id: offer.product_id,
                variant_id: offer.variant_id,
                sku: offer.sku,
                title: offer.title,
                unit_price_minor: offer.unit_price.minor,
                quantity: input.quantity,
                tax_class: offer.tax_class,
                is_digital: offer.is_digital,
                offer_fingerprint: offer.offer_key,
            });
        }
        self.carts.save_cart(cart, input.expected_version)
    }

    /// Removes a specific product/variant line (`DELETE /cart/items/:product_id`) with CAS support.
    pub fn remove_cart_item(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        product_id: &str,
        variant_id: Option<&str>,
        expected_version: Option<u64>,
    ) -> Result<Cart, CommerceError> {
        let tenant = self.tenants.get_tenant(tenant_id)?;
        enforce_tenant_active(&tenant)?;
        let mut cart = self
            .carts
            .get_cart(tenant_id, owner_scope)
            .ok_or_else(|| CommerceError::NotFound("active cart not found".to_string()))?;
        cart.items
            .retain(|l| !l.matches_sku(product_id, variant_id));
        self.carts.save_cart(cart, expected_version)
    }

    /// Read-only pre-checkout promo validation & discount preview (never consumes redemption caps).
    pub fn validate_promotions_preview(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        codes: &[String],
        customer_email: Option<&str>,
    ) -> Result<PromotionEvaluation, CommerceError> {
        let tenant = self.tenants.get_tenant(tenant_id)?;
        enforce_tenant_active(&tenant)?;
        let cart = self
            .carts
            .get_cart(tenant_id, owner_scope)
            .unwrap_or_else(|| {
                Cart::new(
                    "preview".to_string(),
                    tenant_id.to_string(),
                    owner_scope.to_string(),
                    true,
                    tenant.default_currency,
                )
            });
        let promo_key = customer_email
            .map(canonical_email_identity)
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| owner_scope.to_string());
        let mut norm_codes: Vec<String> = codes
            .iter()
            .map(|c| c.trim().to_ascii_uppercase())
            .filter(|c| !c.is_empty())
            .collect();
        norm_codes.sort();
        norm_codes.dedup();

        let mut loaded = Vec::with_capacity(norm_codes.len());
        for code in &norm_codes {
            let p = self
                .promotions
                .get_by_code(tenant_id, code)
                .ok_or_else(|| {
                    CommerceError::BadRequest(format!("unknown promotion code '{code}'"))
                })?;
            let used = self
                .promotions
                .customer_usage_count(tenant_id, code, &promo_key);
            loaded.push((p, used));
        }
        let refs: Vec<(&Promotion, u32)> = loaded.iter().map(|(p, u)| (p, *u)).collect();
        evaluate_promotions(
            &refs,
            &cart.items,
            cart.subtotal_minor,
            &cart.currency,
            Utc::now(),
        )
    }

    /// Validates a promo code against the live cart and attaches it atomically with CAS `If-Match`.
    pub fn apply_cart_promo(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        code: &str,
        customer_email: Option<&str>,
        expected_version: Option<u64>,
    ) -> Result<Cart, CommerceError> {
        let norm = code.trim().to_ascii_uppercase();
        if norm.is_empty() {
            return Err(CommerceError::BadRequest(
                "promo code is required".to_string(),
            ));
        }
        let mut cart = self
            .carts
            .get_cart(tenant_id, owner_scope)
            .ok_or_else(|| CommerceError::NotFound("cart not found".to_string()))?;
        let mut candidate = cart.promo_codes.clone();
        if !candidate.contains(&norm) {
            candidate.push(norm.clone());
        }
        self.validate_promotions_preview(tenant_id, owner_scope, &candidate, customer_email)?;
        cart.promo_codes = candidate;
        self.carts.save_cart(cart, expected_version)
    }

    /// Removes a promo code from the cart atomically with CAS `If-Match`.
    pub fn remove_cart_promo(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        code: &str,
        expected_version: Option<u64>,
    ) -> Result<Cart, CommerceError> {
        let norm = code.trim().to_ascii_uppercase();
        let mut cart = self
            .carts
            .get_cart(tenant_id, owner_scope)
            .ok_or_else(|| CommerceError::NotFound("cart not found".to_string()))?;
        cart.promo_codes.retain(|c| c != &norm);
        self.carts.save_cart(cart, expected_version)
    }
}
