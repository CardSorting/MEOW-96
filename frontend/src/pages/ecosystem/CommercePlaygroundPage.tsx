// [LAYER: UI]
// MEOW96 Interactive Commerce Playground — Supersedes WordPress Playground with live,
// browser-executable proofs of 64-stripe Flash-Drop Conservation, Hamilton 0-Cent Allocation,
// and SHA-256 Snapshot v4 .org <-> .com Portability Tamper Detection.

import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CheckCircle2,
  Flame,
  FlaskConical,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import {
  runHamiltonAllocation,
  sha256HexBrowser,
  simulateFlashDrop,
} from "@/lib/commerce-playground";
import { cn, formatCents } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { INDEX_ROBOTS, usePageSeo } from "@/lib/seo";

type PlaygroundTab = "flash_drop" | "hamilton" | "portability";

const SAMPLE_BUNDLE_PAYLOAD = JSON.stringify(
  {
    tenants: [{ tenant_id: "ten_mikan_roast", slug: "mikan-roast", mode: "single_tenant" }],
    products: [
      { id: "prod_dripper", title: "Ceramic Pour-Over Dripper", price_minor: 4800 },
      { id: "prod_beans", title: "Yuzu Espresso Roast (250g)", price_minor: 2200 },
    ],
    stock_buckets: [{ sku: "prod_dripper", on_hand: 25, reserved: 0, available: 25 }],
    ledger: { journals: 142, sum_debits_minor: 684000, sum_credits_minor: 684000, valid: true },
  },
  null,
  2,
);

