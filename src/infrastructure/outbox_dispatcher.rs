// [LAYER: INFRASTRUCTURE]
//! Async Non-HoL Outbox Webhook Dispatcher using `reqwest` with Bounded Concurrency,
//! Connect-Time DNS-Rebinding SSRF Enforcement, Exponential Backoff, HMAC-SHA256 Signatures,
//! and Automatic Ack/Nack/DLQ.

#[cfg(feature = "external-http")]
use std::collections::HashMap;
#[cfg(feature = "external-http")]
use std::net::SocketAddr;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::sync::Arc;
use std::time::Duration;
#[cfg(feature = "external-http")]
use std::time::Instant;

#[cfg(feature = "external-http")]
use reqwest::dns::{Addrs, Name, Resolve, Resolving};
#[cfg(feature = "external-http")]
use reqwest::redirect::Policy;
use serde::Serialize;
use tokio::sync::watch;
#[cfg(feature = "external-http")]
use tokio::sync::Semaphore;
#[cfg(feature = "external-http")]
use tokio::task::JoinSet;

#[cfg(feature = "external-http")]
use crate::domain::interfaces::{
    validate_webhook_target_url_str, CommerceEventRecord, WebhookEndpointRecord,
};
use crate::domain::interfaces::{CommerceError, IOpsStore, ITenantStore};
#[cfg(feature = "external-http")]
use crate::plumbing::sync::SharedState;

#[cfg(feature = "external-http")]
const MAX_BACKOFF_ENTRIES: usize = 4_096;

/// Configuration for the background outbox webhook dispatcher.
#[derive(Debug, Clone)]
pub struct OutboxDispatcherConfig {
    pub timeout_ms: u64,
    pub base_backoff_ms: u64,
    pub max_backoff_ms: u64,
    pub max_events_per_tenant: usize,
    pub max_concurrent_deliveries: usize,
    /// Must remain `false` in production; only `true` in local loopback integration tests.
    pub allow_loopback_for_tests: bool,
}

impl Default for OutboxDispatcherConfig {
    fn default() -> Self {
        Self {
            timeout_ms: 5_000,
            base_backoff_ms: 1_000,
            max_backoff_ms: 60_000,
            max_events_per_tenant: 50,
            max_concurrent_deliveries: 16,
            allow_loopback_for_tests: false,
        }
    }
}

/// Summary of one deterministic non-HoL dispatch cycle across all active tenants.
#[derive(Debug, Clone, Default, Serialize)]
pub struct DispatchCycleReport {
    pub tenants_scanned: usize,
    pub events_inspected: usize,
    pub events_delivered_acked: usize,
    pub events_nacked: usize,
    pub events_skipped_backoff: usize,
    pub events_skipped_no_endpoints: usize,
}

impl DispatchCycleReport {
    #[cfg(feature = "external-http")]
    fn merge(&mut self, other: Self) {
        self.events_inspected += other.events_inspected;
        self.events_delivered_acked += other.events_delivered_acked;
        self.events_nacked += other.events_nacked;
        self.events_skipped_backoff += other.events_skipped_backoff;
        self.events_skipped_no_endpoints += other.events_skipped_no_endpoints;
    }
}

fn is_forbidden_v4(ip: Ipv4Addr) -> bool {
    let octets = ip.octets();
    ip.is_private()
        || ip.is_loopback()
        || ip.is_link_local()
        || ip.is_broadcast()
        || ip.is_documentation()
        || ip.is_unspecified()
        || ip.is_multicast()
        || octets[0] == 0 // "this network" 0.0.0.0/8
        || (octets[0] == 100 && (64..=127).contains(&octets[1])) // CGNAT 100.64.0.0/10
        || (octets[0] == 192 && octets[1] == 0 && octets[2] == 0) // IETF protocol assignments 192.0.0.0/24
        || (octets[0] == 198 && (18..=19).contains(&octets[1])) // Benchmarking 198.18.0.0/15
        || octets[0] >= 240 // Reserved / Class E 240.0.0.0/4
}

