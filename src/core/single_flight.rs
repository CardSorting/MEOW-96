// [LAYER: CORE]
//! Timeout-Hardened, Bounded N->1 `AsyncSingleFlight<V, E>` Coalescer (`SEC-701` / `SEC-705`).
//!
//! Deduplicates concurrent identical lookups via `tokio::sync::watch` with:
//! - Hard `max_inflight` saturation cap preventing unbounded high-cardinality map growth.
//! - Caller-side & leader-side `StartToCloseTimeout` preventing deadlocked followers.
//! - Panic-safe RAII cleanup releasing the key on drop/cancellation.

use std::collections::HashMap;
use std::future::Future;
use std::sync::Arc;
use std::time::Duration;

use parking_lot::Mutex;
use tokio::sync::watch;

pub const DEFAULT_MAX_INFLIGHT_FLIGHTS: usize = 1_024;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FlightOutcome {
    Leader,
    Coalesced,
}

type SharedResult<V, E> = Option<Result<Arc<V>, E>>;
type InflightMap<V, E> = HashMap<Arc<str>, watch::Receiver<SharedResult<V, E>>>;

struct LeaderGuard<V, E>
where
    V: Send + Sync + 'static,
    E: Clone + Send + Sync + 'static,
{
    map: Arc<Mutex<InflightMap<V, E>>>,
    key: Arc<str>,
    tx: Option<watch::Sender<SharedResult<V, E>>>,
    cancelled_err: E,
}

impl<V, E> LeaderGuard<V, E>
where
    V: Send + Sync + 'static,
    E: Clone + Send + Sync + 'static,
{
    fn finish(mut self, res: Result<Arc<V>, E>) {
        self.map.lock().remove(&self.key);
        if let Some(tx) = self.tx.take() {
            let _ = tx.send(Some(res));
        }
    }
}

impl<V, E> Drop for LeaderGuard<V, E>
where
    V: Send + Sync + 'static,
    E: Clone + Send + Sync + 'static,
{
    fn drop(&mut self) {
        if let Some(tx) = self.tx.take() {
            self.map.lock().remove(&self.key);
            let _ = tx.send(Some(Err(self.cancelled_err.clone())));
        }
    }
}

pub struct AsyncSingleFlight<V, E>
where
    V: Send + Sync + 'static,
    E: Clone + Send + Sync + 'static,
{
    inflight: Arc<Mutex<InflightMap<V, E>>>,
    max_inflight: usize,
}

impl<V, E> Clone for AsyncSingleFlight<V, E>
where
    V: Send + Sync + 'static,
    E: Clone + Send + Sync + 'static,
{
    fn clone(&self) -> Self {
        Self {
            inflight: Arc::clone(&self.inflight),
            max_inflight: self.max_inflight,
        }
    }
}

impl<V, E> Default for AsyncSingleFlight<V, E>
where
    V: Send + Sync + 'static,
    E: Clone + Send + Sync + 'static,
{
    fn default() -> Self {
        Self::new()
    }
}

impl<V, E> AsyncSingleFlight<V, E>
where
    V: Send + Sync + 'static,
    E: Clone + Send + Sync + 'static,
{
    pub fn new() -> Self {
        Self::with_max_inflight(DEFAULT_MAX_INFLIGHT_FLIGHTS)
    }

    pub fn with_max_inflight(max_inflight: usize) -> Self {
        Self {
            inflight: Arc::new(Mutex::new(HashMap::new())),
            max_inflight: max_inflight.max(1),
        }
    }

    pub fn active_flights(&self) -> usize {
        self.inflight.lock().len()
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn run_or_join_with_timeout<F, Fut, OnWait>(
        &self,
        key: &str,
        timeout: Duration,
        cancelled_err: E,
        timeout_err: E,
        saturated_err: E,
        on_wait: OnWait,
        work: F,
    ) -> Result<(Arc<V>, FlightOutcome), E>
    where
        F: FnOnce() -> Fut,
        Fut: Future<Output = Result<Arc<V>, E>>,
        OnWait: FnOnce(),
    {
        enum Role<V, E>
        where
            V: Send + Sync + 'static,
            E: Clone + Send + Sync + 'static,
        {
            Leader(LeaderGuard<V, E>),
            Follower(watch::Receiver<SharedResult<V, E>>),
            Saturated,
        }

        let role = {
            let mut guard = self.inflight.lock();
            if let Some(rx) = guard.get(key) {
                Role::Follower(rx.clone())
            } else if guard.len() >= self.max_inflight {
                Role::Saturated
            } else {
                let (tx, rx) = watch::channel(None);
                let shared_key: Arc<str> = Arc::from(key);
                guard.insert(Arc::clone(&shared_key), rx);
                Role::Leader(LeaderGuard {
                    map: Arc::clone(&self.inflight),
                    key: shared_key,
                    tx: Some(tx),
                    cancelled_err: cancelled_err.clone(),
                })
            }
        };

        match role {
            Role::Saturated => Err(saturated_err),
            Role::Leader(leader) => {
                let outcome = match tokio::time::timeout(timeout, work()).await {
                    Ok(res) => res,
                    Err(_) => Err(timeout_err),
                };
                leader.finish(outcome.clone());
                outcome.map(|v| (v, FlightOutcome::Leader))
            }
            Role::Follower(mut rx) => {
                on_wait();
                let wait_fut = async {
                    loop {
                        if let Some(res) = rx.borrow().clone() {
                            return res;
                        }
                        if rx.changed().await.is_err() {
                            return Err(cancelled_err.clone());
                        }
                    }
                };
                match tokio::time::timeout(timeout, wait_fut).await {
                    Ok(res) => res.map(|v| (v, FlightOutcome::Coalesced)),
                    Err(_) => Err(timeout_err),
                }
            }
        }
    }
}
