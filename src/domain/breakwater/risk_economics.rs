// [LAYER: DOMAIN]
//! Iron Citadel Fortress v4 — Etsy Multi-Layer Fee Stack ($49 Shop Setup + $0.20 Listing/Auto-Relist +
//! 28% Direct / +15% Discovery Commission on Item+Shipping + 75% 120-Day Payment Account Reserve +
//! 45-Day Withdrawal Lock + 3DS2 Issuer Liability Shift) (0% I/O).

use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::breakwater::ConnectChargeMode;
use crate::domain::error::CommerceError;
use crate::domain::money::{apply_bps_half_up, CurrencyCode};

pub const DEFAULT_STORE_OPENING_FEE_MINOR: i64 = 4_900; // $49.00 mandatory one-time shop setup purchase
pub const MIN_STORE_OPENING_FEE_MINOR: i64 = 2_900; // Hard $29.00 floor — NO free marketplaces
pub const DEFAULT_STORE_OPENING_SEASONING_DAYS: u32 = 7;
pub const MIN_STORE_OPENING_SEASONING_DAYS: u32 = 7;
pub const DEFAULT_LISTING_PUBLISH_FEE_MINOR: i64 = 20; // Etsy $0.20 per published SKU
pub const MIN_LISTING_PUBLISH_FEE_MINOR: i64 = 20;
pub const DEFAULT_AUTO_RELIST_FEE_MINOR: i64 = 20; // Etsy $0.20 per sold quantity auto-relist
pub const DEFAULT_LISTING_EXPIRY_DAYS: u32 = 120; // 4-month Etsy renewal window
pub const DEFAULT_OFFSITE_DISCOVERY_FEE_BPS: i64 = 1_500; // +15.0% Etsy Offsite Ads / Discovery
pub const DEFAULT_OFFSITE_DISCOVERY_CAP_MINOR: i64 = 10_000; // $100 cap
pub const DEFAULT_PROBATIONARY_FEE_BPS: i64 = 2_800; // 28.0% (6.5% base + 18.5% risk + 3.0% processing)
pub const MIN_PROBATIONARY_FEE_BPS: i64 = 2_500; // Hard 25.0% floor for platform-liable rails
pub const MIN_DIRECT_LIABILITY_FEE_BPS: i64 = 800; // 8.0% floor when Stripe confirms losses=stripe
pub const DEFAULT_FIXED_RISK_FEE_MINOR: i64 = 100; // $1.00 fixed risk fee
pub const DEFAULT_MAX_TOTAL_FEE_BPS: i64 = 5_000; // Hard 50.0% order fee cap
pub const DEFAULT_ROLLING_RESERVE_BPS: i64 = 7_500; // 75.0% Etsy Payment Account Reserve on seller net
pub const MIN_PROBATIONARY_RESERVE_BPS: i64 = 5_000; // Hard 50.0% floor
pub const DEFAULT_ROLLING_RESERVE_HOLD_DAYS: u32 = 120; // Full Visa/MC 120-day dispute window
pub const MIN_ROLLING_RESERVE_HOLD_DAYS: u32 = 120;
pub const DEFAULT_PAYOUT_HOLD_DAYS: u32 = 45; // 45-day first-payout lockout
pub const MIN_PROBATIONARY_PAYOUT_HOLD_DAYS: u32 = 30;
pub const DEFAULT_WITHDRAWAL_COOLDOWN_DAYS: u32 = 14;
pub const MIN_WITHDRAWAL_COOLDOWN_DAYS: u32 = 14;
pub const DEFAULT_MAX_PROBATIONARY_WITHDRAWAL_MINOR: i64 = 2_500; // $25.00 cap per probationary withdrawal
pub const DEFAULT_MAX_UNVERIFIED_LISTINGS: usize = 3;

const PROHIBITED_HIGH_RISK_VERTICAL_TERMS: &[&str] = &[
    "gift card",
    "giftcard",
    "visa gift",
    "prepaid card",
    "crypto voucher",
    "usdt",
    "btc voucher",
    "steam wallet",
    "mobile top-up",
    "top up",
    "wire transfer",
    "cash app flip",
    "bank log",
    "fullz",
    "cvv",
    "stolen account",
    "cracked account",
    "money flip",
    "instant cashout",
    "paypal balance",
    "virtual card",
    "sms verification",
];

/// Proof of mandatory non-refundable one-time Shop Setup Purchase + 7-day seasoning.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct StorefrontOpeningFeeReceipt {
    pub payment_ref: String,
    pub paid_minor: i64,
    pub currency: CurrencyCode,
    pub settled: bool,
    pub disputed: bool,
    pub settled_at: DateTime<Utc>,
}

