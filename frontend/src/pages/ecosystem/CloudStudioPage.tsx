// [LAYER: UI]
// MEOW96.com/studio — Local Development Studio & Bidirectional .org <-> .com Snapshot v4 Sync.
// Mirrors & supersedes WordPress Studio with a real live Snapshot v4 Dry-Run Verifier UI.

import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  Laptop,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { ROUTES } from "@/lib/routes";
import { INDEX_ROBOTS, usePageSeo } from "@/lib/seo";
import type { DurableSnapshotEnvelope, PortabilityVerifyReport } from "@/types/meow96";
import { CloudPillarNav } from "./CloudPillarNav";

const STUDIO_STEPS = [
  {
    step: "01 · Boot Local Zero-Daemon Node",
    cmd: "MEOW96_SQLITE_PATH=./.data/local.sqlite cargo run --release -- serve",
    note: "Starts 133 Axum routes, SQLite WAL R/W4, and a physically isolated .extensions.sqlite file.",
  },
  {
    step: "02 · Seed Any Vertical Blueprint in 5 Minutes",
    cmd: "open http://127.0.0.1:8080/setup?blueprint=artisan-coffee-roaster",
    note: "Provisions store, conserved inventory, starter promos, and hashed one-time Bearer tokens.",
  },
  {
    step: "03 · Export SHA-256 Sealed Snapshot v4 Bundle",
    cmd: "GET /api/v1/portability/export  (Authorization: Bearer $ADMIN_TOKEN) -> store.v4.json",
    note: "Verifies inventory conservation before sealing tenants, catalog, stock, orders, and ledger.",
  },
  {
    step: "04 · Dry-Run Verify & Push to Managed Cloud",
    cmd: "POST /api/v1/portability/import  (Authorization: Bearer $CLOUD_ADMIN, Body: store.v4.json)",
    note: "Constant-time SHA-256 verification guarantees zero tampering and zero penny drift on cutover.",
  },
] as const;

