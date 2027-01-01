// [LAYER: CORE]
//! Returns (RMA) Lifecycle & Auditable Store-Credit Wallet Orchestration on `CommerceKernel`.

use chrono::Utc;
use serde::Deserialize;
use uuid::Uuid;

use crate::core::commerce_kernel::{CommerceKernel, RefundInput};
use crate::domain::error::CommerceError;
use crate::domain::fulfillment::{ReturnLineItem, ReturnRecord, ReturnResolution, ReturnStatus};
use crate::domain::ledger::{StoreCreditAccountSummary, StoreCreditEntry, StoreCreditTxKind};
use crate::domain::money::CurrencyCode;
use crate::domain::order::{OrderStatus, RefundLineItemRequest};
use crate::domain::tenant::{authorize, Permission, Principal, TenantRole};
use crate::plumbing::crypto::{constant_time_eq, sha256_hex};

#[derive(Debug, Clone, Deserialize)]
pub struct CreateReturnInput {
    pub order_id: String,
    pub items: Vec<ReturnLineItem>,
    pub reason: String,
    #[serde(default)]
    pub to_store_credit: bool,
    #[serde(default = "default_true")]
    pub restock: bool,
    #[serde(default)]
    pub order_token: Option<String>,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Deserialize)]
pub struct ProcessReturnInput {
    pub resolution: ReturnResolution,
    #[serde(default)]
    pub to_store_credit: Option<bool>,
    #[serde(default)]
    pub restock: Option<bool>,
    #[serde(default)]
    pub resolution_note: Option<String>,
}

fn normalize_customer_scope(customer_id: &str) -> String {
    let trimmed = customer_id.trim();
    if trimmed.starts_with("user:") || trimmed.starts_with("guest:") {
        trimmed.to_string()
    } else {
        format!("user:{trimmed}")
    }
}

impl CommerceKernel {
    /// Creates an RMA return request for an order, enforcing exact per-line quantity ceilings
    /// across both prior refunds and open RMAs to prevent double-return fraud.
    pub fn create_return_request(
        &self,
        tenant_id: &str,
        principal: Option<&Principal>,
        caller_scope: Option<&str>,
        input: CreateReturnInput,
    ) -> Result<ReturnRecord, CommerceError> {
        if input.items.is_empty() {
            return Err(CommerceError::BadRequest(
                "return request must include at least one item".to_string(),
            ));
        }
        let order = self.orders.get_order(tenant_id, &input.order_id)?;
        let is_staff =
            principal.is_some_and(|p| authorize(p, tenant_id, Permission::OrdersWrite).is_ok());
        let is_owner = caller_scope.is_some_and(|s| s == order.owner_scope);
        let token_ok = input.order_token.as_deref().is_some_and(|tok| {
            let h = sha256_hex(tok.as_bytes());
            constant_time_eq(h.as_bytes(), order.tracking_token_hash.as_bytes())
        });
        if !is_staff && !is_owner && !token_ok {
            return Err(CommerceError::Unauthorized(
                "return request requires order owner, staff principal, or valid order_token"
                    .to_string(),
            ));
        }
        if !matches!(
            order.status,
            OrderStatus::Confirmed | OrderStatus::PartiallyRefunded
        ) {
            return Err(CommerceError::Conflict(format!(
                "order '{}' status {:?} is not eligible for return",
                order.order_id, order.status
            )));
        }

        let active_returns = self.ops.list_returns(tenant_id, Some(&order.order_id), 200);
        // Aggregate duplicate `line_id` entries across `input.items` BEFORE checking ceilings
        // to close multi-row double-return quantity inflation bypasses.
        let mut requested_by_line = std::collections::BTreeMap::<String, i64>::new();
        for req_item in &input.items {
            if req_item.quantity <= 0 {
                return Err(CommerceError::BadRequest(
                    "return quantity must be positive".to_string(),
                ));
            }
            let acc = requested_by_line
                .entry(req_item.line_id.clone())
                .or_insert(0);
            *acc = acc.saturating_add(req_item.quantity);
        }
        for (line_id, total_req_qty) in &requested_by_line {
            let line = order
                .items
                .iter()
                .find(|l| &l.line_id == line_id)
                .ok_or_else(|| {
                    CommerceError::NotFound(format!("order line '{line_id}' not found"))
                })?;
            let pending_rma_qty: i64 = active_returns
                .iter()
                .filter(|r| matches!(r.status, ReturnStatus::Requested | ReturnStatus::Approved))
                .flat_map(|r| r.items.iter())
                .filter(|i| &i.line_id == line_id)
                .map(|i| i.quantity)
                .fold(0i64, i64::saturating_add);
            let remaining = line
                .quantity
                .saturating_sub(line.refunded_qty)
                .saturating_sub(pending_rma_qty);
            if *total_req_qty > remaining {
                return Err(CommerceError::Conflict(format!(
                    "return quantity {total_req_qty} exceeds remaining returnable {remaining} for line '{line_id}'"
                )));
            }
        }

        let now = Utc::now();
        let record = ReturnRecord {
            return_id: format!("rma_{}", Uuid::new_v4().simple()),
            tenant_id: tenant_id.to_string(),
            order_id: order.order_id,
            owner_scope: order.owner_scope,
            items: input.items,
            reason: input.reason.trim().to_string(),
            status: ReturnStatus::Requested,
            to_store_credit: input.to_store_credit,
            restock: input.restock,
            refund_minor: 0,
            processed_by: None,
            resolution_note: None,
            created_at: now,
            updated_at: now,
        };
        self.ops.create_return(record)
    }