impl StorefrontOpeningFeeReceipt {
    pub fn validate_eligible_at(
        &self,
        now: DateTime<Utc>,
        required_fee_minor: i64,
        min_seasoning_days: u32,
    ) -> Result<(), CommerceError> {
        let floor = required_fee_minor.max(MIN_STORE_OPENING_FEE_MINOR);
        if self.payment_ref.trim().is_empty() || !self.settled || self.paid_minor < floor {
            return Err(CommerceError::Forbidden(format!(
                "store_opening_fee_required: seller must complete a settled one-time shop setup purchase of at least {floor} minor units before activation"
            )));
        }
        if self.disputed {
            return Err(CommerceError::Forbidden(
                "store_opening_fee_disputed: shop setup purchase was disputed or reversed"
                    .to_string(),
            ));
        }
        let min_days = i64::from(min_seasoning_days.max(MIN_STORE_OPENING_SEASONING_DAYS));
        if now.signed_duration_since(self.settled_at) < Duration::days(min_days) {
            return Err(CommerceError::Forbidden(format!(
                "store_opening_fee_seasoning_pending: one-time shop setup purchase must season for at least {min_days} days without dispute before live activation"
            )));
        }
        Ok(())
    }
}

/// Iron Citadel v4 economics policy combining Etsy's multi-layer listing/auto-relist/offsite fees
/// with paid shop setup, 75% 120-day Payment Account Reserve, 45-day withdrawal lock & 3DS2.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RiskOffsetEconomicsPolicy {
    #[serde(default = "default_opening_fee")]
    pub store_opening_fee_minor: i64,
    #[serde(default = "default_opening_seasoning_days")]
    pub store_opening_seasoning_days: u32,
    #[serde(default = "default_listing_publish_fee")]
    pub listing_publish_fee_minor: i64,
    #[serde(default = "default_auto_relist_fee")]
    pub auto_relist_fee_minor: i64,
    #[serde(default = "default_listing_expiry_days")]
    pub listing_expiry_days: u32,
    #[serde(default = "default_offsite_discovery_bps")]
    pub offsite_discovery_fee_bps: i64,
    #[serde(default = "default_prob_fee_bps")]
    pub probationary_platform_fee_bps: i64,
    #[serde(default = "default_fixed_fee")]
    pub fixed_risk_fee_minor: i64,
    #[serde(default = "default_reserve_bps")]
    pub rolling_reserve_bps: i64,
    #[serde(default = "default_reserve_days")]
    pub rolling_reserve_hold_days: u32,
    #[serde(default = "default_payout_hold_days")]
    pub payout_hold_days: u32,
    #[serde(default = "default_cooldown_days")]
    pub withdrawal_cooldown_days: u32,
    #[serde(default = "default_max_withdrawal")]
    pub max_probationary_withdrawal_minor: i64,
    #[serde(default)]
    pub instant_payouts_allowed: bool,
    #[serde(default)]
    pub self_service_withdrawals_allowed: bool,
    #[serde(default = "default_true")]
    pub require_3ds2: bool,
    #[serde(default = "default_max_listings")]
    pub max_free_listings_per_unverified_seller: usize,
}

fn default_opening_fee() -> i64 {
    DEFAULT_STORE_OPENING_FEE_MINOR
}
fn default_opening_seasoning_days() -> u32 {
    DEFAULT_STORE_OPENING_SEASONING_DAYS
}
fn default_listing_publish_fee() -> i64 {
    DEFAULT_LISTING_PUBLISH_FEE_MINOR
}
fn default_auto_relist_fee() -> i64 {
    DEFAULT_AUTO_RELIST_FEE_MINOR
}
fn default_listing_expiry_days() -> u32 {
    DEFAULT_LISTING_EXPIRY_DAYS
}
fn default_offsite_discovery_bps() -> i64 {
    DEFAULT_OFFSITE_DISCOVERY_FEE_BPS
}
fn default_true() -> bool {
    true
}
fn default_prob_fee_bps() -> i64 {
    DEFAULT_PROBATIONARY_FEE_BPS
}
fn default_fixed_fee() -> i64 {
    DEFAULT_FIXED_RISK_FEE_MINOR
}
fn default_reserve_bps() -> i64 {
    DEFAULT_ROLLING_RESERVE_BPS
}
fn default_reserve_days() -> u32 {
    DEFAULT_ROLLING_RESERVE_HOLD_DAYS
}
fn default_payout_hold_days() -> u32 {
    DEFAULT_PAYOUT_HOLD_DAYS
}
fn default_cooldown_days() -> u32 {
    DEFAULT_WITHDRAWAL_COOLDOWN_DAYS
}
fn default_max_withdrawal() -> i64 {
    DEFAULT_MAX_PROBATIONARY_WITHDRAWAL_MINOR
}
fn default_max_listings() -> usize {
    DEFAULT_MAX_UNVERIFIED_LISTINGS
}

