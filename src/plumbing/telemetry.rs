// [LAYER: PLUMBING]
//! Stack-allocated `StaticLatencyWindow<N>` (`O(1)` running-max theorem, 0 heap allocs),
//! bounded `LatencyWindow`, unified storage pressure classifier, and `Arc<str>` bounded FIFO dedup ring.

use std::collections::{HashSet, VecDeque};
use std::sync::Arc;

use serde::{Deserialize, Serialize};

pub use crate::plumbing::io_loop_guard::{IoCycleBudget, IoCycleGuard};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct LatencyPercentiles {
    pub samples: usize,
    pub p50_us: u64,
    pub p95_us: u64,
    pub p99_us: u64,
    pub max_us: u64,
}

/// Fixed-capacity stack-allocated latency window (`0` heap allocations on record & percentiles)
/// implementing the exact `O(1)` running-max fast-path theorem:
/// `max(samples) < threshold => quantile_p(samples) <= max(samples) < threshold`.
#[derive(Debug, Clone)]
pub struct StaticLatencyWindow<const N: usize> {
    samples: [u64; N],
    len: usize,
    cursor: usize,
    running_max: u64,
    max_count: u16,
}

impl<const N: usize> Default for StaticLatencyWindow<N> {
    fn default() -> Self {
        Self::new()
    }
}

impl<const N: usize> StaticLatencyWindow<N> {
    pub const fn new() -> Self {
        Self {
            samples: [0u64; N],
            len: 0,
            cursor: 0,
            running_max: 0,
            max_count: 0,
        }
    }

    #[inline]
    pub fn len(&self) -> usize {
        self.len
    }

    #[inline]
    pub fn is_empty(&self) -> bool {
        self.len == 0
    }

    #[inline]
    pub fn running_max(&self) -> u64 {
        self.running_max
    }

    /// Exact `O(1)` check: when `running_max < threshold_us`, every quantile (including p99)
    /// is mathematically guaranteed strictly below `threshold_us` without sorting.
    #[inline]
    pub fn is_guaranteed_below(&self, threshold_us: u64) -> bool {
        self.len == 0 || self.running_max < threshold_us
    }

    #[inline]
    pub fn record_us(&mut self, us: u64) {
        if N == 0 {
            return;
        }
        let evicted = if self.len == N {
            Some(self.samples[self.cursor])
        } else {
            self.len += 1;
            None
        };
        self.samples[self.cursor] = us;
        self.cursor += 1;
        if self.cursor == N {
            self.cursor = 0;
        }

        if us > self.running_max {
            self.running_max = us;
            self.max_count = 1;
            return;
        }
        if us == self.running_max {
            self.max_count = self.max_count.saturating_add(1);
        }
        if let Some(old) = evicted {
            if old == self.running_max {
                self.max_count = self.max_count.saturating_sub(1);
                if self.max_count == 0 {
                    self.recompute_max();
                }
            }
        }
    }

    fn recompute_max(&mut self) {
        let mut max_v = 0u64;
        let mut cnt = 0u16;
        for &v in &self.samples[..self.len] {
            if v > max_v {
                max_v = v;
                cnt = 1;
            } else if v == max_v {
                cnt = cnt.saturating_add(1);
            }
        }
        self.running_max = max_v;
        self.max_count = cnt;
    }

    /// Computes exact quantiles entirely on the stack (`0` heap allocations).
    pub fn percentiles(&self) -> LatencyPercentiles {
        let n = self.len;
        if n == 0 {
            return LatencyPercentiles::default();
        }
        let mut scratch = [0u64; N];
        scratch[..n].copy_from_slice(&self.samples[..n]);
        scratch[..n].sort_unstable();
        let idx = |pct: usize| -> u64 {
            let pos = (n.saturating_sub(1) * pct) / 100;
            scratch[pos.min(n - 1)]
        };
        LatencyPercentiles {
            samples: n,
            p50_us: idx(50),
            p95_us: idx(95),
            p99_us: idx(99),
            max_us: scratch[n - 1],
        }
    }
}

/// Canonical 256-sample stack-allocated latency window (`2 KiB` L1d-friendly footprint).
pub type DefaultStaticLatencyWindow = StaticLatencyWindow<256>;

/// Bounded lazy-sorted latency ring (`O(1)` record with `O(1)` running-max fast path).
#[derive(Debug, Clone)]
pub struct LatencyWindow {
    ring: VecDeque<u64>,
    cap: usize,
    sorted_cache: Vec<u64>,
    dirty: bool,
    running_max: u64,
    max_count: u32,
}

impl Default for LatencyWindow {
    fn default() -> Self {
        Self::with_capacity(4_096)
    }
}

impl LatencyWindow {
    pub fn with_capacity(cap: usize) -> Self {
        let cap = cap.max(16);
        Self {
            ring: VecDeque::with_capacity(cap.min(256)),
            cap,
            sorted_cache: Vec::new(),
            dirty: false,
            running_max: 0,
            max_count: 0,
        }
    }