export function CloudStudioPage() {
  const [adminToken, setAdminToken] = useState("");
  const [bundleJson, setBundleJson] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [report, setReport] = useState<PortabilityVerifyReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  usePageSeo(
    useMemo(
      () => ({
        title: "Local Studio & Snapshot Sync | MEOW96",
        description:
          "Develop storefronts locally with zero external daemons, seed vertical blueprints, dry-run verify SHA-256 Snapshot v4 bundles, and sync seamlessly to MEOW96 Cloud.",
        canonicalPath: "/cloud/studio",
        robots: INDEX_ROBOTS,
      }),
      [],
    ),
  );

  async function handleDryRunVerify(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setReport(null);
    if (!adminToken.trim() || !bundleJson.trim()) {
      setError("Paste both your PlatformAdmin Bearer token and Snapshot v4 JSON envelope.");
      return;
    }
    let parsed: DurableSnapshotEnvelope;
    try {
      parsed = JSON.parse(bundleJson) as DurableSnapshotEnvelope;
    } catch {
      setError("Invalid JSON envelope.");
      return;
    }
    setVerifying(true);
    try {
      const resp = await fetch("/api/v1/portability/verify", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${adminToken.trim()}`,
        },
        body: JSON.stringify(parsed),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error?.message ?? `verify failed (${resp.status})`);
      }
      setReport(data as PortabilityVerifyReport);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Verification request failed");
    } finally {
      setVerifying(false);
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="skip-links">
        <a href="#main-content" className="skip-link">Skip to main content</a>
      </div>
      <PublicHeader />
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <Breadcrumbs
          items={[
            { label: "Managed Cloud Hosting", to: ROUTES.cloud },
            { label: "Local Studio & Sync" },
          ]}
          className="mb-4"
        />
        <CloudPillarNav />

        <section className="rounded-3xl border-2 border-border bg-card p-6 shadow-xs sm:p-10">
          <p className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-primary">
            <Laptop className="h-3.5 w-3.5" aria-hidden="true" />
            MEOW96 STUDIO · LOCAL TO CLOUD WITH CRYPTOGRAPHIC PROOF
          </p>
          <h1 className="meow-font-studio mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Build locally at 45K read RPS. Sync to Cloud in one sealed bundle.
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            No Docker Compose sprawl or brittle database dumps. Run the exact 18 MB Rust kernel on
            your laptop, inspect every invariant, and move cleanly between self-hosted local and
            Managed Cloud via <code className="font-mono text-xs">/api/v1/portability/*</code>.
          </p>
        </section>

        {/* 4-Step Local-to-Cloud Pipeline */}
        <section className="mt-8 grid gap-4 md:grid-cols-2">
          {STUDIO_STEPS.map((s) => (
            <article key={s.step} className="rounded-2xl border border-border bg-card p-5 shadow-xs">
              <div className="flex items-center gap-2 font-mono text-xs font-bold text-primary">
                <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{s.step}</span>
              </div>
              <pre className="mt-2.5 overflow-x-auto rounded-xl bg-[#140d08] p-3 font-mono text-[11px] text-[#fff7ed]">
                <code>{s.cmd}</code>
              </pre>
              <p className="mt-2 text-xs text-muted-foreground">{s.note}</p>
            </article>
          ))}
        </section>

        {/* Live Snapshot v4 Dry-Run Verifier */}
        <section className="mt-10 rounded-3xl border border-border bg-card p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-primary">
                <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                LIVE DRY-RUN VERIFIER (POST /api/v1/portability/verify)
              </p>
              <h2 className="meow-font-studio mt-1 text-2xl font-bold text-foreground">
                Verify a Snapshot v4 Bundle Before Importing
              </h2>
            </div>
            <Link
              to={ROUTES.playground}
              className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline"
            >
              <span>Or try browser-only SHA-256 tamper lab</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <form onSubmit={(e) => void handleDryRunVerify(e)} className="mt-5 space-y-4">
            <label className="block text-xs font-semibold text-foreground">
              PlatformAdmin Bearer Token
              <input
                type="password"
                value={adminToken}
                onChange={(e) => setAdminToken(e.target.value)}
                placeholder="meow96_adm_..."
                className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 font-mono text-xs text-foreground"
              />
            </label>
            <label className="block text-xs font-semibold text-foreground">
              Snapshot v4 JSON Envelope (from <code>/api/v1/portability/export</code>)
              <textarea
                rows={5}
                value={bundleJson}
                onChange={(e) => setBundleJson(e.target.value)}
                placeholder='{"schema_version":4,"captured_at":"...","sha256_checksum":"...","payload_json":"..."}'
                className="mt-1 w-full rounded-xl border border-border bg-background p-3 font-mono text-xs text-foreground"
              />
            </label>
            {error ? (
              <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-xs font-semibold text-destructive">
                {error}
              </div>
            ) : null}
            {report ? (
              <div className="rounded-xl border border-emerald-600/40 bg-emerald-600/10 p-4 font-mono text-xs text-foreground">
                <div className="flex items-center gap-2 font-bold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>
                    checksum_valid={String(report.checksum_valid)} · ready_to_import=
                    {String(report.ready_to_import)}
                  </span>
                </div>
                <div className="mt-1.5 text-muted-foreground">
                  tenants={report.tenants_count} · products={report.products_count} · stock_buckets=
                  {report.stock_buckets_count} · orders={report.orders_count} · journals=
                  {report.journal_entries_count}
                </div>
              </div>
            ) : null}
            <button
              type="submit"
              disabled={verifying}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-6 text-xs font-bold text-primary-foreground hover:opacity-90 disabled:opacity-60 cursor-pointer"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>{verifying ? "Verifying SHA-256..." : "Dry-Run Verify Bundle"}</span>
            </button>
          </form>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
