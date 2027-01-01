// [LAYER: UI]
import type {
  InferenceTierKind,
  IssuedScopedTokenResponse,
  PlatformAuthSession,
  PlatformPrincipal,
  PlatformRoleInfo,
  PlatformSessionStatusResponse,
  PlatformSettings,
  ScopedTokenSummary,
  TenantStoreSetupRequest,
} from "../types/galx.ts";
import { BoundedTtlCache, SingleFlightSlot } from "../lib/bounded-cache.ts";
import { sanitizeReturnTo } from "../lib/onboarding.ts";
import { onCacheInvalidation } from "./cache-bus.ts";
import { apiFetch, resolveBackendPath } from "./http.ts";

type AuthConn = Pick<PlatformSettings, "apiBaseUrl" | "bearerToken">;

const PLATFORM_ROLES_TTL_MS = 60_000;
const AUTH_PUBLIC_CONFIG_TTL_MS = 300_000;
const platformRolesCache = new BoundedTtlCache<PlatformRoleInfo[]>({
  maxEntries: 8,
  ttlMs: PLATFORM_ROLES_TTL_MS,
  browserOnly: true,
});

function invalidatePlatformRolesCache(): void {
  platformRolesCache.clear();
}

onCacheInvalidation("session", () => invalidatePlatformRolesCache());

const platformLogoutSlot = new SingleFlightSlot<void>();

async function awaitPendingPlatformLogout(): Promise<void> {
  await platformLogoutSlot.awaitPending();
}

interface TurnstileConfig {
  enabled: boolean;
  site_key: string | null;
}

const turnstileConfigCache = new BoundedTtlCache<TurnstileConfig>({
  maxEntries: 2,
  ttlMs: AUTH_PUBLIC_CONFIG_TTL_MS,
  browserOnly: false,
});

export function invalidateTurnstileConfigCache(): void {
  turnstileConfigCache.clear();
}

export async function getTurnstileConfig(settings?: AuthConn): Promise<TurnstileConfig> {
  const viteSiteKey = (
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_TURNSTILE_SITE_KEY ?? ""
  ).trim();
  const cached = turnstileConfigCache.get("default");
  if (cached) {
    return cached;
  }
  return turnstileConfigCache.coalesce("default", "getTurnstileConfig", async () => {
    const startEpoch = turnstileConfigCache.captureEpoch();
    try {
      const cfg = await apiFetch<TurnstileConfig>("/v1/auth/turnstile", {
        method: "GET",
        requireAuth: false,
        settings,
      });
      const resolved: TurnstileConfig = {
        enabled: Boolean(cfg?.enabled) || Boolean(viteSiteKey),
        site_key: cfg?.site_key?.trim() || viteSiteKey || null,
      };
      turnstileConfigCache.setIfEpoch(startEpoch, "default", resolved);
      return resolved;
    } catch {
      return {
        enabled: Boolean(viteSiteKey),
        site_key: viteSiteKey || null,
      };
    }
  });
}

interface GoogleOAuthConfig {
  configured: boolean;
}

const googleOAuthConfigCache = new BoundedTtlCache<GoogleOAuthConfig>({
  maxEntries: 2,
  ttlMs: AUTH_PUBLIC_CONFIG_TTL_MS,
  browserOnly: false,
});

export function invalidateGoogleOAuthConfigCache(): void {
  googleOAuthConfigCache.clear();
}

export async function getGoogleOAuthConfig(settings?: AuthConn): Promise<GoogleOAuthConfig> {
  const cached = googleOAuthConfigCache.get("default");
  if (cached) {
    return cached;
  }
  return googleOAuthConfigCache.coalesce("default", "getGoogleOAuthConfig", async () => {
    const startEpoch = googleOAuthConfigCache.captureEpoch();
    try {
      const cfg = await apiFetch<GoogleOAuthConfig>("/v1/auth/google/config", {
        method: "GET",
        requireAuth: false,
        settings,
      });
      const resolved: GoogleOAuthConfig = { configured: Boolean(cfg?.configured) };
      googleOAuthConfigCache.setIfEpoch(startEpoch, "default", resolved);
      return resolved;
    } catch {
      return { configured: false };
    }
  });
}

export function buildGoogleOAuthStartUrl(
  opts: { returnTo?: string; mode?: "login" | "signup" } = {},
  settings?: Pick<PlatformSettings, "apiBaseUrl">,
): string {
  const basePath = resolveBackendPath("/v1/auth/google/start", settings?.apiBaseUrl);
  const returnTo = sanitizeReturnTo(opts.returnTo, "/console");
  const mode = opts.mode === "signup" ? "signup" : "login";
  const params = new URLSearchParams({
    return_to: returnTo,
    mode,
  });
  return `${basePath}?${params.toString()}`;
}