fn is_forbidden_v6(ip: Ipv6Addr) -> bool {
    if let Some(v4) = ip.to_ipv4_mapped() {
        return is_forbidden_v4(v4);
    }
    let seg0 = ip.segments()[0];
    ip.is_loopback()
        || ip.is_unspecified()
        || ip.is_multicast()
        || (seg0 & 0xfe00) == 0xfc00 // Unique Local Address fc00::/7
        || (seg0 & 0xffc0) == 0xfe80 // Link-Local fe80::/10
}

/// Returns `true` if a resolved IP address targets loopback, private, link-local, CGNAT, or ULA space.
pub fn is_forbidden_ssrf_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_forbidden_v4(v4),
        IpAddr::V6(v6) => is_forbidden_v6(v6),
    }
}

/// Connect-time DNS resolver enforcing SSRF IP filtering directly inside the shared `reqwest::Client`.
/// Eliminates per-delivery TLS/rustls Client reconstruction while blocking DNS-rebinding TOCTOU.
#[cfg(feature = "external-http")]
struct SsrfSafeDnsResolver;

#[cfg(feature = "external-http")]
impl Resolve for SsrfSafeDnsResolver {
    fn resolve(&self, name: Name) -> Resolving {
        let host = name.as_str().to_string();
        Box::pin(async move {
            let addrs = tokio::net::lookup_host((host.as_str(), 0))
                .await
                .map_err(|e| -> Box<dyn std::error::Error + Send + Sync> { Box::new(e) })?;
            let mut verified: Vec<SocketAddr> = Vec::new();
            for sock in addrs {
                if is_forbidden_ssrf_ip(sock.ip()) {
                    let err: Box<dyn std::error::Error + Send + Sync> =
                        Box::new(std::io::Error::new(
                            std::io::ErrorKind::PermissionDenied,
                            format!(
                                "dns-rebinding SSRF guard blocked resolved IP '{}' for host '{host}'",
                                sock.ip()
                            ),
                        ));
                    return Err(err);
                }
                verified.push(sock);
            }
            if verified.is_empty() {
                let err: Box<dyn std::error::Error + Send + Sync> = Box::new(std::io::Error::new(
                    std::io::ErrorKind::AddrNotAvailable,
                    format!("dns resolution returned no addresses for '{host}'"),
                ));
                return Err(err);
            }
            let iter: Addrs = Box::new(verified.into_iter());
            Ok(iter)
        })
    }
}

/// Async non-HoL HTTP outbox dispatcher polling `IOpsStore` and delivering signed webhooks.
#[cfg(feature = "external-http")]
#[derive(Clone)]
pub struct OutboxWebhookDispatcher {
    tenants: Arc<dyn ITenantStore>,
    ops: Arc<dyn IOpsStore>,
    client: reqwest::Client,
    cfg: OutboxDispatcherConfig,
    /// Bounded per-event next eligible attempt timestamp for exponential backoff.
    next_attempt_at: SharedState<HashMap<String, Instant>>,
}

#[cfg(feature = "external-http")]
impl OutboxWebhookDispatcher {
    pub fn new(
        tenants: Arc<dyn ITenantStore>,
        ops: Arc<dyn IOpsStore>,
        cfg: OutboxDispatcherConfig,
    ) -> Result<Self, CommerceError> {
        let timeout = Duration::from_millis(cfg.timeout_ms.clamp(200, 30_000));
        let mut builder = reqwest::Client::builder()
            .timeout(timeout)
            .redirect(Policy::none());
        if !cfg.allow_loopback_for_tests {
            builder = builder.dns_resolver(Arc::new(SsrfSafeDnsResolver));
        }
        let client = builder
            .build()
            .map_err(|e| CommerceError::Internal(format!("outbox http client init: {e}")))?;
        Ok(Self {
            tenants,
            ops,
            client,
            cfg,
            next_attempt_at: SharedState::default(),
        })
    }

    fn compute_backoff(&self, attempts: u32) -> Duration {
        let shift = attempts.saturating_sub(1).min(10);
        let mult = 1u64.checked_shl(shift).unwrap_or(1024);
        let ms = self
            .cfg
            .base_backoff_ms
            .saturating_mul(mult)
            .min(self.cfg.max_backoff_ms);
        Duration::from_millis(ms)
    }

