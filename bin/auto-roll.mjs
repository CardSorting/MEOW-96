#!/usr/bin/env node
/** [LAYER: UI] */
// MEOW96 Fixed-Floor Architecture Gate Engine.
// Evaluates public fixed-floor gates (`spec/public-gates.matrix.json`), or local internal
// parity gates when `--internal` is passed (`.internal/spec/commerce-parity.matrix.json`).

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = new Set(process.argv.slice(2));
const internalMode = args.has("--internal");
const matrixPath = internalMode
  ? path.join(root, ".internal", "spec", "commerce-parity.matrix.json")
  : path.join(root, "spec", "public-gates.matrix.json");
const stateDir = path.join(root, ".joy-state");
const ledgerPath = path.join(stateDir, "auto-roll-ledger.json");
const strictMode = args.has("--strict");
const runVerify = args.has("--verify");
const jsonMode = args.has("--json");

function runJson(cmd, cmdArgs) {
  const res = spawnSync(cmd, cmdArgs, { cwd: root, encoding: "utf8" });
  return {
    status: res.status ?? 1,
    stdout: res.stdout || "",
    stderr: res.stderr || "",
  };
}

function scanSrcFileLines(maxLines) {
  const srcRoot = path.join(root, "src");
  let maxObserved = 0;
  let oversized = 0;
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.endsWith(".rs")) {
        const lines = fs.readFileSync(full, "utf8").split("\n").length;
        if (lines > maxObserved) maxObserved = lines;
        if (lines > maxLines) oversized += 1;
      }
    }
  };
  if (fs.existsSync(srcRoot)) walk(srcRoot);
  return { max_src_lines: maxObserved, oversized_src_files: oversized };
}

function parseArchMetrics(maxSrcLines) {
  const txt = runJson(process.execPath, ["bin/meow-joy.mjs", "arch", "baseline", "."]).stdout;
  const num = (re) => {
    const m = re.exec(txt);
    return m ? Number(m[1]) : -1;
  };
  const sizeStats = scanSrcFileLines(maxSrcLines);
  return {
    outliers: num(/outliers=(\d+)/),
    unbounded_state: num(/unbounded_state=(\d+)/),
    boundary_violations: num(/boundary_violations=(\d+)/),
    files: num(/Workspace:\s+(\d+)\s+files/),
    merkle: (/Merkle:\s+([a-f0-9]+)/.exec(txt) || [])[1] || "",
    ...sizeStats,
  };
}

function parseDoctorMetrics() {
  const res = runJson(process.execPath, ["bin/meow-joy.mjs", "doctor", ".", "--json"]);
  if (res.status === 0 || res.stdout.trim().startsWith("{")) {
    try {
      const d = JSON.parse(res.stdout);
      const arch = (d.pillars || []).find((p) => p.id === "arch-rot");
      const rotMatch = /Rot\s+([0-9.]+)%/.exec(arch?.summary || "");
      return {
        verdict: d.verdict || "UNKNOWN",
        passCount: Number(d.passCount ?? 0),
        failCount: Number(d.failCount ?? 0),
        rotPct: rotMatch ? Number(rotMatch[1]) : 0,
      };
    } catch {
      // Fallback below
    }
  }
  return { verdict: "ERROR", passCount: 0, failCount: 5, rotPct: 0 };
}

function parseTrustMetrics() {
  const res = runJson(process.execPath, [
    "bin/meow-joy.mjs",
    "trust",
    "scan",
    ".",
    "--mode",
    "full-audit",
    "--json",
  ]);
  try {
    const t = JSON.parse(res.stdout);
    const list = Array.isArray(t.findings) ? t.findings : [];
    const blocking = list.filter((f) => {
      const sev = String(f.severity || "").toLowerCase();
      return sev === "critical" || sev === "high";
    }).length;
    return { findings: list.length, blocking, status: t.status || "UNKNOWN" };
  } catch {
    return { findings: -1, blocking: -1, status: "PARSE_ERROR" };
  }
}

function evaluateCapability(cap, arch) {
  const failures = [];
  for (const chk of cap.checks) {
    if (chk.kind === "file_contains") {
      const full = path.join(root, chk.path);
      if (!fs.existsSync(full)) {
        failures.push(`missing file ${chk.path}`);
        continue;
      }
      const text = fs.readFileSync(full, "utf8");
      if (!text.includes(chk.pattern)) {
        failures.push(`${chk.path} missing '${chk.pattern}'`);
      }
    } else if (chk.kind === "arch_metric") {
      const actual = arch[chk.metric];
      if (actual < 0 || actual > chk.max) {
        failures.push(`arch.${chk.metric}=${actual} > max ${chk.max}`);
      }
    }
  }
  return {
    id: cap.id,
    pass: cap.pass,
    name: cap.name,
    satisfied: failures.length === 0,
    failures,
  };
}

