#!/usr/bin/env node
/** [LAYER: UI] */
/**
 * Fail-closed Public Open-Source Release Publisher (`node bin/publish-public.mjs`).
 *
 * Keeps full local internal development history safely on local `main` / `internal-main`
 * while publishing a 100% verified, zero-leak tree to public `origin` (`CardSorting/MEOW-96`).
 *
 * Modes:
 *   --mode squash-release  Create a single clean release commit on `public-main` (use
 *                          `--orphan` for a 1-commit genesis reset, or append cleanly on
 *                          top of `origin/main` for ongoing releases), verify, and push.
 *   --mode scrub-history   Clone into an isolated temp mirror, run `git-filter-repo`
 *                          to strip all internal docs/skills/target artifacts across commits,
 *                          verify scrubbed HEAD & object graph, and optionally force-push.
 *
 * Safety defaults:
 *   - Runs in `--dry-run` unless `--push` is explicitly passed.
 *   - Requires `--confirm-reset-public-history` for any force-push (`scrub-history` or `--orphan`).
 *   - Never modifies or deletes `.internal/`, `.agents/`, or local gitignored developer files.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const SCRUB_EXACT_PATHS = [
  ".internal",
  ".agents",
  ".claude",
  ".cursor",
  ".clinerules",
  ".gemini",
  ".windsurf",
  ".vscode",
  ".dietcode",
  ".mcp.json",
  ".joy",
  ".ruby-lsp",
  "CLAUDE.md",
  "GEMINI.md",
  "crates/meow-joy/target",
  "crates/meow-joy/docs",
  "meow96-EO-2026-12-29.md",
  "meow96-Commission-Exposure-Control.md",
  "workflows",
  "spec/commerce-parity.matrix.json",
  "docs/breakwater",
  "docs/PRESSURE_COOKER_DOSSIER.md",
  "docs/PARITY_AND_ZENITH_PASSES.md",
  "docs/STAKEHOLDER_HANDOFF.md",
  "docs/adr/0006-project-breakwater-exposure-control-and-connect-liability.md",
  "docs/adr/0007-iron-citadel-hybrid-direct-liability-and-fortress-hardening.md",
  "docs/adr/0008-reap-constrained-edge-group-commit-wal-and-pods.md",
  "docs/playbooks/PB-004-project-breakwater-stop-recovery-and-rollback.md",
  "docs/postmortems/PM-004-split-tender-laundering-race-conditions-and-edge-bypass-hardening.md",
];

const SCRUB_GLOBS = [
  "meow96-EO-*.md",
  "meow96-Commission-*.md",
  "**/*_HANDOFF.md",
  "**/*_DOSSIER.md",
  "**/PRESSURE-COOKER*",
  "**/PRESSURE_COOKER*",
];

const REQUIRED_COMPILE_TIME_ASSETS = [
  "crates/meow-joy/.agents/skills/visual-docs/SKILL.md",
  "crates/meow-joy/.agents/skills/pressure-cooker/SKILL.md",
  "crates/meow-joy/.agents/skills/trust-integrity/SKILL.md",
];

function parseArgs(argv) {
  const opts = {
    mode: "squash-release",
    remote: "origin",
    branch: "main",
    push: false,
    orphan: false,
    confirmReset: false,
    message: "",
    tag: "",
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--mode" && argv[i + 1]) {
      opts.mode = argv[++i];
    } else if (a === "--remote" && argv[i + 1]) {
      opts.remote = argv[++i];
    } else if (a === "--branch" && argv[i + 1]) {
      opts.branch = argv[++i];
    } else if (a === "--message" && argv[i + 1]) {
      opts.message = argv[++i];
    } else if (a === "--tag" && argv[i + 1]) {
      opts.tag = argv[++i];
    } else if (a === "--push") {
      opts.push = true;
    } else if (a === "--dry-run") {
      opts.push = false;
    } else if (a === "--orphan") {
      opts.orphan = true;
    } else if (a === "--confirm-reset-public-history") {
      opts.confirmReset = true;
    } else if (a === "-h" || a === "--help") {
      console.log(
        "Usage: node bin/publish-public.mjs --mode <squash-release|scrub-history> [--remote origin] [--branch main] [--orphan] [--tag vX.Y.Z] [--message 'msg'] [--dry-run | --push [--confirm-reset-public-history]]"
      );
      process.exit(0);
    }
  }
  return opts;
}

