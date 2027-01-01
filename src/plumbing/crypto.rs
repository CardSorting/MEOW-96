// [LAYER: PLUMBING]
//! Zero-allocation streaming cryptographic hashing, RFC 2104 HMAC-SHA256/SHA512,
//! constant-time compare, streaming FNV-1a sharding/128-bit digests, stack integer/hex/base64
//! formatters, and single-allocation canonical email normalization.

use std::io;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::OnceLock;

use sha2::{Digest, Sha256, Sha512};

const HEX_LOWER: &[u8; 16] = b"0123456789abcdef";
const B64_TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/// Zero-syscall, globally unique 128-bit prefixed internal ID (`<prefix><32-hex>`) using
/// a one-time CSPRNG process seed + lock-free monotonic `AtomicU64` counter.
/// Strictly for internal IDs (`hld_`, `mov_`, `jrn_`); never for bearer tokens or secrets.
#[inline]
pub fn fast_prefixed_id(prefix: &str) -> String {
    static PROCESS_SEED: OnceLock<u64> = OnceLock::new();
    static SEQ: AtomicU64 = AtomicU64::new(1);
    let seed = *PROCESS_SEED.get_or_init(|| {
        let u = uuid::Uuid::new_v4().as_u128();
        ((u >> 64) as u64) ^ (u as u64)
    });
    let seq = SEQ.fetch_add(1, Ordering::Relaxed);
    let mut out = String::with_capacity(prefix.len() + 32);
    out.push_str(prefix);
    let mut hex = [0u8; 32];
    for (i, b) in seed.to_be_bytes().into_iter().enumerate() {
        hex[i * 2] = HEX_LOWER[(b >> 4) as usize];
        hex[i * 2 + 1] = HEX_LOWER[(b & 0x0f) as usize];
    }
    for (i, b) in seq.to_be_bytes().into_iter().enumerate() {
        hex[16 + i * 2] = HEX_LOWER[(b >> 4) as usize];
        hex[16 + i * 2 + 1] = HEX_LOWER[(b & 0x0f) as usize];
    }
    // SAFETY: `HEX_LOWER` contains strictly ASCII hex bytes (`0-9`, `a-f`).
    out.push_str(std::str::from_utf8(&hex).unwrap_or(""));
    out
}

/// Formats `u64` into a caller-provided stack buffer with zero heap allocations.
#[inline]
pub fn fmt_u64_stack(mut n: u64, buf: &mut [u8; 20]) -> &[u8] {
    if n == 0 {
        buf[19] = b'0';
        return &buf[19..];
    }
    let mut pos = 20usize;
    while n > 0 {
        pos -= 1;
        buf[pos] = b'0' + (n % 10) as u8;
        n /= 10;
    }
    &buf[pos..]
}

/// Formats `i64` into a caller-provided stack buffer with zero heap allocations.
#[inline]
pub fn fmt_i64_stack(n: i64, buf: &mut [u8; 21]) -> &[u8] {
    let neg = n < 0;
    let mut mag = n.unsigned_abs();
    if mag == 0 {
        buf[20] = b'0';
        return &buf[20..];
    }
    let mut pos = 21usize;
    while mag > 0 {
        pos -= 1;
        buf[pos] = b'0' + (mag % 10) as u8;
        mag /= 10;
    }
    if neg {
        pos -= 1;
        buf[pos] = b'-';
    }
    &buf[pos..]
}

/// Encodes a 32-byte digest into lowercase ASCII hex on the stack (0 heap allocations).
#[inline]
pub fn encode_hex_32(bytes: &[u8; 32]) -> [u8; 64] {
    let mut out = [0u8; 64];
    for i in 0..32 {
        let b = bytes[i];
        out[i * 2] = HEX_LOWER[(b >> 4) as usize];
        out[i * 2 + 1] = HEX_LOWER[(b & 0x0f) as usize];
    }
    out
}

/// Encodes a 64-byte digest into lowercase ASCII hex on the stack (0 heap allocations).
#[inline]
pub fn encode_hex_64(bytes: &[u8; 64]) -> [u8; 128] {
    let mut out = [0u8; 128];
    for i in 0..64 {
        let b = bytes[i];
        out[i * 2] = HEX_LOWER[(b >> 4) as usize];
        out[i * 2 + 1] = HEX_LOWER[(b & 0x0f) as usize];
    }
    out
}

