#!/usr/bin/env node
/** [LAYER: UI] */
// MEOW96 Diataxis + Institutional Memory Documentation Governance & Link Integrity Validator.
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(process.argv[2] || ".");
const REQUIRED_DOCS = [
  "README.md",
  "AGENTS.md",
  "CHANGELOG.md",
  "DESIGN.md",
  "PRODUCT.md",
  "ROADMAP.md",
  "CONTRIBUTING.md",
  "GOVERNANCE.md",
  "SECURITY.md",
  "docs/README.md",
  "docs/DOCS_GUIDE.md",
  "docs/CONSTITUTION.md",
  "docs/MAINTAINER.md",
  "docs/GETTING_STARTED.md",
  "docs/OPERATIONS.md",
  "docs/SECURITY_BEST_PRACTICES.md",
  "docs/GLOSSARY.md",
  "docs/ARCHITECTURE.md",
  "docs/CODE_TO_DOC_MAP.md",
  "docs/WHITEPAPER.md",
  "docs/PHILOSOPHY.md",
  "docs/adr/README.md",
  "docs/adr/0000-adr-template.md",
  "docs/adr/0001-partitioned-commerce-kernel.md",
  "docs/adr/0002-fair-checkout-admission-and-edge-cart-coherence.md",
  "docs/adr/0003-sqlite-wal-rw-split-pool-and-persistence.md",
  "docs/adr/0004-non-hol-outbox-dns-rebinding-ssrf-and-stripe-sandbox.md",
  "docs/adr/0005-quarantined-creator-extensions-and-brand-distillation.md",
  "docs/playbooks/README.md",
  "docs/playbooks/PB-001-checkout-swarm-and-settlement-recovery.md",
  "docs/playbooks/PB-002-tenant-quarantine-outbox-dlq-and-economic-containment.md",
  "docs/playbooks/PB-003-sqlite-wal-recovery-and-outbox-ssrf-triage.md",
  "docs/postmortems/README.md",
  "docs/postmortems/0000-postmortem-template.md",
  "docs/postmortems/PM-001-single-mutex-sqlite-and-volatile-core-stores.md",
  "docs/postmortems/PM-002-outbox-hol-blocking-and-dns-rebinding-ssrf.md",
  "docs/postmortems/PM-003-debug-mode-soak-and-main-complexity-outlier.md",
  "docs/kb/README.md",
  "docs/kb/symptom-diagnosis-matrix.md",
  "docs/kb/faq-and-edge-cases.md",
  "docs/api/README.md",
  "docs/api/http-and-cli.md",
];

const HUB_DIRS = [
  "docs/adr",
  "docs/playbooks",
  "docs/postmortems",
  "docs/kb",
  "docs/api",
];

const IGNORE_DIRS = new Set([
  "node_modules",
  "target",
  ".git",
  "vendor",
  "crates",
  ".agents",
  ".internal",
  ".dietcode",
  ".vscode",
  "dist",
  ".joy-state",
]);
const errors = [];

for (const rel of REQUIRED_DOCS) {
  if (!fs.existsSync(path.join(root, rel))) {
    errors.push(`Missing required documentation file: ${rel}`);
  }
}

// Verify every hub README.md indexes all sibling .md files.
for (const hubDir of HUB_DIRS) {
  const fullDir = path.join(root, hubDir);
  const hubPath = path.join(fullDir, "README.md");
  if (!fs.existsSync(fullDir) || !fs.existsSync(hubPath)) continue;
  const hubText = fs.readFileSync(hubPath, "utf8");
  for (const entry of fs.readdirSync(fullDir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith(".md") && entry.name !== "README.md") {
      if (!hubText.includes(entry.name)) {
        errors.push(`${hubDir}/README.md: missing index link to sibling doc '${entry.name}'`);
      }
    }
  }
}

// Verify new ADR-0003+ records include mandatory MADR sections.
const adrDir = path.join(root, "docs/adr");
if (fs.existsSync(adrDir)) {
  const requiredSections = ["## Context", "## Decision", "## Consequences", "## Verification"];
  for (const entry of fs.readdirSync(adrDir, { withFileTypes: true })) {
    if (entry.isFile() && /^(0000|000[3-9]|00[1-9]\d|0[1-9]\d\d)/.test(entry.name) && entry.name.endsWith(".md")) {
      const content = fs.readFileSync(path.join(adrDir, entry.name), "utf8");
      for (const sec of requiredSections) {
        if (!content.includes(sec)) {
          errors.push(`docs/adr/${entry.name}: missing mandatory MADR section '${sec}'`);
        }
      }
    }
  }
}

function walkMarkdown(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    if (entry.isDirectory() && entry.name.startsWith(".") && entry.name !== ".github") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkMarkdown(full, out);
    else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) out.push(full);
  }
  return out;
}

const LINK_RE = /\[[^\]]+\]\(([^)]+)\)/g;
let totalLinks = 0;
for (const file of walkMarkdown(root)) {
  const rel = path.relative(root, file);
  const text = fs.readFileSync(file, "utf8");
  if (!text.slice(0, 500).includes("[LAYER:")) {
    errors.push(`${rel}: missing top-of-file [LAYER: <ZONE>] header tag`);
  }
  if (text.includes("file:///Users/") || text.includes("file:///home/")) {
    errors.push(`${rel}: contains forbidden absolute file:// local path link`);
  }
  for (const m of text.matchAll(LINK_RE)) {
    const rawTarget = m[1].trim();
    if (
      rawTarget.startsWith("http://") ||
      rawTarget.startsWith("https://") ||
      rawTarget.startsWith("mailto:") ||
      rawTarget.startsWith("#")
    ) {
      continue;
    }
    const clean = rawTarget.split("#")[0].split("?")[0];
    if (!clean) continue;
    totalLinks += 1;
    const resolved = path.resolve(path.dirname(file), clean);
    if (!fs.existsSync(resolved)) {
      errors.push(`${rel}: broken relative link -> ${rawTarget}`);
    }
  }
}

if (errors.length > 0) {
  console.error("[docs-check] FAILED:");
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(
  `[docs-check] PASSED (${REQUIRED_DOCS.length} required docs, ${HUB_DIRS.length} hubs indexed, ${totalLinks} relative links verified).`,
);