    pub fn list_returns(
        &self,
        principal: &Principal,
        tenant_id: &str,
        order_id: Option<&str>,
        limit: usize,
    ) -> Result<Vec<ReturnRecord>, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersReadAll)?;
        Ok(self.ops.list_returns(tenant_id, order_id, limit))
    }

    /// Processes an RMA (`Approve`, `Reject`, or `ReceiveAndRefund` -> atomic restock + refund/credit).
    pub fn process_return(
        &self,
        principal: &Principal,
        tenant_id: &str,
        return_id: &str,
        input: ProcessReturnInput,
    ) -> Result<ReturnRecord, CommerceError> {
        authorize(principal, tenant_id, Permission::RefundsWrite)?;
        // Acquire both RMA and order refund locks in deterministic deduplicated stripe order
        // so `process_return -> refund_order_locked` can NEVER self-deadlock on a 1/64 hash collision.
        let rma_peek = self.ops.get_return(tenant_id, return_id)?;
        let _guards = self.money_locks.lock_keys_ordered(&[
            format!("rma:{tenant_id}:{return_id}"),
            format!("refund:{tenant_id}:{}", rma_peek.order_id),
        ]);

        let mut rma = self.ops.get_return(tenant_id, return_id)?;
        if matches!(rma.status, ReturnStatus::Completed | ReturnStatus::Rejected) {
            return Err(CommerceError::Conflict(format!(
                "return '{return_id}' is already terminal ({:?})",
                rma.status
            )));
        }

        match input.resolution {
            ReturnResolution::Approve => {
                rma.status = ReturnStatus::Approved;
            }
            ReturnResolution::Reject => {
                rma.status = ReturnStatus::Rejected;
            }
            ReturnResolution::ReceiveAndRefund => {
                let to_credit = input.to_store_credit.unwrap_or(rma.to_store_credit);
                let restock = input.restock.unwrap_or(rma.restock);
                let before = self
                    .orders
                    .get_order(tenant_id, &rma.order_id)?
                    .refunded_minor;
                let updated_order = self.refund_order_locked(
                    principal,
                    tenant_id,
                    &rma.order_id,
                    RefundInput {
                        idempotency_key: format!("rma:{return_id}"),
                        lines: rma
                            .items
                            .iter()
                            .map(|i| RefundLineItemRequest {
                                line_id: i.line_id.clone(),
                                quantity: i.quantity,
                            })
                            .collect(),
                        amount_minor: None,
                        reason: format!("rma:{return_id}:{}", rma.reason),
                        restock,
                        to_store_credit: to_credit,
                    },
                )?;
                rma.to_store_credit = to_credit;
                rma.restock = restock;
                rma.refund_minor = updated_order.refunded_minor.saturating_sub(before);
                rma.status = ReturnStatus::Completed;
                self.emit_commerce_event(
                    tenant_id,
                    crate::domain::fulfillment::CommerceEventKind::ReturnCompleted,
                    return_id,
                    serde_json::json!({
                        "return_id": return_id,
                        "order_id": rma.order_id,
                        "refund_minor": rma.refund_minor,
                    }),
                );
            }
        }
        rma.processed_by = Some(principal.user_id.clone());
        rma.resolution_note = input.resolution_note;
        rma.updated_at = Utc::now();
        self.ops.update_return(rma)
    }

    pub fn get_store_credit_summary(
        &self,
        principal: &Principal,
        tenant_id: &str,
        customer_id: &str,
        currency: CurrencyCode,
    ) -> Result<StoreCreditAccountSummary, CommerceError> {
        let owner_scope = normalize_customer_scope(customer_id);
        let caller_scope = format!("user:{}", principal.user_id);
        let is_staff = matches!(
            principal.role,
            TenantRole::PlatformAdmin | TenantRole::TenantOwner | TenantRole::TenantStaff
        );
        if principal.role != TenantRole::PlatformAdmin && principal.tenant_id != tenant_id {
            return Err(CommerceError::CrossTenantViolation {
                expected: tenant_id.to_string(),
                actual: principal.tenant_id.clone(),
            });
        }
        if !is_staff && caller_scope != owner_scope {
            return Err(CommerceError::Forbidden(
                "cannot inspect another customer's store credit".to_string(),
            ));
        }
        let balance_minor =
            self.ledger
                .get_store_credit_balance(tenant_id, &owner_scope, &currency);
        let entries = self
            .ledger
            .list_store_credit_entries(tenant_id, &owner_scope, 50);
        Ok(StoreCreditAccountSummary {
            tenant_id: tenant_id.to_string(),
            owner_scope,
            currency,
            balance_minor,
            entries,
        })
    }

    pub fn issue_store_credit_entry(
        &self,
        principal: &Principal,
        tenant_id: &str,
        customer_id: &str,
        currency: CurrencyCode,
        amount_minor: i64,
        memo: String,
    ) -> Result<StoreCreditEntry, CommerceError> {
        authorize(principal, tenant_id, Permission::RefundsWrite)?;
        if amount_minor <= 0 {
            return Err(CommerceError::BadRequest(
                "issue amount_minor must be positive".to_string(),
            ));
        }
        const MAX_LIVE_NON_ADMIN_STORE_CREDIT_MINOR: i64 = 50_000;
        if self.default_execution_mode == crate::domain::breakwater::PaymentExecutionMode::Live
            && principal.role != TenantRole::PlatformAdmin
            && amount_minor > MAX_LIVE_NON_ADMIN_STORE_CREDIT_MINOR
        {
            return Err(CommerceError::Forbidden(format!(
                "live store credit issuance above {MAX_LIVE_NON_ADMIN_STORE_CREDIT_MINOR} minor requires PlatformAdmin role"
            )));
        }
        let owner_scope = normalize_customer_scope(customer_id);
        self.ledger.record_store_credit_tx(
            tenant_id,
            &owner_scope,
            currency,
            StoreCreditTxKind::Issue,
            amount_minor,
            &format!("issue:{}", principal.user_id),
            memo,
            true,
        )
    }

    #[allow(clippy::too_many_arguments)]
    pub fn redeem_store_credit_entry(
        &self,
        principal: &Principal,
        tenant_id: &str,
        customer_id: &str,
        currency: CurrencyCode,
        amount_minor: i64,
        reference_id: String,
        memo: String,
    ) -> Result<StoreCreditEntry, CommerceError> {
        authorize(principal, tenant_id, Permission::RefundsWrite)?;
        if amount_minor <= 0 {
            return Err(CommerceError::BadRequest(
                "redeem amount_minor must be positive".to_string(),
            ));
        }
        let owner_scope = normalize_customer_scope(customer_id);
        self.ledger.record_store_credit_tx(
            tenant_id,
            &owner_scope,
            currency,
            StoreCreditTxKind::Redeem,
            -amount_minor,
            &reference_id,
            memo,
            true,
        )
    }

    pub fn reverse_store_credit_entry(
        &self,
        principal: &Principal,
        tenant_id: &str,
        entry_id: &str,
        reason: String,
    ) -> Result<StoreCreditEntry, CommerceError> {
        authorize(principal, tenant_id, Permission::RefundsWrite)?;
        self.ledger
            .reverse_store_credit_entry(tenant_id, entry_id, &principal.user_id, reason)
    }
}
