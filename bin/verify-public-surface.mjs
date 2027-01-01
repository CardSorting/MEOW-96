#!/usr/bin/env node
/** [LAYER: UI] */
/**
 * Zero-dependency Public Open-Source Exposure & Leak Guardrail (`node bin/verify-public-surface.mjs`).
 * Ensures internal incident orders, commissions, proprietary methodologies, agent skills,
 * build target binaries, and personal developer paths never enter the public Git tree —
 * while allowing the internal team to keep unmasked docs safely in gitignored `.internal/`.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const wantJson = process.argv.includes("--json");

const REQUIRED_GITIGNORE_RULES = [
  "/.internal/",
  "/.agents/",
  "/.claude/",
  "/.cursor/",
  "/.clinerules/",
  "/.gemini/",
  "/.windsurf/",
  "/.vscode/",
  "/.dietcode/",
  "/crates/meow-joy/target/",
  "/meow96-EO-*.md",
  "/meow96-Commission-*.md",
  "/workflows/",
  "/spec/commerce-parity.matrix.json",
  "/crates/meow-joy/docs/",
  "/docs/breakwater/",
  "/docs/PRESSURE_COOKER_DOSSIER.md",
  "/docs/PARITY_AND_ZENITH_PASSES.md",
  "/docs/STAKEHOLDER_HANDOFF.md",
  "**/*_HANDOFF.md",
  "**/*_DOSSIER.md",
  "**/PRESSURE-COOKER*.MD",
];

const FORBIDDEN_PUBLIC_PATH_PATTERNS = [
  /^\.internal\//,
  /^\.agents\//,
  /^\.claude\//,
  /^\.cursor\//,
  /^\.clinerules\//,
  /^\.gemini\//,
  /^\.windsurf\//,
  /^\.vscode\//,
  /^\.dietcode\//,
  /^\.mcp\.json$/,
  /^\.joy\//,
  /^\.ruby-lsp\//,
  /^CLAUDE\.md$/,
  /^GEMINI\.md$/,
  /^crates\/meow-joy\/target\//,
  /^crates\/meow-joy\/docs\//,
  /^meow96-EO-.*\.md$/i,
  /^meow96-Commission-.*\.md$/i,
  /^workflows\//,
  /^spec\/commerce-parity\.matrix\.json$/,
  /^docs\/breakwater\//,
  /^docs\/(PRESSURE_COOKER_DOSSIER|PARITY_AND_ZENITH_PASSES|STAKEHOLDER_HANDOFF)\.md$/,
  /^docs\/adr\/000[6-8]-.*\.md$/,
  /^docs\/playbooks\/PB-004-.*\.md$/,
  /^docs\/postmortems\/PM-004-.*\.md$/,
  /(^|\/)PRESSURE[-_]COOKER[^/]*\.md$/i,
];

const FORBIDDEN_DOC_CONTENT_RULES = [
  { id: "LOCAL_USER_PATH", re: /\/Users\/bozoegg\b|Desktop\/MEOW-JOY|Desktop\/HEAV3NS|Downloads\/GALXAI/i, hint: "Hardcoded personal filesystem path" },
  { id: "INTERNAL_INCIDENT_NAME", re: /\bWilliam\s+Cruz\b|\bDeputy\s+Gemini\b|500\s+in\s+suspected/i, hint: "Internal incident report / executive order detail" },
  { id: "INTERNAL_SOURCE_ORIGIN", re: /\bGALXAI(?:-SHOP)?\b/, hint: "Internal predecessor repository reference" },
  { id: "INTERNAL_CODENAME", re: /\bIron\s+Citadel\b|fraud-containment-kit/i, hint: "Internal risk-economics / tooling codename" },
  { id: "INTERNAL_TRIBUNE_CMD", re: /MAJO:\s*DOWNWARD\s+PRESSURE/i, hint: "Internal adversarial methodology trigger" },
  { id: "INTERNAL_DOC_REF", re: /PRESSURE_COOKER_DOSSIER|PARITY_AND_ZENITH_PASSES|STAKEHOLDER_HANDOFF|docs\/breakwater\/|0006-project-breakwater|0007-iron-citadel|0008-reap|PB-004-project-breakwater|PM-004-split-tender/, hint: "Reference to archived internal strategy/incident document" },
  { id: "IGNORED_DOTDIR_LINK", re: /\]\([^)]*(\.internal|\.agents|\.claude|\.cursor|\.dietcode|\.vscode)\//, hint: "Markdown link pointing into a gitignored local directory" },
];

const SKIP_CONTENT_SCAN_PREFIXES = [
  "crates/meow-joy/.agents/",
  "bin/verify-public-surface.mjs",
  "bin/publish-public.mjs",
];

function isTextScanCandidate(rel) {
  if (SKIP_CONTENT_SCAN_PREFIXES.some((p) => rel.startsWith(p))) return false;
  const lower = rel.toLowerCase();
  return (
    lower.endsWith(".md") ||
    lower.endsWith(".markdown") ||
    lower.startsWith("spec/") ||
    lower.startsWith(".githooks/") ||
    lower.startsWith(".github/")
  );
}

