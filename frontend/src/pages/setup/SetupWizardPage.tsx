// [LAYER: UI]
// WordPress-Style 5-Minute Deployment Installer & Portability Console for MEOW96
// (Single-Tenant Store vs. Multi-Tenant Marketplace, full light/dark WCAG 2.1 AA theme parity,
// offline self-host blueprint fallback, and SHA-256 Snapshot v4 portability export).

import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { exportPortableBundle } from "@/api/ecosystemClient";
import { fetchSetupStatus, initializeDeploymentApi } from "@/api/meow96Client";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { buildDeploymentCommand, type DeployTarget } from "@/lib/ecosystem-blueprints";
import { ROUTES } from "@/lib/routes";
import type {
  DeploymentMode,
  DeploymentPreflightCheck,
  InitializeDeploymentOutcome,
  OperatorObligationDisclosure,
  SetupStatusResponse,
} from "@/types/meow96";

function toSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

function PreflightBadge({ status }: { status: DeploymentPreflightCheck["status"] }) {
  const styles =
    status === "ok"
      ? "bg-emerald-600/15 text-emerald-700 dark:text-emerald-300"
      : status === "warning"
        ? "bg-amber-500/20 text-amber-800 dark:text-amber-300"
        : "bg-red-600/15 text-red-700 dark:text-red-300";
  const label = status === "ok" ? "OK" : status === "warning" ? "RECOMMENDED" : "ACTION REQUIRED";
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${styles}`}>{label}</span>;
}

function PreflightPanel({ checks }: { checks: DeploymentPreflightCheck[] }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-6 shadow-xs">
      <div className="mb-4">
        <h2 className="meow-font-studio text-xl font-semibold text-foreground">
          1. Environment Preflight Check
        </h2>
        <p className="text-sm text-muted-foreground">
          Live verification of storage durability, Project Breakwater $0 guardrails, and secrets.
        </p>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {checks.map((c) => (
          <div key={c.name} className="rounded-xl border border-border bg-background p-3.5">
            <div className="mb-1 flex items-center justify-between gap-2">
              <code className="font-mono text-xs font-semibold text-foreground">{c.name}</code>
              <PreflightBadge status={c.status} />
            </div>
            <p className="text-xs leading-relaxed text-foreground">{c.detail}</p>
            {c.remediation ? (
              <p className="mt-1.5 rounded-lg bg-accent/60 px-2.5 py-1.5 text-xs text-muted-foreground">
                {c.remediation}
              </p>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}

function ModeSelectorPanel({
  disclosures,
  selectedMode,
  lockedByEnv,
  onSelect,
}: {
  disclosures: OperatorObligationDisclosure[];
  selectedMode: DeploymentMode;
  lockedByEnv: boolean;
  onSelect: (mode: DeploymentMode) => void;
}) {
  return (
    <section className="rounded-2xl border border-border bg-card p-6 shadow-xs">
      <div className="mb-4">
        <h2 className="meow-font-studio text-xl font-semibold text-foreground">
          2. Choose Deployment Topology &amp; Review Operator Obligations
        </h2>
        <p className="text-sm text-muted-foreground">
          {lockedByEnv
            ? "Mode is pinned by the MEOW96_DEPLOYMENT_MODE environment variable on this server."
            : "Start Single-Tenant for your own store with 0% fee and zero third-party seller risk, or choose Multi-Tenant for a marketplace."}
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {disclosures.map((d) => {
          const active = selectedMode === d.mode;
          const disabled = lockedByEnv && !active;
          return (
            <button
              key={d.mode}
              type="button"
              disabled={disabled}
              onClick={() => onSelect(d.mode)}
              className={`flex flex-col rounded-2xl border-2 p-5 text-left transition ${
                active
                  ? "border-primary bg-accent/35 shadow-sm"
                  : "border-border bg-background hover:border-primary/50"
              } ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="meow-font-studio text-lg font-semibold text-foreground">
                  {d.title}
                </span>
                <span className="rounded-full bg-accent px-2.5 py-0.5 font-mono text-xs font-semibold text-primary">
                  {d.mode}
                </span>
              </div>
              <p className="mb-3 text-xs font-medium text-muted-foreground">{d.recommended_for}</p>
              <div className="mb-3 rounded-xl bg-[#140d08] p-3 text-xs leading-relaxed text-[#fff7ed]">
                <strong className="text-[#ff8533]">Payment &amp; Liability Model:</strong>{" "}
                {d.payment_liability_summary}
              </div>
              <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                Operator Obligations
              </p>
              <ul className="mb-3 list-disc space-y-1 pl-4 text-xs text-foreground">
                {d.obligations.map((ob) => (
                  <li key={ob}>{ob}</li>
                ))}
              </ul>
              <p className="mb-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                Deployment Behavior
              </p>
              <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                {d.deployment_notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function TokenBox({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    void navigator.clipboard?.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };
  return (
    <div className="rounded-xl border border-border bg-[#140d08] p-4 text-[#fff7ed]">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wide text-[#ff8533]">{label}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="rounded-lg bg-[#c94600] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#a63a00] cursor-pointer"
        >
          {copied ? "Copied!" : "Copy Token"}
        </button>
      </div>
      <code className="block break-all font-mono text-xs">{value}</code>
    </div>
  );
}

function PortabilityExportQuickPanel({ initialToken = "" }: { initialToken?: string }) {
  const [token, setToken] = useState(initialToken);
  const [busy, setBusy] = useState(false);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  async function handleExport() {
    setErrMsg(null);
    setResultMsg(null);
    if (!token.trim()) {
      setErrMsg("Provide your PlatformAdmin Bearer token to export a SHA-256 Snapshot v4 bundle.");
      return;
    }
    setBusy(true);
    try {
      const bundle = await exportPortableBundle(token.trim());
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "meow96-portable-v4.json";
      link.click();
      URL.revokeObjectURL(url);
      setResultMsg(`Exported SHA-256 v${bundle.schema_version} bundle (${bundle.sha256_checksum.slice(0, 16)}…).`);
    } catch (err: unknown) {
      setErrMsg(err instanceof Error ? err.message : "Export failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-border bg-background p-4">
      <div className="text-xs font-bold uppercase tracking-wider text-primary">
        Self-Hosted ↔ Cloud Portability Export (SHA-256 Snapshot v4)
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Download your complete cryptographically sealed Snapshot v4 bundle to migrate seamlessly
        between self-hosted servers and Managed Cloud with zero lock-in.
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          type="password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="PlatformAdmin Bearer token (meow96_adm_...)"
          aria-label="PlatformAdmin Bearer token for portability export"
          className="h-9 flex-1 rounded-lg border border-border bg-card px-3 font-mono text-xs text-foreground"
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleExport()}
          className="h-9 shrink-0 rounded-lg bg-primary px-4 text-xs font-bold text-primary-foreground hover:opacity-90 disabled:opacity-60 cursor-pointer"
        >
          {busy ? "Sealing..." : "Download Snapshot v4"}
        </button>
      </div>
      {resultMsg ? <p className="mt-2 font-mono text-xs text-emerald-600 dark:text-emerald-400">{resultMsg}</p> : null}
      {errMsg ? <p className="mt-2 text-xs font-semibold text-destructive">{errMsg}</p> : null}
    </div>
  );
}

function InstalledReceiptPanel({ receipt }: { receipt: InitializeDeploymentOutcome }) {
  return (
    <section className="space-y-5 rounded-2xl border-2 border-emerald-600/60 bg-card p-6 shadow-sm">
      <div>
        <span className="inline-block rounded-full bg-emerald-600/15 px-3 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
          INSTALLATION COMPLETE &amp; PERMANENTLY LOCKED
        </span>
        <h2 className="meow-font-studio mt-2 text-2xl font-bold text-foreground">
          {receipt.installation.site_name} is Ready!
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Mode: <code className="font-semibold text-foreground">{receipt.installation.mode}</code> · Store Slug:{" "}
          <code className="font-semibold text-foreground">{receipt.primary_store_slug}</code> · Installer endpoint
          is now permanently locked (returns HTTP 409).
        </p>
      </div>

      <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-xs text-foreground">
        <strong>Save these one-time Bearer tokens now:</strong> MEOW96 stores only SHA-256 hashes
        on disk and cannot display these tokens again after you leave this page.
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <TokenBox label="PlatformAdmin Bearer Token" value={receipt.admin_bearer_token} />
        <TokenBox label="Primary Store Owner Bearer Token" value={receipt.store_owner_bearer_token} />
      </div>

      <PortabilityExportQuickPanel initialToken={receipt.admin_bearer_token} />

      {receipt.blueprint_applied ? (
        <div className="rounded-xl border border-emerald-600/40 bg-emerald-600/10 p-4 text-xs text-foreground">
          <div className="font-mono font-bold uppercase text-emerald-700 dark:text-emerald-300">
            Vertical Blueprint Seeded: {receipt.blueprint_applied.blueprint_name}
          </div>
          <p className="mt-1 font-mono text-muted-foreground">
            products={receipt.blueprint_applied.products_seeded} · stock_buckets=
            {receipt.blueprint_applied.stock_buckets_seeded} · units=
            {receipt.blueprint_applied.total_units_seeded} · promos=
            {receipt.blueprint_applied.promotions_seeded} · conservation_healthy=
            {String(receipt.blueprint_applied.inventory_conservation_healthy)}
          </p>
        </div>
      ) : null}

      <div>
        <h3 className="mb-2 text-sm font-bold text-foreground">Next Steps</h3>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          {receipt.next_steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ul>
      </div>

      <div className="flex flex-wrap gap-3 pt-2">
        <Link
          to={`/store/${encodeURIComponent(receipt.primary_store_slug)}`}
          className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground hover:opacity-90"
        >
          Open Storefront
        </Link>
        <Link
          to={ROUTES.consoleOverview}
          className="rounded-xl border border-border bg-accent px-5 py-2.5 text-sm font-bold text-accent-foreground hover:opacity-90"
        >
          Open Merchant Console
        </Link>
        <Link
          to={ROUTES.adminRoot}
          className="rounded-xl border border-border bg-background px-5 py-2.5 text-sm font-bold text-foreground hover:bg-muted"
        >
          Platform Admin Control Plane
        </Link>
      </div>
    </section>
  );
}

function AlreadyInstalledPanel({ status }: { status: SetupStatusResponse }) {
  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-6 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="inline-block rounded-full bg-emerald-600/15 px-3 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
            ALREADY INSTALLED &amp; LOCKED
          </span>
          <h2 className="meow-font-studio mt-2 text-2xl font-bold text-foreground">
            {status.site_name}
          </h2>
        </div>
        <span className="rounded-full bg-accent px-3 py-1 font-mono text-xs font-semibold text-primary">
          mode: {status.mode} · stores: {status.tenant_count}
        </span>
      </div>
      <p className="text-sm text-muted-foreground">
        Initial deployment setup has already been completed and locked. Additional stores are{" "}
        <strong className="text-foreground">
          {status.allow_additional_tenants ? "enabled" : "blocked (Single-Tenant mode)"}
        </strong>
        . To change deployment mode, authenticate as <code>PlatformAdmin</code> and call{" "}
        <code>PUT /api/v1/setup/mode</code> with explicit obligation acknowledgement.
      </p>

      <PortabilityExportQuickPanel />

      <div className="flex flex-wrap gap-3">
        {status.primary_store_slug ? (
          <Link
            to={`/store/${encodeURIComponent(status.primary_store_slug)}`}
            className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground hover:opacity-90"
          >
            Visit Storefront ({status.primary_store_slug})
          </Link>
        ) : null}
        <Link
          to={ROUTES.consoleOverview}
          className="rounded-xl border border-border bg-accent px-5 py-2.5 text-sm font-bold text-accent-foreground"
        >
          Merchant Console
        </Link>
        <Link
          to={ROUTES.adminRoot}
          className="rounded-xl border border-border bg-background px-5 py-2.5 text-sm font-bold text-foreground"
        >
          Platform Admin
        </Link>
      </div>
    </section>
  );
}

function OfflineBlueprintPanel({
  mode,
  storeSlug,
  loadError,
  onChangeMode,
}: {
  mode: DeploymentMode;
  storeSlug: string;
  loadError: string;
  onChangeMode: (m: DeploymentMode) => void;
}) {
  const [target, setTarget] = useState<DeployTarget>("binary");
  const [copied, setCopied] = useState(false);
  const cmd = useMemo(
    () => buildDeploymentCommand({ target, mode, storeSlug }),
    [target, mode, storeSlug],
  );

  return (
    <section className="space-y-5 rounded-2xl border border-border bg-card p-6 shadow-xs">
      <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-foreground">
        <strong>Local Rust Setup API not detected ({loadError}):</strong> Showing interactive
        self-host blueprint mode. Start your MEOW96 binary with the command below and refresh{" "}
        <code>/setup</code> to run the live 5-minute installer — or launch instantly on{" "}
        <Link to={ROUTES.cloud} className="font-bold text-primary underline">
          Managed Cloud Hosting
        </Link>
        .
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-border bg-background p-1">
          {(["binary", "docker", "cloudflare"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTarget(t)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold capitalize cursor-pointer ${
                target === t
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="inline-flex rounded-xl border border-border bg-background p-1">
          <button
            type="button"
            onClick={() => onChangeMode("single_tenant")}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
              mode === "single_tenant"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Single-Tenant
          </button>
          <button
            type="button"
            onClick={() => onChangeMode("multi_tenant")}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
              mode === "multi_tenant"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Multi-Tenant
          </button>
        </div>
      </div>

      <pre className="overflow-x-auto rounded-xl border border-border bg-[#140d08] p-4 font-mono text-xs leading-relaxed text-[#fff7ed]">
        <code>{cmd}</code>
      </pre>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(cmd);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          }}
          className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 cursor-pointer"
        >
          {copied ? "Copied Launch Command!" : "Copy Launch Command"}
        </button>
        <div className="flex flex-wrap gap-2">
          <Link
            to={ROUTES.playground}
            className="rounded-xl border border-border bg-background px-4 py-2 text-xs font-bold text-foreground hover:border-primary/50"
          >
            Try In-Browser Playground
          </Link>
          <Link
            to={ROUTES.cloud}
            className="rounded-xl border border-border bg-background px-4 py-2 text-xs font-bold text-primary hover:border-primary/50"
          >
            Or Launch on Managed Cloud
          </Link>
        </div>
      </div>
    </section>
  );
}

const BLUEPRINT_CHOICES = [
  { id: "", label: "Empty Storefront (Start Blank)" },
  { id: "artisan-coffee-roaster", label: "Artisan Coffee Roaster (Single-Tenant · 2 SKUs · 80 units)" },
  { id: "flash-drop-streetwear", label: "Flash-Drop Streetwear Studio (Single-Tenant · 30 drop units)" },
  { id: "tcg-collectibles-vault", label: "TCG & Graded Collectibles Vault (Single-Tenant · 1-of-1 slab)" },
  { id: "indie-digital-arcade", label: "Indie Digital Studio & WASM Arcade (Single-Tenant · Digital)" },
  { id: "neighborhood-bakery-local", label: "Neighborhood Bakery & Local Delivery (Single-Tenant · BOPIS)" },
  { id: "sovereign-creator-marketplace", label: "Sovereign Multi-Tenant Marketplace (Multi-Tenant · Breakwater $0)" },
] as const;

export function SetupWizardPage() {
  const [searchParams] = useSearchParams();
  const initialBlueprint = searchParams.get("blueprint")?.trim() || "";
  const [status, setStatus] = useState<SetupStatusResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mode, setMode] = useState<DeploymentMode>(
    initialBlueprint === "sovereign-creator-marketplace" ? "multi_tenant" : "single_tenant",
  );
  const [blueprintId, setBlueprintId] = useState(initialBlueprint);
  const [siteName, setSiteName] = useState("My MEOW96 Store");
  const [storeName, setStoreName] = useState("Flagship Store");
  const [storeSlug, setStoreSlug] = useState("flagship-store");
  const [currency, setCurrency] = useState("USD");
  const [adminUserId, setAdminUserId] = useState("admin");
  const [adminEmail, setAdminEmail] = useState("");
  const [setupToken, setSetupToken] = useState("");
  const [ackChecked, setAckChecked] = useState(false);
  const [ackPhrase, setAckPhrase] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<InitializeDeploymentOutcome | null>(null);

  useEffect(() => {
    let alive = true;
    fetchSetupStatus()
      .then((s) => {
        if (!alive) return;
        setStatus(s);
        setMode(s.mode);
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setLoadError(err instanceof Error ? err.message : "Could not reach /api/v1/setup/status");
      });
    return () => {
      alive = false;
    };
  }, []);

  const activeDisclosure = status?.mode_disclosures.find((d) => d.mode === mode);
  const requiredPhrase =
    activeDisclosure?.required_acknowledgement_phrase ?? "I_ACCEPT_SINGLE_TENANT_OBLIGATIONS";

  const handleModeSelect = (nextMode: DeploymentMode) => {
    setMode(nextMode);
    setAckChecked(false);
    setAckPhrase("");
    setSubmitError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    if (!ackChecked) {
      setSubmitError("Please confirm you have read and accept the deployment obligations.");
      return;
    }
    setSubmitting(true);
    try {
      const outcome = await initializeDeploymentApi({
        mode,
        site_name: siteName,
        primary_store_name: storeName,
        primary_store_slug: storeSlug,
        default_currency: currency,
        admin_user_id: adminUserId,
        admin_email: adminEmail,
        acknowledgement_phrase: ackPhrase.trim(),
        setup_token: setupToken.trim() || undefined,
        blueprint_id: blueprintId.trim() || undefined,
      });
      setReceipt(outcome);
      const refreshed = await fetchSetupStatus().catch(() => null);
      if (refreshed) setStatus(refreshed);
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : "Deployment initialization failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="skip-links">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
      </div>

      <PublicHeader />

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-5xl space-y-6 px-4 py-10">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card p-6 shadow-xs">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-primary">
              5-MINUTE SERVER INSTALLER · APACHE-2.0
            </p>
            <h1 className="meow-font-studio mt-1 text-3xl font-bold text-foreground">
              5-Minute Deployment Setup
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Choose Single-Tenant (your own store at 0% fee) or Multi-Tenant (marketplace), review
              your exact obligations, and lock your installation in one step.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to={ROUTES.openSource}
              className="rounded-xl border border-border bg-background px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted"
            >
              Self-Host Overview
            </Link>
            <Link
              to={ROUTES.cloud}
              className="rounded-xl border border-border bg-background px-4 py-2 text-xs font-semibold text-primary hover:bg-muted"
            >
              Managed Cloud Hosting
            </Link>
          </div>
        </header>

        {loadError ? (
          <OfflineBlueprintPanel
            mode={mode}
            storeSlug={storeSlug}
            loadError={loadError}
            onChangeMode={setMode}
          />
        ) : null}

        {receipt ? <InstalledReceiptPanel receipt={receipt} /> : null}

        {status && !receipt ? (
          <>
            <PreflightPanel checks={status.preflight} />
            {status.installed ? (
              <AlreadyInstalledPanel status={status} />
            ) : (
              <>
                <ModeSelectorPanel
                  disclosures={status.mode_disclosures}
                  selectedMode={mode}
                  lockedByEnv={status.mode_locked_by_env}
                  onSelect={handleModeSelect}
                />

                <form
                  onSubmit={handleSubmit}
                  className="space-y-5 rounded-2xl border border-border bg-card p-6 shadow-xs"
                >
                  <div>
                    <h2 className="meow-font-studio text-xl font-semibold text-foreground">
                      3. Configure Primary Store, Operator Account &amp; Sign Obligations
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      Completing this form provisions your primary store, generates one-time hashed
                      Bearer tokens, and permanently locks the setup endpoint.
                    </p>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    <label className="block text-xs font-semibold text-foreground">
                      Deployment / Site Name
                      <input
                        required
                        value={siteName}
                        onChange={(e) => setSiteName(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                      />
                    </label>
                    <label className="block text-xs font-semibold text-foreground">
                      Primary Store Name
                      <input
                        required
                        value={storeName}
                        onChange={(e) => {
                          setStoreName(e.target.value);
                          setStoreSlug(toSlug(e.target.value));
                        }}
                        className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                      />
                    </label>
                    <label className="block text-xs font-semibold text-foreground">
                      Primary Store Slug (URL path)
                      <input
                        required
                        value={storeSlug}
                        onChange={(e) => setStoreSlug(toSlug(e.target.value))}
                        className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-sm text-foreground"
                      />
                    </label>
                    <label className="block text-xs font-semibold text-foreground">
                      Default Currency (ISO 4217)
                      <select
                        value={currency}
                        onChange={(e) => setCurrency(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                      >
                        <option value="USD">USD</option>
                        <option value="EUR">EUR</option>
                        <option value="GBP">GBP</option>
                        <option value="CAD">CAD</option>
                        <option value="AUD">AUD</option>
                        <option value="JPY">JPY</option>
                      </select>
                    </label>
                    <label className="block text-xs font-semibold text-foreground">
                      Operator / Admin User ID
                      <input
                        required
                        value={adminUserId}
                        onChange={(e) => setAdminUserId(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-sm text-foreground"
                      />
                    </label>
                    <label className="block text-xs font-semibold text-foreground">
                      Operator Email
                      <input
                        type="email"
                        required
                        placeholder="ops@yourdomain.com"
                        value={adminEmail}
                        onChange={(e) => setAdminEmail(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                      />
                    </label>
                    <label className="block text-xs font-semibold text-foreground md:col-span-2">
                      Starter Vertical Blueprint (Optional — seeds conserved SKUs &amp; promos atomically)
                      <select
                        value={blueprintId}
                        onChange={(e) => setBlueprintId(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                      >
                        {BLUEPRINT_CHOICES.map((bp) => (
                          <option key={bp.id || "blank"} value={bp.id}>
                            {bp.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {status.setup_token_required ? (
                    <label className="block text-xs font-semibold text-foreground">
                      Deployment Setup Token (<code>MEOW96_SETUP_TOKEN</code>)
                      <input
                        type="password"
                        required
                        value={setupToken}
                        onChange={(e) => setSetupToken(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-primary bg-background px-3 py-2 font-mono text-sm text-foreground"
                      />
                    </label>
                  ) : null}

                  <div className="space-y-3 rounded-xl border border-border bg-accent/40 p-4">
                    <label className="flex items-start gap-2.5 text-xs text-foreground">
                      <input
                        type="checkbox"
                        checked={ackChecked}
                        onChange={(e) => setAckChecked(e.target.checked)}
                        className="mt-0.5 h-4 w-4 accent-primary"
                      />
                      <span>
                        I have reviewed the <strong>{activeDisclosure?.title}</strong> liability
                        summary, Project Breakwater <code>$0</code> default live allowance, and
                        operator obligations listed above.
                      </span>
                    </label>

                    <label className="block text-xs font-semibold text-foreground">
                      Type exact acknowledgement phrase:{" "}
                      <code className="rounded bg-[#140d08] px-2 py-0.5 text-[#ff8533]">
                        {requiredPhrase}
                      </code>
                      <input
                        required
                        placeholder={requiredPhrase}
                        value={ackPhrase}
                        onChange={(e) => setAckPhrase(e.target.value)}
                        className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-sm text-foreground"
                      />
                    </label>
                  </div>

                  {submitError ? (
                    <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs font-semibold text-destructive">
                      {submitError}
                    </div>
                  ) : null}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full rounded-xl bg-primary px-6 py-3 text-sm font-bold text-primary-foreground shadow-sm transition hover:opacity-90 disabled:opacity-60 cursor-pointer"
                  >
                    {submitting
                      ? "Initializing & Locking Deployment..."
                      : `Complete ${mode === "single_tenant" ? "Single-Tenant" : "Multi-Tenant"} Installation`}
                  </button>
                </form>
              </>
            )}
          </>
        ) : null}
      </main>

      <PublicFooter />
    </div>
  );
}
