// [LAYER: UI]
import { loadSettings } from "../lib/storage.ts";
import type {
  CmsChatMessageRecord,
  CmsChatThreadRecord,
  CmsTicketRecord,
} from "../types/galx.ts";
import { opsFetch } from "./console.ts";
import {
  apiFetch,
  parseRetryAfterHeader,
  resolveBackendPath,
  resolveCredentialsMode,
} from "./http.ts";
import {
  computeJitteredBackoffMs,
  generateIdempotencyKey,
} from "./work-coordination.ts";

interface SuggestedNextActionRecord {
  action_kind: string;
  label: string;
  reason: string;
  order_id?: string | null;
}

export interface SupportSuggestionRecord {
  suggested_reply: string;
  referenced_pages: string[];
  suggested_next_action?: SuggestedNextActionRecord | null;
  grounded_facts: string[];
  missing_context?: string | null;
}

export function suggestOwnerChatReply(
  appId: string,
  threadId: string,
): Promise<SupportSuggestionRecord> {
  return apiFetch<SupportSuggestionRecord>(
    `/v1/cms/apps/${encodeURIComponent(appId)}/chat/threads/${encodeURIComponent(threadId)}/suggest`,
    { method: "POST", requireAuth: true, body: JSON.stringify({}) },
  );
}

export function suggestConsoleTicketReply(
  slug: string,
  ticketId: string,
): Promise<SupportSuggestionRecord> {
  return opsFetch<SupportSuggestionRecord>(
    slug,
    `/ops/tickets/${encodeURIComponent(ticketId)}/suggest`,
    {
      method: "POST",
      body: JSON.stringify({}),
    },
  );
}

interface OwnerChatThreadDetail {
  thread: CmsChatThreadRecord;
  messages: CmsChatMessageRecord[];
}

interface OwnerChatReplyResponse {
  thread: CmsChatThreadRecord;
  message: CmsChatMessageRecord;
}

interface LinkChatTicketResponse {
  thread: CmsChatThreadRecord;
  ticket: CmsTicketRecord;
}

export function listOwnerChatThreads(appId: string): Promise<CmsChatThreadRecord[]> {
  return apiFetch<CmsChatThreadRecord[]>(
    `/v1/cms/apps/${encodeURIComponent(appId)}/chat/threads`,
    { method: "GET", requireAuth: true },
  );
}

export function getOwnerChatThread(
  appId: string,
  threadId: string,
): Promise<OwnerChatThreadDetail> {
  return apiFetch<OwnerChatThreadDetail>(
    `/v1/cms/apps/${encodeURIComponent(appId)}/chat/threads/${encodeURIComponent(threadId)}`,
    { method: "GET", requireAuth: true },
  );
}

export function replyOwnerChatThread(
  appId: string,
  threadId: string,
  req: { body: string; is_internal?: boolean; sender_name?: string; idempotency_key?: string },
): Promise<OwnerChatReplyResponse> {
  const idem = req.idempotency_key?.trim() || generateIdempotencyKey("chat-reply", threadId);
  return apiFetch<OwnerChatReplyResponse>(
    `/v1/cms/apps/${encodeURIComponent(appId)}/chat/threads/${encodeURIComponent(threadId)}/reply`,
    {
      method: "POST",
      requireAuth: true,
      idempotencyKey: idem,
      sideEffectClass: "idempotent",
      body: JSON.stringify(req),
    },
  );
}

export function markOwnerChatSeen(
  appId: string,
  threadId: string,
): Promise<CmsChatThreadRecord> {
  return apiFetch<CmsChatThreadRecord>(
    `/v1/cms/apps/${encodeURIComponent(appId)}/chat/threads/${encodeURIComponent(threadId)}/seen`,
    { method: "POST", requireAuth: true, body: JSON.stringify({}) },
  );
}

export function updateOwnerChatStatus(
  appId: string,
  threadId: string,
  status: "open" | "resolved",
): Promise<CmsChatThreadRecord> {
  return apiFetch<CmsChatThreadRecord>(
    `/v1/cms/apps/${encodeURIComponent(appId)}/chat/threads/${encodeURIComponent(threadId)}/status`,
    { method: "POST", requireAuth: true, body: JSON.stringify({ status }) },
  );
}