/// Encodes a 32-byte digest into RFC 4648 standard Base64 on the stack (`44` bytes, 0 allocs).
#[inline]
pub fn encode_base64_32(input: &[u8; 32]) -> [u8; 44] {
    let mut out = [b'='; 44];
    let mut o = 0usize;
    let mut i = 0usize;
    while i < 30 {
        let n =
            (u32::from(input[i]) << 16) | (u32::from(input[i + 1]) << 8) | u32::from(input[i + 2]);
        out[o] = B64_TABLE[((n >> 18) & 0x3f) as usize];
        out[o + 1] = B64_TABLE[((n >> 12) & 0x3f) as usize];
        out[o + 2] = B64_TABLE[((n >> 6) & 0x3f) as usize];
        out[o + 3] = B64_TABLE[(n & 0x3f) as usize];
        i += 3;
        o += 4;
    }
    // Remaining 2 bytes (30, 31) -> 3 base64 chars + '='
    let n = (u32::from(input[30]) << 16) | (u32::from(input[31]) << 8);
    out[40] = B64_TABLE[((n >> 18) & 0x3f) as usize];
    out[41] = B64_TABLE[((n >> 12) & 0x3f) as usize];
    out[42] = B64_TABLE[((n >> 6) & 0x3f) as usize];
    out[43] = b'=';
    out
}

/// Streaming multi-slice RFC 2104 HMAC-SHA256 returning raw `[u8; 32]` (0 heap allocations).
pub fn hmac_sha256_slices(secret: &[u8], parts: &[&[u8]]) -> [u8; 32] {
    const BLOCK_SIZE: usize = 64;
    let mut key_block = [0u8; BLOCK_SIZE];
    if secret.len() > BLOCK_SIZE {
        let hashed = sha256_bytes(secret);
        key_block[..32].copy_from_slice(&hashed);
    } else {
        key_block[..secret.len()].copy_from_slice(secret);
    }
    let mut ipad = [0x36u8; BLOCK_SIZE];
    let mut opad = [0x5cu8; BLOCK_SIZE];
    for i in 0..BLOCK_SIZE {
        ipad[i] ^= key_block[i];
        opad[i] ^= key_block[i];
    }
    let mut inner = Sha256::new();
    inner.update(ipad);
    for part in parts {
        inner.update(part);
    }
    let inner_hash = inner.finalize();

    let mut outer = Sha256::new();
    outer.update(opad);
    outer.update(inner_hash);
    outer.finalize().into()
}

fn hmac_sha256_bytes(secret: &[u8], payload: &[u8]) -> [u8; 32] {
    hmac_sha256_slices(secret, &[payload])
}

pub fn sha256_bytes(data: &[u8]) -> [u8; 32] {
    let mut hasher = Sha256::new();
    hasher.update(data);
    hasher.finalize().into()
}

pub fn sha256_hex(data: &[u8]) -> String {
    let hex_buf = encode_hex_32(&sha256_bytes(data));
    // SAFETY: `encode_hex_32` writes exclusively ASCII hex digits `[0-9a-f]`.
    String::from_utf8(hex_buf.to_vec()).expect("valid ascii hex")
}

/// Pure RFC 2104 HMAC-SHA256 hex digest (zero extra crate dependencies).
pub fn hmac_sha256_hex(secret: &[u8], payload: &[u8]) -> String {
    let hex_buf = encode_hex_32(&hmac_sha256_bytes(secret, payload));
    String::from_utf8(hex_buf.to_vec()).expect("valid ascii hex")
}

fn hmac_sha512_init(secret: &[u8]) -> (Sha512, [u8; 128]) {
    const BLOCK_SIZE: usize = 128;
    let mut key_block = [0u8; BLOCK_SIZE];
    if secret.len() > BLOCK_SIZE {
        let hashed = Sha512::digest(secret);
        key_block[..64].copy_from_slice(&hashed);
    } else {
        key_block[..secret.len()].copy_from_slice(secret);
    }
    let mut ipad = [0x36u8; BLOCK_SIZE];
    let mut opad = [0x5cu8; BLOCK_SIZE];
    for i in 0..BLOCK_SIZE {
        ipad[i] ^= key_block[i];
        opad[i] ^= key_block[i];
    }
    let mut inner = Sha512::new();
    inner.update(ipad);
    (inner, opad)
}

fn hmac_sha512_finish(inner: Sha512, opad: [u8; 128]) -> [u8; 64] {
    let inner_hash = inner.finalize();
    let mut outer = Sha512::new();
    outer.update(opad);
    outer.update(inner_hash);
    outer.finalize().into()
}