function isSourcePathScanCandidate(rel) {
  if (SKIP_CONTENT_SCAN_PREFIXES.some((p) => rel.startsWith(p))) return false;
  const lower = rel.toLowerCase();
  return (
    lower.endsWith(".rs") ||
    lower.endsWith(".mjs") ||
    lower.endsWith(".js") ||
    lower.endsWith(".ts") ||
    lower.endsWith(".tsx") ||
    lower.endsWith(".sh") ||
    lower.endsWith(".yml") ||
    lower.endsWith(".yaml") ||
    lower.endsWith(".toml") ||
    lower.endsWith(".json")
  );
}

function listPublicFiles() {
  const hasGit = fs.existsSync(path.join(root, ".git"));
  if (hasGit) {
    const res = spawnSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8", maxBuffer: 20 * 1024 * 1024 });
    if (res.status === 0) {
      return {
        mode: "git",
        files: res.stdout.split("\0").filter(Boolean),
      };
    }
  }
  const files = [];
  const walk = (dir, base = "") => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === ".git" || entry.name === "target" || entry.name === "node_modules" || entry.name === "dist") {
        continue;
      }
      if (entry.isSymbolicLink()) continue;
      const rel = base ? `${base}/${entry.name}` : entry.name;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, rel);
      else if (entry.isFile()) files.push(rel);
    }
  };
  walk(root);
  return { mode: "fs", files };
}

function checkTrackedIgnored(mode) {
  if (mode !== "git") return [];
  const res = spawnSync("git", ["ls-files", "-ci", "--exclude-standard", "-z"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
  });
  if (res.status !== 0) return [];
  return res.stdout.split("\0").filter(Boolean);
}

function main() {
  const missingGitignoreRules = [];
  const gitignorePath = path.join(root, ".gitignore");
  if (!fs.existsSync(gitignorePath)) {
    missingGitignoreRules.push(".gitignore file missing");
  } else {
    const lines = new Set(
      fs
        .readFileSync(gitignorePath, "utf8")
        .split(/\r?\n/)
        .map((l) => l.trim())
    );
    for (const rule of REQUIRED_GITIGNORE_RULES) {
      if (!lines.has(rule)) missingGitignoreRules.push(rule);
    }
  }

  const { mode, files } = listPublicFiles();
  const trackedIgnored = checkTrackedIgnored(mode);
  const forbiddenPaths = files.filter((rel) =>
    FORBIDDEN_PUBLIC_PATH_PATTERNS.some((re) => re.test(rel))
  );

  const contentLeaks = [];
  let docsScanned = 0;
  for (const rel of files) {
    if (!isTextScanCandidate(rel)) continue;
    const full = path.join(root, rel);
    if (!fs.existsSync(full)) continue;
    docsScanned += 1;
    const raw = fs.readFileSync(full, "utf8");
    const lines = raw.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      for (const rule of FORBIDDEN_DOC_CONTENT_RULES) {
        if (rule.re.test(lines[i])) {
          contentLeaks.push({
            file: rel,
            line: i + 1,
            rule: rule.id,
            hint: rule.hint,
          });
        }
      }
    }
  }

  for (const rel of files) {
    if (!isSourcePathScanCandidate(rel)) continue;
    const full = path.join(root, rel);
    if (!fs.existsSync(full)) continue;
    const raw = fs.readFileSync(full, "utf8");
    const lines = raw.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      if (/\/Users\/bozoegg\b|Desktop\/MEOW-JOY|Downloads\/GALXAI/i.test(lines[i])) {
        contentLeaks.push({
          file: rel,
          line: i + 1,
          rule: "LOCAL_USER_PATH",
          hint: "Hardcoded personal filesystem path in tracked source/config/script",
        });
      }
    }
  }

  const passed =
    missingGitignoreRules.length === 0 &&
    trackedIgnored.length === 0 &&
    forbiddenPaths.length === 0 &&
    contentLeaks.length === 0;

  const report = {
    passed,
    mode,
    publicFilesAudited: files.length,
    docsScanned,
    missingGitignoreRules,
    trackedIgnoredCount: trackedIgnored.length,
    trackedIgnored: trackedIgnored.slice(0, 25),
    forbiddenPathsCount: forbiddenPaths.length,
    forbiddenPaths: forbiddenPaths.slice(0, 25),
    contentLeaksCount: contentLeaks.length,
    contentLeaks: contentLeaks.slice(0, 25),
  };

  if (wantJson) {
    console.log(JSON.stringify(report, null, 2));
    process.exit(passed ? 0 : 1);
  }

  if (!passed) {
    console.error("======================================================================");
    console.error("  MEOW96 PUBLIC SURFACE EXPOSURE GUARD — FAILED");
    console.error("======================================================================");
    for (const r of missingGitignoreRules) console.error(`  [MISSING .gitignore] ${r}`);
    for (const f of report.trackedIgnored) console.error(`  [TRACKED IGNORED]    ${f}`);
    for (const f of report.forbiddenPaths) console.error(`  [FORBIDDEN PATH]     ${f}`);
    for (const l of report.contentLeaks) {
      console.error(`  [CONTENT LEAK]       ${l.file}:${l.line} (${l.rule}: ${l.hint})`);
    }
    console.error("======================================================================");
    process.exit(1);
  }

  console.log(
    `PUBLIC SURFACE OK — ${report.publicFilesAudited} public files audited (${report.docsScanned} docs/specs scanned, mode=${mode}), 0 tracked ignored files, 0 forbidden internal paths, 0 content/path leaks`
  );
}

main();
