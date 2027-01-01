#!/usr/bin/env node
/** [LAYER: UI] */
// Sustained live HTTP load/soak benchmark runner for MEOW96 (axum + tokio).
// Usage: node bin/soak-bench.mjs [--secs 30] [--concurrency 16]
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

function parseArgs(argv) {
  let secs = "15";
  let concurrency = "12";
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--secs" && argv[i + 1]) {
      secs = argv[i + 1];
      i += 1;
    } else if (argv[i] === "--concurrency" && argv[i + 1]) {
      concurrency = argv[i + 1];
      i += 1;
    }
  }
  return { secs, concurrency };
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { secs, concurrency } = parseArgs(process.argv.slice(2));

console.log(`==> [MEOW96] Running live Axum+Tokio HTTP soak benchmark (${secs}s, concurrency=${concurrency})`);
const res = spawnSync(
  "cargo",
  [
    "test",
    "--release",
    "--test",
    "convergence_production_suite",
    "live_axum_http_soak_benchmark_measures_p95_p99_and_preserves_invariants",
    "--",
    "--nocapture",
  ],
  {
    cwd: root,
    stdio: "inherit",
    env: {
      ...process.env,
      MEOW96_SOAK_SECS: secs,
      MEOW96_SOAK_CONCURRENCY: concurrency,
    },
  },
);

process.exit(res.status ?? 1);