/// Pure RFC 2104 HMAC-SHA512 hex digest (used for NOWPayments IPN webhooks).
pub fn hmac_sha512_hex(secret: &[u8], payload: &[u8]) -> String {
    let (mut inner, opad) = hmac_sha512_init(secret);
    inner.update(payload);
    let digest = hmac_sha512_finish(inner, opad);
    let hex_buf = encode_hex_64(&digest);
    String::from_utf8(hex_buf.to_vec()).expect("valid ascii hex")
}

/// Pure RFC 4648 standard Base64 encoder (zero extra dependencies).
pub fn base64_encode(input: &[u8]) -> String {
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0];
        let b1 = *chunk.get(1).unwrap_or(&0);
        let b2 = *chunk.get(2).unwrap_or(&0);
        let n = (u32::from(b0) << 16) | (u32::from(b1) << 8) | u32::from(b2);
        out.push(B64_TABLE[((n >> 18) & 0x3f) as usize] as char);
        out.push(B64_TABLE[((n >> 12) & 0x3f) as usize] as char);
        out.push(if chunk.len() > 1 {
            B64_TABLE[((n >> 6) & 0x3f) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            B64_TABLE[(n & 0x3f) as usize] as char
        } else {
            '='
        });
    }
    out
}

struct Sha512Writer(Sha512);

impl io::Write for Sha512Writer {
    #[inline]
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        self.0.update(buf);
        Ok(buf.len())
    }

    #[inline]
    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

/// Streams canonical key-sorted JSON directly into any `io::Write` without cloning the `Value` DOM.
fn write_canonical_json<W: io::Write>(w: &mut W, val: &serde_json::Value) -> io::Result<()> {
    match val {
        serde_json::Value::Object(map) => {
            w.write_all(b"{")?;
            let mut entries: Vec<(&str, &serde_json::Value)> =
                map.iter().map(|(k, v)| (k.as_str(), v)).collect();
            entries.sort_unstable_by(|a, b| a.0.cmp(b.0));
            for (idx, (k, v)) in entries.into_iter().enumerate() {
                if idx > 0 {
                    w.write_all(b",")?;
                }
                serde_json::to_writer(&mut *w, k).map_err(io::Error::other)?;
                w.write_all(b":")?;
                write_canonical_json(w, v)?;
            }
            w.write_all(b"}")
        }
        serde_json::Value::Array(arr) => {
            w.write_all(b"[")?;
            for (idx, item) in arr.iter().enumerate() {
                if idx > 0 {
                    w.write_all(b",")?;
                }
                write_canonical_json(w, item)?;
            }
            w.write_all(b"]")
        }
        other => serde_json::to_writer(w, other).map_err(io::Error::other),
    }
}

/// Verifies a NOWPayments IPN `x-nowpayments-sig` header: HMAC-SHA512 over recursively
/// key-sorted canonical JSON compared in constant time (zero DOM cloning, zero lowercase String alloc).
pub fn verify_nowpayments_ipn_signature(
    secret: &[u8],
    raw_body: &[u8],
    signature_hex: &str,
) -> Result<(), &'static str> {
    let trimmed = signature_hex.trim();
    if trimmed.is_empty() {
        return Err("missing x-nowpayments-sig header");
    }
    let sig_bytes = trimmed.as_bytes();
    if sig_bytes.len() != 128 {
        return Err("invalid nowpayments HMAC-SHA512 signature");
    }
    let parsed: serde_json::Value =
        serde_json::from_slice(raw_body).map_err(|_| "invalid json for nowpayments ipn")?;
    let (inner, opad) = hmac_sha512_init(secret);
    let mut writer = Sha512Writer(inner);
    write_canonical_json(&mut writer, &parsed).map_err(|_| "failed to serialize canonical json")?;
    let digest = hmac_sha512_finish(writer.0, opad);
    let expected = encode_hex_64(&digest);
    let mut lower_cand = [0u8; 128];
    for i in 0..128 {
        lower_cand[i] = sig_bytes[i].to_ascii_lowercase();
    }
    if constant_time_eq(&expected, &lower_cand) {
        Ok(())
    } else {
        Err("invalid nowpayments HMAC-SHA512 signature")
    }
}

/// Verifies an Adyen `X-Adyen-Signature` header: Base64-encoded HMAC-SHA256 over the raw payload.
/// Executes with zero heap allocations via stack `[u8; 44]` Base64 encoding.
pub fn verify_adyen_hmac_signature(
    secret: &[u8],
    raw_body: &[u8],
    signature_b64: &str,
) -> Result<(), &'static str> {
    let trimmed = signature_b64.trim();
    if trimmed.is_empty() {
        return Err("missing x-adyen-signature header");
    }
    let expected = encode_base64_32(&hmac_sha256_bytes(secret, raw_body));
    if constant_time_eq(&expected, trimmed.as_bytes()) {
        Ok(())
    } else {
        Err("invalid adyen HMAC-SHA256 signature")
    }
}