    fn record_backoff(&self, event_id: &str, attempts: u32) {
        let delay = self.compute_backoff(attempts);
        let mut guard = self.next_attempt_at.write();
        if guard.len() >= MAX_BACKOFF_ENTRIES && !guard.contains_key(event_id) {
            let now = Instant::now();
            guard.retain(|_, &mut next| next > now);
            if guard.len() >= MAX_BACKOFF_ENTRIES {
                guard.clear();
            }
        }
        guard.insert(event_id.to_string(), Instant::now() + delay);
    }

    fn clear_backoff(&self, event_id: &str) {
        self.next_attempt_at.write().remove(event_id);
    }

    fn is_in_backoff(&self, event_id: &str) -> bool {
        let guard = self.next_attempt_at.read();
        guard
            .get(event_id)
            .is_some_and(|&next_at| Instant::now() < next_at)
    }

    async fn deliver_to_endpoint(
        &self,
        ep: &WebhookEndpointRecord,
        event: &CommerceEventRecord,
    ) -> Result<(), String> {
        if !self.cfg.allow_loopback_for_tests {
            validate_webhook_target_url_str(&ep.target_url).map_err(|e| e.to_string())?;
            // Defense-in-depth: `reqwest` bypasses custom `Resolve` for IP literals.
            // Parse with WHATWG URL parser and explicitly reject any forbidden IPv4/IPv6 literal.
            let parsed = reqwest::Url::parse(&ep.target_url)
                .map_err(|e| format!("endpoint '{}' invalid url: {e}", ep.endpoint_id))?;
            if parsed.scheme() != "https"
                || !parsed.username().is_empty()
                || parsed.password().is_some()
            {
                return Err(format!(
                    "endpoint '{}' rejected by strict https/no-userinfo policy",
                    ep.endpoint_id
                ));
            }
            let Some(host_str) = parsed.host_str() else {
                return Err(format!("endpoint '{}' missing host", ep.endpoint_id));
            };
            let bare_host = host_str.trim_matches(|c| c == '[' || c == ']');
            if let Ok(ip) = bare_host.parse::<IpAddr>() {
                if is_forbidden_ssrf_ip(ip) {
                    return Err(format!(
                        "ssrf guard blocked IP literal '{ip}' for endpoint '{}'",
                        ep.endpoint_id
                    ));
                }
            }
        }
        let kind_str = event.kind.as_str();
        let resp = self
            .client
            .post(&ep.target_url)
            .header("Content-Type", "application/json")
            .header("X-MEOW96-Event-Id", &event.event_id)
            .header("X-MEOW96-Event-Kind", kind_str)
            .header("X-MEOW96-Tenant-Id", &event.tenant_id)
            .header("X-MEOW96-Signature", &event.signature_hmac_sha256)
            .body(event.payload_json.clone())
            .send()
            .await
            .map_err(|e| format!("endpoint '{}' network error: {e}", ep.endpoint_id))?;

        let status = resp.status();
        if !status.is_success() {
            return Err(format!(
                "endpoint '{}' returned HTTP {}",
                ep.endpoint_id,
                status.as_u16()
            ));
        }
        Ok(())
    }

    async fn dispatch_event(
        &self,
        tenant_id: &str,
        active_eps: &[WebhookEndpointRecord],
        event: &CommerceEventRecord,
        report: &mut DispatchCycleReport,
    ) {
        if event.dead_lettered || event.acked {
            return;
        }
        report.events_inspected += 1;

        let matching: Vec<&WebhookEndpointRecord> = active_eps
            .iter()
            .filter(|ep| {
                ep.subscribed_events.is_empty() || ep.subscribed_events.contains(&event.kind)
            })
            .collect();
        if matching.is_empty() {
            report.events_skipped_no_endpoints += 1;
            return;
        }
        if self.is_in_backoff(&event.event_id) {
            report.events_skipped_backoff += 1;
            return;
        }

        let mut first_error: Option<String> = None;
        for ep in matching {
            if let Err(err) = self.deliver_to_endpoint(ep, event).await {
                first_error = Some(err);
                break;
            }
        }

        match first_error {
            None => {
                if self
                    .ops
                    .ack_outbox_event(tenant_id, &event.event_id)
                    .is_ok()
                {
                    self.clear_backoff(&event.event_id);
                    report.events_delivered_acked += 1;
                }
            }
            Some(err_msg) => {
                if let Ok(updated) = self
                    .ops
                    .nack_outbox_event(tenant_id, &event.event_id, err_msg)
                {
                    if updated.dead_lettered {
                        self.clear_backoff(&event.event_id);
                    } else {
                        self.record_backoff(&event.event_id, updated.delivery_attempts);
                    }
                    report.events_nacked += 1;
                }
            }
        }
    }

