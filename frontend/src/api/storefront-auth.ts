// [LAYER: UI]
import {
  loadStorefrontCartId,
  loadStorefrontToken,
  saveStorefrontCartId,
} from "../lib/storage.ts";
import type {
  CmsTicketRecord,
  PortalAuthSession,
  PortalUserView,
} from "../types/galx.ts";
import { apiFetch } from "./http.ts";

export function ensureGuestCartToken(slug: string): string {
  const existing = loadStorefrontCartId(slug);
  if (existing && existing.startsWith("gcart_")) return existing;
  const generated =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? `gcart_${crypto.randomUUID()}`
      : `gcart_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`;
  saveStorefrontCartId(slug, generated);
  return generated;
}

export function customerAuth(slug: string): {
  tokenOverride?: string;
  requireAuth: boolean;
  headers: Record<string, string>;
} {
  const token = loadStorefrontToken(slug);
  const cartToken = ensureGuestCartToken(slug);
  return token
    ? {
      tokenOverride: token,
      requireAuth: true,
      headers: { "x-cart-token": cartToken, "x-portal-token": token },
    }
    : {
      requireAuth: false,
      headers: { "x-cart-token": cartToken },
    };
}

export function requestCustomerPasswordReset(
  slug: string,
  req: { email: string; turnstile_token?: string },
): Promise<{ status: string; message: string; dev_reset_token?: string }> {
  return apiFetch<{ status: string; message: string; dev_reset_token?: string }>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/auth/forgot-password`,
    {
      method: "POST",
      body: JSON.stringify(req),
      requireAuth: false,
    },
  );
}

export function confirmCustomerPasswordReset(
  slug: string,
  req: { token: string; new_password: string },
): Promise<{ status: string; email: string; message: string }> {
  return apiFetch<{ status: string; email: string; message: string }>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/auth/reset-password`,
    {
      method: "POST",
      body: JSON.stringify(req),
      requireAuth: false,
    },
  );
}

export async function getCustomerMe(
  slug: string,
  signal?: AbortSignal,
): Promise<PortalUserView> {
  const res = await apiFetch<PortalUserView | PortalAuthSession>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/auth/me`,
    { method: "GET", signal, ...customerAuth(slug) },
  );
  return "user" in res && res.user ? res.user : (res as PortalUserView);
}

export function listCustomerTickets(slug: string): Promise<CmsTicketRecord[]> {
  return apiFetch<CmsTicketRecord[]>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/ops/customers/me/tickets`,
    { method: "GET", ...customerAuth(slug) },
  );
}

export function createStoreTicket(
  slug: string,
  req: {
    subject: string;
    body: string;
    order_id?: string;
    priority?: "low" | "normal" | "high" | "urgent";
  },
): Promise<CmsTicketRecord> {
  return apiFetch<CmsTicketRecord>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/ops/tickets`,
    {
      method: "POST",
      body: JSON.stringify(req),
      ...customerAuth(slug),
    },
  );
}

export function replyStoreTicket(
  slug: string,
  ticketId: string,
  body: string,
): Promise<CmsTicketRecord> {
  return apiFetch<CmsTicketRecord>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/ops/tickets/${encodeURIComponent(ticketId)}/messages`,
    {
      method: "POST",
      body: JSON.stringify({ body, is_internal: false }),
      ...customerAuth(slug),
    },
  );
}