export async function signupPlatformAccount(
  req: {
    email: string;
    display_name: string;
    password: string;
    workspace_name?: string;
    plan_tier?: InferenceTierKind;
    initial_store?: TenantStoreSetupRequest;
    turnstile_token?: string;
    attribution?: {
      ref_code?: string;
      utm_source?: string;
      utm_medium?: string;
      utm_campaign?: string;
      utm_content?: string;
      utm_term?: string;
      inspired_by?: string;
    };
  },
  settings?: AuthConn,
): Promise<PlatformAuthSession> {
  await awaitPendingPlatformLogout();
  const res = await apiFetch<PlatformAuthSession>("/v1/auth/signup", {
    method: "POST",
    body: JSON.stringify(req),
    requireAuth: false,
    settings,
  });
  invalidatePlatformRolesCache();
  return res;
}

interface LoginMfaChallengeResponse {
  mfa_required: true;
  challenge_token: string;
  methods: string[];
  email_sent: boolean;
  message: string;
}

type LoginPlatformResult = PlatformAuthSession | LoginMfaChallengeResponse;

export function isLoginMfaChallenge(
  res: LoginPlatformResult,
): res is LoginMfaChallengeResponse {
  return "mfa_required" in res && res.mfa_required === true;
}

export async function loginPlatformAccount(
  req: { email: string; password: string; tenant_id?: string; turnstile_token?: string },
  settings?: AuthConn,
): Promise<LoginPlatformResult> {
  await awaitPendingPlatformLogout();
  const res = await apiFetch<LoginPlatformResult>("/v1/auth/login", {
    method: "POST",
    body: JSON.stringify(req),
    requireAuth: false,
    settings,
  });
  invalidatePlatformRolesCache();
  return res;
}

interface ForgotPasswordResponse {
  status: string;
  message: string;
  dev_reset_token?: string;
}

interface ResetPasswordResponse {
  status: string;
  email: string;
  message: string;
}

export function requestPlatformPasswordReset(
  req: { email: string; turnstile_token?: string },
  settings?: AuthConn,
): Promise<ForgotPasswordResponse> {
  return apiFetch<ForgotPasswordResponse>("/v1/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify(req),
    requireAuth: false,
    settings,
  });
}

export function confirmPlatformPasswordReset(
  req: { token: string; new_password: string; mfa_code?: string },
  settings?: AuthConn,
): Promise<ResetPasswordResponse> {
  return apiFetch<ResetPasswordResponse>("/v1/auth/reset-password", {
    method: "POST",
    body: JSON.stringify(req),
    requireAuth: false,
    settings,
  });
}

export function sendResetPassword2FAEmail(
  token: string,
  settings?: AuthConn,
): Promise<{ status: string; email_sent: boolean; message: string }> {
  return apiFetch<{ status: string; email_sent: boolean; message: string }>(
    "/v1/auth/reset-password/send-2fa-email",
    {
      method: "POST",
      body: JSON.stringify({ token }),
      requireAuth: false,
      settings,
    },
  );
}

export function verifyLogin2FA(
  req: { challenge_token: string; code: string },
  settings?: AuthConn,
): Promise<PlatformAuthSession> {
  return apiFetch<PlatformAuthSession>("/v1/auth/2fa/verify-login", {
    method: "POST",
    body: JSON.stringify(req),
    requireAuth: false,
    settings,
  });
}

export function resendLogin2FAEmail(
  challenge_token: string,
  settings?: AuthConn,
): Promise<{ status: string; message: string }> {
  return apiFetch<{ status: string; message: string }>("/v1/auth/2fa/resend-login-email", {
    method: "POST",
    body: JSON.stringify({ challenge_token }),
    requireAuth: false,
    settings,
  });
}

export interface TwoFactorStatusResponse {
  totp_enabled: boolean;
  email_2fa_enabled: boolean;
  mfa_enabled: boolean;
  recovery_codes_remaining: number;
  updated_at: string | null;
}

export interface TotpSetupResponse {
  secret: string;
  otpauth_uri: string;
  issuer: string;
  account_email: string;
}

export function get2FAStatus(settings?: AuthConn): Promise<TwoFactorStatusResponse> {
  return apiFetch<TwoFactorStatusResponse>("/v1/auth/2fa/status", {
    method: "GET",
    settings,
  });
}

export function setupTotp2FA(settings?: AuthConn): Promise<TotpSetupResponse> {
  return apiFetch<TotpSetupResponse>("/v1/auth/2fa/totp/setup", {
    method: "POST",
    body: JSON.stringify({}),
    settings,
  });
}

