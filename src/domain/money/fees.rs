// [LAYER: DOMAIN]
//! Channel-Separated Commercial Fee Schedule & Exact Millicent Graduated Listing Billing (0% I/O).

use serde::{Deserialize, Serialize};

use crate::domain::money::apply_bps_half_up;

pub const FEE_SCHEDULE_VERSION: &str = "2026.12-meow96-commercial-v1";
pub const MARKETPLACE_FEE_BPS: i64 = 450;
pub const BRACKET_1_MILLICENTS: i64 = 150;
pub const BRACKET_2_MILLICENTS: i64 = 50;
pub const BRACKET_3_MILLICENTS: i64 = 15;
pub const BRACKET_4_MILLICENTS: i64 = 5;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SalesChannel {
    #[default]
    DirectStorefront,
    MarketplaceDiscovery,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GraduatedListingBracket {
    pub bracket_index: u8,
    pub min_inclusive: u64,
    pub max_inclusive: Option<u64>,
    pub unit_fee_millicents: i64,
    pub display_rate_usd: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CommercialFeeSchedule {
    pub version: String,
    pub direct_storefront_fee_bps: i64,
    pub marketplace_fee_bps: i64,
    pub exclude_tax_from_platform_fee: bool,
    pub graduated_listing_brackets: Vec<GraduatedListingBracket>,
}

pub fn default_fee_schedule(direct_storefront_fee_bps: i64) -> CommercialFeeSchedule {
    CommercialFeeSchedule {
        version: FEE_SCHEDULE_VERSION.to_string(),
        direct_storefront_fee_bps: direct_storefront_fee_bps.clamp(0, 5_000),
        marketplace_fee_bps: MARKETPLACE_FEE_BPS,
        exclude_tax_from_platform_fee: true,
        graduated_listing_brackets: vec![
            GraduatedListingBracket {
                bracket_index: 1,
                min_inclusive: 1,
                max_inclusive: Some(100),
                unit_fee_millicents: BRACKET_1_MILLICENTS,
                display_rate_usd: "$0.15".to_string(),
            },
            GraduatedListingBracket {
                bracket_index: 2,
                min_inclusive: 101,
                max_inclusive: Some(1_000),
                unit_fee_millicents: BRACKET_2_MILLICENTS,
                display_rate_usd: "$0.05".to_string(),
            },
            GraduatedListingBracket {
                bracket_index: 3,
                min_inclusive: 1_001,
                max_inclusive: Some(10_000),
                unit_fee_millicents: BRACKET_3_MILLICENTS,
                display_rate_usd: "$0.015".to_string(),
            },
            GraduatedListingBracket {
                bracket_index: 4,
                min_inclusive: 10_001,
                max_inclusive: None,
                unit_fee_millicents: BRACKET_4_MILLICENTS,
                display_rate_usd: "$0.005".to_string(),
            },
        ],
    }
}

/// Exact marginal sum in integer millicents (tenths of a cent) for `published_count` products.
pub fn calculate_graduated_listing_total_millicents(published_count: u64) -> i64 {
    let mut rem = i128::from(published_count);
    let mut total: i128 = 0;
    for (cap, rate) in [
        (100i128, i128::from(BRACKET_1_MILLICENTS)),
        (900i128, i128::from(BRACKET_2_MILLICENTS)),
        (9_000i128, i128::from(BRACKET_3_MILLICENTS)),
        (i128::MAX, i128::from(BRACKET_4_MILLICENTS)),
    ] {
        let take = rem.min(cap);
        if take <= 0 {
            break;
        }
        total = total.saturating_add(take.saturating_mul(rate));
        rem -= take;
    }
    total.min(i128::from(i64::MAX)) as i64
}

/// Deterministic invoice settlement from millicents to whole cents, carrying forward
/// sub-cent remainders (`0..=9` millicents) without rounding loss.
pub fn settle_listing_millicents_to_cents(
    accrued_millicents: i64,
    settled_millicents: i64,
) -> (i64, i64) {
    let unsettled = accrued_millicents.saturating_sub(settled_millicents).max(0);
    let invoice_cents = unsettled / 10;
    let new_settled = settled_millicents.saturating_add(invoice_cents.saturating_mul(10));
    (invoice_cents, new_settled)
}

/// Computes tax-excluded platform fee by sales channel (`DirectStorefront` vs `MarketplaceDiscovery`).
pub fn compute_channel_platform_fee_minor(
    subtotal_minor: i64,
    discount_minor: i64,
    shipping_minor: i64,
    channel: SalesChannel,
    direct_fee_bps: i64,
    marketplace_fee_bps: i64,
) -> i64 {
    let fee_basis = subtotal_minor
        .saturating_sub(discount_minor)
        .max(0)
        .saturating_add(shipping_minor.max(0));
    let bps = match channel {
        SalesChannel::DirectStorefront => direct_fee_bps.clamp(0, 5_000),
        SalesChannel::MarketplaceDiscovery => marketplace_fee_bps.clamp(0, 5_000),
    };
    apply_bps_half_up(fee_basis, bps)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn graduated_listing_millicents_and_carry_forward_have_zero_rounding_drift() {
        // 100 * 150 + 1 * 50 = 15,050 millicents ($15.05)
        assert_eq!(calculate_graduated_listing_total_millicents(101), 15_050);
        // Sub-cent carry-forward: 15 millicents -> 1 cent invoiced, 5 millicents carried forward
        let (inv1, set1) = settle_listing_millicents_to_cents(15, 0);
        assert_eq!((inv1, set1), (1, 10));
        let (inv2, set2) = settle_listing_millicents_to_cents(30, set1);
        assert_eq!((inv2, set2), (2, 30));
    }

    #[test]
    fn channel_fee_excludes_tax_and_separates_direct_vs_marketplace() {
        let direct = compute_channel_platform_fee_minor(
            10_000,
            1_000,
            500,
            SalesChannel::DirectStorefront,
            250,
            450,
        );
        let market = compute_channel_platform_fee_minor(
            10_000,
            1_000,
            500,
            SalesChannel::MarketplaceDiscovery,
            250,
            450,
        );
        // Basis = 9,500: 2.5% = 238, 4.5% = 428
        assert_eq!(direct, 238);
        assert_eq!(market, 428);
    }
}
