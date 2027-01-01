// [LAYER: UI]
/**
 * Client-side Endpoint Work Coordination Adapter.
 *
 * Mirrors GALXAI's backend `EndpointWorkCoordinator` & `LaneBulkhead` contract:
 * - Classifies every request by `SideEffectClass` (`read_only` | `idempotent` | `external_mutating`).
 * - Never blindly retries `external_mutating` requests after uncertain timeouts/5xx responses.
 * - Retries transient `429`/`502`/`503`/`504` only when `read_only` or `idempotent` + `Idempotency-Key`,
 *   honoring server `Retry-After` + bounded jitter (`retry_jitter_ms`).
 * - Deduplicates rapid duplicate clicks in-browser via bounded `withClientSingleFlight`.
 * - Broadcasts `galx:workload-status` CustomEvents for live non-intrusive UX feedback.
 */

export type SideEffectClass = "read_only" | "idempotent" | "external_mutating";

type WorkloadStatusKind =
  | "retrying"
  | "coalesced"
  | "replayed"
  | "circuit_open"
  | "uncertain_reconcile_required";

interface WorkloadStatusEvent {
  kind: WorkloadStatusKind;
  lane?: string;
  path: string;
  attempt?: number;
  maxAttempts?: number;
  retryDelayMs?: number;
  workStatus?: string;
  message?: string;
  timestampMs: number;
}

const WORKLOAD_STATUS_EVENT = "galx:workload-status";

const MAX_CLIENT_FLIGHTS = 128;
const clientSingleFlights = new Map<string, Promise<unknown>>();
let idempotencyCounter = 0;

export function emitWorkloadStatus(event: Omit<WorkloadStatusEvent, "timestampMs">): void {
  if (typeof window === "undefined" || typeof window.dispatchEvent !== "function") {
    return;
  }
  const detail: WorkloadStatusEvent = {
    ...event,
    timestampMs: Date.now(),
  };
  try {
    window.dispatchEvent(new CustomEvent<WorkloadStatusEvent>(WORKLOAD_STATUS_EVENT, { detail }));
  } catch {
    // Ignore restricted window/event environments
  }
}

function sanitizeKeyToken(raw: string, maxLen: number): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9._:-]+/g, "-").replace(/^-+|-+$/g, "");
  return cleaned.slice(0, maxLen) || "op";
}

/**
 * Generates an ASCII-safe `Idempotency-Key` (<= 96 chars) scoped to a specific operation.
 * Pass `fingerprint` when callers want an audit-friendly prefix alongside a unique nonce.
 */
export function generateIdempotencyKey(scope: string, fingerprint?: string): string {
  const cleanScope = sanitizeKeyToken(scope, 24);
  const cleanFp = fingerprint ? `:${sanitizeKeyToken(fingerprint, 24)}` : "";
  let nonce = "";
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    nonce = crypto.randomUUID().replace(/-/g, "").slice(0, 20);
  } else {
    idempotencyCounter = (idempotencyCounter + 1) % 1_000_000;
    nonce = `${Date.now().toString(36)}-${idempotencyCounter.toString(36)}`;
  }
  return `gx:${cleanScope}${cleanFp}:${nonce}`.slice(0, 96);
}

/**
 * Coalesces concurrent identical in-browser actions (e.g. rapid double-clicks on "Add to Cart"
 * or "Send Reply") onto a single in-flight promise. Bounded to 128 concurrent flight keys.
 */
export function withClientSingleFlight<T>(key: string, loader: () => Promise<T>): Promise<T> {
  const existing = clientSingleFlights.get(key);
  if (existing) {
    return existing as Promise<T>;
  }
  if (clientSingleFlights.size >= MAX_CLIENT_FLIGHTS) {
    return loader();
  }
  const p = Promise.resolve()
    .then(loader)
    .finally(() => {
      if (clientSingleFlights.get(key) === p) {
        clientSingleFlights.delete(key);
      }
    });
  clientSingleFlights.set(key, p);
  return p;
}

export function clearClientSingleFlightsForTests(): void {
  clientSingleFlights.clear();
}

/**
 * Determines whether a failed HTTP status may safely be retried automatically.
 *
 * Hard invariant: `external_mutating` operations (Stripe charges, checkout commits, crypto invoices)
 * MUST NEVER be blindly retried after ambiguous network/5xx/504 failures.
 */
export function shouldRetryTransientFailure(
  status: number,
  sideEffectClass: SideEffectClass,
  hasIdempotencyKey: boolean,
): boolean {
  if (status !== 429 && status !== 502 && status !== 503 && status !== 504) {
    return false;
  }
  if (sideEffectClass === "external_mutating") {
    return false;
  }
  if (sideEffectClass === "read_only") {
    return true;
  }
  return hasIdempotencyKey;
}

/**
 * Computes bounded backoff delay honoring server `Retry-After` seconds and `retry_jitter_ms`.
 */
export function computeJitteredBackoffMs(
  attempt: number,
  retryAfterSecs?: number,
  retryJitterMs?: number,
): number {
  const baseMs =
    typeof retryAfterSecs === "number" && Number.isFinite(retryAfterSecs) && retryAfterSecs > 0
      ? Math.min(12_000, Math.round(retryAfterSecs * 1000))
      : Math.min(8_000, 350 * 2 ** Math.max(0, Math.min(attempt, 4)));
  const jitter =
    typeof retryJitterMs === "number" && Number.isFinite(retryJitterMs) && retryJitterMs >= 0
      ? Math.min(1_000, Math.round(retryJitterMs))
      : Math.floor(Math.random() * 250);
  return Math.min(15_000, Math.max(150, baseMs + jitter));
}
