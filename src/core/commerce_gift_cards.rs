// [LAYER: CORE]
//! SHA-256-Hashed Gift Card Issuance, Lookup, Redemption & Disable Orchestration on `CommerceKernel`.

use chrono::{DateTime, Utc};
use uuid::Uuid;

use crate::core::commerce_kernel::CommerceKernel;
use crate::domain::error::CommerceError;
use crate::domain::fulfillment::{GiftCardRecord, GiftCardStatus, IssuedGiftCardResponse};
use crate::domain::ledger::{EntrySide, JournalLeg, LedgerAccount, StoreCreditTxKind};
use crate::domain::money::CurrencyCode;
use crate::domain::tenant::{authorize, enforce_tenant_active, Permission, Principal};
use crate::plumbing::crypto::sha256_hex;

const MAX_SINGLE_GIFT_CARD_MINOR: i64 = 50_000; // $500 hard single-issuance ceiling

fn normalize_gift_code(raw: &str) -> String {
    raw.trim().to_ascii_uppercase().replace([' ', '-'], "")
}

impl CommerceKernel {
    /// Issues a new SHA-256-hashed gift card (plaintext returned strictly once) and records
    /// a balanced double-entry `CashClearing / StoreCreditLiability` funding journal entry.
    pub fn issue_gift_card(
        &self,
        principal: &Principal,
        tenant_id: &str,
        currency: CurrencyCode,
        amount_minor: i64,
        recipient_email: Option<String>,
        expires_at: Option<DateTime<Utc>>,
    ) -> Result<IssuedGiftCardResponse, CommerceError> {
        authorize(principal, tenant_id, Permission::RefundsWrite)?;
        if self.default_execution_mode == crate::domain::breakwater::PaymentExecutionMode::Live
            && principal.role != crate::domain::tenant::TenantRole::PlatformAdmin
        {
            return Err(CommerceError::Forbidden(
                "live_gift_card_issuance_restricted: gift card issuance in Live mode requires PlatformAdmin role"
                    .to_string(),
            ));
        }
        let tenant = self.tenants.get_tenant(tenant_id)?;
        enforce_tenant_active(&tenant)?;
        if amount_minor <= 0 || amount_minor > MAX_SINGLE_GIFT_CARD_MINOR {
            return Err(CommerceError::BadRequest(format!(
                "gift card amount_minor must be between 1 and {MAX_SINGLE_GIFT_CARD_MINOR}"
            )));
        }

        let raw_hex = Uuid::new_v4().simple().to_string().to_ascii_uppercase();
        let plaintext_code = format!(
            "MEOW-{}-{}-{}",
            &raw_hex[0..4],
            &raw_hex[4..8],
            &raw_hex[8..12]
        );
        let norm = normalize_gift_code(&plaintext_code);
        let last4 = norm[norm.len().saturating_sub(4)..].to_string();
        let code_hash = sha256_hex(norm.as_bytes());
        let now = Utc::now();
        let card = GiftCardRecord {
            card_id: format!("gc_{}", Uuid::new_v4().simple()),
            tenant_id: tenant_id.to_string(),
            code_hash,
            last4,
            currency,
            initial_minor: amount_minor,
            balance_minor: amount_minor,
            status: GiftCardStatus::Active,
            recipient_email,
            expires_at,
            created_at: now,
            updated_at: now,
        };
        let saved = self.ops.create_gift_card(card)?;
        self.ledger.append_entry(
            tenant_id,
            &saved.card_id,
            currency,
            format!("gift_card_issue:{}", saved.card_id),
            vec![
                JournalLeg {
                    account: LedgerAccount::CashClearing,
                    side: EntrySide::Debit,
                    amount_minor,
                },
                JournalLeg {
                    account: LedgerAccount::StoreCreditLiability,
                    side: EntrySide::Credit,
                    amount_minor,
                },
            ],
        )?;
        Ok(IssuedGiftCardResponse {
            card: saved,
            plaintext_code,
        })
    }

    pub fn lookup_gift_card(
        &self,
        tenant_id: &str,
        plaintext_code: &str,
    ) -> Result<GiftCardRecord, CommerceError> {
        let _ = self.tenants.get_tenant(tenant_id)?;
        let norm = normalize_gift_code(plaintext_code);
        if norm.len() < 8 {
            return Err(CommerceError::BadRequest(
                "invalid gift card code".to_string(),
            ));
        }
        let hash = sha256_hex(norm.as_bytes());
        self.ops
            .find_gift_card_by_hash(tenant_id, &hash)
            .ok_or_else(|| CommerceError::NotFound("gift card not found".to_string()))
    }

    /// Redeems `amount_minor` (or full remaining balance when `None`) from a gift card into
    /// the buyer's store-credit wallet without double-journaling `StoreCreditLiability`.
    pub fn redeem_gift_card(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        plaintext_code: &str,
        amount_minor: Option<i64>,
    ) -> Result<GiftCardRecord, CommerceError> {
        let tenant = self.tenants.get_tenant(tenant_id)?;
        enforce_tenant_active(&tenant)?;
        let norm = normalize_gift_code(plaintext_code);
        if norm.len() < 8 {
            return Err(CommerceError::BadRequest(
                "invalid gift card code".to_string(),
            ));
        }
        let hash = sha256_hex(norm.as_bytes());
        // Striped per-card mutex closes concurrent double-redemption TOCTOU races atomically.
        let lock_key = format!("gc:{tenant_id}:{hash}");
        let _card_guard = self.money_locks.lock_key(&lock_key);
        let mut card = self
            .ops
            .find_gift_card_by_hash(tenant_id, &hash)
            .ok_or_else(|| CommerceError::NotFound("gift card not found".to_string()))?;
        if card.status != GiftCardStatus::Active {
            return Err(CommerceError::Conflict(format!(
                "gift card is {:?}",
                card.status
            )));
        }
        if card.expires_at.is_some_and(|exp| exp <= Utc::now()) {
            return Err(CommerceError::Conflict("gift card has expired".to_string()));
        }
        let amt = amount_minor.unwrap_or(card.balance_minor);
        if amt <= 0 || amt > card.balance_minor {
            return Err(CommerceError::Conflict(format!(
                "redemption amount {amt} exceeds gift card balance {}",
                card.balance_minor
            )));
        }
        card.balance_minor = card.balance_minor.saturating_sub(amt);
        if card.balance_minor == 0 {
            card.status = GiftCardStatus::Depleted;
        }
        card.updated_at = Utc::now();
        let updated = self.ops.update_gift_card(card)?;
        // Liability already sits in StoreCreditLiability from issuance -> emit_journal = false.
        let _ = self.ledger.record_store_credit_tx(
            tenant_id,
            owner_scope,
            updated.currency,
            StoreCreditTxKind::Issue,
            amt,
            &updated.card_id,
            format!("gift_card_redeem:{}", updated.card_id),
            false,
        )?;
        Ok(updated)
    }

    pub fn disable_gift_card(
        &self,
        principal: &Principal,
        tenant_id: &str,
        card_id: &str,
    ) -> Result<GiftCardRecord, CommerceError> {
        authorize(principal, tenant_id, Permission::RefundsWrite)?;
        let mut card = self.ops.get_gift_card(tenant_id, card_id)?;
        card.status = GiftCardStatus::Disabled;
        card.updated_at = Utc::now();
        self.ops.update_gift_card(card)
    }

    pub fn list_gift_cards(
        &self,
        principal: &Principal,
        tenant_id: &str,
    ) -> Result<Vec<GiftCardRecord>, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersReadAll)?;
        Ok(self.ops.list_gift_cards(tenant_id, 200))
    }
}
