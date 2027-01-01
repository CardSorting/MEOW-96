// [LAYER: DOMAIN]
//! Strict `Money` value object with 3-byte `Copy` `CurrencyCode`, stack-fast-path Hamilton
//! largest-remainder penny allocator, zero-alloc jurisdiction tax rules, and channel fee schedules.

pub mod fees;

pub use fees::{
    calculate_graduated_listing_total_millicents, compute_channel_platform_fee_minor,
    default_fee_schedule, settle_listing_millicents_to_cents, CommercialFeeSchedule,
    GraduatedListingBracket, SalesChannel, MARKETPLACE_FEE_BPS,
};

use std::fmt;

use serde::{de, Deserialize, Deserializer, Serialize, Serializer};

use crate::domain::CommerceError;

/// ISO-4217 uppercase 3-letter currency code stored inline as `[u8; 3]` (`Copy`, 3 bytes, 0 heap allocs).
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct CurrencyCode([u8; 3]);

// T4 compile-time layout proof: CurrencyCode stays strictly 3 bytes inline with zero heap allocation.
const _: () = assert!(std::mem::size_of::<CurrencyCode>() == 3);

impl CurrencyCode {
    pub fn parse(raw: &str) -> Result<Self, CommerceError> {
        let trimmed = raw.trim();
        let bytes = trimmed.as_bytes();
        if bytes.len() != 3 || !bytes.iter().all(u8::is_ascii_alphabetic) {
            return Err(CommerceError::BadRequest(format!(
                "invalid ISO-4217 currency code '{raw}'"
            )));
        }
        Ok(Self([
            bytes[0].to_ascii_uppercase(),
            bytes[1].to_ascii_uppercase(),
            bytes[2].to_ascii_uppercase(),
        ]))
    }

    #[inline]
    pub const fn usd() -> Self {
        Self(*b"USD")
    }

    #[inline]
    pub fn as_str(&self) -> &str {
        // Invariant: `CurrencyCode` is only ever constructed from 3 ASCII uppercase letters.
        std::str::from_utf8(&self.0).unwrap_or("USD")
    }

    #[inline]
    pub const fn as_bytes(&self) -> &[u8; 3] {
        &self.0
    }
}

impl Default for CurrencyCode {
    #[inline]
    fn default() -> Self {
        Self::usd()
    }
}

impl fmt::Debug for CurrencyCode {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "CurrencyCode({:?})", self.as_str())
    }
}

impl fmt::Display for CurrencyCode {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

impl Serialize for CurrencyCode {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(self.as_str())
    }
}

impl<'de> Deserialize<'de> for CurrencyCode {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        struct CurrencyVisitor;
        impl<'de> de::Visitor<'de> for CurrencyVisitor {
            type Value = CurrencyCode;
            fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
                f.write_str("a 3-letter ISO-4217 currency code string")
            }
            fn visit_str<E: de::Error>(self, v: &str) -> Result<Self::Value, E> {
                CurrencyCode::parse(v).map_err(E::custom)
            }
        }
        deserializer.deserialize_str(CurrencyVisitor)
    }
}

/// Currency-tagged integer minor-unit amount making cross-currency arithmetic bugs impossible.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Money {
    pub minor: i64,
    pub currency: CurrencyCode,
}

impl Money {
    #[inline]
    pub const fn new(minor: i64, currency: CurrencyCode) -> Self {
        Self { minor, currency }
    }

    #[inline]
    pub const fn zero(currency: CurrencyCode) -> Self {
        Self { minor: 0, currency }
    }

    pub fn checked_add(&self, other: &Self) -> Result<Self, CommerceError> {
        self.assert_same_currency(other)?;
        let sum = self
            .minor
            .checked_add(other.minor)
            .ok_or_else(|| CommerceError::BadRequest("monetary addition overflow".to_string()))?;
        Ok(Self::new(sum, self.currency))
    }

    pub fn checked_sub(&self, other: &Self) -> Result<Self, CommerceError> {
        self.assert_same_currency(other)?;
        let diff = self.minor.checked_sub(other.minor).ok_or_else(|| {
            CommerceError::BadRequest("monetary subtraction underflow".to_string())
        })?;
        Ok(Self::new(diff, self.currency))
    }

