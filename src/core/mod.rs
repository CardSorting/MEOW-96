// [LAYER: CORE]
//! Core Commerce Orchestration, 6-Lane Adaptive Bulkheads, Priority-Aware Fair Checkout Admission,
//! Async Single-Flight Coalescing, Fenced Endpoint Work Coordination, and Bounded Runtime Sweeper.

pub mod bulkhead;
pub mod checkout_admission;
mod commerce_analytics;
pub mod commerce_breakwater;
pub mod commerce_breakwater_admission;
pub mod commerce_breakwater_webhook;
pub mod commerce_bundles;
mod commerce_cart;
mod commerce_checkout;
pub mod commerce_deployment;
mod commerce_gift_cards;
pub mod commerce_kernel;
pub mod commerce_local;
mod commerce_ops;
pub mod commerce_outbox;
pub mod commerce_payouts;
pub mod commerce_retention;
pub mod commerce_returns;
pub mod commerce_risk;
pub mod commerce_routes;
mod commerce_self_service;
pub mod commerce_settlement;
pub mod commerce_shipping;
pub mod commerce_snapshot;
pub mod extensions;
pub mod single_flight;
pub mod sweeper;
pub mod work_coordinator;

pub use crate::domain::tenant::DeploymentRuntimeContext;
pub use bulkhead::{LaneBulkhead, LanePermit, WorkloadIsolationEngine};
pub use checkout_admission::{
    CheckoutAdmissionCoordinator, CheckoutAdmissionPermit, CheckoutAdmissionRejection,
};
pub use commerce_breakwater::{
    ActivatePilotInput, ApproveMerchantLiveInput, ReconcileReservationInput, ReconcileResolution,
};
pub use commerce_breakwater_admission::{CheckoutLiveContext, LiveAdmissionGrant};
pub use commerce_breakwater_webhook::{
    BreakwaterWebhookEvent, BreakwaterWebhookKind, BreakwaterWebhookOutcome,
};
pub use commerce_bundles::{AddBundleToCartInput, AppendOrderNoteInput, UpsertProductBundleInput};
pub use commerce_checkout::SplitTenderOptions;
pub use commerce_kernel::{
    AddCartItemInput, CheckoutInput, CheckoutOutcome, CommerceKernel, CommerceKernelDeps,
    CreateTenantInput, KernelDiagnosticsSnapshot, RefundInput, SyncCartInput, SyncCartLineInput,
};
pub use commerce_local::{PublicLocalCommerceOptions, SaveLocalCommerceConfigInput};
pub use commerce_ops::{
    BatchProductItemInput, BatchProductItemOutcome, BatchProductsResult, ExpireReservationsResult,
    StaleOrderRecoveryReport,
};
pub use commerce_outbox::{ProductAvailabilityReport, VariantAvailability};
pub use commerce_payouts::{
    CreatePayoutInput, TaxPreviewInput, TaxPreviewLine, TaxPreviewReport, UpsertSavedAddressInput,
};
pub use commerce_retention::{
    CartRecoveryLinkOutcome, IssueCartRecoveryInput, RecoverCartInput, SaveForLaterInput,
    UpdatePriceBooksInput,
};
pub use commerce_returns::{CreateReturnInput, ProcessReturnInput};
pub use commerce_risk::{
    CreateWebhookEndpointInput, CreatedWebhookEndpointOutcome, SetRiskOverrideInput,
};
pub use commerce_routes::{
    CreateDeliveryRouteInput, CreateRouteStopInput, CreatedDeliveryRouteOutcome,
    UpdateRouteStopStatusInput, UpdateTenantBillingInput,
};
pub use commerce_settlement::WebhookSignatureScheme;
pub use commerce_shipping::{
    BuyShippingLabelInput, BuyShippingLabelOutcome, OrderSearchFilter, QuoteOrderShippingInput,
    SaveByocShippingInput,
};
pub use commerce_snapshot::SnapshotRestoreReport;
pub use extensions::ExtensionCoordinator;
pub use single_flight::{AsyncSingleFlight, FlightOutcome};
pub use sweeper::{RuntimeSweeper, SweepReport};
pub use work_coordinator::{
    BeginWorkDecision, EndpointWorkClaim, EndpointWorkCoordinator, UncertainWorkEntry,
    VerifiedWorkReceipt,
};
