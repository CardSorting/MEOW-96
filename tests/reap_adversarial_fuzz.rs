// [LAYER: UI]
//! REAP Deterministic Adversarial Fuzz Harness (`>= 2,048` iterations per surface via SplitMix64).
//! Zero external fuzz dependencies; 100% reproducible seed for CI regression proofing.

use chrono::Utc;
use meow96::domain::fulfillment::routes::{
    optimize_stop_sequence, DeliveryRouteStop, StopStatus, MAX_ROUTE_STOPS,
};
use meow96::domain::money::allocate_proportional;
use meow96::plumbing::crc32::{crc32_const, crc32_ieee, crc32_update};
use meow96::plumbing::crypto::{
    canonical_email_identity, verify_adyen_hmac_signature, verify_nowpayments_ipn_signature,
    verify_stripe_signature,
};
use meow96::plumbing::sync::SlidingWindowRateLimiter;
use meow96::plumbing::telemetry::BoundedIdDedupRing;

struct SplitMix64(u64);

impl SplitMix64 {
    fn new(seed: u64) -> Self {
        Self(seed)
    }

    fn next_u64(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    fn range(&mut self, max_exclusive: usize) -> usize {
        if max_exclusive == 0 {
            return 0;
        }
        (self.next_u64() as usize) % max_exclusive
    }

    fn fill_bytes(&mut self, out: &mut [u8]) {
        for slot in out.iter_mut() {
            *slot = (self.next_u64() & 0xFF) as u8;
        }
    }

    fn ascii_string(&mut self, max_len: usize) -> String {
        let len = self.range(max_len + 1);
        let mut s = String::with_capacity(len);
        const ALPHABET: &[u8] =
            b"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,=+-_@:/{}\"'[] \\";
        for _ in 0..len {
            let b = ALPHABET[self.range(ALPHABET.len())];
            s.push(b as char);
        }
        s
    }
}

#[test]
fn fuzz_webhook_signature_verifiers_and_canonical_email_2048_iters() {
    let mut rng = SplitMix64::new(0xDEAD_BEEF_9600_0001);
    let secret = b"whsec_fuzz_seed_96";
    let mut body = vec![0u8; 256];

    for i in 0..2_048usize {
        let len = rng.range(body.len());
        rng.fill_bytes(&mut body[..len]);
        let hdr = match i % 5 {
            0 => format!("t={},v1={}", i64::MIN, rng.ascii_string(72)),
            1 => format!("t={},v1={}", i64::MAX, rng.ascii_string(72)),
            2 => format!("t={},v1={}", rng.next_u64() as i64, rng.ascii_string(64)),
            _ => rng.ascii_string(96),
        };
        let now = rng.next_u64() as i64;
        let tol = (rng.next_u64() as i64).clamp(i64::MIN / 2, i64::MAX / 2);
        let _ = verify_stripe_signature(secret, &hdr, &body[..len], now, tol);

        let b64 = rng.ascii_string(64);
        let _ = verify_adyen_hmac_signature(secret, &body[..len], &b64);

        let sig_hex = rng.ascii_string(136);
        let _ = verify_nowpayments_ipn_signature(secret, &body[..len], &sig_hex);

        // Canonical email identity must be deterministic, idempotent, and UTF-8 preserving.
        let email = if i % 4 == 0 {
            format!("Jos\u{00e9}.{}@m\u{00fc}nchen.de", rng.ascii_string(12))
        } else {
            format!("{}@{}", rng.ascii_string(32), rng.ascii_string(24))
        };
        let c1 = canonical_email_identity(&email);
        let c2 = canonical_email_identity(&c1);
        assert_eq!(
            c1, c2,
            "canonical_email_identity must be idempotent for '{email}'"
        );
        if i % 4 == 0 {
            assert!(
                c1.contains("jos\u{00e9}.") && c1.ends_with("@m\u{00fc}nchen.de"),
                "canonical_email_identity corrupted UTF-8 email: '{email}' -> '{c1}'"
            );
        }
    }
}

#[test]
fn fuzz_crc32_slicing_by_8_parity_and_hamilton_zero_drift_2048_iters() {
    let mut rng = SplitMix64::new(0xCAFE_BABE_9600_0002);
    let mut buf = [0u8; 512];

    for _ in 0..2_048 {
        let len = rng.range(buf.len());
        rng.fill_bytes(&mut buf[..len]);
        let fast = crc32_ieee(&buf[..len]);
        let reference = crc32_const(&buf[..len]);
        assert_eq!(
            fast, reference,
            "Slicing-by-8 diverged from const CRC32 at len={len}"
        );
        let split = rng.range(len + 1);
        let streamed = crc32_update(crc32_update(0, &buf[..split]), &buf[split..len]);
        assert_eq!(
            fast, streamed,
            "Streaming CRC32 diverged at split={split}/{len}"
        );

        // Hamilton zero-penny-drift proof across both stack fast-path (<=16) and heap path (>16).
        let n = 1 + rng.range(32);
        let mut weights = Vec::with_capacity(n);
        for _ in 0..n {
            weights.push((rng.next_u64() % 100_000) as i64);
        }
        let total = (rng.next_u64() % 10_000_000) as i64;
        let alloc = allocate_proportional(total, &weights).expect("valid allocation");
        assert_eq!(alloc.len(), n);
        let weight_sum: i128 = weights.iter().map(|&w| i128::from(w)).sum();
        let alloc_sum: i128 = alloc.iter().map(|&a| i128::from(a)).sum();
        if weight_sum == 0 {
            assert_eq!(alloc_sum, 0);
        } else {
            assert_eq!(alloc_sum, i128::from(total), "penny drift detected");
        }
    }
}

#[test]
fn fuzz_route_optimizer_nan_inf_and_bounded_memory_structures() {
    let mut rng = SplitMix64::new(0x1337_C0DE_9600_0003);
    let now = Utc::now();

    // Hostile NaN/Inf + oversize (> MAX_ROUTE_STOPS) stop list must terminate cleanly with finite distance.
    let mut hostile_stops = Vec::with_capacity(MAX_ROUTE_STOPS + 16);
    for idx in 0..(MAX_ROUTE_STOPS + 16) {
        let (lat, lng) = match idx % 7 {
            0 => (f64::NAN, 10.0),
            1 => (37.77, f64::INFINITY),
            2 => (f64::NEG_INFINITY, -122.41),
            _ => (
                -89.0 + (rng.next_u64() % 17_800) as f64 / 100.0,
                -179.0 + (rng.next_u64() % 35_800) as f64 / 100.0,
            ),
        };
        hostile_stops.push(DeliveryRouteStop {
            stop_id: format!("st_{idx}"),
            order_id: format!("ord_{idx}"),
            recipient_name: "Buyer".to_string(),
            address_line1: "123 Main".to_string(),
            lat,
            lng,
            sequence: 0,
            status: StopStatus::Pending,
            proof_note: None,
            updated_at: now,
        });
    }
    let (ordered, dist_km) = optimize_stop_sequence(37.7749, -122.4194, hostile_stops);
    assert!(dist_km.is_finite() && dist_km >= 0.0);
    assert_eq!(ordered.len(), MAX_ROUTE_STOPS);

    // Rate limiter key-spray attack: 4,096 distinct keys against a 256-key cap must stay bounded.
    let limiter = SlidingWindowRateLimiter::with_max_keys(256);
    for i in 0..4_096u64 {
        let key = format!("spray:{}:{i}", rng.next_u64());
        let _ = limiter.check_and_record(&key, 5, 60);
    }
    assert!(
        limiter.len() <= 512,
        "rate limiter exceeded bounded cardinality cap: {}",
        limiter.len()
    );

    // BoundedIdDedupRing strictly capped at 64 across 4,096 inserts.
    let mut ring = BoundedIdDedupRing::with_capacity(64);
    for i in 0..4_096u64 {
        assert!(ring.try_claim(format!("id_{i}")));
        assert!(!ring.try_claim(format!("id_{i}")));
    }
    assert_eq!(ring.len(), 64);
}

#[cfg(feature = "governance-auditor")]
#[test]
fn fuzz_meow_joy_utf8_redactor_2048_iters_zero_panics() {
    use meow_joy::plumbing::secret_redactor::DeterministicSecretRedactor;
    use meow_joy::plumbing::security_scanner::{scan_file_security, DiscoveredAssetKind};

    let mut rng = SplitMix64::new(0x5EED_CAFE_9600_0004);
    const UNICODE_CHUNKS: &[&str] = &[
        "🚀",
        "日本語テスト",
        "العربية",
        "café",
        "e\u{0301}",
        "αβγδ",
        "🔑",
        "plain_ascii_token",
    ];

    for i in 0..2_048usize {
        let mut line = String::with_capacity(240);
        for _ in 0..(8 + rng.range(16)) {
            line.push_str(UNICODE_CHUNKS[rng.range(UNICODE_CHUNKS.len())]);
            line.push(' ');
        }
        if i % 4 == 0 {
            line.push_str("sk_");
            line.push_str("live_");
            line.push_str("0123456789abcdefghijklmno ");
            line.push_str("🚀日本語ロングサフィックス");
        }
        let redacted = DeterministicSecretRedactor::redact_cow(&line);
        if i % 4 == 0 {
            assert!(redacted.contains("[REDACTED:stripe_key]"));
        }
        // Trigger `redacted_excerpt` (>160 bytes multi-byte UTF-8 truncation) directly!
        let _ = scan_file_security("src/sample.ts", &line, DiscoveredAssetKind::SourceCode);
    }
}
