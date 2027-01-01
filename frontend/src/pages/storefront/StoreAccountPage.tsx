// [LAYER: UI]
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Eye,
  EyeOff,
  MessageSquare,
  Package,
  PackageSearch,
  ShoppingBag,
  User,
} from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { emitCacheInvalidation } from "@/api/cache-bus";
import { invalidatePublicComplianceCache } from "@/api/compliance";
import { ApiError, clearInflightGets } from "@/api/http";
import {
  confirmCustomerPasswordReset,
  getCustomerMe,
  listCustomerOrders,
  loginCustomerAccount,
  logoutCustomerAccount,
  registerCustomerAccount,
  reorderIntoCart,
  requestCustomerPasswordReset,
} from "@/api/storefront";
import { AuthErrorAlert } from "@/components/auth/AuthErrorAlert";
import { PasswordResetPanel } from "@/components/auth/PasswordResetPanel";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input } from "@/components/ui/Input";
import { PasswordStrengthMeter } from "@/components/ui/PasswordStrengthMeter";
import { LoadingState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { TurnstileWidget } from "@/components/ui/TurnstileWidget";
import { useI18n } from "@/i18n/context";
import { useStorefront } from "@/layouts/StorefrontLayout";
import {
  formatRetryCountdown,
  humanizeAuthError,
  type FriendlyAuthError,
} from "@/lib/onboarding";
import { useRetryCountdown } from "@/lib/use-retry-countdown";
import { ROUTES } from "@/lib/routes";
import { formatStatusLabel, statusTone } from "@/lib/status";
import {
  clearStorefrontViewerStorage,
  loadStorefrontToken,
  saveStorefrontToken,
} from "@/lib/storage";
import type { CustomerOrderSummaryRecord, PortalUserView } from "@/types/galx";

export function StoreAccountPage() {
  const { slug, branding, setCartDirect, refreshCart } = useStorefront();
  const { toast } = useToast();
  const { t, formatMoney, formatDate } = useI18n();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const returnTo = useMemo(() => {
    const raw = searchParams.get("returnTo") ?? "";
    return raw.startsWith("/store/") && !raw.startsWith("//") ? raw : "";
  }, [searchParams]);

  const queryTab = searchParams.get("tab");
  const queryMode = searchParams.get("mode");
  const [initialResetToken] = useState<string>(
    () => searchParams.get("token")?.trim() ?? "",
  );
  const [user, setUser] = useState<PortalUserView | null>(null);
  const [checking, setChecking] = useState(() => Boolean(loadStorefrontToken(slug)));
  const [orders, setOrders] = useState<CustomerOrderSummaryRecord[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [reorderingId, setReorderingId] = useState<string | null>(null);
  const [accountTab, setAccountTab] = useState<"overview" | "orders" | "track" | "profile">(
    "overview",
  );
  const [mode, setMode] = useState<"login" | "register" | "reset">(() =>
    queryMode === "reset" || initialResetToken
      ? "reset"
      : queryTab === "register"
        ? "register"
        : "login",
  );

  useEffect(() => {
    if (searchParams.has("token") && typeof window !== "undefined") {
      const cleaned = new URL(window.location.href);
      cleaned.searchParams.delete("token");
      window.history.replaceState(null, "", cleaned.pathname + cleaned.search + cleaned.hash);
    }
  }, [searchParams]);

  useEffect(() => {
    if (queryMode === "reset" || initialResetToken) {
      setMode("reset");
    } else if (queryTab === "register" || queryTab === "login") {
      setMode(queryTab);
    }
  }, [queryMode, initialResetToken, queryTab]);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [lookupOrderId, setLookupOrderId] = useState("");
  const [lookupToken, setLookupToken] = useState("");
  const [authError, setAuthError] = useState<FriendlyAuthError | null>(null);
  const { remainingSecs: cooldownSecs, isCoolingDown, startCooldown, resetCooldown } = useRetryCountdown();
  const [busy, setBusy] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileRequired, setTurnstileRequired] = useState(false);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  useEffect(() => {
    const token = loadStorefrontToken(slug);
    if (!token) {
      setChecking(false);
      return;
    }
    const controller = new AbortController();
    setChecking(true);
    void getCustomerMe(slug, controller.signal)
      .then((me) => {
        if (!controller.signal.aborted) setUser(me);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          saveStorefrontToken(slug, "");
        }
        setUser(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setChecking(false);
      });
    return () => controller.abort();
  }, [slug]);

  useEffect(() => {
    if (!user) {
      setOrders([]);
      return;
    }
    const controller = new AbortController();
    setOrdersLoading(true);
    void listCustomerOrders(slug, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setOrders(list);
      })
      .catch(() => {
        if (!controller.signal.aborted) setOrders([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setOrdersLoading(false);
      });
    return () => controller.abort();
  }, [slug, user]);

  async function handleReorder(orderId: string) {
    setReorderingId(orderId);
    try {
      const nextCart = await reorderIntoCart(slug, orderId);
      setCartDirect(nextCart);
      toast({ kind: "success", title: t("store.ext.cart.addedToCart") });
      navigate(ROUTES.storeCart(slug));
    } catch (err) {
      toast({
        kind: "error",
        title: t("common.errorTitle"),
        description: err instanceof Error ? err.message : t("common.errorTitle"),
      });
    } finally {
      setReorderingId(null);
    }
  }

  async function handleAuth(e: FormEvent) {
    e.preventDefault();
    if (turnstileRequired && !turnstileToken) {
      setAuthError({
        title: "Verification required",
        message: "Please complete the human verification check before continuing.",
        canRetry: true,
      });
      return;
    }
    setBusy(true);
    setAuthError(null);
    try {
      const res =
        mode === "register"
          ? await registerCustomerAccount(slug, {
            email: email.trim(),
            name: name.trim(),
            password,
            ...(turnstileToken ? { turnstile_token: turnstileToken } : {}),
          })
          : await loginCustomerAccount(slug, {
            email: email.trim(),
            password,
            ...(turnstileToken ? { turnstile_token: turnstileToken } : {}),
          });
      saveStorefrontToken(slug, res.token);
      resetCooldown();
      invalidatePublicComplianceCache(slug);
      emitCacheInvalidation("ebooks", slug);
      emitCacheInvalidation("media", slug);
      setUser(res.user);
      await refreshCart();
      toast({
        kind: "success",
        title: `Welcome, ${res.user.display_name || res.user.name || res.user.email}`,
      });
      if (returnTo) {
        navigate(returnTo, { replace: true });
      }
    } catch (err) {
      setTurnstileResetKey((k) => k + 1);
      const rawMsg = err instanceof Error ? err.message : "Authentication failed";
      const friendly = rawMsg.toLowerCase().includes("unauthorized tenant access")
        ? {
          title: "Storefront unavailable",
          message:
            "This storefront is currently unpublished (Draft) or your session is unauthorized. Publish the storefront in Merchant Console first.",
        }
        : humanizeAuthError(err, mode === "register" ? "signup" : "login");
      setAuthError(friendly);
      if (friendly.retryAfterSecs) {
        startCooldown(friendly.retryAfterSecs);
      }
      toast({
        kind: "error",
        title: friendly.title,
        description: friendly.message,
      });
    } finally {
      setBusy(false);
    }
  }

  function handleLookup(e: FormEvent) {
    e.preventDefault();
    if (!lookupOrderId.trim()) return;
    const qs = lookupToken.trim()
      ? `?token=${encodeURIComponent(lookupToken.trim())}`
      : "";
    navigate(`${ROUTES.storeOrderConfirmation(slug, lookupOrderId.trim())}${qs}`);
  }

  const showProfileCard = !user || accountTab === "overview" || accountTab === "profile";
  const showTrackCard = !user || accountTab === "overview" || accountTab === "track";
  const showOrdersCard = Boolean(user) && (accountTab === "overview" || accountTab === "orders");

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {t("store.account.pageTitle")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("store.account.pageDesc")}
        </p>
      </header>

      <section aria-label={t("store.account.customerTitle")} className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {user ? (
          <button
            type="button"
            onClick={() => setAccountTab("orders")}
            className={`flex min-h-[76px] cursor-pointer flex-col justify-between rounded-xl border p-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              accountTab === "orders"
                ? "border-primary bg-primary/5"
                : "border-border bg-card hover:border-primary/40 hover:bg-muted/30"
            }`}
          >
            <Package className="h-5 w-5 text-primary" aria-hidden="true" />
            <div className="mt-2 min-w-0">
              <div className="truncate text-xs font-semibold text-foreground">{t("console.nav.orders")}</div>
              <div className="truncate text-[11px] text-muted-foreground">
                {orders.length}
              </div>
            </div>
          </button>
        ) : (
          <Link
            to={ROUTES.storeProducts(slug)}
            className="flex min-h-[76px] flex-col justify-between rounded-xl border border-border bg-card p-3 transition-colors hover:border-primary/40 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ShoppingBag className="h-5 w-5 text-primary" aria-hidden="true" />
            <div className="mt-2 min-w-0">
              <div className="truncate text-xs font-semibold text-foreground">{t("store.nav.catalog")}</div>
              <div className="truncate text-[11px] text-muted-foreground">{t("store.cart.browseCatalog")}</div>
            </div>
          </Link>
        )}

        <Link
          to={ROUTES.storeTrack(slug)}
          className="flex min-h-[76px] flex-col justify-between rounded-xl border border-border bg-card p-3 transition-colors hover:border-primary/40 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <PackageSearch className="h-5 w-5 text-primary" aria-hidden="true" />
          <div className="mt-2 min-w-0">
            <div className="truncate text-xs font-semibold text-foreground">{t("store.kb.orderLookupBtn")}</div>
            <div className="truncate text-[11px] text-muted-foreground">{t("store.product.trackedShipping")}</div>
          </div>
        </Link>

        <Link
          to={ROUTES.storeMessages(slug)}
          className="flex min-h-[76px] flex-col justify-between rounded-xl border border-border bg-card p-3 transition-colors hover:border-primary/40 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <MessageSquare className="h-5 w-5 text-primary" aria-hidden="true" />
          <div className="mt-2 min-w-0">
            <div className="truncate text-xs font-semibold text-foreground">{t("store.nav.messages")}</div>
            <div className="truncate text-[11px] text-muted-foreground">{t("store.product.directSupport")}</div>
          </div>
        </Link>

        {user ? (
          <button
            type="button"
            onClick={() => setAccountTab("profile")}
            className={`flex min-h-[76px] cursor-pointer flex-col justify-between rounded-xl border p-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              accountTab === "profile"
                ? "border-primary bg-primary/5"
                : "border-border bg-card hover:border-primary/40 hover:bg-muted/30"
            }`}
          >
            <User className="h-5 w-5 text-primary" aria-hidden="true" />
            <div className="mt-2 min-w-0">
              <div className="truncate text-xs font-semibold text-foreground">{t("store.ext.account.profile")}</div>
              <div className="truncate text-[11px] text-muted-foreground">{t("store.nav.account")}</div>
            </div>
          </button>
        ) : (
          <Link
            to={ROUTES.storeCart(slug)}
            className="flex min-h-[76px] flex-col justify-between rounded-xl border border-border bg-card p-3 transition-colors hover:border-primary/40 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <User className="h-5 w-5 text-primary" aria-hidden="true" />
            <div className="mt-2 min-w-0">
              <div className="truncate text-xs font-semibold text-foreground">{t("store.footer.shoppingCart")}</div>
              <div className="truncate text-[11px] text-muted-foreground">{t("store.cart.viewFullCart")}</div>
            </div>
          </Link>
        )}
      </section>

      {user && (
        <div
          role="tablist"
          aria-label={t("store.account.customerTitle")}
          className="flex items-center gap-2 overflow-x-auto pb-1"
        >
          {(
            [
              { id: "overview", label: t("console.nav.overview") },
              { id: "orders", label: `${t("console.nav.orders")} (${orders.length})` },
              { id: "track", label: t("store.kb.orderLookupBtn") },
              { id: "profile", label: t("store.ext.account.profile") },
            ] as const
          ).map((tab) => {
            const active = accountTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setAccountTab(tab.id)}
                className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-full border px-4 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {(showProfileCard || showTrackCard) && (
        <div className={`grid gap-6 ${showProfileCard && showTrackCard ? "md:grid-cols-2" : "max-w-2xl"}`}>
          {showProfileCard && (
            <Card>
              <CardHeader
                title={
                  user
                    ? t("store.account.customerTitle")
                    : mode === "reset"
                      ? t("store.ext.account.resetPassword")
                      : mode === "login"
                        ? t("store.account.signInTitle")
                        : t("store.account.registerTitle")
                }
                actions={
                  !user &&
                  !checking &&
                  mode !== "reset" && (
                    <button
                      type="button"
                      className="inline-flex min-h-11 cursor-pointer items-center rounded-md px-2 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={() => setMode(mode === "login" ? "register" : "login")}
                    >
                      {mode === "login"
                        ? t("store.account.needAccount")
                        : t("store.account.alreadyRegistered")}
                    </button>
                  )
                }
              />
              <CardBody>
                {checking ? (
                  <LoadingState label={t("common.loading")} />
                ) : user ? (
                  <div className="space-y-4 text-sm">
                    <div className="min-w-0">
                      <div className="truncate font-semibold">
                        {user.display_name || user.name || user.email}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">{user.email}</div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Link
                        to={returnTo || ROUTES.storeRoot(slug)}
                        className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {returnTo ? t("common.next") : t("store.info.backToStorefront")}
                      </Link>
                      <Link
                        to={ROUTES.storeProducts(slug)}
                        className="inline-flex min-h-11 items-center rounded-lg border border-border bg-background px-4 text-xs font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {t("store.nav.catalog")}
                      </Link>
                      <Link
                        to={ROUTES.storeCart(slug)}
                        className="inline-flex min-h-11 items-center rounded-lg border border-border bg-background px-4 text-xs font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {t("store.ext.cart")}
                      </Link>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      className="min-h-11 w-full sm:w-auto"
                      onClick={async () => {
                        const currentTok = loadStorefrontToken(slug);
                        if (currentTok) {
                          await logoutCustomerAccount(slug, currentTok).catch(() => undefined);
                        }
                        saveStorefrontToken(slug, "");
                        clearStorefrontViewerStorage(slug);
                        clearInflightGets();
                        invalidatePublicComplianceCache(slug);
                        emitCacheInvalidation("storefront", slug);
                        emitCacheInvalidation("ebooks", slug);
                        emitCacheInvalidation("media", slug);
                        emitCacheInvalidation("digital", slug);
                        emitCacheInvalidation("creator", slug);
                        setUser(null);
                        void refreshCart();
                      }}
                    >
                      {t("store.account.signOutBtn")}
                    </Button>
                  </div>
                ) : mode === "reset" ? (
                  <PasswordResetPanel
                    initialEmail={email}
                    initialToken={initialResetToken}
                    turnstileAction="store_forgot_password"
                    contextLabel="Customer Account"
                    onRequestReset={(targetEmail, token) =>
                      requestCustomerPasswordReset(slug, {
                        email: targetEmail,
                        ...(token ? { turnstile_token: token } : {}),
                      })
                    }
                    onConfirmReset={(resetToken, nextPassword) =>
                      confirmCustomerPasswordReset(slug, {
                        token: resetToken,
                        new_password: nextPassword,
                      })
                    }
                    onCompleted={(recovered) => {
                      if (recovered) setEmail(recovered);
                      setPassword("");
                      setMode("login");
                      toast({
                        kind: "success",
                        title: "Password updated",
                        description: "Sign in with your new password.",
                      });
                    }}
                    onBackToSignIn={() => setMode("login")}
                  />
                ) : (
                  <form onSubmit={handleAuth} className="space-y-4">
                    {mode === "register" && (
                      <Field label={t("store.account.fullName")} htmlFor="cust-reg-name" required>
                        <Input
                          id="cust-reg-name"
                          autoComplete="name"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          className="min-h-11 text-base sm:text-sm"
                        />
                      </Field>
                    )}
                    <Field label={t("store.account.email")} htmlFor="cust-auth-email" required>
                      <Input
                        id="cust-auth-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="min-h-11 text-base sm:text-sm"
                      />
                    </Field>
                    <Field label={t("store.account.password")} htmlFor="cust-auth-pass" required>
                      <div className="relative">
                        <Input
                          id="cust-auth-pass"
                          type={showPassword ? "text" : "password"}
                          minLength={mode === "register" ? 8 : undefined}
                          // meow-trust-ignore: SEC-001 reason="HTML input autoComplete attribute token, not credential material" owner="@platform-sec"
                          autoComplete={mode === "login" ? "current-password" : "new-password"}
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="min-h-11 pe-12 text-base sm:text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? "Hide password" : "Show password"}
                          className="absolute inset-y-0 end-0 flex min-w-11 items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-e-lg"
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                      {mode === "register" && (
                        <div className="mt-2">
                          <PasswordStrengthMeter id="cust-pass-strength" password={password} />
                        </div>
                      )}
                      {mode === "login" && (
                        <div className="mt-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              setAuthError(null);
                              setMode("reset");
                            }}
                            className="inline-flex min-h-11 cursor-pointer items-center rounded-md px-2 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {t("store.ext.account.forgotPassword")}
                          </button>
                        </div>
                      )}
                    </Field>
                    {authError && (
                      <AuthErrorAlert
                        error={authError}
                        countdownSecs={cooldownSecs}
                        email={email}
                        showResetAction={mode === "login" && !authError.isRateLimited}
                        onSwitchToLogin={() => {
                          setAuthError(null);
                          setMode("login");
                        }}
                        onResetPassword={() => {
                          setAuthError(null);
                          setMode("reset");
                        }}
                      />
                    )}
                    <TurnstileWidget
                      action={mode === "register" ? "store_register" : "store_login"}
                      resetKey={turnstileResetKey}
                      onTokenChange={setTurnstileToken}
                      onRequiredChange={setTurnstileRequired}
                    />
                    <Button
                      type="submit"
                      loading={busy}
                      disabled={isCoolingDown || (turnstileRequired && !turnstileToken)}
                      className="min-h-11 w-full"
                    >
                      {isCoolingDown
                        ? `Retry in ${formatRetryCountdown(cooldownSecs)}`
                        : mode === "login"
                          ? t("store.account.signInBtn")
                          : t("store.account.createBtn")}
                    </Button>
                  </form>
                )}
              </CardBody>
            </Card>
          )}

          {showTrackCard && (
            <div id="track-order">
              <Card>
                <CardHeader
                  title={t("store.account.trackTitle")}
                  description={t("store.ext.track.lookupDesc")}
                />
                <CardBody>
                  <form onSubmit={handleLookup} className="space-y-4">
                    <Field label={t("store.account.orderId")} htmlFor="lookup-order" required>
                      <Input
                        id="lookup-order"
                        required
                        placeholder="ord_..."
                        value={lookupOrderId}
                        onChange={(e) => setLookupOrderId(e.target.value)}
                        className="min-h-11 text-base sm:text-sm"
                      />
                    </Field>
                    <Field label={t("store.account.trackingToken")} htmlFor="lookup-tok">
                      <Input
                        id="lookup-tok"
                        placeholder={t("common.optional")}
                        value={lookupToken}
                        onChange={(e) => setLookupToken(e.target.value)}
                        className="min-h-11 text-base sm:text-sm"
                      />
                    </Field>
                    <Button type="submit" variant="secondary" className="min-h-11 w-full">
                      {t("store.account.lookupBtn")}
                    </Button>
                  </form>
                </CardBody>
              </Card>
            </div>
          )}
        </div>
      )}

      {showOrdersCard && (
        <Card>
          <CardHeader
            title={t("store.ext.account.yourOrders")}
            description={t("store.ext.account.yourOrdersDesc")}
          />
          <CardBody>
            {ordersLoading ? (
              <LoadingState label={t("store.order.loading")} />
            ) : orders.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t("store.ext.account.noOrders")}
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {orders.map((ord) => {
                  const detailHref = ord.tracking_token
                    ? `${ROUTES.storeOrderConfirmation(slug, ord.order_id)}?token=${encodeURIComponent(ord.tracking_token)}`
                    : ROUTES.storeOrderConfirmation(slug, ord.order_id);
                  return (
                    <li
                      key={ord.order_id}
                      className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={detailHref}
                            className="break-all font-mono text-sm font-semibold text-primary hover:underline"
                          >
                            {ord.order_id}
                          </Link>
                          <Badge tone={statusTone(ord.status)}>
                            {formatStatusLabel(ord.status)}
                          </Badge>
                          <Badge tone={statusTone(ord.fulfillment_status)}>
                            {formatStatusLabel(ord.fulfillment_status)}
                          </Badge>
                          {ord.latest_return_status && (
                            <Badge tone="neutral">
                              {formatStatusLabel(ord.latest_return_status)}
                            </Badge>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {t("store.order.placed", { date: formatDate(ord.created_at) })} · {t("store.cart.itemCount", { count: ord.items.length })} ·{" "}
                          <span className="font-mono font-medium tabular-nums text-foreground">
                            {formatMoney(ord.total_cents, branding.currency)}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={detailHref}
                          className="inline-flex min-h-11 flex-1 items-center justify-center rounded-lg border border-border bg-background px-3.5 text-xs font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-initial"
                        >
                          {t("store.account.lookupBtn")}
                        </Link>
                        {ord.can_reorder && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="min-h-11 flex-1 sm:flex-initial"
                            loading={reorderingId === ord.order_id}
                            onClick={() => void handleReorder(ord.order_id)}
                          >
                            {t("store.order.reorder")}
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardBody>
        </Card>
      )}
    </div>
  );
}