export function confirmTotp2FA(
  code: string,
  settings?: AuthConn,
): Promise<{ status: string; totp_enabled: boolean; recovery_codes: string[] }> {
  return apiFetch<{ status: string; totp_enabled: boolean; recovery_codes: string[] }>(
    "/v1/auth/2fa/totp/confirm",
    {
      method: "POST",
      body: JSON.stringify({ code }),
      settings,
    },
  );
}

export function toggleEmail2FA(
  enabled: boolean,
  password: string,
  settings?: AuthConn,
): Promise<{ status: string; email_2fa_enabled: boolean; recovery_codes?: string[] }> {
  return apiFetch<{ status: string; email_2fa_enabled: boolean; recovery_codes?: string[] }>(
    "/v1/auth/2fa/email/toggle",
    {
      method: "POST",
      body: JSON.stringify({ enabled, password }),
      settings,
    },
  );
}

export function regenerateRecoveryCodes(
  password: string,
  settings?: AuthConn,
): Promise<{ status: string; recovery_codes: string[] }> {
  return apiFetch<{ status: string; recovery_codes: string[] }>(
    "/v1/auth/2fa/recovery-codes/regenerate",
    {
      method: "POST",
      body: JSON.stringify({ password }),
      settings,
    },
  );
}

export function disable2FA(
  password: string,
  code?: string,
  settings?: AuthConn,
): Promise<{ status: string; totp_enabled: boolean; email_2fa_enabled: boolean }> {
  return apiFetch<{ status: string; totp_enabled: boolean; email_2fa_enabled: boolean }>(
    "/v1/auth/2fa/disable",
    {
      method: "POST",
      body: JSON.stringify({ password, code: code || undefined }),
      settings,
    },
  );
}

export function logoutPlatformAccount(settings?: AuthConn): Promise<void> {
  const op = (async () => {
    try {
      await apiFetch<unknown>("/v1/auth/logout", {
        method: "POST",
        body: JSON.stringify({}),
        settings,
      });
    } finally {
      invalidatePlatformRolesCache();
    }
  })();
  return platformLogoutSlot.track(op);
}

export function getPlatformMe(settings?: AuthConn): Promise<PlatformPrincipal> {
  return apiFetch<PlatformPrincipal>("/v1/auth/me", { method: "GET", settings });
}

export function getPlatformSession(settings?: AuthConn): Promise<PlatformSessionStatusResponse> {
  const hasBearer = Boolean(settings?.bearerToken?.trim());
  return apiFetch<PlatformSessionStatusResponse>("/v1/auth/session", {
    method: "GET",
    requireAuth: hasBearer,
    settings,
  });
}

export async function switchPlatformWorkspace(
  tenantId: string,
  settings?: AuthConn,
): Promise<PlatformAuthSession> {
  await awaitPendingPlatformLogout();
  const res = await apiFetch<PlatformAuthSession>("/v1/auth/switch-workspace", {
    method: "POST",
    body: JSON.stringify({ tenant_id: tenantId }),
    settings,
  });
  invalidatePlatformRolesCache();
  return res;
}

export async function listPlatformRoles(settings?: AuthConn): Promise<PlatformRoleInfo[]> {
  const cacheKey = `${(settings?.apiBaseUrl ?? "").trim()}::${(settings?.bearerToken ?? "").trim()}`;
  return platformRolesCache.getOrLoad(cacheKey, "listPlatformRoles", () =>
    apiFetch<PlatformRoleInfo[]>("/v1/auth/roles", {
      method: "GET",
      settings,
    }),
  );
}

export function listScopedTokens(settings?: AuthConn): Promise<ScopedTokenSummary[]> {
  return apiFetch<ScopedTokenSummary[]>("/v1/auth/tokens", { method: "GET", settings });
}

export function createScopedToken(
  req: {
    label: string;
    role_id: string;
    scopes_override?: string[];
    expires_in_hours?: number;
  },
  settings?: AuthConn,
): Promise<IssuedScopedTokenResponse> {
  return apiFetch<IssuedScopedTokenResponse>("/v1/auth/tokens", {
    method: "POST",
    body: JSON.stringify(req),
    settings,
  });
}

export function revokeScopedToken(
  tokenId: string,
  settings?: AuthConn,
): Promise<{ revoked: boolean; token_id: string }> {
  return apiFetch<{ revoked: boolean; token_id: string }>("/v1/auth/tokens/revoke", {
    method: "POST",
    body: JSON.stringify({ token_id: tokenId }),
    settings,
  });
}