function run(cmd, args, cwd = root, extraEnv = {}, capture = false) {
  const res = spawnSync(cmd, args, {
    cwd,
    encoding: "utf8",
    stdio: capture ? "pipe" : "inherit",
    maxBuffer: 50 * 1024 * 1024,
    env: { ...process.env, ...extraEnv },
  });
  if (res.status !== 0) {
    if (capture && res.stderr) process.stderr.write(res.stderr);
    throw new Error(`Command failed (${res.status}): ${cmd} ${args.join(" ")}`);
  }
  return res.stdout || "";
}

function runPreflightGates() {
  console.log("==> [1/4] Running fail-closed public surface & docs preflight gates...");
  run(process.execPath, ["bin/verify-public-surface.mjs"]);
  run(process.execPath, ["bin/docs-check.mjs", "."]);
  run(process.execPath, ["bin/meow-joy.mjs", "docs-check", "."]);
}

function verifyExportedTree(exportDir) {
  console.log(`==> Verifying exported public tree in ${exportDir}...`);
  for (const rel of REQUIRED_COMPILE_TIME_ASSETS) {
    if (!fs.existsSync(path.join(exportDir, rel))) {
      throw new Error(`Required compile-time include_str! asset missing from exported tree: ${rel}`);
    }
  }
  run(process.execPath, ["bin/verify-public-surface.mjs"], exportDir);
  run(process.execPath, ["bin/docs-check.mjs", "."], exportDir);
}

function runScrubHistory(opts) {
  const which = spawnSync("which", ["git-filter-repo"], { encoding: "utf8" });
  if (which.status !== 0 || !which.stdout.trim()) {
    throw new Error("git-filter-repo is required for --mode scrub-history (install: brew install git-filter-repo)");
  }
  const filterRepoBin = which.stdout.trim();

  const dirty = run("git", ["status", "--porcelain"], root, {}, true).trim();
  if (dirty) {
    throw new Error("Working tree has uncommitted changes. Commit your clean state on 'main' first.");
  }

  const remoteUrl = run("git", ["remote", "get-url", opts.remote], root, {}, true).trim();
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "meow96-public-scrub-"));
  const mirrorDir = path.join(tmpBase, "repo");
  const verifyDir = path.join(tmpBase, "verify-checkout");

  try {
    console.log(`==> [2/4] Cloning isolated mirror into ${mirrorDir} (local repo & .internal/ untouched)...`);
    run("git", ["clone", "--no-hardlinks", root, mirrorDir]);
    run("git", ["fetch", "--tags", root], mirrorDir);

    const beforeSize = run("git", ["count-objects", "-vH"], mirrorDir, {}, true);
    const pathsFile = path.join(tmpBase, "scrub-paths.txt");
    const lines = [
      ...SCRUB_EXACT_PATHS,
      ...SCRUB_GLOBS.map((g) => `glob:${g}`),
    ];
    fs.writeFileSync(pathsFile, `${lines.join("\n")}\n`, "utf8");

    console.log("==> [3/4] Running git-filter-repo --invert-paths across all commits...");
    run(filterRepoBin, ["--force", "--invert-paths", "--paths-from-file", pathsFile], mirrorDir);
    run("git", ["gc", "--prune=now", "--aggressive"], mirrorDir);

    const afterSize = run("git", ["count-objects", "-vH"], mirrorDir, {}, true);
    const scrubbedCommits = run("git", ["rev-list", "--count", "HEAD"], mirrorDir, {}, true).trim();

    fs.mkdirSync(verifyDir, { recursive: true });
    const tarProc = spawnSync("sh", ["-c", `git archive HEAD | tar -x -C "${verifyDir}"`], {
      cwd: mirrorDir,
      stdio: "inherit",
    });
    if (tarProc.status !== 0) throw new Error("Failed to export scrubbed HEAD for verification");
    verifyExportedTree(verifyDir);

    const extractPack = (s) => (/size-pack:\s*(.+)/.exec(s) || [])[1] || "unknown";
    console.log("\n=== SCRUBBED PUBLIC MIRROR SUMMARY ===");
    console.log(`Target remote : ${opts.remote} (${remoteUrl})`);
    console.log(`Commits       : ${scrubbedCommits}`);
    console.log(`Pack size     : ${extractPack(beforeSize)} -> ${extractPack(afterSize)}`);

    if (!opts.push) {
      console.log("\n[DRY-RUN COMPLETE] Zero remote changes made.");
      return;
    }
    if (!opts.confirmReset) {
      throw new Error("Refusing to force-push rewritten history without --confirm-reset-public-history");
    }

    console.log(`==> [4/4] Force-pushing scrubbed main to ${opts.remote} (${remoteUrl})...`);
    run("git", ["remote", "add", "public-target", remoteUrl], mirrorDir);
    run("git", ["push", "--force", "public-target", `HEAD:refs/heads/${opts.branch}`], mirrorDir, {
      MEOW96_ALLOW_PUBLIC_PUSH: "1",
    });
    console.log(`[PUBLISHED] Clean scrubbed history pushed to ${opts.remote}.`);
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
}