/// Constant-time byte slice equality defeating timing side-channels.
#[inline]
pub fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (&x, &y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

pub const FNV1A_64_OFFSET: u64 = 0xcbf2_9ce4_8422_2325;
const FNV1A_64_PRIME: u64 = 0x0000_0100_0000_01b3;
const FNV1A_64_ALT_OFFSET: u64 = 0x8422_2325_cbf2_9ce4;

#[inline]
pub fn fnv1a_64_update(mut h: u64, bytes: &[u8]) -> u64 {
    for &b in bytes {
        h ^= u64::from(b);
        h = h.wrapping_mul(FNV1A_64_PRIME);
    }
    h
}

#[inline]
pub fn fnv1a_64(bytes: &[u8]) -> u64 {
    fnv1a_64_update(FNV1A_64_OFFSET, bytes)
}

/// Zero-allocation streaming FNV-1a across multiple byte slices separated by `sep` (e.g. `b':'`).
#[inline]
pub fn fnv1a_64_delimited(sep: u8, parts: &[&[u8]]) -> u64 {
    let mut h = FNV1A_64_OFFSET;
    for (idx, part) in parts.iter().enumerate() {
        if idx > 0 {
            h ^= u64::from(sep);
            h = h.wrapping_mul(FNV1A_64_PRIME);
        }
        h = fnv1a_64_update(h, part);
    }
    h
}

/// Zero-allocation streaming FNV-1a across multiple parts separated by `0x1f` (unit separator).
#[inline]
pub fn fnv1a_64_parts(parts: &[&[u8]]) -> u64 {
    fnv1a_64_delimited(0x1f, parts)
}

/// Dual-seed 128-bit streaming FNV-1a digest for collision-resistant zero-alloc `Copy` map keys.
#[inline]
pub fn fnv1a_128_parts(parts: &[&[u8]]) -> u128 {
    let mut h1 = FNV1A_64_OFFSET;
    let mut h2 = FNV1A_64_ALT_OFFSET;
    for (idx, part) in parts.iter().enumerate() {
        if idx > 0 {
            h1 ^= 0x1f;
            h1 = h1.wrapping_mul(FNV1A_64_PRIME);
            h2 ^= 0xfe;
            h2 = h2.wrapping_mul(FNV1A_64_PRIME);
        }
        for &b in *part {
            h1 ^= u64::from(b);
            h1 = h1.wrapping_mul(FNV1A_64_PRIME);
            h2 = h2.wrapping_mul(FNV1A_64_PRIME);
            h2 ^= u64::from(b).wrapping_add(0x9e);
        }
        // Mix exact part length to prevent boundary ambiguity even if a part contains `0x1f`.
        let len_u64 = part.len() as u64;
        h1 ^= len_u64;
        h1 = h1.wrapping_mul(FNV1A_64_PRIME);
        h2 ^= len_u64.rotate_left(17);
        h2 = h2.wrapping_mul(FNV1A_64_PRIME);
    }
    (u128::from(h1) << 64) | u128::from(h2)
}

/// Verifies a Stripe-style `t=<unix>,v1=<hmac_hex>[,v1=<rotated>]` signature header in constant
/// time with replay-window enforcement (`±tolerance_secs`) and ZERO heap allocations.
pub fn verify_stripe_signature(
    secret: &[u8],
    header: &str,
    raw_body: &[u8],
    now_secs: i64,
    tolerance_secs: i64,
) -> Result<i64, &'static str> {
    let mut timestamp: Option<i64> = None;
    let mut has_v1 = false;
    for part in header.split(',') {
        let trimmed = part.trim();
        if let Some(t) = trimmed.strip_prefix("t=") {
            timestamp = t.trim().parse::<i64>().ok();
        } else if let Some(sig) = trimmed.strip_prefix("v1=") {
            if !sig.trim().is_empty() {
                has_v1 = true;
            }
        }
    }
    let ts = timestamp.ok_or("missing or invalid stripe signature timestamp")?;
    if !has_v1 {
        return Err("missing v1 stripe signature");
    }
    // Overflow-safe unsigned difference (`i64::MIN` cannot panic or wrap).
    if now_secs.abs_diff(ts) > (tolerance_secs.max(1) as u64) {
        return Err("stripe webhook timestamp outside replay window");
    }

    let mut ts_buf = [0u8; 21];
    let ts_bytes = fmt_i64_stack(ts, &mut ts_buf);
    let digest = hmac_sha256_slices(secret, &[ts_bytes, b".", raw_body]);
    let expected = encode_hex_32(&digest);

    let mut matched = false;
    for part in header.split(',') {
        let trimmed = part.trim();
        if let Some(sig) = trimmed.strip_prefix("v1=") {
            let clean = sig.trim();
            if !clean.is_empty() && constant_time_eq(&expected, clean.as_bytes()) {
                matched = true;
            }
        }
    }
    if matched {
        Ok(ts)
    } else {
        Err("invalid stripe webhook signature")
    }
}