impl Default for RiskOffsetEconomicsPolicy {
    fn default() -> Self {
        Self {
            store_opening_fee_minor: DEFAULT_STORE_OPENING_FEE_MINOR,
            store_opening_seasoning_days: DEFAULT_STORE_OPENING_SEASONING_DAYS,
            listing_publish_fee_minor: DEFAULT_LISTING_PUBLISH_FEE_MINOR,
            auto_relist_fee_minor: DEFAULT_AUTO_RELIST_FEE_MINOR,
            listing_expiry_days: DEFAULT_LISTING_EXPIRY_DAYS,
            offsite_discovery_fee_bps: DEFAULT_OFFSITE_DISCOVERY_FEE_BPS,
            probationary_platform_fee_bps: DEFAULT_PROBATIONARY_FEE_BPS,
            fixed_risk_fee_minor: DEFAULT_FIXED_RISK_FEE_MINOR,
            rolling_reserve_bps: DEFAULT_ROLLING_RESERVE_BPS,
            rolling_reserve_hold_days: DEFAULT_ROLLING_RESERVE_HOLD_DAYS,
            payout_hold_days: DEFAULT_PAYOUT_HOLD_DAYS,
            withdrawal_cooldown_days: DEFAULT_WITHDRAWAL_COOLDOWN_DAYS,
            max_probationary_withdrawal_minor: DEFAULT_MAX_PROBATIONARY_WITHDRAWAL_MINOR,
            instant_payouts_allowed: false,
            self_service_withdrawals_allowed: false,
            require_3ds2: true,
            max_free_listings_per_unverified_seller: DEFAULT_MAX_UNVERIFIED_LISTINGS,
        }
    }
}

/// Deterministic live transaction fee & 75% Payment Account Reserve breakdown.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct LiveRiskOffsetSplit {
    pub effective_platform_fee_minor: i64,
    pub offsite_discovery_fee_minor: i64,
    pub auto_relist_fee_minor: i64,
    pub rolling_reserve_hold_minor: i64,
    pub rolling_reserve_hold_days: u32,
    pub payout_hold_days: u32,
    pub seller_releasable_after_hold_minor: i64,
}

impl RiskOffsetEconomicsPolicy {
    /// Rejects free shops, $0 listing fees, lenient commissions/reserves/holds, self-service/instant payouts, or disabled 3DS2.
    pub fn validate(&self, charge_mode: ConnectChargeMode) -> Result<(), CommerceError> {
        self.validate_common_invariants()?;
        if charge_mode == ConnectChargeMode::DirectChargeVerified {
            if self.probationary_platform_fee_bps < MIN_DIRECT_LIABILITY_FEE_BPS {
                return Err(CommerceError::BadRequest(format!(
                    "direct-liability commission ({} bps) cannot be below {} bps floor",
                    self.probationary_platform_fee_bps, MIN_DIRECT_LIABILITY_FEE_BPS
                )));
            }
            return Ok(());
        }
        self.validate_platform_liable_floors()
    }

    fn validate_common_invariants(&self) -> Result<(), CommerceError> {
        if self.store_opening_fee_minor < MIN_STORE_OPENING_FEE_MINOR {
            return Err(CommerceError::BadRequest(format!(
                "store_opening_fee_minor ({}) is below Iron Citadel {} minor ($29) floor; free store creation is prohibited",
                self.store_opening_fee_minor, MIN_STORE_OPENING_FEE_MINOR
            )));
        }
        if self.store_opening_seasoning_days < MIN_STORE_OPENING_SEASONING_DAYS {
            return Err(CommerceError::BadRequest(format!(
                "store_opening_seasoning_days ({}) must be >= {} days",
                self.store_opening_seasoning_days, MIN_STORE_OPENING_SEASONING_DAYS
            )));
        }
        if self.listing_publish_fee_minor < MIN_LISTING_PUBLISH_FEE_MINOR {
            return Err(CommerceError::BadRequest(format!(
                "listing_publish_fee_minor ({}) is below Etsy-Citadel {} minor ($0.20) upfront per-listing floor",
                self.listing_publish_fee_minor, MIN_LISTING_PUBLISH_FEE_MINOR
            )));
        }
        if self.instant_payouts_allowed || self.self_service_withdrawals_allowed {
            return Err(CommerceError::BadRequest(
                "instant and self-service withdrawals are prohibited under Iron Citadel policy"
                    .to_string(),
            ));
        }
        if !self.require_3ds2 {
            return Err(CommerceError::BadRequest(
                "require_3ds2 must remain enabled to delegate card-fraud liability to issuing banks"
                    .to_string(),
            ));
        }
        if self.fixed_risk_fee_minor < 0 || self.probationary_platform_fee_bps > 5_000 {
            return Err(CommerceError::BadRequest(
                "invalid risk-offset commission bounds".to_string(),
            ));
        }
        Ok(())
    }