function collectFloorFailures(floors, arch, doctor, trust) {
  const failures = [];
  if (typeof floors.maxComplexityOutliers === "number" && arch.outliers > floors.maxComplexityOutliers) {
    failures.push(`complexity outliers ${arch.outliers} > ${floors.maxComplexityOutliers}`);
  }
  if (typeof floors.maxBoundaryViolations === "number" && (arch.boundary_violations < 0 || arch.boundary_violations > floors.maxBoundaryViolations)) {
    failures.push(`boundary violations ${arch.boundary_violations} > ${floors.maxBoundaryViolations}`);
  }
  if (arch.unbounded_state > floors.maxUnboundedState) {
    failures.push(`unbounded state ${arch.unbounded_state} > ${floors.maxUnboundedState}`);
  }
  if (typeof floors.maxTrustBlockingFindings === "number") {
    if (trust.blocking < 0 || trust.blocking > floors.maxTrustBlockingFindings) {
      failures.push(`trust high/crit findings ${trust.blocking} > ${floors.maxTrustBlockingFindings}`);
    }
  } else if (typeof floors.maxTrustFindings === "number" && (trust.findings < 0 || trust.findings > floors.maxTrustFindings)) {
    failures.push(`trust findings ${trust.findings} > ${floors.maxTrustFindings}`);
  }
  if (doctor.passCount < floors.minDoctorPassPillars || doctor.failCount > 0) {
    failures.push(`doctor pillars ${doctor.passCount}/5 (fail=${doctor.failCount})`);
  }
  if (doctor.rotPct < floors.minRotIndexPct) {
    failures.push(`rot index ${doctor.rotPct}% < ${floors.minRotIndexPct}%`);
  }
  if (floors.maxSrcFileLines && arch.oversized_src_files > 0) {
    failures.push(`oversized src files ${arch.oversized_src_files} (max ${arch.max_src_lines} > ${floors.maxSrcFileLines})`);
  }
  return failures;
}

function appendPassLedger(entryBase) {
  fs.mkdirSync(stateDir, { recursive: true });
  let ledger = { passes: [] };
  if (fs.existsSync(ledgerPath)) {
    try {
      ledger = JSON.parse(fs.readFileSync(ledgerPath, "utf8"));
    } catch {
      ledger = { passes: [] };
    }
  }
  const entry = { passNumber: ledger.passes.length + 1, ...entryBase };
  ledger.passes.push(entry);
  if (ledger.passes.length > 64) {
    ledger.passes = ledger.passes.slice(-64);
  }
  fs.writeFileSync(ledgerPath, JSON.stringify(ledger, null, 2));
  return entry;
}

function renderPassOutput(entry, evaluated) {
  if (jsonMode) {
    console.log(JSON.stringify({ entry, capabilities: evaluated }, null, 2));
    return;
  }
  const { arch, doctor, trust, floorFailures } = entry;
  console.log(`\n=== MEOW96 FIXED-FLOOR ARCHITECTURE GATE PASS #${entry.passNumber} ===`);
  console.log(
    `Gates: ${entry.parityPct}% (${entry.satisfiedCount}/${entry.totalCapabilities}) | Boundary Violations: ${arch.boundary_violations} | Unbounded: ${arch.unbounded_state} | Trust High/Crit: ${trust.blocking} | Doctor: ${doctor.passCount}/5 (${doctor.verdict}) | Rot: ${doctor.rotPct}%`
  );
  for (const cap of evaluated) {
    const tag = cap.satisfied ? "[PASS]" : "[OPEN]";
    const detail = cap.satisfied ? "" : ` -> ${cap.failures.join("; ")}`;
    console.log(`  ${tag} ${cap.id} (Pass ${cap.pass}) ${cap.name}${detail}`);
  }
  if (floorFailures.length > 0) {
    console.log(`Floor Deficits: ${floorFailures.join(" | ")}`);
  }
  console.log(`Verdict: ${entry.converged ? "CONVERGED" : "ROLL_NEXT_PASS"}`);
}

function main() {
  const matrix = JSON.parse(fs.readFileSync(matrixPath, "utf8"));
  const arch = parseArchMetrics(matrix.fixedFloors.maxSrcFileLines || 800);
  const doctor = parseDoctorMetrics();
  const trust = parseTrustMetrics();
  const evaluated = matrix.capabilities.map((cap) => evaluateCapability(cap, arch));
  const satisfiedCount = evaluated.filter((c) => c.satisfied).length;
  const parityPct = Math.round((satisfiedCount / evaluated.length) * 1000) / 10;

  const floorFailures = collectFloorFailures(matrix.fixedFloors, arch, doctor, trust);
  let verifyPassed = null;
  if (runVerify) {
    const v = spawnSync(process.execPath, ["bin/verify.mjs"], { cwd: root, stdio: "inherit" });
    verifyPassed = v.status === 0;
    if (!verifyPassed) floorFailures.push("npm run verify failed");
  }

  const converged =
    satisfiedCount === evaluated.length &&
    floorFailures.length === 0 &&
    verifyPassed !== false;

  const entry = appendPassLedger({
    timestamp: new Date().toISOString(),
    parityPct,
    satisfiedCount,
    totalCapabilities: evaluated.length,
    arch,
    doctor,
    trust,
    verifyPassed,
    floorFailures,
    converged,
    pendingCapabilities: evaluated.filter((c) => !c.satisfied).map((c) => c.id),
  });
  renderPassOutput(entry, evaluated);

  if (strictMode && !converged) {
    process.exit(1);
  }
}

main();
