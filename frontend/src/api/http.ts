// [LAYER: UI]
import { getDeviceProfile } from "../lib/device-profile.ts";
import { getActiveFormatLocale } from "../lib/format.ts";
import { loadSettings } from "../lib/storage.ts";
import type { PlatformSettings } from "../types/galx.ts";
import { onCacheInvalidation } from "./cache-bus.ts";
import {
  computeJitteredBackoffMs,
  emitWorkloadStatus,
  shouldRetryTransientFailure,
  type SideEffectClass,
} from "./work-coordination.ts";

export function parseRetryAfterHeader(raw: string | null | undefined): number | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  if (/^\d+$/.test(trimmed)) {
    const secs = Number.parseInt(trimmed, 10);
    return Number.isFinite(secs) && secs > 0 ? Math.min(86_400, Math.max(1, secs)) : undefined;
  }
  const targetMs = Date.parse(trimmed);
  if (Number.isFinite(targetMs)) {
    const deltaSecs = Math.ceil((targetMs - Date.now()) / 1000);
    return deltaSecs > 0 ? Math.min(86_400, deltaSecs) : undefined;
  }
  return undefined;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly details?: unknown;
  readonly retryAfterSecs?: number;
  readonly requestId?: string;
  readonly classification?: string;
  readonly retryable?: boolean;
  readonly retryJitterMs?: number;

  constructor(
    message: string,
    status: number,
    code?: string,
    details?: unknown,
    retryAfterSecs?: number,
    requestId?: string,
    classification?: string,
    retryable?: boolean,
    retryJitterMs?: number,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.retryAfterSecs = retryAfterSecs;
    this.requestId = requestId;
    this.classification = classification;
    this.retryable = retryable;
    this.retryJitterMs = retryJitterMs;
  }
}

export const SESSION_EXPIRED_EVENT = "galx:session-expired";
export const PORTAL_SESSION_EXPIRED_EVENT = "galx:portal-session-expired";