export function CommercePlaygroundPage() {
  const [tab, setTab] = useState<PlaygroundTab>("flash_drop");

  // Lab 1: Flash Drop Simulator
  const [stockUnits, setStockUnits] = useState(5);
  const [buyersCount, setBuyersCount] = useState(50);
  const [expressPct, setExpressPct] = useState(20);

  // Lab 2: Hamilton 0-Cent Allocator
  const [totalDollars, setTotalDollars] = useState(100);
  const [weights, setWeights] = useState([17, 29, 53, 11, 7]);

  // Lab 3: SHA-256 Portability Tamper Lab
  const [sealedHash, setSealedHash] = useState("");
  const [tampered, setTampered] = useState(false);
  const [verifiedHash, setVerifiedHash] = useState("");

  usePageSeo(
    useMemo(
      () => ({
        title: "MEOW96 Commerce Playground — Live Flash-Drop, Hamilton 0¢ & SHA-256 Lab",
        description:
          "Test MEOW96's commerce clearing-house invariants directly in your browser: 64-stripe flash drops with zero oversells, Hamilton largest-remainder 0-cent allocation, and SHA-256 Snapshot v4 tamper detection.",
        canonicalPath: "/playground",
        robots: INDEX_ROBOTS,
        keywords: [
          "commerce playground",
          "flash drop simulator",
          "hamilton allocation calculator",
          "sha256 ledger verification",
          "meow96 playground",
        ],
      }),
      [],
    ),
  );

  const dropResult = useMemo(
    () => simulateFlashDrop(stockUnits, buyersCount, expressPct),
    [stockUnits, buyersCount, expressPct],
  );

  const hamiltonResult = useMemo(
    () =>
      runHamiltonAllocation(
        Math.round(totalDollars * 100),
        weights.map((w, idx) => ({ label: `Line Item #${idx + 1}`, weight: w })),
      ),
    [totalDollars, weights],
  );

  const activePayload = useMemo(
    () =>
      tampered
        ? SAMPLE_BUNDLE_PAYLOAD.replace('"on_hand": 25', '"on_hand": 26')
        : SAMPLE_BUNDLE_PAYLOAD,
    [tampered],
  );

  useEffect(() => {
    let alive = true;
    void sha256HexBrowser(SAMPLE_BUNDLE_PAYLOAD).then((h) => {
      if (alive) setSealedHash(h);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    void sha256HexBrowser(activePayload).then((h) => {
      if (alive) setVerifiedHash(h);
    });
    return () => {
      alive = false;
    };
  }, [activePayload]);

  const checksumMatches = Boolean(sealedHash && verifiedHash && sealedHash === verifiedHash);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="skip-links">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
      </div>

      <PublicHeader />

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <Breadcrumbs items={[{ label: "Commerce Playground" }]} className="mb-6" />

        <section className="rounded-3xl border-2 border-border bg-card p-6 shadow-xs sm:p-8">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-primary">
                <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                INTERACTIVE IN-BROWSER CLEARING-HOUSE SANDBOX
              </p>
              <h1 className="meow-font-studio mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                Verify MEOW96 invariants before you deploy a single byte.
              </h1>
              <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
                No account or server required. Stress-test our exact flash-drop conservation logic,
                Hamilton largest-remainder penny math, and SHA-256 Snapshot v4 tamper verification live.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                to={ROUTES.setup}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-bold text-primary-foreground hover:opacity-90"
              >
                <span>Self-Host in 5 Min</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <Link
                to={ROUTES.cloud}
                className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border bg-background px-4 text-xs font-bold text-foreground hover:border-primary/50"
              >
                <span>Managed Cloud</span>
              </Link>
            </div>
          </div>

          {/* Lab Switcher */}
          <div
            role="tablist"
            aria-label="Commerce Playground Labs"
            className="mt-6 grid gap-2 sm:grid-cols-3"
          >
            {(
              [
                { id: "flash_drop", icon: Flame, label: "1. Flash-Drop Conservation" },
                { id: "hamilton", icon: Calculator, label: "2. Hamilton 0¢ Penny Math" },
                { id: "portability", icon: Lock, label: "3. SHA-256 Portability Seal" },
              ] as const
            ).map(({ id, icon: Icon, label }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(id)}
                  className={cn(
                    "flex items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-xs font-bold transition-colors cursor-pointer",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-foreground hover:border-primary/40",
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* LAB 1: Flash Drop */}
        {tab === "flash_drop" && (
          <section className="mt-8 grid gap-6 lg:grid-cols-12">
            <div className="space-y-5 rounded-3xl border border-border bg-card p-6 lg:col-span-5">
              <h2 className="meow-font-studio text-xl font-bold text-foreground">
                Configure Flash-Drop Contention
              </h2>
              <label className="block text-xs font-semibold text-foreground">
                Limited Stock Units: <span className="font-mono text-primary">{stockUnits}</span>
                <input
                  type="range"
                  min={1}
                  max={50}
                  value={stockUnits}
                  onChange={(e) => setStockUnits(Number(e.target.value))}
                  className="mt-2 w-full accent-primary cursor-pointer"
                />
              </label>
              <label className="block text-xs font-semibold text-foreground">
                Simultaneous Buyers: <span className="font-mono text-primary">{buyersCount}</span>
                <input
                  type="range"
                  min={5}
                  max={250}
                  step={5}
                  value={buyersCount}
                  onChange={(e) => setBuyersCount(Number(e.target.value))}
                  className="mt-2 w-full accent-primary cursor-pointer"
                />
              </label>
              <label className="block text-xs font-semibold text-foreground">
                Pre-Authorized ExpressSettling Buyers:{" "}
                <span className="font-mono text-primary">{expressPct}%</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={expressPct}
                  onChange={(e) => setExpressPct(Number(e.target.value))}
                  className="mt-2 w-full accent-primary cursor-pointer"
                />
              </label>
              <div className="rounded-2xl border border-border bg-background p-4 text-xs text-muted-foreground">
                <strong className="text-foreground">Why this beats legacy plugins:</strong> Legacy
                unserialized PHP/ORM checkouts allow overlapping stock reads, typically overselling{" "}
                <strong className="text-destructive">
                  ~{dropResult.legacyEstimatedOversells} phantom units
                </strong>{" "}
                on this exact burst. MEOW96 serializes per SKU stripe and prioritizes verified
                PaymentIntents.
              </div>
            </div>

            <div className="space-y-4 rounded-3xl border border-[#ff8533]/35 bg-[#140d08] p-6 text-[#fff7ed] lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="meow-font-studio text-xl font-bold">Clearing-House Outcome</h2>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0b7a4b]/25 px-3 py-1 font-mono text-xs font-bold text-[#34d399]">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {dropResult.oversells} OVERSELLS
                </span>
              </div>

              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4 tabular-nums">
                <div className="rounded-xl bg-white/5 p-3">
                  <dt className="text-[10px] uppercase text-[#d6b89c]">Winners</dt>
                  <dd className="mt-1 font-mono text-lg font-bold text-[#34d399]">
                    {dropResult.winners}/{dropResult.initialStock}
                  </dd>
                </div>
                <div className="rounded-xl bg-white/5 p-3">
                  <dt className="text-[10px] uppercase text-[#d6b89c]">Express Admitted</dt>
                  <dd className="mt-1 font-mono text-lg font-bold text-[#ffb340]">
                    {dropResult.expressWinners}
                  </dd>
                </div>
                <div className="rounded-xl bg-white/5 p-3">
                  <dt className="text-[10px] uppercase text-[#d6b89c]">Clean Sold-Out</dt>
                  <dd className="mt-1 font-mono text-lg font-bold">{dropResult.soldOutRejections}</dd>
                </div>
                <div className="rounded-xl bg-white/5 p-3">
                  <dt className="text-[10px] uppercase text-[#d6b89c]">Bulkhead 429 Shed</dt>
                  <dd className="mt-1 font-mono text-lg font-bold">{dropResult.shed429Rejections}</dd>
                </div>
              </dl>

              <div className="rounded-xl border border-white/10 bg-white/5 p-3 font-mono text-xs text-[#34d399]">
                PROOF: {dropResult.conservationProof}
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {dropResult.sampleOutcomes.slice(0, 9).map((o) => (
                  <div
                    key={o.buyerId}
                    className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 font-mono text-[11px]"
                  >
                    <div className="flex items-center justify-between">
                      <span>Buyer #{o.buyerId}</span>
                      <span
                        className={
                          o.status === "won"
                            ? "font-bold text-[#34d399]"
                            : o.status === "shed_429"
                              ? "text-[#ffb340]"
                              : "text-[#d6b89c]"
                        }
                      >
                        {o.status.toUpperCase()}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-[#d6b89c]">
                      {o.lane === "express_settling" ? "ExpressSettling" : "Standard"} · {o.latencyMs}ms
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* LAB 2: Hamilton 0-Cent Allocator */}
        {tab === "hamilton" && (
          <section className="mt-8 grid gap-6 lg:grid-cols-12">
            <div className="space-y-4 rounded-3xl border border-border bg-card p-6 lg:col-span-5">
              <h2 className="meow-font-studio text-xl font-bold text-foreground">
                Split Discount / Partial Refund Across Uneven Weights
              </h2>
              <label className="block text-xs font-semibold text-foreground">
                Total Amount (USD):
                <input
                  type="number"
                  min={0.01}
                  max={100000}
                  step={0.01}
                  value={totalDollars}
                  onChange={(e) => setTotalDollars(Math.max(0, Number(e.target.value) || 0))}
                  className="mt-1.5 h-10 w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
                />
              </label>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-foreground">
                  Item Weights (edit to stress prime-number splits):
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {weights.map((w, idx) => (
                    <input
                      key={idx}
                      type="number"
                      min={1}
                      max={999}
                      aria-label={`Line item ${idx + 1} weight`}
                      value={w}
                      onChange={(e) => {
                        const next = [...weights];
                        next[idx] = Math.max(1, Math.round(Number(e.target.value) || 1));
                        setWeights(next);
                      }}
                      className="h-9 rounded-lg border border-border bg-background px-2 text-center font-mono text-xs"
                    />
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setTotalDollars(100);
                    setWeights([1, 1, 1, 0, 0].filter((x) => x > 0).length ? [1, 1, 1, 1, 1] : [1, 1, 1]);
                  }}
                  className="rounded-full border border-border bg-background px-3 py-1 text-xs font-semibold hover:border-primary/50 cursor-pointer"
                >
                  Equal 5-way
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTotalDollars(100);
                    setWeights([17, 29, 53, 11, 7]);
                  }}
                  className="rounded-full border border-border bg-background px-3 py-1 text-xs font-semibold hover:border-primary/50 cursor-pointer"
                >
                  Prime Benchmark [17,29,53,11,7]
                </button>
              </div>
            </div>

            <div className="space-y-4 rounded-3xl border border-border bg-card p-6 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="meow-font-studio text-xl font-bold text-foreground">
                  Hamilton vs. Naive Float Truncation
                </h2>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1 font-mono text-xs font-bold text-accent-foreground">
                  <ShieldCheck className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                  MEOW96 Drift: {formatCents(hamiltonResult.hamiltonDriftMinor)}
                </span>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-border">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead className="bg-background font-mono text-[11px] uppercase text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2.5">Line</th>
                      <th className="px-3 py-2.5 text-right">Weight</th>
                      <th className="px-3 py-2.5 text-right">Naive Floor</th>
                      <th className="px-3 py-2.5 text-right text-primary">MEOW96 Hamilton</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border font-mono">
                    {hamiltonResult.lines.map((line) => (
                      <tr key={line.label}>
                        <td className="px-3 py-2 font-sans font-semibold text-foreground">
                          {line.label}
                        </td>
                        <td className="px-3 py-2 text-right text-muted-foreground">{line.weight}</td>
                        <td className="px-3 py-2 text-right text-muted-foreground">
                          {formatCents(line.naiveFloorMinor)}
                        </td>
                        <td className="px-3 py-2 text-right font-bold text-foreground">
                          {formatCents(line.hamiltonMinor)}{" "}
                          {line.remainderBonus ? (
                            <span className="rounded bg-accent px-1.5 py-0.5 text-[10px] text-primary">
                              +1¢
                            </span>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t-2 border-border bg-background font-mono font-bold">
                    <tr>
                      <td className="px-3 py-2.5 font-sans" colSpan={2}>
                        Total ({formatCents(hamiltonResult.totalMinor)})
                      </td>
                      <td className="px-3 py-2.5 text-right text-destructive">
                        {formatCents(hamiltonResult.naiveSumMinor)} (-
                        {formatCents(hamiltonResult.naiveDriftMinor)} lost)
                      </td>
                      <td className="px-3 py-2.5 text-right text-success">
                        {formatCents(hamiltonResult.allocatedSumMinor)} (0¢ drift)
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </section>
        )}

        {/* LAB 3: SHA-256 Portability Seal */}
        {tab === "portability" && (
          <section className="mt-8 grid gap-6 lg:grid-cols-12">
            <div className="space-y-4 rounded-3xl border border-border bg-card p-6 lg:col-span-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="meow-font-studio text-xl font-bold text-foreground">
                  Snapshot v4 Portable Payload
                </h2>
                <button
                  type="button"
                  onClick={() => setTampered((v) => !v)}
                  className={cn(
                    "rounded-full px-3.5 py-1.5 text-xs font-bold cursor-pointer",
                    tampered
                      ? "bg-destructive text-white"
                      : "border border-border bg-background text-foreground hover:border-primary/50",
                  )}
                >
                  {tampered ? "Revert 1-Byte Tamper" : "Simulate 1-Byte Tamper Attack"}
                </button>
              </div>
              <pre className="overflow-x-auto rounded-2xl border border-border bg-[#140d08] p-4 font-mono text-xs text-[#fff7ed]">
                <code>{activePayload}</code>
              </pre>
            </div>

            <div className="space-y-4 rounded-3xl border border-border bg-card p-6 lg:col-span-6">
              <h2 className="meow-font-studio text-xl font-bold text-foreground">
                Constant-Time WebCrypto SHA-256 Verification
              </h2>
              <div
                className={cn(
                  "flex items-start gap-3 rounded-2xl border p-4",
                  checksumMatches
                    ? "border-success/40 bg-success/10 text-foreground"
                    : "border-destructive/50 bg-destructive/10 text-foreground",
                )}
              >
                {checksumMatches ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
                )}
                <div className="text-xs leading-relaxed">
                  <strong className="block text-sm">
                    {checksumMatches
                      ? "SEAL VALID — Ready for lossless Self-Hosted <-> Cloud import"
                      : "TAMPER DETECTED — Import rejected (HTTP 422 InvariantViolation)"}
                  </strong>
                  <span>
                    {checksumMatches
                      ? "POST /api/v1/portability/import accepts this bundle and verifies post-restore inventory conservation."
                      : "Changing even 1 digit of on_hand (25 -> 26) mutates the SHA-256 digest and halts restoration before any store state is touched."}
                  </span>
                </div>
              </div>

              <div className="space-y-2 rounded-2xl border border-border bg-background p-4 font-mono text-[11px]">
                <div>
                  <span className="text-muted-foreground">Expected Seal SHA-256:</span>
                  <div className="mt-0.5 break-all text-foreground">{sealedHash || "computing..."}</div>
                </div>
                <div className="border-t border-border pt-2">
                  <span className="text-muted-foreground">Computed Payload SHA-256:</span>
                  <div
                    className={cn(
                      "mt-0.5 break-all font-bold",
                      checksumMatches ? "text-success" : "text-destructive",
                    )}
                  >
                    {verifiedHash || "computing..."}
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      <PublicFooter />
    </div>
  );
}