    fn validate_platform_liable_floors(&self) -> Result<(), CommerceError> {
        if self.probationary_platform_fee_bps < MIN_PROBATIONARY_FEE_BPS {
            return Err(CommerceError::BadRequest(format!(
                "probationary commission ({} bps) is below Iron Citadel {} bps (25%) floor",
                self.probationary_platform_fee_bps, MIN_PROBATIONARY_FEE_BPS
            )));
        }
        if self.rolling_reserve_bps < MIN_PROBATIONARY_RESERVE_BPS
            || self.rolling_reserve_bps > 8_500
        {
            return Err(CommerceError::BadRequest(format!(
                "rolling reserve ({} bps) must be between {} and 8500 bps",
                self.rolling_reserve_bps, MIN_PROBATIONARY_RESERVE_BPS
            )));
        }
        if self.rolling_reserve_hold_days < MIN_ROLLING_RESERVE_HOLD_DAYS {
            return Err(CommerceError::BadRequest(format!(
                "rolling_reserve_hold_days ({}) must be >= {} days",
                self.rolling_reserve_hold_days, MIN_ROLLING_RESERVE_HOLD_DAYS
            )));
        }
        if self.payout_hold_days < MIN_PROBATIONARY_PAYOUT_HOLD_DAYS {
            return Err(CommerceError::BadRequest(format!(
                "payout_hold_days ({}) must be >= {} days",
                self.payout_hold_days, MIN_PROBATIONARY_PAYOUT_HOLD_DAYS
            )));
        }
        if self.withdrawal_cooldown_days < MIN_WITHDRAWAL_COOLDOWN_DAYS {
            return Err(CommerceError::BadRequest(format!(
                "withdrawal_cooldown_days ({}) must be >= {} days",
                self.withdrawal_cooldown_days, MIN_WITHDRAWAL_COOLDOWN_DAYS
            )));
        }
        Ok(())
    }

    /// Computes Etsy-adapted layered commission (item + shipping + optional +15% discovery + $0.20/qty auto-relist,
    /// capped at 50% of order total) and 75% 120-day Payment Account Reserve on seller net proceeds.
    pub fn compute_live_split(
        &self,
        fee_basis_minor: i64,
        order_total_minor: i64,
        base_channel_fee_minor: i64,
        quantity_sold: i64,
        is_marketplace_discovery: bool,
    ) -> LiveRiskOffsetSplit {
        let basis = fee_basis_minor.max(0);
        let total = order_total_minor.max(0);
        let pct_fee = apply_bps_half_up(basis, self.probationary_platform_fee_bps.clamp(0, 5_000));
        let offsite_discovery_fee_minor = if is_marketplace_discovery {
            apply_bps_half_up(basis, self.offsite_discovery_fee_bps.clamp(0, 2_500))
                .min(DEFAULT_OFFSITE_DISCOVERY_CAP_MINOR)
        } else {
            0
        };
        let auto_relist_fee_minor = quantity_sold
            .max(1)
            .saturating_mul(self.auto_relist_fee_minor.max(0));
        let max_fee_cap = apply_bps_half_up(total, DEFAULT_MAX_TOTAL_FEE_BPS);
        let layered_fee = pct_fee
            .saturating_add(offsite_discovery_fee_minor)
            .saturating_add(self.fixed_risk_fee_minor.max(0))
            .saturating_add(auto_relist_fee_minor)
            .min(max_fee_cap);
        let effective_platform_fee_minor = base_channel_fee_minor.max(layered_fee).min(total);
        let seller_net = total.saturating_sub(effective_platform_fee_minor);
        let rolling_reserve_hold_minor =
            apply_bps_half_up(seller_net, self.rolling_reserve_bps.clamp(0, 8_500)).min(seller_net);
        let seller_releasable_after_hold_minor =
            seller_net.saturating_sub(rolling_reserve_hold_minor);
        LiveRiskOffsetSplit {
            effective_platform_fee_minor,
            offsite_discovery_fee_minor,
            auto_relist_fee_minor,
            rolling_reserve_hold_minor,
            rolling_reserve_hold_days: self.rolling_reserve_hold_days,
            payout_hold_days: self.payout_hold_days,
            seller_releasable_after_hold_minor,
        }
    }
}

/// Blocks prohibited high-risk cash-equivalent / voucher / carding listings from live activation.
pub fn screen_prohibited_high_risk_listing(
    title: &str,
    description: &str,
) -> Result<(), CommerceError> {
    let haystack = format!("{title} {description}").to_ascii_lowercase();
    for term in PROHIBITED_HIGH_RISK_VERTICAL_TERMS {
        if haystack.contains(term) {
            return Err(CommerceError::Forbidden(format!(
                "prohibited_high_risk_vertical: listing matches blocked high-risk term '{term}' and cannot be approved for live payments"
            )));
        }
    }
    Ok(())
}