function isCrossOriginUrl(url: string): boolean {
  if (typeof window === "undefined") return false;
  if (!/^https?:\/\//i.test(url)) return false;
  try {
    return new URL(url, window.location.origin).origin !== window.location.origin;
  } catch {
    return false;
  }
}

export function resolveCredentialsMode(url: string): RequestCredentials {
  return isCrossOriginUrl(url) ? "include" : "same-origin";
}

export function resolveBackendPath(path: string, apiBaseUrl?: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  const envBase =
    (typeof import.meta !== "undefined"
      ? (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL
      : undefined) ?? "";
  const rawBase =
    apiBaseUrl !== undefined ? apiBaseUrl : loadSettings().apiBaseUrl || envBase;
  const base = rawBase.trim().replace(/\/$/, "");
  return base ? `${base}${normalized}` : normalized;
}

export interface ApiFetchOptions extends RequestInit {
  settings?: Pick<PlatformSettings, "apiBaseUrl" | "bearerToken"> &
    Partial<Pick<PlatformSettings, "tenantId" | "sessionActive">>;
  tokenOverride?: string;
  requireAuth?: boolean;
  timeoutMs?: number;
  suppressSessionExpired?: boolean;
  idempotencyKey?: string;
  sideEffectClass?: SideEffectClass;
  maxTransientRetries?: number;
}

interface InflightGetEntry {
  promise: Promise<unknown>;
  controller: AbortController;
  waiters: number;
  onAllAborted?: () => void;
}

let sessionEpoch = 0;
const inflightGets = new Map<string, InflightGetEntry>();

export function clearInflightGets(): void {
  sessionEpoch += 1;
  for (const entry of inflightGets.values()) {
    entry.controller.abort(new DOMException("Session changed", "AbortError"));
  }
  inflightGets.clear();
}

const IDENTITY_HEADER_KEYS = [
  "authorization",
  "accept-language",
  "x-portal-token",
  "x-viewer-key",
  "x-cart-token",
  "x-download-token",
  "x-guest-token",
] as const;

function buildRequestIdentityKey(
  headers: Record<string, string>,
  settings: Partial<Pick<PlatformSettings, "tenantId" | "sessionActive">> = {},
): string {
  const byLower = new Map<string, string>();
  for (const [k, v] of Object.entries(headers)) {
    const trimmed = v.trim();
    if (trimmed) byLower.set(k.toLowerCase(), trimmed);
  }
  const parts: string[] = [`epoch=${sessionEpoch}`];
  if (settings.tenantId) parts.push(`tid=${settings.tenantId}`);
  if (settings.sessionActive) parts.push("sess=1");
  for (const key of IDENTITY_HEADER_KEYS) {
    const val = byLower.get(key);
    if (val) parts.push(`${key}=${val}`);
  }
  return parts.join("&");
}

function subscribeSharedGet<T>(entry: InflightGetEntry, signal?: AbortSignal | null): Promise<T> {
  if (signal?.aborted) {
    return Promise.reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
  }
  entry.waiters += 1;
  if (!signal) {
    return (entry.promise as Promise<T>).finally(() => {
      entry.waiters = Math.max(0, entry.waiters - 1);
    });
  }
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const release = () => {
      if (settled) return false;
      settled = true;
      signal.removeEventListener("abort", onAbort);
      entry.waiters = Math.max(0, entry.waiters - 1);
      return true;
    };
    const onAbort = () => {
      if (!release()) return;
      if (entry.waiters === 0) {
        entry.onAllAborted?.();
        entry.controller.abort(signal.reason ?? new DOMException("Aborted", "AbortError"));
      }
      reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    (entry.promise as Promise<T>).then(
      (val) => {
        if (!release()) return;
        resolve(val);
      },
      (err) => {
        if (!release()) return;
        reject(err);
      },
    );
  });
}

export function shouldEmitSessionExpired(
  url: string,
  headers: Record<string, string>,
  opts: {
    suppressSessionExpired?: boolean;
    requireAuth?: boolean;
    tokenOverride?: string;
  } = {},
): boolean {
  if (opts.suppressSessionExpired === true) return false;
  if (opts.requireAuth === false) return false;
  if (opts.tokenOverride && opts.tokenOverride.trim()) return false;
  const hasPortalHeader = Object.keys(headers).some(
    (k) => k.toLowerCase() === "x-portal-token" && Boolean(headers[k]?.trim()),
  );
  if (hasPortalHeader) return false;
  if (
    url.includes("/v1/auth/login") ||
    url.includes("/v1/auth/signup") ||
    url.includes("/v1/auth/session") ||
    url.includes("/v1/auth/logout") ||
    /\/v1\/cms\/sites\/[^/]+\/auth\//.test(url) ||
    /\/digital\//.test(url) ||
    /\/portal(\/|$|\?)/.test(url)
  ) {
    return false;
  }
  const s = loadSettings();
  return Boolean(s.sessionActive || s.bearerToken?.trim() || headers.Authorization);
}

const ETAG_TTL_MS = 5 * 60 * 1000;
const MAX_ETAG_ENTRY_BYTES = 512 * 1024;
const MAX_INFLIGHT_GETS = 128;

interface EtagCacheEntry {
  etag: string;
  data: unknown;
  bytes: number;
  expiresAt: number;
}

let mutationEpoch = 0;
let etagTotalBytes = 0;
const etagCache = new Map<string, EtagCacheEntry>();

function deleteEtagCacheEntry(key: string): void {
  const prev = etagCache.get(key);
  if (prev) {
    etagTotalBytes = Math.max(0, etagTotalBytes - prev.bytes);
    etagCache.delete(key);
  }
}

function getEtagCacheEntry(key: string): EtagCacheEntry | undefined {
  const entry = etagCache.get(key);
  if (!entry) return undefined;
  if (Date.now() >= entry.expiresAt) {
    deleteEtagCacheEntry(key);
    return undefined;
  }
  // LRU hit promotion
  etagCache.delete(key);
  etagCache.set(key, entry);
  return entry;
}

function setEtagCacheEntry(key: string, etag: string, data: unknown, rawByteLen: number): void {
  const limits = getDeviceProfile().limits;
  const bytes = Math.max(64, rawByteLen * 2);
  if (bytes > MAX_ETAG_ENTRY_BYTES) {
    deleteEtagCacheEntry(key);
    return;
  }
  deleteEtagCacheEntry(key);
  while (
    etagCache.size >= limits.etagCacheMax ||
    (etagCache.size > 0 && etagTotalBytes + bytes > limits.etagMaxTotalBytes)
  ) {
    const oldest = etagCache.keys().next().value;
    if (oldest === undefined) break;
    deleteEtagCacheEntry(oldest);
  }
  etagCache.set(key, { etag, data, bytes, expiresAt: Date.now() + ETAG_TTL_MS });
  etagTotalBytes += bytes;
}

/**
 * Mobile-web OOM defense (`visibilitychange` / `pagehide` hook):
 * sheds non-essential HTTP ETag response cache bytes when a tab backgrounds on
 * low-RAM devices so mobile OS OOM killers preserve the active checkout session.
 */
export function shedHttpCachesForBackground(): number {
  const profile = getDeviceProfile();
  const before = etagCache.size;
  const now = Date.now();
  for (const [k, entry] of Array.from(etagCache.entries())) {
    if (now >= entry.expiresAt) {
      deleteEtagCacheEntry(k);
    }
  }
  if (profile.tier === "micro") {
    etagCache.clear();
    etagTotalBytes = 0;
  } else if (profile.tier === "constrained") {
    const targetBytes = Math.floor(profile.limits.etagMaxTotalBytes * 0.25);
    const targetEntries = Math.max(4, Math.floor(profile.limits.etagCacheMax * 0.25));
    while (etagCache.size > targetEntries || (etagCache.size > 0 && etagTotalBytes > targetBytes)) {
      const oldest = etagCache.keys().next().value;
      if (oldest === undefined) break;
      deleteEtagCacheEntry(oldest);
    }
  }
  return Math.max(0, before - etagCache.size);
}

export function getEtagCacheSize(): number {
  return etagCache.size;
}

function extractUrlPathname(raw: string): string {
  const noQuery = raw.split("?")[0].split("#")[0];
  if (noQuery.startsWith("http://") || noQuery.startsWith("https://")) {
    try {
      return new URL(noQuery).pathname.replace(/\/+$/, "") || "/";
    } catch {
      // fall through
    }
  }
  return noQuery.replace(/\/+$/, "") || "/";
}

function shouldAbortInflightGetForMutation(getPath: string, mutPath: string): boolean {
  if (getPath === mutPath || getPath.startsWith(`${mutPath}/`) || mutPath.startsWith(`${getPath}/`)) {
    return true;
  }
  // Cart item/promo mutations directly supersede an in-flight GET of the cart itself.
  const cartIdx = mutPath.indexOf("/ops/cart");
  if (cartIdx >= 0 && getPath === mutPath.slice(0, cartIdx + "/ops/cart".length)) {
    return true;
  }
  return false;
}

function evictCachesForMutation(url: string): void {
  mutationEpoch += 1;
  const mutPath = extractUrlPathname(url);
  const siteMatch = /\/v1\/cms\/sites\/([^/?#]+)/.exec(url);
  const scopePrefix = siteMatch
    ? `/v1/cms/sites/${siteMatch[1]}`
    : url.includes("/v1/billing/")
      ? "/v1/billing/"
      : url.includes("/v1/cms/apps")
        ? "/v1/cms/apps"
        : mutPath;
  for (const [key, entry] of Array.from(inflightGets.entries())) {
    if (key.includes(scopePrefix)) {
      // Always detach from coalescing map so post-mutation GETs never join pre-mutation flights,
      // and mutationEpoch already prevents stale GETs from repopulating etagCache.
      inflightGets.delete(key);
      const getPath = extractUrlPathname(key.split("::")[0] ?? key);
      // Only abort in-flight GETs targeting the same resource path so unrelated storefront
      // bootstrap GETs (e.g. Stripe config, customer session) are never spuriously aborted.
      if (shouldAbortInflightGetForMutation(getPath, mutPath)) {
        entry.controller.abort(new DOMException("Superseded by mutation", "AbortError"));
      }
    }
  }
  for (const key of Array.from(etagCache.keys())) {
    if (key.includes(scopePrefix)) {
      deleteEtagCacheEntry(key);
    }
  }
}

function abortableSleep(ms: number, signal?: AbortSignal | null): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
  }
  return new Promise<void>((resolve, reject) => {
    const timer = globalThis.setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      globalThis.clearTimeout(timer);
      reject(signal?.reason ?? new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

onCacheInvalidation("session", () => {
  mutationEpoch += 1;
  etagCache.clear();
  etagTotalBytes = 0;
  clearInflightGets();
});

function composeFetchSignal(
  timeoutMs: number,
  signal?: AbortSignal | null,
): { signal: AbortSignal | undefined; cleanup: () => void } {
  const timeoutSig = timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : undefined;
  if (signal && timeoutSig) {
    if (typeof AbortSignal.any === "function") {
      return { signal: AbortSignal.any([signal, timeoutSig]), cleanup: () => {} };
    }
    const ctrl = new AbortController();
    const onAbort = () => ctrl.abort(signal.reason ?? timeoutSig.reason);
    if (signal.aborted) {
      ctrl.abort(signal.reason);
    } else {
      signal.addEventListener("abort", onAbort, { once: true });
      timeoutSig.addEventListener("abort", onAbort, { once: true });
    }
    return {
      signal: ctrl.signal,
      cleanup: () => {
        signal.removeEventListener("abort", onAbort);
        timeoutSig.removeEventListener("abort", onAbort);
      },
    };
  }
  return { signal: signal ?? timeoutSig, cleanup: () => {} };
}

async function executeFetch<T>(
  url: string,
  init: RequestInit,
  headers: Record<string, string>,
  timeoutMs: number,
  signal?: AbortSignal | null,
  expiryOpts?: {
    suppressSessionExpired?: boolean;
    requireAuth?: boolean;
    tokenOverride?: string;
    etagCacheKey?: string;
    allowTransientRetry?: boolean;
    sideEffectClass?: SideEffectClass;
    hasIdempotencyKey?: boolean;
    maxTransientRetries?: number;
  },
): Promise<T> {
  const reqHeaders: Record<string, string> = { ...headers };
  const etagKey = expiryOpts?.etagCacheKey;
  const startMutationEpoch = mutationEpoch;
  const cachedEtagEntry = etagKey ? getEtagCacheEntry(etagKey) : undefined;
  const hasCallerInm = Object.keys(reqHeaders).some((k) => k.toLowerCase() === "if-none-match");
  if (cachedEtagEntry && !hasCallerInm) {
    reqHeaders["If-None-Match"] = cachedEtagEntry.etag;
  }

  const sideEffectClass: SideEffectClass =
    expiryOpts?.sideEffectClass ??
    (expiryOpts?.allowTransientRetry ? "read_only" : "external_mutating");
  const hasIdempotencyKey =
    expiryOpts?.hasIdempotencyKey ??
    Object.keys(reqHeaders).some(
      (k) => k.toLowerCase() === "idempotency-key" && Boolean(reqHeaders[k]?.trim()),
    );
  const configuredRetries =
    typeof expiryOpts?.maxTransientRetries === "number"
      ? Math.max(0, Math.min(3, Math.floor(expiryOpts.maxTransientRetries)))
      : expiryOpts?.allowTransientRetry || (sideEffectClass === "idempotent" && hasIdempotencyKey)
        ? 2
        : 0;
  const maxAttempts = sideEffectClass === "external_mutating" ? 1 : 1 + configuredRetries;
  let lastRes: Response | null = null;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const composed = composeFetchSignal(timeoutMs, signal);
    let res: Response;
    try {
      res = await fetch(url, {
        ...init,
        credentials: init.credentials ?? resolveCredentialsMode(url),
        headers: reqHeaders,
        signal: composed.signal,
      });
    } finally {
      composed.cleanup();
    }

    if (res.status === 304 && cachedEtagEntry) {
      return cachedEtagEntry.data as T;
    }

    if (
      attempt + 1 < maxAttempts &&
      shouldRetryTransientFailure(res.status, sideEffectClass, hasIdempotencyKey) &&
      !signal?.aborted
    ) {
      const retryAfterSecs = parseRetryAfterHeader(res.headers.get("retry-after"));
      const delayMs = computeJitteredBackoffMs(attempt, retryAfterSecs);
      emitWorkloadStatus({
        kind:
          res.headers.get("x-galxai-lane-circuit")?.trim().toLowerCase() === "open"
            ? "circuit_open"
            : "retrying",
        lane: res.headers.get("x-galxai-workload-lane")?.trim() || undefined,
        path: url,
        attempt: attempt + 1,
        maxAttempts,
        retryDelayMs: delayMs,
      });
      await abortableSleep(delayMs, signal);
      continue;
    }
    lastRes = res;
    break;
  }
  const res = lastRes!;

  const workStatus = res.headers.get("x-galxai-work-status")?.trim().toLowerCase();
  const workloadLane = res.headers.get("x-galxai-workload-lane")?.trim() || undefined;
  if (workStatus === "replayed" || workStatus === "coalesced") {
    emitWorkloadStatus({
      kind: workStatus === "replayed" ? "replayed" : "coalesced",
      lane: workloadLane,
      path: url,
      workStatus,
    });
  } else if (workStatus === "uncertain_reconcile_required") {
    emitWorkloadStatus({
      kind: "uncertain_reconcile_required",
      lane: workloadLane,
      path: url,
      workStatus,
    });
  }

  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }

  if (!res.ok) {
    if (typeof window !== "undefined" && res.status === 401) {
      const hasPortalHeader = Object.keys(headers).some(
        (k) => k.toLowerCase() === "x-portal-token" && Boolean(headers[k]?.trim()),
      );
      if (hasPortalHeader) {
        window.dispatchEvent(new CustomEvent(PORTAL_SESSION_EXPIRED_EVENT, { detail: { path: url } }));
      } else if (shouldEmitSessionExpired(url, headers, expiryOpts)) {
        window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT, { detail: { path: url } }));
      }
    }
    const rawErr = (parsed as { error?: unknown } | null)?.error;
    const errObj =
      typeof rawErr === "object" && rawErr !== null
        ? (rawErr as {
            message?: string;
            code?: string;
            classification?: string;
            retryable?: boolean;
            retry_after_secs?: number;
            retry_jitter_ms?: number;
            request_id?: string;
          })
        : undefined;
    const errStr = typeof rawErr === "string" && rawErr.trim() ? rawErr.trim() : undefined;
    const message =
      errStr ??
      errObj?.message ??
      (typeof parsed === "object" && parsed && "message" in parsed
        ? String((parsed as { message: unknown }).message)
        : typeof parsed === "string" && parsed
          ? parsed
          : `Request failed (${res.status})`);
    const retryAfterSecs =
      parseRetryAfterHeader(res.headers.get("retry-after")) ??
      (typeof errObj?.retry_after_secs === "number" && errObj.retry_after_secs > 0
        ? Math.min(86_400, Math.ceil(errObj.retry_after_secs))
        : undefined);
    const requestId =
      res.headers.get("x-request-id")?.trim() || errObj?.request_id?.trim() || undefined;
    const retryJitterMs =
      typeof errObj?.retry_jitter_ms === "number" && errObj.retry_jitter_ms >= 0
        ? errObj.retry_jitter_ms
        : undefined;
    throw new ApiError(
      message,
      res.status,
      errObj?.code,
      parsed,
      retryAfterSecs,
      requestId,
      errObj?.classification,
      typeof errObj?.retryable === "boolean" ? errObj.retryable : undefined,
      retryJitterMs,
    );
  }

  if (etagKey && mutationEpoch === startMutationEpoch) {
    const respEtag = res.headers.get("etag")?.trim();
    if (respEtag) {
      setEtagCacheEntry(etagKey, respEtag, parsed, text.length);
    }
  }

  return parsed as T;
}

export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const {
    settings = loadSettings(),
    tokenOverride,
    requireAuth = true,
    timeoutMs = 25_000,
    suppressSessionExpired,
    idempotencyKey,
    sideEffectClass,
    maxTransientRetries,
    headers: initHeaders,
    ...init
  } = options;

  const headers: Record<string, string> = {
    ...(initHeaders as Record<string, string> | undefined),
  };
  if (idempotencyKey?.trim()) {
    const hasIdemHeader = Object.keys(headers).some(
      (k) => k.toLowerCase() === "idempotency-key",
    );
    if (!hasIdemHeader) {
      headers["Idempotency-Key"] = idempotencyKey.trim();
    }
  }
  const hasAcceptLanguage = Object.keys(headers).some(
    (k) => k.toLowerCase() === "accept-language",
  );
  if (!hasAcceptLanguage) {
    headers["Accept-Language"] = getActiveFormatLocale();
  }
  const hasContentType = Object.keys(headers).some((k) => k.toLowerCase() === "content-type");
  if (init.body !== undefined && !hasContentType) {
    headers["Content-Type"] = "application/json";
  }

  const token = (tokenOverride ?? settings.bearerToken ?? "").trim();
  if (requireAuth && token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const url = resolveBackendPath(path, settings.apiBaseUrl);
  const method = (init.method ?? "GET").toUpperCase();

  if (method === "GET" && !init.body) {
    if (init.signal?.aborted) {
      return Promise.reject(init.signal.reason ?? new DOMException("Aborted", "AbortError"));
    }
    const dedupeKey = `${url}::${buildRequestIdentityKey(headers, settings)}`;
    let entry = inflightGets.get(dedupeKey);
    if (!entry || entry.controller.signal.aborted) {
      if (inflightGets.size >= MAX_INFLIGHT_GETS) {
        return executeFetch<T>(url, init, headers, timeoutMs, init.signal, {
          suppressSessionExpired,
          requireAuth,
          tokenOverride,
          etagCacheKey: dedupeKey,
          allowTransientRetry: true,
        });
      }
      const controller = new AbortController();
      const created: InflightGetEntry = {
        controller,
        waiters: 0,
        promise: Promise.resolve(),
        onAllAborted: () => {
          if (inflightGets.get(dedupeKey) === created) {
            inflightGets.delete(dedupeKey);
          }
        },
      };
      created.promise = executeFetch<T>(url, init, headers, timeoutMs, controller.signal, {
        suppressSessionExpired,
        requireAuth,
        tokenOverride,
        etagCacheKey: dedupeKey,
        allowTransientRetry: true,
      }).finally(() => {
        if (inflightGets.get(dedupeKey) === created) {
          inflightGets.delete(dedupeKey);
        }
      });
      entry = created;
      inflightGets.set(dedupeKey, entry);
    }
    return subscribeSharedGet<T>(entry, init.signal);
  }

  evictCachesForMutation(url);
  const hasIdemKey = Object.keys(headers).some(
    (k) => k.toLowerCase() === "idempotency-key" && Boolean(headers[k]?.trim()),
  );
  return executeFetch<T>(url, init, headers, timeoutMs, init.signal, {
    suppressSessionExpired,
    requireAuth,
    tokenOverride,
    sideEffectClass: sideEffectClass ?? (hasIdemKey ? "idempotent" : "external_mutating"),
    hasIdempotencyKey: hasIdemKey,
    maxTransientRetries,
  });
}

export function apiPostJson<T>(
  path: string,
  payload: unknown,
  init: Omit<ApiFetchOptions, "method" | "body"> = {},
): Promise<T> {
  return apiFetch<T>(path, { ...init, method: "POST", body: JSON.stringify(payload) });
}

export async function siteApiMutate<T>(
  slug: string,
  subPath: string,
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  invalidate: (slug?: string) => void,
  payload?: unknown,
  init: Omit<ApiFetchOptions, "method" | "body"> = {},
): Promise<T> {
  const res = await apiFetch<T>(
    `/v1/cms/sites/${encodeURIComponent(slug)}${subPath}`,
    payload !== undefined
      ? { ...init, method, body: JSON.stringify(payload) }
      : { ...init, method },
  );
  invalidate(slug);
  return res;
}

export async function fetchCachedDigitalManifest<T>(
  slug: string,
  itemId: string,
  kind: "ebooks" | "media",
  useMerchantAuth: boolean,
  cache: Map<string, { data: T; expiresAt: number }>,
  ttlMs: number,
  getViewerHeaders: (slug: string) => Record<string, string>,
): Promise<T> {
  const hdrs = useMerchantAuth ? {} : getViewerHeaders(slug);
  const idPart = useMerchantAuth
    ? "merchant"
    : hdrs["x-portal-token"] || hdrs["x-cart-token"] || hdrs["x-viewer-key"] || "anon";
  const cacheKey = `${slug}::${itemId}::${idPart}`;
  if (typeof window !== "undefined") {
    const cached = cache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.data;
    }
  }
  const path = `/v1/cms/sites/${encodeURIComponent(slug)}/digital/${kind}/${encodeURIComponent(itemId)}/manifest`;
  const data = await apiFetch<T>(path, {
    method: "GET",
    requireAuth: useMerchantAuth,
    headers: hdrs,
  });
  if (typeof window !== "undefined") {
    if (cache.size >= 48) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) cache.delete(oldestKey);
    }
    cache.set(cacheKey, { data, expiresAt: Date.now() + ttlMs });
  }
  return data;
}
