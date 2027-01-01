// [LAYER: DOMAIN]
//! Double-Entry Merchant Balance Reconciliation & Payout Settlement Value Objects (0% I/O).

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::ledger::{EntrySide, JournalEntry, JournalLeg, LedgerAccount};
use crate::domain::money::CurrencyCode;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PayoutStatus {
    Settled,
    Reversed,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MerchantPayoutRecord {
    pub payout_id: String,
    pub tenant_id: String,
    pub idempotency_key: String,
    pub currency: CurrencyCode,
    pub amount_minor: i64,
    pub destination_label: String,
    pub memo: String,
    pub status: PayoutStatus,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MerchantBalanceSummary {
    pub tenant_id: String,
    pub currency: CurrencyCode,
    pub gross_revenue_minor: i64,
    pub shipping_revenue_minor: i64,
    pub discounts_minor: i64,
    pub refunds_minor: i64,
    pub platform_fees_minor: i64,
    pub tax_collected_minor: i64,
    pub payouts_settled_minor: i64,
    pub available_payout_minor: i64,
    pub journal_entries_scanned: usize,
}

fn signed_delta(side: EntrySide, amount: i64, credit_normal: bool) -> i64 {
    match (side, credit_normal) {
        (EntrySide::Credit, true) | (EntrySide::Debit, false) => amount,
        (EntrySide::Debit, true) | (EntrySide::Credit, false) => -amount,
    }
}

fn apply_leg_to_balance(summary: &mut MerchantBalanceSummary, leg: &JournalLeg) {
    match leg.account {
        LedgerAccount::MerchantRevenue => {
            summary.gross_revenue_minor = summary.gross_revenue_minor.saturating_add(signed_delta(
                leg.side,
                leg.amount_minor,
                true,
            ));
        }
        LedgerAccount::ShippingRevenue => {
            summary.shipping_revenue_minor = summary
                .shipping_revenue_minor
                .saturating_add(signed_delta(leg.side, leg.amount_minor, true));
        }
        LedgerAccount::DiscountContra => {
            summary.discounts_minor = summary.discounts_minor.saturating_add(signed_delta(
                leg.side,
                leg.amount_minor,
                false,
            ));
        }
        LedgerAccount::RefundContra => {
            summary.refunds_minor = summary.refunds_minor.saturating_add(signed_delta(
                leg.side,
                leg.amount_minor,
                false,
            ));
        }
        LedgerAccount::PlatformFeeRevenue => {
            summary.platform_fees_minor = summary.platform_fees_minor.saturating_add(signed_delta(
                leg.side,
                leg.amount_minor,
                true,
            ));
        }
        LedgerAccount::TaxPayable => {
            summary.tax_collected_minor = summary.tax_collected_minor.saturating_add(signed_delta(
                leg.side,
                leg.amount_minor,
                true,
            ));
        }
        LedgerAccount::PayoutClearing => {
            summary.payouts_settled_minor = summary
                .payouts_settled_minor
                .saturating_add(signed_delta(leg.side, leg.amount_minor, true));
        }
        LedgerAccount::CashClearing
        | LedgerAccount::StoreCreditLiability
        | LedgerAccount::MerchantPayable => {}
    }
}

/// Pure double-entry merchant payable balance computed deterministically from hash-chained journals.
pub fn compute_merchant_balance_from_journals(
    tenant_id: &str,
    currency: &CurrencyCode,
    entries: &[JournalEntry],
) -> MerchantBalanceSummary {
    let mut summary = MerchantBalanceSummary {
        tenant_id: tenant_id.to_string(),
        currency: *currency,
        gross_revenue_minor: 0,
        shipping_revenue_minor: 0,
        discounts_minor: 0,
        refunds_minor: 0,
        platform_fees_minor: 0,
        tax_collected_minor: 0,
        payouts_settled_minor: 0,
        available_payout_minor: 0,
        journal_entries_scanned: 0,
    };

    for entry in entries
        .iter()
        .filter(|e| e.tenant_id == tenant_id && &e.currency == currency)
    {
        summary.journal_entries_scanned += 1;
        for leg in &entry.legs {
            apply_leg_to_balance(&mut summary, leg);
        }
    }

    let net_earned = summary
        .gross_revenue_minor
        .saturating_add(summary.shipping_revenue_minor)
        .saturating_sub(summary.discounts_minor)
        .saturating_sub(summary.refunds_minor)
        .saturating_sub(summary.platform_fees_minor);
    summary.available_payout_minor = net_earned
        .saturating_sub(summary.payouts_settled_minor)
        .max(0);
    summary
}

/// Builds balanced double-entry legs for a merchant payout (`Debit MerchantPayable / Credit PayoutClearing`).
pub fn build_merchant_payout_legs(amount_minor: i64) -> Vec<JournalLeg> {
    if amount_minor <= 0 {
        return Vec::new();
    }
    vec![
        JournalLeg {
            account: LedgerAccount::MerchantPayable,
            side: EntrySide::Debit,
            amount_minor,
        },
        JournalLeg {
            account: LedgerAccount::PayoutClearing,
            side: EntrySide::Credit,
            amount_minor,
        },
    ]
}