    pub fn checked_mul(&self, factor: i64) -> Result<Self, CommerceError> {
        let prod = self.minor.checked_mul(factor).ok_or_else(|| {
            CommerceError::BadRequest("monetary multiplication overflow".to_string())
        })?;
        Ok(Self::new(prod, self.currency))
    }

    fn assert_same_currency(&self, other: &Self) -> Result<(), CommerceError> {
        if self.currency != other.currency {
            return Err(CommerceError::BadRequest(format!(
                "currency mismatch: cannot combine '{}' and '{}'",
                self.currency.as_str(),
                other.currency.as_str()
            )));
        }
        Ok(())
    }
}

/// Hamilton Largest-Remainder proportional integer allocator.
///
/// Guarantees:
/// - `sum(output) == total_minor` (exact to 1 minor unit — zero penny drift).
/// - Deterministic tie-breaking by lowest index when fractional remainders tie.
/// - Safe for zero weights or zero totals.
/// - Uses an inline stack remainder buffer for `<= 16` weights to cut heap allocations in half.
pub fn allocate_proportional(total_minor: i64, weights: &[i64]) -> Result<Vec<i64>, CommerceError> {
    let n = weights.len();
    if n == 0 {
        return Ok(Vec::new());
    }
    if total_minor < 0 {
        return Err(CommerceError::BadRequest(
            "cannot allocate negative minor amount".to_string(),
        ));
    }
    let total_weight: i128 = weights
        .iter()
        .map(|&w| i128::from(w.max(0)))
        .fold(0i128, i128::saturating_add);
    if total_minor == 0 || total_weight == 0 {
        return Ok(vec![0; n]);
    }

    let mut base = vec![0i64; n];
    let mut allocated: i128 = 0;
    let total128 = i128::from(total_minor);

    if n <= 16 {
        let mut rem_stack = [(0i128, 0usize); 16];
        for (idx, &w) in weights.iter().enumerate() {
            let num = total128 * i128::from(w.max(0));
            let q = num / total_weight;
            let rem = num % total_weight;
            base[idx] = q as i64;
            allocated += q;
            rem_stack[idx] = (rem, idx);
        }
        let leftover = (total128 - allocated) as usize;
        if leftover > 0 {
            let slice = &mut rem_stack[..n];
            slice.sort_unstable_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));
            for &(_, idx) in slice.iter().take(leftover) {
                base[idx] += 1;
            }
        }
        return Ok(base);
    }

    let mut remainders: Vec<(i128, usize)> = Vec::with_capacity(n);
    for (idx, &w) in weights.iter().enumerate() {
        let num = total128 * i128::from(w.max(0));
        let q = num / total_weight;
        let rem = num % total_weight;
        base[idx] = q as i64;
        allocated += q;
        remainders.push((rem, idx));
    }

    let leftover = (total128 - allocated) as usize;
    if leftover > 0 {
        remainders.sort_unstable_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));
        for &(_, idx) in remainders.iter().take(leftover) {
            base[idx] += 1;
        }
    }
    Ok(base)
}

/// Product tax classification for jurisdiction-aware tax evaluation.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TaxClass {
    #[default]
    Standard,
    Reduced,
    Digital,
    Exempt,
}

/// Jurisdiction tax rule (country + optional region/state + tax class rate in basis points).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TaxRule {
    pub country: String,
    pub region: Option<String>,
    pub tax_class: TaxClass,
    /// Basis points (e.g., 825 = 8.25%). Max 3000 (30.00%).
    pub rate_bps: i64,
    pub tax_shipping: bool,
}

impl TaxRule {
    pub fn default_us() -> Self {
        Self {
            country: "US".to_string(),
            region: None,
            tax_class: TaxClass::Standard,
            rate_bps: 825,
            tax_shipping: false,
        }
    }
}

