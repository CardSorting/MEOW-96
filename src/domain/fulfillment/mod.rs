// [LAYER: DOMAIN]
//! Carrier Shipments, Tracking Checkpoints, Returns (RMA), and Operational Exception Queue (0% I/O).

pub mod addresses;
pub mod entitlements;
pub mod gift_cards;
pub mod local_commerce;
pub mod outbox;
pub mod returns;
pub mod routes;
pub mod shipping;
pub mod webhooks;
pub use addresses::{SavedAddress, MAX_SAVED_ADDRESSES_PER_BUYER};
pub use entitlements::{DigitalEntitlement, EntitlementStatus};
pub use gift_cards::{GiftCardRecord, GiftCardStatus, IssuedGiftCardResponse};
pub use local_commerce::{
    compute_local_delivery_quote, FulfillmentMode, LocalCommerceConfig, LocalDeliveryQuote,
    PickupLocation,
};
pub use outbox::{
    sign_commerce_event_payload, CommerceEventKind, CommerceEventRecord,
    MAX_OUTBOX_DELIVERY_ATTEMPTS,
};
pub use returns::{ReturnLineItem, ReturnRecord, ReturnResolution, ReturnStatus};
pub use routes::{
    haversine_km, optimize_stop_sequence, DeliveryRouteRecord, DeliveryRouteStop, RouteStatus,
    StopStatus, MAX_ROUTE_STOPS,
};
pub use shipping::{
    compute_carrier_rates, mask_key_last4, ByocShippingConfig, ByocShippingConfigSummary,
    CarrierProvider, PurchasedShippingLabel, ShippingRateQuote,
};
pub use webhooks::{
    validate_webhook_target_url, validate_webhook_target_url_str, WebhookEndpointRecord,
    WebhookEndpointSummary, MAX_WEBHOOK_ENDPOINTS_PER_TENANT,
};

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::order::FulfillmentStatus;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ShipmentStatus {
    #[default]
    LabelCreated,
    PickedUp,
    InTransit,
    OutForDelivery,
    Delivered,
    Exception,
}

impl ShipmentStatus {
    pub fn to_fulfillment_status(self) -> Option<FulfillmentStatus> {
        match self {
            Self::LabelCreated => Some(FulfillmentStatus::Packed),
            Self::PickedUp | Self::InTransit | Self::OutForDelivery => {
                Some(FulfillmentStatus::InTransit)
            }
            Self::Delivered => Some(FulfillmentStatus::Delivered),
            Self::Exception => None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ShipmentEvent {
    pub event_id: String,
    pub status: ShipmentStatus,
    pub location: Option<String>,
    pub detail: String,
    pub occurred_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ShipmentRecord {
    pub shipment_id: String,
    pub tenant_id: String,
    pub order_id: String,
    pub carrier: String,
    pub tracking_number: String,
    pub status: ShipmentStatus,
    pub events: Vec<ShipmentEvent>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ExceptionKind {
    PaymentAmbiguous,
    InventoryShortage,
    CarrierDelay,
    ChargebackDispute,
    FraudHold,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ExceptionStatus {
    #[default]
    Open,
    Resolved,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OperationalException {
    pub exception_id: String,
    pub tenant_id: String,
    pub order_id: Option<String>,
    pub kind: ExceptionKind,
    pub severity: String,
    pub summary: String,
    pub status: ExceptionStatus,
    pub resolution_note: Option<String>,
    pub resolved_by: Option<String>,
    pub created_at: DateTime<Utc>,
    pub resolved_at: Option<DateTime<Utc>>,
}
