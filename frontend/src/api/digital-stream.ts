// [LAYER: UI]
import { loadSettings } from "../lib/storage.ts";
import { ApiError, resolveBackendPath, resolveCredentialsMode } from "./http.ts";
import {
  invalidateDigitalCache,
  viewerHeaders,
  type ClientSandboxBundleResponse,
  type MicroAppBundleRecord,
  type MicroAppListingMeta,
} from "./digital.ts";

export interface MicroAppStreamStage {
  stage: string;
  detail?: string;
  elapsedMs?: number;
  filesDone?: number;
  filesTotal?: number;
  cacheTier?: string;
}

interface ParsedSseEvent {
  event: string;
  data: string;
}

export function parseSseFrame(rawFrame: string): ParsedSseEvent | null {
  const normalized = rawFrame.replace(/\r\n/g, "\n");
  let eventName = "message";
  const dataLines: string[] = [];
  for (const line of normalized.split("\n")) {
    if (!line || line.startsWith(":")) continue;
    if (line.startsWith("event:")) {
      eventName = line.slice(6).trim() || "message";
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).trimStart());
    }
  }
  if (dataLines.length === 0) return null;
  return { event: eventName, data: dataLines.join("\n") };
}

async function consumeMicroAppSse<T>(
  path: string,
  options: {
    method: "GET" | "POST";
    body?: string;
    requireAuth?: boolean;
    headers?: Record<string, string>;
    signal?: AbortSignal;
    terminalEvent: "bundle" | "done";
    unwrapDoneRecord?: boolean;
    onStage?: (stage: MicroAppStreamStage) => void;
  },
): Promise<T> {
  const url = resolveBackendPath(path);
  const headers = new Headers(options.headers ?? {});
  headers.set("Accept", "text/event-stream, application/json");
  if (options.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (options.requireAuth !== false) {
    const token = loadSettings().bearerToken?.trim();
    if (token && !headers.has("Authorization")) {
      headers.set("Authorization", `Bearer ${token}`);
    }
  }

  const res = await fetch(url, {
    method: options.method,
    headers,
    body: options.body,
    credentials: resolveCredentialsMode(url),
    signal: options.signal,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    let message = `Request failed (${res.status})`;
    let code: string | undefined;
    try {
      const parsed = JSON.parse(text) as { error?: { message?: string; code?: string } | string };
      if (typeof parsed?.error === "string") {
        message = parsed.error;
      } else if (parsed?.error && typeof parsed.error === "object") {
        if (parsed.error.message) message = parsed.error.message;
        if (parsed.error.code) code = parsed.error.code;
      }
    } catch {
      if (text.trim()) message = text.trim();
    }
    throw new ApiError(message, res.status, code);
  }

  const ct = (res.headers.get("content-type") ?? "").toLowerCase();
  if (!ct.includes("text/event-stream") || !res.body) {
    return (await res.json()) as T;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let terminalValue: T | null = null;

  const processFrame = (frame: string) => {
    const parsed = parseSseFrame(frame);
    if (!parsed) return;
    let payload: unknown;
    try {
      payload = JSON.parse(parsed.data);
    } catch {
      payload = parsed.data;
    }
    if (parsed.event === "stage" && payload && typeof payload === "object") {
      options.onStage?.(payload as MicroAppStreamStage);
      return;
    }
    if (parsed.event === "error") {
      const msg =
        payload && typeof payload === "object" && "error" in payload
          ? String((payload as { error?: unknown }).error ?? "Streaming operation failed")
          : "Streaming operation failed";
      throw new Error(msg);
    }
    if (parsed.event === options.terminalEvent) {
      if (
        options.unwrapDoneRecord &&
        payload &&
        typeof payload === "object" &&
        "record" in payload
      ) {
        terminalValue = (payload as { record: T }).record;
      } else {
        terminalValue = payload as T;
      }
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
    let idx = buffer.indexOf("\n\n");
    while (idx !== -1) {
      const frame = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      processFrame(frame);
      idx = buffer.indexOf("\n\n");
    }
  }
  const trailing = buffer.trim();
  if (trailing) {
    processFrame(trailing);
  }
  if (terminalValue === null) {
    throw new Error("Stream ended before delivering a final payload");
  }
  return terminalValue;
}

export async function getMicroAppClientBundleStream(
  slug: string,
  appId: string,
  opts?: {
    downloadToken?: string;
    useMerchantAuth?: boolean;
    onStage?: (stage: MicroAppStreamStage) => void;
    signal?: AbortSignal;
  },
): Promise<ClientSandboxBundleResponse> {
  const useMerchantAuth = Boolean(opts?.useMerchantAuth);
  const headers = useMerchantAuth ? {} : viewerHeaders(slug);
  if (opts?.downloadToken) headers["x-download-token"] = opts.downloadToken;
  return consumeMicroAppSse<ClientSandboxBundleResponse>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/microapps/${encodeURIComponent(appId)}/client-bundle?stream=1`,
    {
      method: "GET",
      requireAuth: useMerchantAuth,
      headers,
      signal: opts?.signal,
      terminalEvent: "bundle",
      onStage: opts?.onStage,
    },
  );
}

export async function syncMicroAppRepoStream(
  slug: string,
  payload: {
    productId: string;
    repoFullName: string;
    gitRef?: string;
    rootDir?: string;
    connectionId?: string;
    files?: { path: string; content: string }[];
    listing?: MicroAppListingMeta;
  },
  onStage?: (stage: MicroAppStreamStage) => void,
  signal?: AbortSignal,
): Promise<MicroAppBundleRecord> {
  const res = await consumeMicroAppSse<MicroAppBundleRecord>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/microapps/sync?stream=1`,
    {
      method: "POST",
      body: JSON.stringify(payload),
      requireAuth: true,
      signal,
      terminalEvent: "done",
      unwrapDoneRecord: true,
      onStage,
    },
  );
  invalidateDigitalCache(slug);
  return res;
}

export async function resyncMicroAppRepoStream(
  slug: string,
  appId: string,
  payload?: {
    gitRef?: string;
    rootDir?: string;
    connectionId?: string;
  },
  onStage?: (stage: MicroAppStreamStage) => void,
  signal?: AbortSignal,
): Promise<MicroAppBundleRecord> {
  const res = await consumeMicroAppSse<MicroAppBundleRecord>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/microapps/${encodeURIComponent(appId)}/resync?stream=1`,
    {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
      requireAuth: true,
      signal,
      terminalEvent: "done",
      unwrapDoneRecord: true,
      onStage,
    },
  );
  invalidateDigitalCache(slug);
  return res;
}