/// Resolves the most specific tax rate (country+region+class > country+class > fallback)
/// with ZERO heap allocations.
pub fn resolve_tax_rate_bps(
    rules: &[TaxRule],
    country: &str,
    region: Option<&str>,
    tax_class: TaxClass,
    default_bps: i64,
) -> (i64, bool) {
    if tax_class == TaxClass::Exempt {
        return (0, false);
    }
    let norm_country = country.trim();
    let norm_region = region.map(str::trim).filter(|s| !s.is_empty());

    // Priority 1: exact country + exact region + exact tax_class
    if let Some(reg) = norm_region {
        if let Some(r) = rules.iter().find(|r| {
            r.tax_class == tax_class
                && r.country.eq_ignore_ascii_case(norm_country)
                && r.region
                    .as_deref()
                    .is_some_and(|rr| rr.eq_ignore_ascii_case(reg))
        }) {
            return (r.rate_bps.clamp(0, 3000), r.tax_shipping);
        }
    }
    // Priority 2: exact country + wildcard region + exact tax_class
    if let Some(r) = rules.iter().find(|r| {
        r.tax_class == tax_class
            && r.region.is_none()
            && r.country.eq_ignore_ascii_case(norm_country)
    }) {
        return (r.rate_bps.clamp(0, 3000), r.tax_shipping);
    }
    (default_bps.clamp(0, 3000), false)
}

/// Jurisdiction-aware tax policy aggregating tenant tax rules, fallback rate, and shipping taxability.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TaxPolicy {
    pub default_rate_bps: i64,
    pub shipping_taxable: bool,
    pub rules: Vec<TaxRule>,
}

impl Default for TaxPolicy {
    fn default() -> Self {
        Self {
            default_rate_bps: 825,
            shipping_taxable: false,
            rules: vec![TaxRule::default_us()],
        }
    }
}

impl TaxPolicy {
    pub fn resolve_rate_bps(
        &self,
        country: &str,
        region: Option<&str>,
        tax_class: TaxClass,
    ) -> i64 {
        resolve_tax_rate_bps(
            &self.rules,
            country,
            region,
            tax_class,
            self.default_rate_bps,
        )
        .0
    }

    pub fn is_shipping_taxable(&self, country: &str, region: Option<&str>) -> bool {
        let (_, rule_tax_ship) = resolve_tax_rate_bps(
            &self.rules,
            country,
            region,
            TaxClass::Standard,
            self.default_rate_bps,
        );
        self.shipping_taxable || rule_tax_ship
    }

    #[inline]
    pub fn compute_tax_minor(amount_minor: i64, bps: i64) -> i64 {
        apply_bps_half_up(amount_minor, bps)
    }
}

/// Half-up integer basis-point calculation (`amount * bps / 10_000`).
#[inline]
pub fn apply_bps_half_up(amount_minor: i64, bps: i64) -> i64 {
    if amount_minor <= 0 || bps <= 0 {
        return 0;
    }
    let num = i128::from(amount_minor) * i128::from(bps);
    ((num + 5_000) / 10_000) as i64
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn money_blocks_cross_currency_math() {
        let usd = Money::new(1000, CurrencyCode::parse("USD").unwrap());
        let eur = Money::new(1000, CurrencyCode::parse("EUR").unwrap());
        assert!(usd.checked_add(&eur).is_err());
    }

    #[test]
    fn hamilton_allocator_preserves_exact_penny_sum() {
        let split = allocate_proportional(1_000, &[3_333, 3_333, 3_333]).unwrap();
        assert_eq!(split, vec![334, 333, 333]);
        assert_eq!(split.iter().sum::<i64>(), 1_000);
    }

    #[test]
    fn tax_resolution_respects_exempt_and_region_specificity() {
        let rules = vec![
            TaxRule {
                country: "US".into(),
                region: None,
                tax_class: TaxClass::Standard,
                rate_bps: 700,
                tax_shipping: false,
            },
            TaxRule {
                country: "US".into(),
                region: Some("CA".into()),
                tax_class: TaxClass::Standard,
                rate_bps: 925,
                tax_shipping: false,
            },
            TaxRule {
                country: "US".into(),
                region: Some("OR".into()),
                tax_class: TaxClass::Standard,
                rate_bps: 0,
                tax_shipping: false,
            },
        ];
        assert_eq!(
            resolve_tax_rate_bps(&rules, "US", Some("CA"), TaxClass::Standard, 825),
            (925, false)
        );
        assert_eq!(
            resolve_tax_rate_bps(&rules, "US", Some("OR"), TaxClass::Standard, 825),
            (0, false)
        );
        assert_eq!(
            resolve_tax_rate_bps(&rules, "US", Some("CA"), TaxClass::Exempt, 825),
            (0, false)
        );
    }
}
