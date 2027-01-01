// [LAYER: UI]
import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRequiredContext } from "./react-context";
import {
  getPlatformMe,
  getPlatformSession,
  logoutPlatformAccount,
  switchPlatformWorkspace,
} from "@/api/auth";
import { clearAllClientSessionCaches } from "@/api/cache-bus";
import { ApiError, SESSION_EXPIRED_EVENT, clearInflightGets } from "@/api/http";
import type {
  AdminSessionResponse,
  CmsAppRecord,
  IntendedUpgradePlan,
  PlatformAuthSession,
  PlatformPrincipal,
  PlatformSettings,
  PlatformWorkspaceSummary,
  SubscribeTierRequest,
  SubscribeTierResponse,
  TenantStoreSetupRequest,
  TenantStoreSetupResult,
} from "@/types/galx";
import {
  clearCachedStores,
  loadCachedStoresForTenant,
  saveCachedStoresForTenant,
} from "./stores-session-cache";
import {
  clearAllConsolePortalTokens,
  clearConsolePortalToken,
  clearSessionSettings,
  loadSettings,
  saveConsolePortalToken,
  saveSettings,
  SETTINGS_STORAGE_KEY,
} from "./storage";

interface EstablishSessionOptions {
  apiBaseUrlOverride?: string;
  intendedPlan?: IntendedUpgradePlan | null;
}

interface AuthContextValue {
  settings: PlatformSettings;
  principal: PlatformPrincipal | null;
  workspaces: PlatformWorkspaceSummary[];
  authChecked: boolean;
  connectionDegraded: boolean;
  sessionExpired: boolean;
  stores: CmsAppRecord[];
  activeStore: CmsAppRecord | null;
  activeSlug: string;
  storesLoading: boolean;
  storesLoaded: boolean;
  storesError: string | null;
  updateSettings: (patch: Partial<PlatformSettings>) => void;
  refreshSession: (overrideSettings?: PlatformSettings) => Promise<PlatformPrincipal | null>;
  refreshStores: (overrideSettings?: PlatformSettings) => Promise<CmsAppRecord[]>;
  ensureStoresLoaded: (overrideSettings?: PlatformSettings) => Promise<CmsAppRecord[]>;
  upsertStore: (updated: CmsAppRecord) => void;
  establishSession: (
    session: PlatformAuthSession,
    options?: string | EstablishSessionOptions,
  ) => Promise<PlatformPrincipal>;
  connectWithToken: (token: string, apiBaseUrl?: string) => Promise<PlatformPrincipal>;
  switchWorkspace: (tenantId: string) => Promise<PlatformPrincipal>;
  selectStore: (slugOrId: string) => void;
  createNewStore: (name: string, description: string) => Promise<CmsAppRecord>;
  setupNewStore: (req: TenantStoreSetupRequest) => Promise<TenantStoreSetupResult>;
  activateTierSubscription: (req: SubscribeTierRequest) => Promise<SubscribeTierResponse>;
  syncVerifiedAdminSession: (session: AdminSessionResponse) => void;
  removeStore: (appId: string) => Promise<void>;
  clearSessionExpired: () => void;
  clearIntendedPlan: () => void;
  signOut: () => Promise<void>;
}

const loadConsoleApi = () => import("@/api/console");
const loadBillingApi = () => import("@/api/billing");

const AuthContext = createContext<AuthContextValue | null>(null);

function hasLocalAuthHint(s: Pick<PlatformSettings, "bearerToken" | "sessionActive">): boolean {
  return Boolean(s.sessionActive || s.bearerToken.trim());
}

