// [LAYER: DOMAIN]
//! In-House Local Delivery Route Planning, Deterministic Haversine + 2-Opt Stop Optimization,
//! and Constant-Time Driver Run-Sheet Value Objects (0% I/O).

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RouteStatus {
    #[default]
    Draft,
    Dispatched,
    Completed,
    Cancelled,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum StopStatus {
    #[default]
    Pending,
    Arrived,
    Delivered,
    Failed,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeliveryRouteStop {
    pub stop_id: String,
    pub order_id: String,
    pub recipient_name: String,
    pub address_line1: String,
    pub lat: f64,
    pub lng: f64,
    pub sequence: u32,
    pub status: StopStatus,
    pub proof_note: Option<String>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeliveryRouteRecord {
    pub route_id: String,
    pub tenant_id: String,
    pub driver_name: String,
    /// SHA-256 hex hash of the driver run-sheet bearer token (zero plaintext at rest).
    pub driver_token_hash: String,
    pub status: RouteStatus,
    pub stops: Vec<DeliveryRouteStop>,
    pub total_distance_km: f64,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Maximum stops accepted in a single delivery route optimization pass (prevents CPU DoS).
pub const MAX_ROUTE_STOPS: usize = 128;

/// Pure Haversine great-circle distance in kilometers (finite-guarded against NaN/Inf inputs).
pub fn haversine_km(lat1: f64, lng1: f64, lat2: f64, lng2: f64) -> f64 {
    if !lat1.is_finite() || !lng1.is_finite() || !lat2.is_finite() || !lng2.is_finite() {
        return 0.0;
    }
    const EARTH_RADIUS_KM: f64 = 6371.0;
    let d_lat = (lat2 - lat1).to_radians();
    let d_lng = (lng2 - lng1).to_radians();
    let a = (d_lat / 2.0).sin().powi(2)
        + lat1.to_radians().cos() * lat2.to_radians().cos() * (d_lng / 2.0).sin().powi(2);
    let c = 2.0 * a.max(0.0).sqrt().atan2((1.0 - a).max(0.0).sqrt());
    EARTH_RADIUS_KM * c
}

fn route_distance_km(origin_lat: f64, origin_lng: f64, stops: &[DeliveryRouteStop]) -> f64 {
    let mut total = 0.0;
    let mut cur_lat = origin_lat;
    let mut cur_lng = origin_lng;
    for s in stops {
        total += haversine_km(cur_lat, cur_lng, s.lat, s.lng);
        cur_lat = s.lat;
        cur_lng = s.lng;
    }
    (total * 100.0).round() / 100.0
}

/// Exact `O(N^2)` 2-Opt pass using `O(1)` 2-edge delta evaluation (eliminating the `O(N^3)` scan).
fn two_opt_pass(origin_lat: f64, origin_lng: f64, ordered: &mut [DeliveryRouteStop]) -> bool {
    let n = ordered.len();
    let mut improved = false;
    for i in 0..(n - 1) {
        let (prev_lat, prev_lng) = if i == 0 {
            (origin_lat, origin_lng)
        } else {
            (ordered[i - 1].lat, ordered[i - 1].lng)
        };
        for j in (i + 1)..n {
            let mut old_edges = haversine_km(prev_lat, prev_lng, ordered[i].lat, ordered[i].lng);
            let mut new_edges = haversine_km(prev_lat, prev_lng, ordered[j].lat, ordered[j].lng);
            if j + 1 < n {
                old_edges += haversine_km(
                    ordered[j].lat,
                    ordered[j].lng,
                    ordered[j + 1].lat,
                    ordered[j + 1].lng,
                );
                new_edges += haversine_km(
                    ordered[i].lat,
                    ordered[i].lng,
                    ordered[j + 1].lat,
                    ordered[j + 1].lng,
                );
            }
            if new_edges + 1e-6 < old_edges {
                ordered[i..=j].reverse();
                improved = true;
            }
        }
    }
    improved
}

/// Deterministic Nearest-Neighbor + bounded `O(N^2)` 2-Opt route optimizer (pure, 0% I/O).
pub fn optimize_stop_sequence(
    origin_lat: f64,
    origin_lng: f64,
    mut remaining: Vec<DeliveryRouteStop>,
) -> (Vec<DeliveryRouteStop>, f64) {
    if remaining.is_empty() {
        return (remaining, 0.0);
    }
    if remaining.len() > MAX_ROUTE_STOPS {
        remaining.truncate(MAX_ROUTE_STOPS);
    }
    let mut ordered = Vec::with_capacity(remaining.len());
    let mut cur_lat = origin_lat;
    let mut cur_lng = origin_lng;
    while !remaining.is_empty() {
        let best_idx = remaining
            .iter()
            .enumerate()
            .min_by(|(_, a), (_, b)| {
                let da = haversine_km(cur_lat, cur_lng, a.lat, a.lng);
                let db = haversine_km(cur_lat, cur_lng, b.lat, b.lng);
                da.total_cmp(&db)
            })
            .map(|(idx, _)| idx)
            .unwrap_or(0);
        let next = remaining.swap_remove(best_idx);
        cur_lat = next.lat;
        cur_lng = next.lng;
        ordered.push(next);
    }

    if ordered.len() >= 3 {
        for _ in 0..32 {
            if !two_opt_pass(origin_lat, origin_lng, &mut ordered) {
                break;
            }
        }
    }

    for (idx, stop) in ordered.iter_mut().enumerate() {
        stop.sequence = (idx + 1) as u32;
    }
    let total_km = route_distance_km(origin_lat, origin_lng, &ordered);
    (ordered, total_km)
}