    async fn dispatch_tenant(&self, tenant_id: String) -> DispatchCycleReport {
        let mut local = DispatchCycleReport::default();
        let active_eps: Vec<WebhookEndpointRecord> = self
            .ops
            .list_webhook_endpoints(&tenant_id)
            .into_iter()
            .filter(|e| e.active)
            .collect();
        let pending = self
            .ops
            .list_outbox_events(&tenant_id, true, self.cfg.max_events_per_tenant);
        for event in &pending {
            self.dispatch_event(&tenant_id, &active_eps, event, &mut local)
                .await;
        }
        local
    }

    /// Runs a bounded non-HoL concurrent dispatch pass across all active tenants.
    pub async fn dispatch_once(&self) -> DispatchCycleReport {
        let mut report = DispatchCycleReport::default();
        let tenants = self.tenants.list_tenants();
        report.tenants_scanned = tenants.len();
        if tenants.is_empty() {
            return report;
        }

        let sem = Arc::new(Semaphore::new(
            self.cfg.max_concurrent_deliveries.clamp(1, 64),
        ));
        let mut join_set = JoinSet::new();
        for tenant in tenants {
            let dispatcher = self.clone();
            let permit_sem = sem.clone();
            let tid = tenant.tenant_id;
            join_set.spawn(async move {
                let Ok(_permit) = permit_sem.acquire_owned().await else {
                    return DispatchCycleReport::default();
                };
                dispatcher.dispatch_tenant(tid).await
            });
        }
        while let Some(res) = join_set.join_next().await {
            if let Ok(local) = res {
                report.merge(local);
            }
        }
        report
    }

    /// Spawns a background Tokio task that runs `dispatch_once` on a fixed interval until shutdown.
    pub fn spawn_background(
        self,
        poll_interval: Duration,
        mut shutdown_rx: watch::Receiver<bool>,
    ) -> tokio::task::JoinHandle<()> {
        tokio::spawn(async move {
            let mut ticker = tokio::time::interval(poll_interval);
            ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
            loop {
                tokio::select! {
                    _ = ticker.tick() => {
                        let _ = self.dispatch_once().await;
                    }
                    _ = shutdown_rx.changed() => {
                        if *shutdown_rx.borrow() {
                            break;
                        }
                    }
                }
            }
        })
    }
}

/// Micro-edge stub dispatcher used when `external-http` (`reqwest`/TLS) is compiled out.
#[cfg(not(feature = "external-http"))]
#[derive(Clone)]
pub struct OutboxWebhookDispatcher {
    _tenants: Arc<dyn ITenantStore>,
    _ops: Arc<dyn IOpsStore>,
    _cfg: OutboxDispatcherConfig,
}

#[cfg(not(feature = "external-http"))]
impl OutboxWebhookDispatcher {
    pub fn new(
        tenants: Arc<dyn ITenantStore>,
        ops: Arc<dyn IOpsStore>,
        cfg: OutboxDispatcherConfig,
    ) -> Result<Self, CommerceError> {
        Ok(Self {
            _tenants: tenants,
            _ops: ops,
            _cfg: cfg,
        })
    }

    pub async fn dispatch_once(&self) -> DispatchCycleReport {
        DispatchCycleReport::default()
    }

    pub fn spawn_background(
        self,
        _poll_interval: Duration,
        mut shutdown_rx: watch::Receiver<bool>,
    ) -> tokio::task::JoinHandle<()> {
        tokio::spawn(async move {
            while shutdown_rx.changed().await.is_ok() {
                if *shutdown_rx.borrow() {
                    break;
                }
            }
        })
    }
}
