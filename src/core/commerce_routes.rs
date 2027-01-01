// [LAYER: CORE]
//! In-House Local Delivery Route Optimization (Nearest-Neighbor + 2-Opt), Constant-Time Driver
//! Token Auth/Rotation, Stop Delivery Progression, and Pure-Commerce Tenant Billing Profiles.

use chrono::Utc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::core::commerce_kernel::CommerceKernel;
use crate::domain::error::CommerceError;
use crate::domain::fulfillment::{
    optimize_stop_sequence, CommerceEventKind, DeliveryRouteRecord, DeliveryRouteStop, RouteStatus,
    StopStatus,
};
use crate::domain::order::FulfillmentStatus;
use crate::domain::tenant::{
    authorize, CommercePlanTier, Permission, Principal, SubscriptionStatus, TenantBillingProfile,
};
use crate::plumbing::crypto::{constant_time_eq, sha256_hex};

#[derive(Debug, Clone, Deserialize)]
pub struct CreateRouteStopInput {
    pub order_id: String,
    pub recipient_name: String,
    pub address_line1: String,
    pub lat: f64,
    pub lng: f64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateDeliveryRouteInput {
    pub driver_name: String,
    pub origin_lat: f64,
    pub origin_lng: f64,
    pub stops: Vec<CreateRouteStopInput>,
}

#[derive(Debug, Clone, Serialize)]
pub struct CreatedDeliveryRouteOutcome {
    pub route: DeliveryRouteRecord,
    /// One-time plaintext driver bearer token (never stored; only SHA-256 hash is persisted).
    pub driver_token: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct UpdateRouteStopStatusInput {
    pub status: StopStatus,
    #[serde(default)]
    pub proof_note: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct UpdateTenantBillingInput {
    pub plan_tier: CommercePlanTier,
    pub subscription_status: SubscriptionStatus,
    #[serde(default)]
    pub connect_account_id: Option<String>,
    #[serde(default = "default_true")]
    pub connect_charges_enabled: bool,
    #[serde(default = "default_true")]
    pub connect_payouts_enabled: bool,
    #[serde(default)]
    pub cancel_at_period_end: bool,
}

fn default_true() -> bool {
    true
}

impl CommerceKernel {
    /// Creates and 2-Opt optimizes a local delivery route, issuing a one-time driver run-sheet token.
    pub fn create_delivery_route(
        &self,
        principal: &Principal,
        tenant_id: &str,
        input: CreateDeliveryRouteInput,
    ) -> Result<CreatedDeliveryRouteOutcome, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersWrite)?;
        if input.driver_name.trim().is_empty() || input.stops.is_empty() {
            return Err(CommerceError::BadRequest(
                "driver_name and at least one delivery stop are required".to_string(),
            ));
        }
        if input.stops.len() > crate::domain::fulfillment::MAX_ROUTE_STOPS {
            return Err(CommerceError::BadRequest(format!(
                "delivery route exceeds maximum {} stops",
                crate::domain::fulfillment::MAX_ROUTE_STOPS
            )));
        }
        let now = Utc::now();
        let raw_stops: Vec<DeliveryRouteStop> = input
            .stops
            .into_iter()
            .enumerate()
            .map(|(i, s)| DeliveryRouteStop {
                stop_id: format!("stp_{}", Uuid::new_v4().simple()),
                order_id: s.order_id,
                recipient_name: s.recipient_name,
                address_line1: s.address_line1,
                lat: s.lat,
                lng: s.lng,
                sequence: (i + 1) as u32,
                status: StopStatus::Pending,
                proof_note: None,
                updated_at: now,
            })
            .collect();
        let (stops, total_distance_km) =
            optimize_stop_sequence(input.origin_lat, input.origin_lng, raw_stops);

        let driver_token = format!("drv_{}", Uuid::new_v4().simple());
        let driver_token_hash = sha256_hex(driver_token.as_bytes());
        let route = self.ops.save_delivery_route(DeliveryRouteRecord {
            route_id: format!("rte_{}", Uuid::new_v4().simple()),
            tenant_id: tenant_id.to_string(),
            driver_name: input.driver_name.trim().to_string(),
            driver_token_hash,
            status: RouteStatus::Draft,
            stops,
            total_distance_km,
            created_at: now,
            updated_at: now,
        })?;
        Ok(CreatedDeliveryRouteOutcome {
            route,
            driver_token,
        })
    }

