#!/usr/bin/env node
/** [LAYER: UI] */
// MEOW96 Unified Multi-Runtime Verification Gate (never runs two Cargo commands concurrently).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const steps = [
  { name: "Joyzoning Strict Check", cmd: process.execPath, args: ["bin/joy-check.mjs", ".", "--theme", "strict"] },
  { name: "MEOW-JOY Native 5-Pillar Doctor", cmd: process.execPath, args: ["bin/meow-joy.mjs", "doctor", "."] },
  { name: "MEOW-JOY Native Trust Security Scan", cmd: process.execPath, args: ["bin/meow-joy.mjs", "trust", "scan", ".", "--mode", "full-audit", "--fail-on", "high"] },
  { name: "MEOW-JOY Native Architecture Verify", cmd: process.execPath, args: ["bin/meow-joy.mjs", "arch", "verify", "."] },
  { name: "Docs Integrity Check", cmd: process.execPath, args: ["bin/docs-check.mjs", "."] },
  { name: "Public Exposure & Leak Guardrail", cmd: process.execPath, args: ["bin/verify-public-surface.mjs"] },
  { name: "Portable Trinity Selftest", cmd: process.execPath, args: ["bin/joy-trinity.mjs", "selftest"] },
  { name: "Rust Formatting Check", cmd: "cargo", args: ["fmt", "--all", "--", "--check"] },
  { name: "Rust Clippy (-D warnings)", cmd: "cargo", args: ["clippy", "--all-targets", "--no-deps", "--", "-D", "warnings"] },
  { name: "Rust Unit & Adversarial Suite", cmd: "cargo", args: ["test"] },
  { name: "Cloudflare Worker & DO Suite", cmd: process.execPath, args: ["--test", "cloudflare/tests/commerce_edge.test.mjs"] },
];

if (fs.existsSync(path.join(root, "frontend/node_modules"))) {
  steps.push(
    { name: "Cloudflare Worker TypeCheck", cmd: process.execPath, args: ["frontend/node_modules/typescript/bin/tsc", "-p", "cloudflare/tsconfig.json", "--noEmit"] },
    { name: "Frontend Unit Tests (Full Suite)", cmd: "npm", args: ["--prefix", "frontend", "test"] },
    { name: "Frontend Production Build", cmd: "npm", args: ["--prefix", "frontend", "run", "build"] },
  );
} else {
  steps.push({ name: "Frontend Cart Kernel Tests", cmd: process.execPath, args: ["--test", "frontend/tests/cart_kernel.test.ts"] });
}

let failed = 0;
for (const step of steps) {
  const started = Date.now();
  console.log(`\n==> [MEOW96] ${step.name}`);
  const res = spawnSync(step.cmd, step.args, { cwd: root, stdio: "inherit" });
  const elapsed = Date.now() - started;
  if (res.status !== 0) {
    console.error(`FAIL: ${step.name} (${elapsed} ms)`);
    failed += 1;
    break;
  }
  console.log(`PASS: ${step.name} (${elapsed} ms)`);
}

process.exit(failed === 0 ? 0 : 1);