/// Canonicalizes email addresses to prevent promo-abuse via `+alias` or Gmail dot tricks
/// in a single pre-sized allocation.
pub fn canonical_email_identity(raw: &str) -> String {
    let trimmed = raw.trim();
    let Some((local, domain)) = trimmed.split_once('@') else {
        return trimmed.to_ascii_lowercase();
    };
    let is_gmail =
        domain.eq_ignore_ascii_case("gmail.com") || domain.eq_ignore_ascii_case("googlemail.com");
    let no_plus = local.split('+').next().unwrap_or(local);
    let norm_domain_len = if is_gmail { 9 } else { domain.len() };
    let mut out = String::with_capacity(no_plus.len() + 1 + norm_domain_len);
    for ch in no_plus.chars() {
        if is_gmail && ch == '.' {
            continue;
        }
        out.push(ch.to_ascii_lowercase());
    }
    out.push('@');
    if is_gmail {
        out.push_str("gmail.com");
    } else {
        for ch in domain.chars() {
            out.push(ch.to_ascii_lowercase());
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hmac_sha256_matches_rfc_vector() {
        let mac = hmac_sha256_hex(b"Jefe", b"what do ya want for nothing?");
        assert_eq!(
            mac,
            "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843"
        );
        assert!(constant_time_eq(mac.as_bytes(), mac.as_bytes()));
        assert!(!constant_time_eq(mac.as_bytes(), b"wrong"));
    }

    #[test]
    fn canonical_email_collapses_plus_tags_and_gmail_dots() {
        assert_eq!(
            canonical_email_identity("Al.ice+promo1@googlemail.com"),
            "alice@gmail.com"
        );
        assert_eq!(canonical_email_identity("bob+test@acme.io"), "bob@acme.io");
    }

    #[test]
    fn stripe_signature_verifies_valid_and_rejects_replay_tamper_or_i64_min() {
        let secret = b"whsec_meow96_test";
        let body = br#"{"event_id":"evt_1","order_id":"ord_1"}"#;
        let ts = 1_700_000_000i64;
        let mut signed = format!("{ts}.").into_bytes();
        signed.extend_from_slice(body);
        let sig = hmac_sha256_hex(secret, &signed);
        let header = format!("t={ts},v1=deadbeef,v1={sig}");

        assert_eq!(
            verify_stripe_signature(secret, &header, body, ts + 45, 300),
            Ok(ts)
        );
        assert!(verify_stripe_signature(secret, &header, body, ts + 301, 300).is_err());
        assert!(verify_stripe_signature(secret, &header, b"{}", ts + 10, 300).is_err());
        assert!(verify_stripe_signature(secret, "v1=only", body, ts, 300).is_err());
        // Must never panic on extreme i64::MIN timestamps
        let extreme = format!("t={},v1={sig}", i64::MIN);
        assert!(verify_stripe_signature(secret, &extreme, body, ts, 300).is_err());
    }

    #[test]
    fn nowpayments_sha512_canonical_json_and_adyen_b64_hmac_verify() {
        let secret = b"ipn_secret_96";
        let raw = br#"{"z":2,"a":{"d":4,"b":1}}"#;
        let canonical = br#"{"a":{"b":1,"d":4},"z":2}"#;
        let expected_np = hmac_sha512_hex(secret, canonical);
        assert!(verify_nowpayments_ipn_signature(secret, raw, &expected_np).is_ok());
        assert!(
            verify_nowpayments_ipn_signature(secret, raw, &expected_np.to_ascii_uppercase())
                .is_ok()
        );
        assert!(verify_nowpayments_ipn_signature(secret, raw, "bad_sig").is_err());

        let expected_adyen = base64_encode(&hmac_sha256_bytes(secret, raw));
        assert!(verify_adyen_hmac_signature(secret, raw, &expected_adyen).is_ok());
        assert!(verify_adyen_hmac_signature(secret, raw, "ZmFrZQ==").is_err());
    }
}