function runSquashRelease(opts) {
  const dirty = run("git", ["status", "--porcelain"], root, {}, true).trim();
  if (dirty) {
    throw new Error("Working tree has uncommitted changes. Commit your clean state on 'main' first.");
  }

  const remoteUrl = run("git", ["remote", "get-url", opts.remote], root, {}, true).trim();
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  const commitMsg = opts.message || `release: MEOW96 v${pkg.version} (public open-source release)`;
  const headTree = run("git", ["rev-parse", "HEAD^{tree}"], root, {}, true).trim();

  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "meow96-public-squash-"));
  const verifyDir = path.join(tmpBase, "verify-checkout");
  try {
    console.log("==> [2/4] Verifying exported HEAD tree in isolated directory...");
    fs.mkdirSync(verifyDir, { recursive: true });
    const tarProc = spawnSync("sh", ["-c", `git archive HEAD | tar -x -C "${verifyDir}"`], {
      cwd: root,
      stdio: "inherit",
    });
    if (tarProc.status !== 0) throw new Error("Failed to export HEAD tree");
    verifyExportedTree(verifyDir);

    console.log(`==> [3/4] Synthesizing clean ${opts.orphan ? "orphan genesis" : "linear"} public commit on refs/heads/public-main...`);
    const commitArgs = ["commit-tree", headTree, "-m", commitMsg];
    if (!opts.orphan) {
      const parentCheck = spawnSync("git", ["rev-parse", "--verify", `${opts.remote}/${opts.branch}`], {
        cwd: root,
        encoding: "utf8",
      });
      if (parentCheck.status === 0 && parentCheck.stdout.trim()) {
        commitArgs.push("-p", parentCheck.stdout.trim());
      }
    }
    const newCommit = run("git", commitArgs, root, {}, true).trim();
    run("git", ["update-ref", "refs/heads/public-main", newCommit]);

    console.log(`Prepared clean public commit: ${newCommit.slice(0, 12)} (branch: public-main -> ${opts.remote}/${opts.branch})`);
    if (!opts.push) {
      console.log("\n[DRY-RUN COMPLETE] Zero remote changes made.");
      return;
    }
    if (opts.orphan && !opts.confirmReset) {
      throw new Error("Refusing to force-push --orphan reset without --confirm-reset-public-history");
    }

    console.log(`==> [4/4] Pushing public-main to ${opts.remote} (${remoteUrl})...`);
    const pushArgs = ["push"];
    if (opts.orphan) pushArgs.push("--force");
    pushArgs.push(opts.remote, `refs/heads/public-main:refs/heads/${opts.branch}`);
    run("git", pushArgs, root, { MEOW96_ALLOW_PUBLIC_PUSH: "1" });
    if (opts.tag) {
      run("git", ["tag", "-f", opts.tag, newCommit], root);
      run("git", ["push", "--force", opts.remote, `refs/tags/${opts.tag}`], root, {
        MEOW96_ALLOW_PUBLIC_PUSH: "1",
      });
    }
    console.log(`[PUBLISHED] Clean public commit ${newCommit.slice(0, 12)} pushed to ${opts.remote}/${opts.branch}.`);
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  runPreflightGates();
  if (opts.mode === "scrub-history") {
    runScrubHistory(opts);
  } else if (opts.mode === "squash-release") {
    runSquashRelease(opts);
  } else {
    throw new Error(`Unknown --mode '${opts.mode}' (expected 'squash-release' or 'scrub-history')`);
  }
}

try {
  main();
} catch (err) {
  console.error(`[publish-public] FAILED: ${err.message}`);
  process.exit(1);
}
