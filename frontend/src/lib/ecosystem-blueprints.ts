// [LAYER: UI]
// Deterministic Deployment Command Generator & Four Freedoms Fallback for MEOW96.org.

import type { CommerceFreedom, DeploymentMode } from "@/types/meow96";

export type DeployTarget = "binary" | "docker" | "cloudflare" | "rust_crate";

interface DeployBlueprintOptions {
  target: DeployTarget;
  mode: DeploymentMode;
  storeSlug: string;
  bindAddress?: string;
}

export function buildDeploymentCommand(opts: DeployBlueprintOptions): string {
  const modeEnv = opts.mode === "single_tenant" ? "single_tenant" : "multi_tenant";
  const slug = opts.storeSlug.trim() || "my-shop";
  const bind = opts.bindAddress?.trim() || "127.0.0.1:8080";

  if (opts.target === "binary") {
    return [
      `# Single 18 MB Rust binary · 0 external daemons · Project Breakwater $0 default`,
      `MEOW96_DEPLOYMENT_MODE=${modeEnv} \\`,
      `MEOW96_BIND=${bind} \\`,
      `MEOW96_SQLITE_PATH=./.data/${slug}.sqlite \\`,
      `MEOW96_SNAPSHOT_PATH=./.data/${slug}.snapshot.v4.json \\`,
      `MEOW96_INTERNAL_SECRET="$(openssl rand -hex 24)" \\`,
      `MEOW96_SETUP_TOKEN="$(openssl rand -hex 16)" \\`,
      `  cargo run --release -- serve`,
      `# Then open http://${bind}/setup to finish the 5-minute installer`,
    ].join("\n");
  }

  if (opts.target === "docker") {
    return [
      `# Containerized MEOW96 (SQLite WAL volume + 5-minute installer)`,
      `docker build -t meow96:latest .`,
      `docker run -d --name meow96-${slug} \\`,
      `  -p 8080:8080 \\`,
      `  -v meow96_data:/var/lib/meow96 \\`,
      `  -e MEOW96_DEPLOYMENT_MODE=${modeEnv} \\`,
      `  -e MEOW96_SQLITE_PATH=/var/lib/meow96/${slug}.sqlite \\`,
      `  -e MEOW96_INTERNAL_SECRET="$(openssl rand -hex 24)" \\`,
      `  -e MEOW96_SETUP_TOKEN="$(openssl rand -hex 16)" \\`,
      `  meow96:latest`,
    ].join("\n");
  }

  if (opts.target === "cloudflare") {
    return [
      `# Cloudflare 16-Shard Durable Object + D1 Edge Ring`,
      `cd cloudflare`,
      `npx wrangler d1 migrations apply meow96-edge --remote`,
      `npx wrangler secret put MEOW96_ORIGIN_URL`,
      `npx wrangler secret put MEOW96_INTERNAL_SECRET`,
      `npx wrangler deploy`,
    ].join("\n");
  }

  return [
    `// Embed MEOW96 as a Rust library behind swappable I* storage & payment traits`,
    `use meow96::{build_kernel_with_options, KernelRuntimeOptions, domain::tenant::DeploymentMode};`,
    ``,
    `let runtime = build_kernel_with_options(KernelRuntimeOptions {`,
    `    sqlite_path: Some("./.data/${slug}.sqlite".into()),`,
    `    deployment_mode: Some(DeploymentMode::${opts.mode === "single_tenant" ? "SingleTenant" : "MultiTenant"}),`,
    `    breakwater_live_default: true,`,
    `    ..Default::default()`,
    `})?;`,
  ].join("\n");
}

export const FOUR_COMMERCE_FREEDOMS_FALLBACK: CommerceFreedom[] = [
  {
    code: "F0_RUN_ZERO_RENT",
    title: "Freedom to Run at 0% Platform Rent",
    guarantee:
      "Self-host the full 18 MB Apache-2.0 commerce kernel on your own hardware or cloud with zero feature paywalls and zero GMV commission.",
    enforcement: "Apache-2.0 license + Single-Tenant default mode (0 bps platform fee)",
  },
  {
    code: "F1_PROVE_EVERY_CENT",
    title: "Freedom to Inspect & Mathematically Prove Every Cent",
    guarantee:
      "Verify inventory conservation (on_hand == available + reserved), Hamilton 0-cent penny-drift splits, and the SHA-256 double-entry ledger on demand.",
    enforcement: "64-stripe Inventory Conservation + SHA-256 hash-chained JournalEntry books",
  },
  {
    code: "F2_EXTEND_SAFELY",
    title: "Freedom to Extend Without Compromising Checkout",
    guarantee:
      "Install capability-scoped themes and creator extensions inside a strictly quarantined subsystem that cannot touch checkout locks, stock stripes, or payment rails.",
    enforcement: "5-Zone Joyzoning + /api/v1/extensions/* zero-kernel-coupling quarantine",
  },
  {
    code: "F3_PORTABLE_EXIT",
    title: "Freedom to Move Between Self-Hosted and Managed Cloud",
    guarantee:
      "Export, dry-run verify, and atomically import your entire store state in a SHA-256-sealed Snapshot v4 bundle with zero vendor lock-in.",
    enforcement: "/api/v1/portability/{manifest,export,verify,import} with constant-time SHA-256 checks",
  },
];
