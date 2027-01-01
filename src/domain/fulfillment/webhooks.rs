// [LAYER: DOMAIN]
//! Multi-Tenant Outbound Webhook Endpoint Subscriptions with SSRF Target Validation
//! and Zero-Plaintext Secret Hashing (0% I/O).

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::error::CommerceError;
use crate::domain::fulfillment::CommerceEventKind;

pub const MAX_WEBHOOK_ENDPOINTS_PER_TENANT: usize = 16;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WebhookEndpointRecord {
    pub endpoint_id: String,
    pub tenant_id: String,
    pub target_url: String,
    pub subscribed_events: Vec<CommerceEventKind>,
    pub secret_hash: String,
    pub secret_last4: String,
    pub active: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Safe DTO omitting `secret_hash` for merchant listing responses.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WebhookEndpointSummary {
    pub endpoint_id: String,
    pub tenant_id: String,
    pub target_url: String,
    pub subscribed_events: Vec<CommerceEventKind>,
    pub secret_last4: String,
    pub active: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

impl WebhookEndpointSummary {
    pub fn from_record(rec: &WebhookEndpointRecord) -> Self {
        Self {
            endpoint_id: rec.endpoint_id.clone(),
            tenant_id: rec.tenant_id.clone(),
            target_url: rec.target_url.clone(),
            subscribed_events: rec.subscribed_events.clone(),
            secret_last4: rec.secret_last4.clone(),
            active: rec.active,
            created_at: rec.created_at,
            updated_at: rec.updated_at,
        }
    }
}

fn ends_with_ascii_ci(haystack: &str, suffix: &str) -> bool {
    let hb = haystack.as_bytes();
    let sb = suffix.as_bytes();
    hb.len() >= sb.len() && hb[hb.len() - sb.len()..].eq_ignore_ascii_case(sb)
}

fn is_forbidden_domain_v4(ip: std::net::Ipv4Addr) -> bool {
    let o = ip.octets();
    ip.is_private()
        || ip.is_loopback()
        || ip.is_link_local()
        || ip.is_broadcast()
        || ip.is_documentation()
        || ip.is_unspecified()
        || ip.is_multicast()
        || o[0] == 0
        || (o[0] == 100 && (64..=127).contains(&o[1]))
        || (o[0] == 192 && o[1] == 0 && o[2] == 0)
        || (o[0] == 198 && (18..=19).contains(&o[1]))
        || o[0] >= 240
}

fn is_forbidden_domain_v6(ip: std::net::Ipv6Addr) -> bool {
    if let Some(v4) = ip.to_ipv4_mapped() {
        return is_forbidden_domain_v4(v4);
    }
    let segs = ip.segments();
    // Block deprecated IPv4-compatible `::w.x.y.z` (except unspecified/loopback already matched).
    if segs[0..6] == [0, 0, 0, 0, 0, 0] {
        let v4 = std::net::Ipv4Addr::new(
            (segs[6] >> 8) as u8,
            (segs[6] & 0xff) as u8,
            (segs[7] >> 8) as u8,
            (segs[7] & 0xff) as u8,
        );
        if is_forbidden_domain_v4(v4) {
            return true;
        }
    }
    ip.is_loopback()
        || ip.is_unspecified()
        || ip.is_multicast()
        || (segs[0] & 0xfe00) == 0xfc00
        || (segs[0] & 0xffc0) == 0xfe80
}

/// Detects non-canonical WHATWG numeric IPv4 encodings (octal `0177.0.0.1`, hex `0xa9.0xfe...`,
/// short `127.1`, or integer `2130706433`) in zero allocations. Valid public DNS TLDs are never
/// pure numeric/hex literals.
fn is_noncanonical_numeric_ip(h: &str) -> bool {
    if h.contains(':') {
        return false;
    }
    let mut saw_label = false;
    for label in h.split('.') {
        if label.is_empty() {
            return true;
        }
        saw_label = true;
        let is_hex = (label.starts_with("0x") || label.starts_with("0X"))
            && label.len() > 2
            && label[2..].bytes().all(|b| b.is_ascii_hexdigit());
        let is_dec = label.bytes().all(|b| b.is_ascii_digit());
        if !is_hex && !is_dec {
            return false;
        }
    }
    saw_label
}

fn is_blocked_ssrf_host(host: &str) -> bool {
    let h = host
        .trim_matches(|c| c == '[' || c == ']')
        .trim_end_matches('.');
    if h.is_empty()
        || h.eq_ignore_ascii_case("localhost")
        || ends_with_ascii_ci(h, ".localhost")
        || ends_with_ascii_ci(h, ".internal")
        || ends_with_ascii_ci(h, ".local")
    {
        return true;
    }
    // Canonical IPv4 / IPv6 literal parsing (zero heap allocations).
    if let Ok(ip) = h.parse::<std::net::IpAddr>() {
        return match ip {
            std::net::IpAddr::V4(v4) => is_forbidden_domain_v4(v4),
            std::net::IpAddr::V6(v6) => is_forbidden_domain_v6(v6),
        };
    }
    // Block non-canonical WHATWG octal/hex/short numeric IPv4 literals & malformed IPv6 brackets.
    if h.contains(':') || is_noncanonical_numeric_ip(h) {
        return true;
    }
    false
}

/// Zero-allocation SSRF/scheme/credential validation returning the borrowed trimmed URL slice.
pub fn validate_webhook_target_url_str(raw: &str) -> Result<&str, CommerceError> {
    let trimmed = raw.trim();
    if trimmed.len() > 1024 {
        return Err(CommerceError::BadRequest(
            "webhook target_url exceeds 1024 characters".to_string(),
        ));
    }
    if trimmed.bytes().any(|b| b <= 0x20 || b == 0x7f) {
        return Err(CommerceError::BadRequest(
            "webhook target_url must not contain whitespace or control characters".to_string(),
        ));
    }
    let Some(after_scheme) = trimmed.strip_prefix("https://") else {
        return Err(CommerceError::BadRequest(
            "webhook target_url must use https:// scheme".to_string(),
        ));
    };
    let authority = after_scheme.split(['/', '?', '#']).next().unwrap_or("");
    if authority.contains('@') {
        return Err(CommerceError::BadRequest(
            "webhook target_url must not contain embedded credentials".to_string(),
        ));
    }
    let host = if authority.starts_with('[') {
        authority
            .split(']')
            .next()
            .unwrap_or("")
            .trim_start_matches('[')
    } else {
        authority.split(':').next().unwrap_or("")
    };
    if is_blocked_ssrf_host(host) || !host.contains('.') {
        return Err(CommerceError::BadRequest(format!(
            "webhook target host '{host}' is blocked by SSRF policy"
        )));
    }
    Ok(trimmed)
}

/// Validates an outbound webhook target URL against SSRF, cleartext HTTP, and embedded credentials.
pub fn validate_webhook_target_url(raw: &str) -> Result<String, CommerceError> {
    validate_webhook_target_url_str(raw).map(str::to_string)
}