function buildSessionKey(s: Pick<PlatformSettings, "apiBaseUrl" | "bearerToken" | "tenantId" | "sessionActive">): string {
  return `${s.apiBaseUrl}::${s.sessionActive ? "cookie" : ""}::${s.bearerToken}::${s.tenantId}`;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<PlatformSettings>(() => loadSettings());
  const settingsRef = useRef<PlatformSettings>(settings);
  settingsRef.current = settings;
  const skipAutoRefreshKeyRef = useRef<string | null>(null);
  const lastAuthenticatedAtRef = useRef<number>(0);
  const authEpochRef = useRef<number>(0);
  const pendingLogoutRef = useRef<Promise<void> | null>(null);

  const [principal, setPrincipal] = useState<PlatformPrincipal | null>(null);
  const [workspaces, setWorkspaces] = useState<PlatformWorkspaceSummary[]>([]);
  const [authChecked, setAuthChecked] = useState(false);
  const [connectionDegraded, setConnectionDegraded] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);

  const [stores, setStores] = useState<CmsAppRecord[]>([]);
  const storesRef = useRef<CmsAppRecord[]>(stores);
  storesRef.current = stores;
  const principalRef = useRef<PlatformPrincipal | null>(principal);
  principalRef.current = principal;
  const storesLoadedRef = useRef(false);
  const [storesLoaded, setStoresLoaded] = useState(false);
  const storesPromiseRef = useRef<Promise<CmsAppRecord[]> | null>(null);
  const lastSessionKeyRef = useRef("");
  const [storesLoading, setStoresLoading] = useState(false);
  const [storesError, setStoresError] = useState<string | null>(null);

  const markStoresLoaded = useCallback((loaded: boolean) => {
    storesLoadedRef.current = loaded;
    setStoresLoaded(loaded);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", settings.themeMode === "dark");
  }, [settings.themeMode]);

  const updateSettings = useCallback((patch: Partial<PlatformSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      settingsRef.current = next;
      saveSettings(next);
      return next;
    });
  }, []);

  const clearSessionExpired = useCallback(() => {
    setSessionExpired(false);
  }, []);

  const clearIntendedPlan = useCallback(() => {
    updateSettings({ intendedPlan: null });
  }, [updateSettings]);

  const refreshStores = useCallback(
    async (
      overrideSettings?: PlatformSettings,
      opts?: { silent?: boolean },
    ) => {
      const active = overrideSettings ?? settingsRef.current;
      const epoch = authEpochRef.current;
      if (!hasLocalAuthHint(active) && !principalRef.current) {
        markStoresLoaded(false);
        storesPromiseRef.current = null;
        setStores([]);
        return [];
      }
      const isSilent = Boolean(opts?.silent && storesLoadedRef.current);
      if (!isSilent) {
        setStoresLoading(true);
      }
      setStoresError(null);
      let reqPromise: Promise<CmsAppRecord[]> | null = null;
      reqPromise = (async () => {
        try {
          const { listStores } = await loadConsoleApi();
          let list: CmsAppRecord[];
          try {
            list = await listStores(active);
          } catch (firstErr) {
            const isTransientAbort =
              firstErr instanceof DOMException &&
              (firstErr.name === "TimeoutError" || firstErr.name === "AbortError");
            if (!isTransientAbort || epoch !== authEpochRef.current) {
              throw firstErr;
            }
            list = await listStores(active);
          }
          if (epoch !== authEpochRef.current) return storesRef.current;
          setStoresError(null);
          markStoresLoaded(true);
          setStores(list);
          const tid = active.tenantId || principalRef.current?.tenant_id || "";
          if (tid) {
            saveCachedStoresForTenant(tid, list);
          }
          return list;
        } catch (err) {
          if (epoch === authEpochRef.current && !isSilent) {
            markStoresLoaded(false);
            setStoresError(
              err instanceof Error && err.message.trim()
                ? err.message
                : "Failed to load stores",
            );
            setStores((prev) => prev);
          }
          return storesRef.current;
        } finally {
          if (storesPromiseRef.current === reqPromise) {
            storesPromiseRef.current = null;
          }
          if (epoch === authEpochRef.current && !isSilent) {
            setStoresLoading(false);
          }
        }
      })();
      storesPromiseRef.current = reqPromise;
      return reqPromise;
    },
    [markStoresLoaded],
  );

  const ensureStoresLoaded = useCallback(
    async (overrideSettings?: PlatformSettings): Promise<CmsAppRecord[]> => {
      const active = overrideSettings ?? settingsRef.current;
      if (!hasLocalAuthHint(active) && !principalRef.current) {
        return [];
      }
      if (storesLoadedRef.current) {
        return storesRef.current;
      }
      if (storesPromiseRef.current) {
        return storesPromiseRef.current;
      }
      return refreshStores(overrideSettings);
    },
    [refreshStores],
  );

  const upsertStore = useCallback((updated: CmsAppRecord) => {
    setStores((prev) => {
      const idx = prev.findIndex((s) => s.app_id === updated.app_id);
      const next =
        idx === -1
          ? [updated, ...prev]
          : (() => {
              const copy = prev.slice();
              copy[idx] = updated;
              return copy;
            })();
      storesRef.current = next;
      const tid = updated.tenant_id || settingsRef.current.tenantId;
      if (tid) saveCachedStoresForTenant(tid, next);
      return next;
    });
  }, []);

  const refreshSession = useCallback(
    async (overrideSettings?: PlatformSettings): Promise<PlatformPrincipal | null> => {
      const epoch = authEpochRef.current;
      const active = overrideSettings ?? settingsRef.current;
      const hadAuth = hasLocalAuthHint(active);
      const sessionKey = buildSessionKey(active);
      if (sessionKey !== lastSessionKeyRef.current) {
        lastSessionKeyRef.current = sessionKey;
        markStoresLoaded(false);
        storesPromiseRef.current = null;
        if (!hadAuth) {
          setStores([]);
        }
      }

      const pathname = typeof window !== "undefined" ? window.location.pathname : "";
      const isPublicRoute =
        pathname === "/" ||
        pathname === "/terms" ||
        pathname === "/privacy" ||
        pathname === "/pricing" ||
        pathname === "/setup" ||
        pathname.startsWith("/setup/") ||
        pathname === "/open-source" ||
        pathname.startsWith("/open-source/") ||
        pathname === "/cloud" ||
        pathname.startsWith("/cloud/") ||
        pathname === "/playground" ||
        pathname.startsWith("/playground/") ||
        pathname === "/extend" ||
        pathname.startsWith("/extend/") ||
        pathname === "/showcase" ||
        pathname.startsWith("/showcase/") ||
        pathname === "/discover" ||
        pathname.startsWith("/discover/") ||
        pathname.startsWith("/store/") ||
        pathname.startsWith("/blog") ||
        pathname.startsWith("/alternatives") ||
        pathname.startsWith("/solutions") ||
        pathname.startsWith("/tools") ||
        pathname.startsWith("/migrate") ||
        pathname.startsWith("/glossary") ||
        pathname.startsWith("/play") ||
        pathname.startsWith("/templates") ||
        pathname.startsWith("/benchmarks") ||
        pathname.startsWith("/compare") ||
        pathname.startsWith("/sell") ||
        pathname.startsWith("/countries") ||
        pathname.startsWith("/engines") ||
        pathname.startsWith("/versus");

      // Anonymous visitors on public marketing / discover / storefront routes with no
      // local session hint skip the eager /v1/auth/session roundtrip completely.
      if (!hadAuth && isPublicRoute && !overrideSettings) {
        setPrincipal(null);
        setWorkspaces([]);
        setStores([]);
        markStoresLoaded(false);
        setConnectionDegraded(false);
        setAuthChecked(true);
        return null;
      }

      // Parallelize /v1/auth/session and /v1/cms/apps at t=0 when returning to console/onboarding
      // with a valid local auth hint, cutting the cold-tab boot waterfall by 1 full RTT.
      let eagerStoresStartedForTenant: string | null = null;
      if (hadAuth && !isPublicRoute) {
        const hintTid = (active.tenantId || "").trim();
        const cached = hintTid ? loadCachedStoresForTenant(hintTid) : null;
        if (cached && cached.length > 0) {
          setStores(cached);
          storesRef.current = cached;
          markStoresLoaded(true);
          setStoresError(null);
        }
        eagerStoresStartedForTenant = hintTid || "__unknown__";
        void refreshStores(active, { silent: Boolean(cached && cached.length > 0) });
      }

      try {
        const status = await getPlatformSession(active);
        if (epoch !== authEpochRef.current) return null;
        setConnectionDegraded(false);

        if (!status.authenticated || !status.principal) {
          if (hadAuth) {
            setSessionExpired(true);
            clearInflightGets();
            clearAllClientSessionCaches();
            const cleared = clearSessionSettings();
            settingsRef.current = cleared;
            setSettings(cleared);
          }
          lastSessionKeyRef.current = "";
          markStoresLoaded(false);
          storesPromiseRef.current = null;
          setPrincipal(null);
          setWorkspaces([]);
          setStores([]);
          return null;
        }

        const me = status.principal;
        setSessionExpired(false);
        setPrincipal(me);
        setWorkspaces(status.workspaces ?? []);

        const prevTid = (active.tenantId || "").trim();
        const nextTid = (me.tenant_id || active.tenantId || "").trim();
        const tenantSwitched = Boolean(prevTid && nextTid && prevTid !== nextTid);
        if (tenantSwitched) {
          clearInflightGets();
          clearAllClientSessionCaches();
          markStoresLoaded(false);
          storesPromiseRef.current = null;
          setStores([]);
        }

        const hydratedSettings: PlatformSettings = {
          ...active,
          sessionActive: true,
          tenantId: nextTid,
        };
        if (
          hydratedSettings.sessionActive !== active.sessionActive ||
          hydratedSettings.tenantId !== active.tenantId
        ) {
          skipAutoRefreshKeyRef.current = buildSessionKey(hydratedSettings);
          saveSettings(hydratedSettings);
          settingsRef.current = hydratedSettings;
          setSettings(hydratedSettings);
        }

        if (!isPublicRoute) {
          const alreadyPrefetchedThisTenant =
            !tenantSwitched &&
            eagerStoresStartedForTenant !== null &&
            (eagerStoresStartedForTenant === nextTid ||
              eagerStoresStartedForTenant === "__unknown__");
          if (!alreadyPrefetchedThisTenant) {
            const cached = loadCachedStoresForTenant(me.tenant_id);
            if (cached && cached.length > 0) {
              setStores(cached);
              markStoresLoaded(true);
              setStoresError(null);
              setAuthChecked(true);
              void refreshStores(hydratedSettings, { silent: true });
            } else {
              setAuthChecked(true);
              void refreshStores(hydratedSettings);
            }
          } else {
            setAuthChecked(true);
          }
        }
        return me;
      } catch (err) {
        if (
          epoch !== authEpochRef.current ||
          (err instanceof DOMException && err.name === "AbortError") ||
          (typeof err === "object" && err !== null && (err as { name?: string }).name === "AbortError")
        ) {
          return null;
        }
        // Fallback if talking to an older backend that lacks /v1/auth/session
        if (err instanceof ApiError && err.status === 404 && active.bearerToken.trim()) {
          try {
            const me = await getPlatformMe(active);
            if (epoch !== authEpochRef.current) return null;
            setConnectionDegraded(false);
            setPrincipal(me);
            await refreshStores(active);
            return me;
          } catch {
            // fall through to degraded / signed out handling
          }
        }
        if (epoch !== authEpochRef.current) return null;
        if (err instanceof ApiError && err.status === 401) {
          if (hadAuth) {
            setSessionExpired(true);
            clearInflightGets();
            clearAllClientSessionCaches();
            const cleared = clearSessionSettings();
            settingsRef.current = cleared;
            setSettings(cleared);
          }
          setPrincipal(null);
          setWorkspaces([]);
          setStores([]);
          return null;
        }
        if (hadAuth) {
          setConnectionDegraded(true);
        } else {
          setPrincipal(null);
          setWorkspaces([]);
          setStores([]);
        }
        return null;
      } finally {
        if (epoch === authEpochRef.current) {
          setAuthChecked(true);
        }
      }
    },
    [refreshStores],
  );

  useEffect(() => {
    const currentKey = buildSessionKey(settings);
    if (skipAutoRefreshKeyRef.current && currentKey === skipAutoRefreshKeyRef.current) {
      skipAutoRefreshKeyRef.current = null;
      return;
    }
    void refreshSession();
  }, [settings.bearerToken, settings.apiBaseUrl, settings.sessionActive, settings.tenantId, refreshSession]);

  // Cross-tab authentication synchronization
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (event: StorageEvent) => {
      if (event.key !== SETTINGS_STORAGE_KEY) return;
      const next = loadSettings();
      const prev = settingsRef.current;
      const sameAuthState =
        next.sessionActive === prev.sessionActive &&
        next.bearerToken === prev.bearerToken &&
        next.tenantId === prev.tenantId &&
        next.activeStoreSlug === prev.activeStoreSlug &&
        next.apiBaseUrl === prev.apiBaseUrl;
      if (sameAuthState) {
        setSettings(next);
        settingsRef.current = next;
        return;
      }
      settingsRef.current = next;
      setSettings(next);
      authEpochRef.current += 1;
      clearInflightGets();
      clearAllClientSessionCaches();
      if (!hasLocalAuthHint(next)) {
        lastSessionKeyRef.current = "";
        markStoresLoaded(false);
        storesPromiseRef.current = null;
        setPrincipal(null);
        setWorkspaces([]);
        setStores([]);
        setConnectionDegraded(false);
      } else {
        void refreshSession(next);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [refreshSession]);

  // Global 401 session expiry listener
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onExpired = () => {
      if (Date.now() - lastAuthenticatedAtRef.current < 2000) return;
      if (!hasLocalAuthHint(settingsRef.current)) return;
      authEpochRef.current += 1;
      clearInflightGets();
      clearAllClientSessionCaches();
      const cleared = clearSessionSettings();
      settingsRef.current = cleared;
      skipAutoRefreshKeyRef.current = buildSessionKey(cleared);
      lastSessionKeyRef.current = "";
      markStoresLoaded(false);
      storesPromiseRef.current = null;
      setSettings(cleared);
      setPrincipal(null);
      setWorkspaces([]);
      setStores([]);
      setSessionExpired(true);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  const establishSession = useCallback(
    async (
      session: PlatformAuthSession,
      options?: string | EstablishSessionOptions,
    ): Promise<PlatformPrincipal> => {
      if (pendingLogoutRef.current) {
        await pendingLogoutRef.current.catch(() => undefined);
      }
      const normalizedOpts: EstablishSessionOptions =
        typeof options === "string" ? { apiBaseUrlOverride: options } : (options ?? {});
      const current = settingsRef.current;
      const nextSlug =
        session.initial_store?.published?.slug || session.initial_store?.app_id || "";
      const nextIntendedPlan =
        normalizedOpts.intendedPlan !== undefined
          ? normalizedOpts.intendedPlan
          : current.intendedPlan ?? null;
      const nextSettings: PlatformSettings = {
        ...current,
        ...(normalizedOpts.apiBaseUrlOverride !== undefined
          ? { apiBaseUrl: normalizedOpts.apiBaseUrlOverride.trim().replace(/\/+$/, "") }
          : {}),
        // Interactive browser sessions rely on the server-issued HttpOnly cookie; never persist bearer secrets.
        bearerToken: "",
        sessionActive: true,
        tenantId: session.tenant_id,
        activeStoreSlug: nextSlug,
        intendedPlan: nextIntendedPlan,
      };
      const epoch = ++authEpochRef.current;
      clearInflightGets();
      clearAllClientSessionCaches();
      clearAllConsolePortalTokens();
      if (session.initial_store && session.owner_portal_token) {
        saveConsolePortalToken(session.initial_store.app_id, session.owner_portal_token);
      }
      saveSettings(nextSettings);
      settingsRef.current = nextSettings;
      lastAuthenticatedAtRef.current = Date.now();
      skipAutoRefreshKeyRef.current = buildSessionKey(nextSettings);
      lastSessionKeyRef.current = buildSessionKey(nextSettings);

      const nextPrincipal: PlatformPrincipal = {
        tenant_id: session.tenant_id,
        account_id: session.account_id,
        email: session.email,
        display_name: session.display_name,
        role_id: session.role_id,
        permissions: session.permissions,
        is_platform_admin: Boolean(session.is_platform_admin),
        platform_role: session.platform_role ?? null,
        plan_tier: session.plan_tier,
        subscription_status: session.subscription_status,
        tier_subscribed: session.tier_subscribed,
        token_id: session.token_id,
      };
      setConnectionDegraded(false);
      setSessionExpired(false);
      setStoresLoading(false);
      setStoresError(null);
      setPrincipal(nextPrincipal);
      setAuthChecked(true);
      if (session.initial_store) {
        saveCachedStoresForTenant(session.tenant_id, [session.initial_store]);
        markStoresLoaded(true);
        setStores([session.initial_store]);
      } else {
        const cached = loadCachedStoresForTenant(session.tenant_id);
        if (cached && cached.length > 0) {
          markStoresLoaded(true);
          setStores(cached);
        } else {
          markStoresLoaded(false);
          setStores([]);
        }
      }
      setSettings(nextSettings);
      if (!session.initial_store) {
        const hadCached = Boolean(loadCachedStoresForTenant(session.tenant_id)?.length);
        void refreshStores(nextSettings, { silent: hadCached });
      }
      // Hydrate workspace list in the background for the store switcher.
      void getPlatformSession(nextSettings)
        .then((status) => {
          if (epoch === authEpochRef.current && status.workspaces) {
            setWorkspaces(status.workspaces);
          }
        })
        .catch(() => {
          // non-fatal
        });
      return nextPrincipal;
    },
    [refreshStores],
  );

  const connectWithToken = useCallback(
    async (token: string, apiBaseUrl?: string): Promise<PlatformPrincipal> => {
      if (pendingLogoutRef.current) {
        await pendingLogoutRef.current.catch(() => undefined);
      }
      const startEpoch = authEpochRef.current;
      const cleanToken = token.trim();
      const resolvedBase =
        apiBaseUrl !== undefined
          ? apiBaseUrl.trim().replace(/\/+$/, "")
          : settingsRef.current.apiBaseUrl;
      const me = await getPlatformMe({
        apiBaseUrl: resolvedBase,
        bearerToken: cleanToken,
      });
      if (startEpoch !== authEpochRef.current) return me;
      authEpochRef.current += 1;
      const nextSettings: PlatformSettings = {
        ...settingsRef.current,
        apiBaseUrl: resolvedBase,
        bearerToken: cleanToken,
        sessionActive: true,
        tenantId: me.tenant_id,
        activeStoreSlug: "",
      };
      clearInflightGets();
      clearAllClientSessionCaches();
      clearAllConsolePortalTokens();
      saveSettings(nextSettings);
      settingsRef.current = nextSettings;
      lastAuthenticatedAtRef.current = Date.now();
      skipAutoRefreshKeyRef.current = buildSessionKey(nextSettings);
      lastSessionKeyRef.current = buildSessionKey(nextSettings);
      setConnectionDegraded(false);
      setSessionExpired(false);
      setStoresLoading(false);
      setStoresError(null);
      setPrincipal(me);
      setAuthChecked(true);
      setSettings(nextSettings);
      void refreshStores(nextSettings);
      return me;
    },
    [refreshStores],
  );

  const switchWorkspace = useCallback(
    async (tenantId: string): Promise<PlatformPrincipal> => {
      if (pendingLogoutRef.current) {
        await pendingLogoutRef.current.catch(() => undefined);
      }
      const startEpoch = ++authEpochRef.current;
      clearInflightGets();
      clearAllClientSessionCaches();
      const session = await switchPlatformWorkspace(tenantId, settingsRef.current);
      if (startEpoch !== authEpochRef.current) {
        throw new DOMException("Aborted workspace switch", "AbortError");
      }
      return establishSession(session, { intendedPlan: null });
    },
    [establishSession],
  );

  const activeStore = useMemo(() => {
    if (stores.length === 0) return null;
    const bySlug = stores.find(
      (s) => s.published?.slug === settings.activeStoreSlug || s.app_id === settings.activeStoreSlug,
    );
    return bySlug ?? stores[0];
  }, [stores, settings.activeStoreSlug]);

  const activeSlug =
    activeStore?.published?.slug ||
    activeStore?.app_id ||
    settings.activeStoreSlug ||
    "";

  const selectStore = useCallback(
    (slugOrId: string) => {
      updateSettings({ activeStoreSlug: slugOrId });
    },
    [updateSettings],
  );

  const createNewStore = useCallback(
    async (name: string, description: string) => {
      const { createStore } = await loadConsoleApi();
      const created = await createStore({ name, description });
      setStores((prev) => {
        const next = [created, ...prev];
        storesRef.current = next;
        const tid = created.tenant_id || settingsRef.current.tenantId;
        if (tid) saveCachedStoresForTenant(tid, next);
        return next;
      });
      updateSettings({ activeStoreSlug: created.published?.slug || created.app_id });
      return created;
    },
    [updateSettings],
  );

  const setupNewStore = useCallback(
    async (req: TenantStoreSetupRequest): Promise<TenantStoreSetupResult> => {
      const { setupTenantStore } = await loadConsoleApi();
      const result = await setupTenantStore(req);
      storesLoadedRef.current = true;
      setStores((prev) => {
        const next = [result.app, ...prev.filter((s) => s.app_id !== result.app.app_id)];
        storesRef.current = next;
        const tid = result.app.tenant_id || settingsRef.current.tenantId;
        if (tid) saveCachedStoresForTenant(tid, next);
        return next;
      });
      updateSettings({
        activeStoreSlug: result.app.published?.slug || result.app.app_id,
      });
      return result;
    },
    [updateSettings],
  );

  const activateTierSubscription = useCallback(
    async (req: SubscribeTierRequest): Promise<SubscribeTierResponse> => {
      const { subscribeToTier } = await loadBillingApi();
      const res = await subscribeToTier(req);
      if (res.activated) {
        setPrincipal((prev) =>
          prev
            ? {
                ...prev,
                plan_tier: res.plan_tier ?? prev.plan_tier,
                subscription_status: res.subscription_status ?? "free",
                tier_subscribed: res.tier_subscribed ?? true,
              }
            : prev,
        );
        updateSettings({ intendedPlan: null });
      }
      return res;
    },
    [updateSettings],
  );

  const syncVerifiedAdminSession = useCallback((session: AdminSessionResponse) => {
    setPrincipal((prev) => {
      if (!prev) return prev;
      const samePerms =
        Array.isArray(prev.permissions) &&
        prev.permissions.length === session.permissions.length &&
        prev.permissions.every((p, idx) => p === session.permissions[idx]);
      if (
        prev.is_platform_admin === session.is_platform_admin &&
        prev.platform_role === session.platform_role &&
        samePerms
      ) {
        return prev;
      }
      return {
        ...prev,
        is_platform_admin: session.is_platform_admin,
        platform_role: session.platform_role,
        permissions: session.permissions,
      };
    });
  }, []);

  const removeStore = useCallback(
    async (appId: string) => {
      const target = stores.find((s) => s.app_id === appId);
      const { deleteStore } = await loadConsoleApi();
      await deleteStore(appId);
      if (target?.published?.slug) {
        clearConsolePortalToken(target.published.slug);
      }
      const remaining = stores.filter((s) => s.app_id !== appId);
      storesRef.current = remaining;
      setStores(remaining);
      const tid = target?.tenant_id || settingsRef.current.tenantId;
      if (tid) saveCachedStoresForTenant(tid, remaining);
      const next = remaining[0];
      updateSettings({
        activeStoreSlug: next ? next.published?.slug || next.app_id : "",
      });
    },
    [stores, updateSettings],
  );

  const signOut = useCallback(async () => {
    const active = settingsRef.current;
    const signOutEpoch = ++authEpochRef.current;
    clearInflightGets();
    clearAllClientSessionCaches();
    clearCachedStores();
    const cleared = clearSessionSettings();
    settingsRef.current = cleared;
    skipAutoRefreshKeyRef.current = buildSessionKey(cleared);
    lastSessionKeyRef.current = "";
    markStoresLoaded(false);
    setStoresLoading(false);
    setStoresError(null);
    storesPromiseRef.current = null;
    setSettings(cleared);
    setPrincipal(null);
    setWorkspaces([]);
    setStores([]);
    setStoresError(null);
    setConnectionDegraded(false);
    setSessionExpired(false);
    let logoutTask: Promise<void> | null = null;
    try {
      if (hasLocalAuthHint(active)) {
        logoutTask = logoutPlatformAccount(active);
        pendingLogoutRef.current = logoutTask;
        await logoutTask;
      }
    } catch {
      // clear local session even if server revoke fails
    } finally {
      if (logoutTask && pendingLogoutRef.current === logoutTask) {
        pendingLogoutRef.current = null;
      }
      if (authEpochRef.current === signOutEpoch) {
        authEpochRef.current += 1;
      }
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      settings,
      principal,
      workspaces,
      authChecked,
      connectionDegraded,
      sessionExpired,
      stores,
      activeStore,
      activeSlug,
      storesLoading,
      storesLoaded,
      storesError,
      updateSettings,
      refreshSession,
      refreshStores,
      ensureStoresLoaded,
      upsertStore,
      establishSession,
      connectWithToken,
      switchWorkspace,
      selectStore,
      createNewStore,
      setupNewStore,
      activateTierSubscription,
      syncVerifiedAdminSession,
      removeStore,
      clearSessionExpired,
      clearIntendedPlan,
      signOut,
    }),
    [
      settings,
      principal,
      workspaces,
      authChecked,
      connectionDegraded,
      sessionExpired,
      stores,
      activeStore,
      activeSlug,
      storesLoading,
      storesLoaded,
      storesError,
      updateSettings,
      refreshSession,
      refreshStores,
      ensureStoresLoaded,
      upsertStore,
      establishSession,
      connectWithToken,
      switchWorkspace,
      selectStore,
      createNewStore,
      setupNewStore,
      activateTierSubscription,
      syncVerifiedAdminSession,
      removeStore,
      clearSessionExpired,
      clearIntendedPlan,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  return useRequiredContext(AuthContext, "useAuth must be used inside AuthProvider");
}
