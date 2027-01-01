// [LAYER: DOMAIN]
//! Double-Entry Financial Journal (proving `sum(debits) == sum(credits)` per tenant currency)
//! and Cryptographically Hash-Chained Tamper-Evident Audit Trail (0% I/O).

pub mod payouts;
pub mod store_credit;
pub use payouts::{
    build_merchant_payout_legs, compute_merchant_balance_from_journals, MerchantBalanceSummary,
    MerchantPayoutRecord, PayoutStatus,
};
pub use store_credit::{StoreCreditAccountSummary, StoreCreditEntry, StoreCreditTxKind};

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::domain::error::CommerceError;
use crate::domain::money::CurrencyCode;
use crate::plumbing::crypto::{encode_hex_32, fmt_i64_stack, fmt_u64_stack};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LedgerAccount {
    CashClearing,
    StoreCreditLiability,
    MerchantRevenue,
    TaxPayable,
    ShippingRevenue,
    DiscountContra,
    RefundContra,
    PlatformFeeRevenue,
    MerchantPayable,
    PayoutClearing,
}

impl LedgerAccount {
    #[inline]
    pub const fn debug_label(self) -> &'static [u8] {
        match self {
            Self::CashClearing => b"CashClearing",
            Self::StoreCreditLiability => b"StoreCreditLiability",
            Self::MerchantRevenue => b"MerchantRevenue",
            Self::TaxPayable => b"TaxPayable",
            Self::ShippingRevenue => b"ShippingRevenue",
            Self::DiscountContra => b"DiscountContra",
            Self::RefundContra => b"RefundContra",
            Self::PlatformFeeRevenue => b"PlatformFeeRevenue",
            Self::MerchantPayable => b"MerchantPayable",
            Self::PayoutClearing => b"PayoutClearing",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EntrySide {
    Debit,
    Credit,
}

impl EntrySide {
    #[inline]
    pub const fn debug_label(self) -> &'static [u8] {
        match self {
            Self::Debit => b"Debit",
            Self::Credit => b"Credit",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JournalLeg {
    pub account: LedgerAccount,
    pub side: EntrySide,
    pub amount_minor: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JournalEntry {
    pub entry_id: String,
    pub seq: u64,
    pub tenant_id: String,
    pub reference_id: String,
    pub currency: CurrencyCode,
    pub memo: String,
    pub legs: Vec<JournalLeg>,
    pub prev_hash: String,
    pub entry_hash: String,
    pub created_at: DateTime<Utc>,
}

impl JournalEntry {
    /// Streams all entry fields directly into SHA-256 (`0` intermediate `format!` allocations),
    /// producing byte-for-byte identical hashes to the canonical pipe-delimited ledger preimage.
    pub fn compute_hash_hex_buf(
        seq: u64,
        tenant_id: &str,
        reference_id: &str,
        currency: &CurrencyCode,
        legs: &[JournalLeg],
        prev_hash: &str,
    ) -> [u8; 64] {
        let mut hasher = Sha256::new();
        let mut u_buf = [0u8; 20];
        let mut i_buf = [0u8; 21];
        hasher.update(fmt_u64_stack(seq, &mut u_buf));
        hasher.update(b"|");
        hasher.update(tenant_id.as_bytes());
        hasher.update(b"|");
        hasher.update(reference_id.as_bytes());
        hasher.update(b"|");
        hasher.update(currency.as_bytes());
        hasher.update(b"|");
        hasher.update(prev_hash.as_bytes());
        for leg in legs {
            hasher.update(b"|");
            hasher.update(leg.account.debug_label());
            hasher.update(b":");
            hasher.update(leg.side.debug_label());
            hasher.update(b":");
            hasher.update(fmt_i64_stack(leg.amount_minor, &mut i_buf));
        }
        let digest: [u8; 32] = hasher.finalize().into();
        encode_hex_32(&digest)
    }

    /// Recomputes the SHA-256 chain hash (1 allocation only for the returned 64-byte hex String).
    pub fn compute_hash(
        seq: u64,
        tenant_id: &str,
        reference_id: &str,
        currency: &CurrencyCode,
        legs: &[JournalLeg],
        prev_hash: &str,
    ) -> String {
        let hex_buf =
            Self::compute_hash_hex_buf(seq, tenant_id, reference_id, currency, legs, prev_hash);
        String::from_utf8(hex_buf.to_vec()).expect("valid ascii hex")
    }

    pub fn validate_balanced(legs: &[JournalLeg]) -> Result<(), CommerceError> {
        if legs.is_empty() {
            return Err(CommerceError::InvariantViolation(
                "journal entry must have at least two legs".to_string(),
            ));
        }
        let mut debits: i128 = 0;
        let mut credits: i128 = 0;
        for leg in legs {
            if leg.amount_minor < 0 {
                return Err(CommerceError::InvariantViolation(
                    "journal leg amount must be non-negative".to_string(),
                ));
            }
            match leg.side {
                EntrySide::Debit => debits += i128::from(leg.amount_minor),
                EntrySide::Credit => credits += i128::from(leg.amount_minor),
            }
        }
        if debits != credits {
            return Err(CommerceError::InvariantViolation(format!(
                "unbalanced double-entry journal: debits={debits} != credits={credits}"
            )));
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LedgerVerificationReport {
    pub valid: bool,
    pub entries_checked: usize,
    pub broken_at_seq: Option<u64>,
    pub detail: Option<String>,
}

/// Verifies an entire sequence of hash-chained double-entry journal entries in O(N)
/// with ZERO per-entry heap allocations on the healthy path.
pub fn verify_journal_chain(entries: &[JournalEntry]) -> LedgerVerificationReport {
    let mut expected_prev: &str = "genesis";
    for entry in entries {
        if let Err(err) = JournalEntry::validate_balanced(&entry.legs) {
            return LedgerVerificationReport {
                valid: false,
                entries_checked: entries.len(),
                broken_at_seq: Some(entry.seq),
                detail: Some(err.to_string()),
            };
        }
        if entry.prev_hash != expected_prev {
            return LedgerVerificationReport {
                valid: false,
                entries_checked: entries.len(),
                broken_at_seq: Some(entry.seq),
                detail: Some(format!(
                    "prev_hash mismatch at seq {}: expected '{}', got '{}'",
                    entry.seq, expected_prev, entry.prev_hash
                )),
            };
        }
        let recomputed = JournalEntry::compute_hash_hex_buf(
            entry.seq,
            &entry.tenant_id,
            &entry.reference_id,
            &entry.currency,
            &entry.legs,
            &entry.prev_hash,
        );
        if entry.entry_hash.as_bytes() != recomputed.as_slice() {
            return LedgerVerificationReport {
                valid: false,
                entries_checked: entries.len(),
                broken_at_seq: Some(entry.seq),
                detail: Some(format!("entry_hash tampered at seq {}", entry.seq)),
            };
        }
        expected_prev = entry.entry_hash.as_str();
    }
    LedgerVerificationReport {
        valid: true,
        entries_checked: entries.len(),
        broken_at_seq: None,
        detail: None,
    }
}

/// Builds balanced double-entry legs for an order capture (Cash/Credit vs Revenue/Tax/Shipping/Fees).
pub fn build_order_capture_legs(
    total_minor: i64,
    subtotal_minor: i64,
    discount_minor: i64,
    tax_minor: i64,
    shipping_minor: i64,
    platform_fee_minor: i64,
    used_store_credit: bool,
) -> Vec<JournalLeg> {
    let sc = if used_store_credit {
        total_minor.max(0)
    } else {
        0
    };
    build_order_capture_legs_split(
        total_minor,
        sc,
        subtotal_minor,
        discount_minor,
        tax_minor,
        shipping_minor,
        platform_fee_minor,
    )
}

/// Builds balanced double-entry legs supporting split-tender (Store Credit + Cash Clearing).
pub fn build_order_capture_legs_split(
    total_minor: i64,
    store_credit_applied_minor: i64,
    subtotal_minor: i64,
    discount_minor: i64,
    tax_minor: i64,
    shipping_minor: i64,
    platform_fee_minor: i64,
) -> Vec<JournalLeg> {
    let mut legs = Vec::new();
    let sc = store_credit_applied_minor.clamp(0, total_minor.max(0));
    let cash = total_minor.saturating_sub(sc);
    if sc > 0 {
        legs.push(JournalLeg {
            account: LedgerAccount::StoreCreditLiability,
            side: EntrySide::Debit,
            amount_minor: sc,
        });
    }
    if cash > 0 {
        legs.push(JournalLeg {
            account: LedgerAccount::CashClearing,
            side: EntrySide::Debit,
            amount_minor: cash,
        });
    }
    if discount_minor > 0 {
        legs.push(JournalLeg {
            account: LedgerAccount::DiscountContra,
            side: EntrySide::Debit,
            amount_minor: discount_minor,
        });
    }
    if subtotal_minor > 0 {
        legs.push(JournalLeg {
            account: LedgerAccount::MerchantRevenue,
            side: EntrySide::Credit,
            amount_minor: subtotal_minor,
        });
    }
    if tax_minor > 0 {
        legs.push(JournalLeg {
            account: LedgerAccount::TaxPayable,
            side: EntrySide::Credit,
            amount_minor: tax_minor,
        });
    }
    if shipping_minor > 0 {
        legs.push(JournalLeg {
            account: LedgerAccount::ShippingRevenue,
            side: EntrySide::Credit,
            amount_minor: shipping_minor,
        });
    }
    if platform_fee_minor > 0 && platform_fee_minor <= total_minor {
        legs.push(JournalLeg {
            account: LedgerAccount::MerchantPayable,
            side: EntrySide::Debit,
            amount_minor: platform_fee_minor,
        });
        legs.push(JournalLeg {
            account: LedgerAccount::PlatformFeeRevenue,
            side: EntrySide::Credit,
            amount_minor: platform_fee_minor,
        });
    }
    legs
}

/// Builds balanced double-entry legs for an order refund (RefundContra Debit vs Cash/StoreCredit Credit).
pub fn build_order_refund_legs(amount_minor: i64, to_store_credit: bool) -> Vec<JournalLeg> {
    if to_store_credit {
        build_order_refund_legs_split(0, amount_minor)
    } else {
        build_order_refund_legs_split(amount_minor, 0)
    }
}

/// Builds balanced double-entry contra legs for split-tender refunds returning `gateway_minor`
/// to `CashClearing` and `store_credit_minor` to `StoreCreditLiability`.
pub fn build_order_refund_legs_split(
    gateway_minor: i64,
    store_credit_minor: i64,
) -> Vec<JournalLeg> {
    let gw = gateway_minor.max(0);
    let sc = store_credit_minor.max(0);
    let total = gw.saturating_add(sc);
    if total <= 0 {
        return Vec::new();
    }
    let mut legs = vec![JournalLeg {
        account: LedgerAccount::RefundContra,
        side: EntrySide::Debit,
        amount_minor: total,
    }];
    if gw > 0 {
        legs.push(JournalLeg {
            account: LedgerAccount::CashClearing,
            side: EntrySide::Credit,
            amount_minor: gw,
        });
    }
    if sc > 0 {
        legs.push(JournalLeg {
            account: LedgerAccount::StoreCreditLiability,
            side: EntrySide::Credit,
            amount_minor: sc,
        });
    }
    legs
}