    #[inline]
    pub fn is_guaranteed_below(&self, threshold_us: u64) -> bool {
        self.ring.is_empty() || self.running_max < threshold_us
    }

    pub fn record_us(&mut self, us: u64) {
        let evicted = if self.ring.len() >= self.cap {
            self.ring.pop_front()
        } else {
            None
        };
        self.ring.push_back(us);
        self.dirty = true;
        if us > self.running_max {
            self.running_max = us;
            self.max_count = 1;
        } else {
            if us == self.running_max {
                self.max_count = self.max_count.saturating_add(1);
            }
            if let Some(old) = evicted {
                if old == self.running_max {
                    self.max_count = self.max_count.saturating_sub(1);
                    if self.max_count == 0 {
                        let mut m = 0u64;
                        let mut c = 0u32;
                        for &v in &self.ring {
                            if v > m {
                                m = v;
                                c = 1;
                            } else if v == m {
                                c = c.saturating_add(1);
                            }
                        }
                        self.running_max = m;
                        self.max_count = c;
                    }
                }
            }
        }
    }

    pub fn percentiles(&mut self) -> LatencyPercentiles {
        let n = self.ring.len();
        if n == 0 {
            return LatencyPercentiles::default();
        }
        if self.dirty {
            self.sorted_cache.clear();
            self.sorted_cache.extend(self.ring.iter().copied());
            self.sorted_cache.sort_unstable();
            self.dirty = false;
        }
        let idx = |pct: usize| -> u64 {
            let pos = (n.saturating_sub(1) * pct) / 100;
            self.sorted_cache[pos.min(n - 1)]
        };
        LatencyPercentiles {
            samples: n,
            p50_us: idx(50),
            p95_us: idx(95),
            p99_us: idx(99),
            max_us: self.sorted_cache[n - 1],
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum StoragePressureLevel {
    Normal,
    Elevated,
    High,
    Critical,
}

impl StoragePressureLevel {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Normal => "normal",
            Self::Elevated => "elevated",
            Self::High => "high",
            Self::Critical => "critical",
        }
    }

    /// Dynamic admission scale percentage corresponding to storage pressure.
    pub fn admission_scale_pct(self) -> u32 {
        match self {
            Self::Normal => 100,
            Self::Elevated => 85,
            Self::High => 60,
            Self::Critical => 35,
        }
    }
}

#[derive(Debug, Clone, Copy, Default)]
pub struct StoragePressureInputs {
    pub queue_fill_ratio: f64,
    pub cache_byte_ratio: f64,
    pub p95_latency_us: u64,
    pub target_p95_us: u64,
    pub circuit_open: bool,
}

pub fn evaluate_storage_pressure(input: StoragePressureInputs) -> StoragePressureLevel {
    if input.circuit_open || input.queue_fill_ratio >= 0.92 {
        return StoragePressureLevel::Critical;
    }
    let lat_ratio = if input.target_p95_us == 0 {
        0.0
    } else {
        input.p95_latency_us as f64 / input.target_p95_us as f64
    };
    if input.queue_fill_ratio >= 0.75 || input.cache_byte_ratio >= 0.90 || lat_ratio >= 2.5 {
        StoragePressureLevel::High
    } else if input.queue_fill_ratio >= 0.50 || input.cache_byte_ratio >= 0.75 || lat_ratio >= 1.5 {
        StoragePressureLevel::Elevated
    } else {
        StoragePressureLevel::Normal
    }
}

/// O(1) bounded FIFO deduplication ring using `Arc<str>` (halves heap string storage & clones).
#[derive(Debug, Clone)]
pub struct BoundedIdDedupRing {
    cap: usize,
    order: VecDeque<Arc<str>>,
    set: HashSet<Arc<str>>,
}

impl BoundedIdDedupRing {
    pub fn with_capacity(cap: usize) -> Self {
        let cap = cap.max(16);
        Self {
            cap,
            order: VecDeque::with_capacity(cap.min(256)),
            set: HashSet::with_capacity(cap.min(256)),
        }
    }

    /// Returns `true` if newly claimed, `false` if duplicate.
    pub fn try_claim(&mut self, id: String) -> bool {
        if self.set.contains(id.as_str()) {
            return false;
        }
        if self.order.len() >= self.cap {
            if let Some(evicted) = self.order.pop_front() {
                self.set.remove(evicted.as_ref());
            }
        }
        let shared: Arc<str> = Arc::from(id);
        self.order.push_back(Arc::clone(&shared));
        self.set.insert(shared);
        true
    }

    pub fn contains(&self, id: &str) -> bool {
        self.set.contains(id)
    }

    pub fn len(&self) -> usize {
        self.set.len()
    }

    pub fn is_empty(&self) -> bool {
        self.set.is_empty()
    }
}