export function linkOwnerChatCommerce(
  appId: string,
  threadId: string,
  req: { customer_id?: string; order_id?: string },
): Promise<{ thread: CmsChatThreadRecord }> {
  return apiFetch<{ thread: CmsChatThreadRecord }>(
    `/v1/cms/apps/${encodeURIComponent(appId)}/chat/threads/${encodeURIComponent(threadId)}/link`,
    { method: "POST", requireAuth: true, body: JSON.stringify(req) },
  );
}

export function linkOwnerChatTicket(
  appId: string,
  threadId: string,
  req: {
    ticket_id?: string;
    customer_id?: string;
    order_id?: string;
    subject?: string;
    priority?: string;
  },
): Promise<LinkChatTicketResponse> {
  return apiFetch<LinkChatTicketResponse>(
    `/v1/cms/apps/${encodeURIComponent(appId)}/chat/threads/${encodeURIComponent(threadId)}/link-ticket`,
    { method: "POST", requireAuth: true, body: JSON.stringify(req) },
  );
}

interface OwnerChatSseHandlers {
  onMessage?: (msg: CmsChatMessageRecord) => void;
  onSignal?: () => void;
  onStatusChange?: (status: "connecting" | "live" | "reconnecting") => void;
  onError?: (status: number, message: string) => void;
}

/** Subscribes to tenant-scoped owner chat SSE events with bounded reconnect. */
export function subscribeOwnerChatEvents(
  appId: string,
  handlers: OwnerChatSseHandlers,
  signal: AbortSignal,
): void {
  if (typeof window === "undefined" || typeof fetch === "undefined") return;
  const path = `/v1/cms/apps/${encodeURIComponent(appId)}/chat/events`;
  const url = resolveBackendPath(path);

  void (async () => {
    let attempt = 0;
    while (!signal.aborted) {
      let retryAfterSecs: number | undefined;
      handlers.onStatusChange?.(attempt === 0 ? "connecting" : "reconnecting");
      const headers: Record<string, string> = { Accept: "text/event-stream" };
      const token = loadSettings().bearerToken?.trim();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      try {
        const resp = await fetch(url, {
          method: "GET",
          headers,
          credentials: resolveCredentialsMode(url),
          signal,
        });
        if (!resp.ok || !resp.body) {
          if (resp.status === 401 || resp.status === 403 || resp.status === 404) {
            handlers.onError?.(resp.status, `SSE status ${resp.status}`);
            return;
          }
          retryAfterSecs = parseRetryAfterHeader(resp.headers.get("retry-after"));
          throw new Error(`SSE status ${resp.status}`);
        }
        attempt = 0;
        handlers.onStatusChange?.("live");
        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let currentEvent = "";
        let currentData = "";

        while (!signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            if (line === "") {
              if (currentData) {
                if (currentEvent === "stream.lagged") {
                  // Broadcast channel dropped frames: immediately force authoritative inbox resync.
                  handlers.onSignal?.();
                } else if (currentEvent === "message" && handlers.onMessage) {
                  try {
                    const parsed = JSON.parse(currentData) as CmsChatMessageRecord;
                    handlers.onMessage(parsed);
                  } catch {
                    // ignore malformed event payload
                  }
                } else if (handlers.onSignal) {
                  handlers.onSignal();
                }
              }
              currentEvent = "";
              currentData = "";
            } else if (line.startsWith("event:")) {
              currentEvent = line.slice(6).trim();
            } else if (line.startsWith("data:")) {
              const part = line.slice(5).trim();
              currentData = currentData ? `${currentData}\n${part}` : part;
            }
          }
        }
      } catch {
        if (signal.aborted) break;
      }
      if (signal.aborted) break;
      attempt += 1;
      const delayMs = computeJitteredBackoffMs(attempt, retryAfterSecs);
      await new Promise<void>((resolve) => {
        const onAbort = () => {
          window.clearTimeout(timer);
          resolve();
        };
        const timer = window.setTimeout(() => {
          signal.removeEventListener("abort", onAbort);
          resolve();
        }, delayMs);
        signal.addEventListener("abort", onAbort, { once: true });
      });
    }
  })();
}
