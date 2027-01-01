// [LAYER: PLUMBING]
//! Pure Netflix Gradient2 + AIMD adaptive concurrency math and zero-alloc streaming audit hashing (0% I/O).

use sha2::{Digest, Sha256};

use crate::plumbing::crypto::{encode_hex_32, fmt_u64_stack};

/// Input signals for a single Gradient2 + AIMD concurrency adjustment step.
#[derive(Debug, Clone, Copy)]
pub struct Gradient2StepInput {
    pub current_limit: usize,
    pub min_limit: usize,
    pub max_limit: usize,
    pub baseline_rtt_ms: f64,
    pub short_rtt_ms: f64,
    pub queued_waiters: usize,
    pub throttled: bool,
    pub succeeded: bool,
}

/// Pure adjustment result from one Gradient2 + AIMD evaluation.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Gradient2StepOutput {
    pub next_limit: usize,
    pub reason: &'static str,
}

/// Evaluates Netflix Gradient2 + AIMD concurrency step:
/// - Multiplicative decrease (0.75x) on explicit throttle or >1.8x latency inflation.
/// - Additive increase (+1) when healthy, unthrottled, and RTT gradient >= 0.9.
pub fn compute_gradient2_aimd(input: Gradient2StepInput) -> Gradient2StepOutput {
    let min_l = input.min_limit.max(1);
    let max_l = input.max_limit.max(min_l);
    let cur = input.current_limit.clamp(min_l, max_l);

    if input.throttled {
        let reduced = ((cur as f64) * 0.75).floor() as usize;
        return Gradient2StepOutput {
            next_limit: reduced.clamp(min_l, max_l),
            reason: "aimd_throttle_backoff",
        };
    }

    if !input.succeeded {
        let reduced = cur.saturating_sub(1);
        return Gradient2StepOutput {
            next_limit: reduced.clamp(min_l, max_l),
            reason: "failure_backoff",
        };
    }

    let base = input.baseline_rtt_ms.max(1.0);
    let short = input.short_rtt_ms.max(1.0);
    let gradient = (base / short).clamp(0.5, 1.0);

    if short > base * 1.8 {
        let queue_penalty = if input.queued_waiters > 0 { 0.85 } else { 0.90 };
        let reduced = ((cur as f64) * gradient * queue_penalty).floor() as usize;
        return Gradient2StepOutput {
            next_limit: reduced.clamp(min_l, max_l),
            reason: "gradient2_latency_inflation",
        };
    }

    if gradient >= 0.9 && cur < max_l {
        return Gradient2StepOutput {
            next_limit: (cur + 1).min(max_l),
            reason: "aimd_healthy_probe",
        };
    }

    Gradient2StepOutput {
        next_limit: cur,
        reason: "steady_state",
    }
}

/// Deterministic SHA-256 chain hash for tamper-evident endpoint work audit events
/// streamed directly into SHA-256 (0 intermediate `format!` allocations).
#[allow(clippy::too_many_arguments)]
pub fn compute_audit_chain_hash(
    prev_hash: &str,
    seq: u64,
    at_ms: u64,
    lane: &str,
    work_key: &str,
    action: &str,
    generation: u64,
    state: &str,
    detail: &str,
) -> String {
    let mut hasher = Sha256::new();
    let mut num_buf = [0u8; 20];
    hasher.update(prev_hash.as_bytes());
    hasher.update(b"|");
    hasher.update(fmt_u64_stack(seq, &mut num_buf));
    hasher.update(b"|");
    hasher.update(fmt_u64_stack(at_ms, &mut num_buf));
    hasher.update(b"|");
    hasher.update(lane.as_bytes());
    hasher.update(b"|");
    hasher.update(work_key.as_bytes());
    hasher.update(b"|");
    hasher.update(action.as_bytes());
    hasher.update(b"|");
    hasher.update(fmt_u64_stack(generation, &mut num_buf));
    hasher.update(b"|");
    hasher.update(state.as_bytes());
    hasher.update(b"|");
    hasher.update(detail.as_bytes());
    let digest: [u8; 32] = hasher.finalize().into();
    let hex_buf = encode_hex_32(&digest);
    String::from_utf8(hex_buf.to_vec()).expect("valid ascii hex")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gradient2_backs_off_on_throttle_and_latency_inflation() {
        let out = compute_gradient2_aimd(Gradient2StepInput {
            current_limit: 20,
            min_limit: 4,
            max_limit: 32,
            baseline_rtt_ms: 10.0,
            short_rtt_ms: 12.0,
            queued_waiters: 0,
            throttled: true,
            succeeded: false,
        });
        assert_eq!(out.next_limit, 15);
        assert_eq!(out.reason, "aimd_throttle_backoff");

        let inflated = compute_gradient2_aimd(Gradient2StepInput {
            current_limit: 20,
            min_limit: 4,
            max_limit: 32,
            baseline_rtt_ms: 10.0,
            short_rtt_ms: 25.0,
            queued_waiters: 4,
            throttled: false,
            succeeded: true,
        });
        assert!(inflated.next_limit < 20);
        assert_eq!(inflated.reason, "gradient2_latency_inflation");
    }
}