    pub fn list_delivery_routes(
        &self,
        principal: &Principal,
        tenant_id: &str,
        limit: usize,
    ) -> Result<Vec<DeliveryRouteRecord>, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersReadAll)?;
        Ok(self.ops.list_delivery_routes(tenant_id, limit))
    }

    /// Dispatches a draft delivery route and advances its orders to `FulfillmentStatus::InTransit`.
    pub fn dispatch_delivery_route(
        &self,
        principal: &Principal,
        tenant_id: &str,
        route_id: &str,
    ) -> Result<DeliveryRouteRecord, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersWrite)?;
        let mut route = self.ops.get_delivery_route(tenant_id, route_id)?;
        if route.status != RouteStatus::Draft {
            return Err(CommerceError::Conflict(format!(
                "delivery route '{route_id}' is already {:?}",
                route.status
            )));
        }
        let now = Utc::now();
        route.status = RouteStatus::Dispatched;
        route.updated_at = now;
        for stop in &route.stops {
            if let Ok(mut ord) = self.orders.get_order(tenant_id, &stop.order_id) {
                if matches!(
                    ord.fulfillment_status,
                    FulfillmentStatus::Pending | FulfillmentStatus::Packed
                ) {
                    let expected_v = ord.version;
                    ord.fulfillment_status = FulfillmentStatus::InTransit;
                    ord.updated_at = now;
                    let _ = self.orders.update_order(ord, expected_v);
                }
            }
        }
        self.ops.save_delivery_route(route)
    }

    /// Rotates the driver run-sheet bearer token, immediately invalidating the previous token.
    pub fn rotate_delivery_route_token(
        &self,
        principal: &Principal,
        tenant_id: &str,
        route_id: &str,
    ) -> Result<CreatedDeliveryRouteOutcome, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersWrite)?;
        let mut route = self.ops.get_delivery_route(tenant_id, route_id)?;
        let driver_token = format!("drv_{}", Uuid::new_v4().simple());
        route.driver_token_hash = sha256_hex(driver_token.as_bytes());
        route.updated_at = Utc::now();
        let saved = self.ops.save_delivery_route(route)?;
        Ok(CreatedDeliveryRouteOutcome {
            route: saved,
            driver_token,
        })
    }

    /// Updates a delivery stop status using either staff auth or constant-time `x-driver-token`.
    /// Marking a stop Delivered advances the order to Delivered and emits `ShipmentDelivered`.
    pub fn update_delivery_stop_status(
        &self,
        principal: Option<&Principal>,
        driver_token: Option<&str>,
        tenant_id: &str,
        route_id: &str,
        stop_id: &str,
        input: UpdateRouteStopStatusInput,
    ) -> Result<DeliveryRouteRecord, CommerceError> {
        let mut route = self.ops.get_delivery_route(tenant_id, route_id)?;
        let authorized_via_staff =
            principal.is_some_and(|p| authorize(p, tenant_id, Permission::OrdersWrite).is_ok());
        let authorized_via_driver = driver_token.is_some_and(|tok| {
            let candidate = sha256_hex(tok.trim().as_bytes());
            constant_time_eq(candidate.as_bytes(), route.driver_token_hash.as_bytes())
        });
        if !authorized_via_staff && !authorized_via_driver {
            return Err(CommerceError::Unauthorized(
                "valid staff credential or x-driver-token is required".to_string(),
            ));
        }

        let now = Utc::now();
        let mut delivered_order_id: Option<String> = None;
        let stop = route
            .stops
            .iter_mut()
            .find(|s| s.stop_id == stop_id)
            .ok_or_else(|| CommerceError::NotFound(format!("stop '{stop_id}' not found")))?;
        stop.status = input.status;
        stop.proof_note = input.proof_note;
        stop.updated_at = now;
        if input.status == StopStatus::Delivered {
            delivered_order_id = Some(stop.order_id.clone());
        }

        if route
            .stops
            .iter()
            .all(|s| s.status == StopStatus::Delivered)
        {
            route.status = RouteStatus::Completed;
        }
        route.updated_at = now;
        let saved = self.ops.save_delivery_route(route)?;

        if let Some(oid) = delivered_order_id {
            if let Ok(mut ord) = self.orders.get_order(tenant_id, &oid) {
                let expected_v = ord.version;
                ord.fulfillment_status = FulfillmentStatus::Delivered;
                ord.updated_at = now;
                let _ = self.orders.update_order(ord, expected_v);
            }
            self.emit_commerce_event(
                tenant_id,
                CommerceEventKind::ShipmentDelivered,
                &oid,
                serde_json::json!({
                    "order_id": oid,
                    "route_id": route_id,
                    "stop_id": stop_id,
                }),
            );
        }
        Ok(saved)
    }

    pub fn get_tenant_billing_profile(
        &self,
        principal: &Principal,
        tenant_id: &str,
    ) -> Result<TenantBillingProfile, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersReadAll)?;
        let _ = self.tenants.get_tenant(tenant_id)?;
        Ok(self
            .ops
            .get_billing_profile(tenant_id)
            .unwrap_or_else(|| TenantBillingProfile::default_for_tenant(tenant_id)))
    }

    pub fn update_tenant_billing_profile(
        &self,
        principal: &Principal,
        tenant_id: &str,
        input: UpdateTenantBillingInput,
    ) -> Result<TenantBillingProfile, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersWrite)?;
        let _ = self.tenants.get_tenant(tenant_id)?;
        let prior = self.ops.get_billing_profile(tenant_id);
        let is_platform_admin = principal.role == crate::domain::tenant::TenantRole::PlatformAdmin;
        let prev_charges = prior.as_ref().is_some_and(|p| p.connect_charges_enabled);
        let prev_payouts = prior.as_ref().is_some_and(|p| p.connect_payouts_enabled);
        if !is_platform_admin
            && ((!prev_charges && input.connect_charges_enabled)
                || (!prev_payouts && input.connect_payouts_enabled))
        {
            return Err(CommerceError::Forbidden(
                "only PlatformAdmin may enable Connect charges or payouts readiness".to_string(),
            ));
        }
        let acct_changed = prior
            .as_ref()
            .is_some_and(|p| p.connect_account_id != input.connect_account_id)
            || self
                .breakwater
                .get_merchant_auth(tenant_id)
                .ok()
                .flatten()
                .is_some_and(|a| {
                    a.approved_connect_account_id.is_some()
                        && a.approved_connect_account_id != input.connect_account_id
                });
        // Non-admin seller changing Connect account destination loses verified readiness until re-reviewed.
        let effective_charges_enabled = if !is_platform_admin && acct_changed {
            false
        } else {
            input.connect_charges_enabled
        };
        let effective_payouts_enabled = if !is_platform_admin && acct_changed {
            false
        } else {
            input.connect_payouts_enabled
        };
        let profile = TenantBillingProfile {
            tenant_id: tenant_id.to_string(),
            plan_tier: input.plan_tier,
            subscription_status: input.subscription_status,
            connect_account_id: input.connect_account_id,
            connect_charges_enabled: effective_charges_enabled,
            connect_payouts_enabled: effective_payouts_enabled,
            cancel_at_period_end: input.cancel_at_period_end,
            updated_at: Utc::now(),
        };
        let saved = self.ops.save_billing_profile(profile)?;
        if acct_changed {
            let _ = self.breakwater.invalidate_merchant_approval(
                tenant_id,
                "connect_account_destination_changed_rereview_required",
                &principal.user_id,
            );
        }
        Ok(saved)
    }
}
