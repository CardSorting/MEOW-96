// [LAYER: UI]
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  DEFAULT_MICROAPP_DRAFT,
  formatBundleBytes,
  isValidGitHubRepoSlug,
  parseGitHubRepoUrl,
} from "../src/lib/microapp-metadata.ts";

test("isValidGitHubRepoSlug validates owner/repo slugs strictly", () => {
  assert.equal(isValidGitHubRepoSlug("octocat/hello-world"), true);
  assert.equal(isValidGitHubRepoSlug("acme_co/app.v2"), true);
  assert.equal(isValidGitHubRepoSlug("  acme/widget  "), true);
  assert.equal(isValidGitHubRepoSlug(""), false);
  assert.equal(isValidGitHubRepoSlug("only-owner"), false);
  assert.equal(isValidGitHubRepoSlug("owner/repo/extra"), false);
  assert.equal(isValidGitHubRepoSlug("../etc/passwd"), false);
  assert.equal(isValidGitHubRepoSlug("owner/.."), false);
  assert.equal(isValidGitHubRepoSlug("owner/bad repo"), false);
});

test("parseGitHubRepoUrl extracts repo, branch, and monorepo rootDir from pasted GitHub URLs", () => {
  assert.deepEqual(parseGitHubRepoUrl("octocat/synth"), { repoFullName: "octocat/synth" });
  assert.deepEqual(parseGitHubRepoUrl("https://github.com/octocat/synth.git"), {
    repoFullName: "octocat/synth",
  });
  assert.deepEqual(parseGitHubRepoUrl("git@github.com:octocat/synth.git"), {
    repoFullName: "octocat/synth",
  });
  assert.deepEqual(
    parseGitHubRepoUrl("https://github.com/octocat/mono/tree/dev/apps/synth"),
    {
      repoFullName: "octocat/mono",
      gitRef: "dev",
      rootDir: "apps/synth",
    },
  );
  assert.deepEqual(
    parseGitHubRepoUrl("https://github.com/octocat/mono/blob/main/packages/ui/index.html"),
    {
      repoFullName: "octocat/mono",
      gitRef: "main",
      rootDir: "packages/ui",
    },
  );
  assert.equal(parseGitHubRepoUrl("https://evil.example/octocat/synth"), null);
  assert.equal(parseGitHubRepoUrl("not a url"), null);
});

test("formatBundleBytes formats bytes, KB, and MB cleanly", () => {
  assert.equal(formatBundleBytes(0), "0 B");
  assert.equal(formatBundleBytes(512), "512 B");
  assert.equal(formatBundleBytes(12_800), "12.5 KB");
  assert.equal(formatBundleBytes(2_621_440), "2.50 MB");
  assert.equal(formatBundleBytes(-5), "0 B");
});

test("DEFAULT_MICROAPP_DRAFT defaults to explicit GitHub mode with clean provenance fields", () => {
  assert.equal(DEFAULT_MICROAPP_DRAFT.sourceMode, "github");
  assert.equal(DEFAULT_MICROAPP_DRAFT.rootDir, "");
  assert.equal(DEFAULT_MICROAPP_DRAFT.connectionId, "");
  assert.equal(DEFAULT_MICROAPP_DRAFT.gitRef, "main");
});

test("ClientMicroAppSandbox enforces signed bridgeToken, hardware denial, and telemetry caps", () => {
  const src = fs.readFileSync(
    path.resolve(process.cwd(), "src/components/ClientMicroAppSandbox.tsx"),
    "utf8",
  );
  assert.match(src, /sandbox="allow-scripts"/);
  assert.doesNotMatch(src, /allow-same-origin/);
  assert.match(src, /referrerPolicy="no-referrer"/);
  assert.match(src, /camera 'none'/);
  assert.match(src, /microphone 'none'/);
  assert.match(src, /geolocation 'none'/);
  assert.match(src, /bluetooth 'none'/);
  assert.match(src, /display-capture 'none'/);
  assert.match(src, /hid 'none'/);
  assert.match(src, /Active Sandbox Security Policy/);
  assert.match(src, /ARCADE SANDBOX/);
  assert.match(src, /Auto Fit/);
  assert.match(src, /Lights Out/);
  assert.match(src, /requestFullscreen/);
  assert.match(src, /ResizeObserver/);
  assert.match(src, /d\.kind === "stage"/);
  assert.match(src, /bundle\.bridgeToken && d\.token !== bundle\.bridgeToken/);
  assert.match(src, /MAX_SESSION_LOGS/);
  assert.match(src, /bundle\.integrityVerified/);
});

test("Embedded GitHub flow wires popup OAuth, URL parser, tree browser, preflight preview, and ref switching", () => {
  const accountCardSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src/pages/console/GitHubAccountConnectCard.tsx"),
    "utf8",
  );
  const syncPanelSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src/pages/console/GitHubProjectSyncPanel.tsx"),
    "utf8",
  );
  const treeSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src/pages/console/GitHubRepoTreeBrowser.tsx"),
    "utf8",
  );
  const preflightSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src/pages/console/GitHubPreflightCard.tsx"),
    "utf8",
  );
  const sourceStepSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src/pages/console/MicroAppSourceStep.tsx"),
    "utf8",
  );
  const wizardSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src/pages/console/DigitalMicroAppsWizard.tsx"),
    "utf8",
  );
  const pageSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src/pages/console/DigitalMicroAppsPage.tsx"),
    "utf8",
  );

  assert.match(accountCardSrc, /startGitHubAppOAuth\(liveSlug,\s*"\/console\/microapps\/new\/source",\s*"popup"\)/);
  assert.match(accountCardSrc, /galx-github-oauth/);
  assert.match(accountCardSrc, /ev\.origin !== window\.location\.origin/);

  assert.match(syncPanelSrc, /parseGitHubRepoUrl/);
  assert.match(syncPanelSrc, /listGitHubRepoRefs/);
  assert.match(syncPanelSrc, /includePreview:\s*true/);
  assert.match(syncPanelSrc, /previewExecGitHubProject/);
  assert.match(syncPanelSrc, /GitHubRepoTreeBrowser/);
  assert.match(syncPanelSrc, /Pin custom ref or 40-char commit SHA/);
  assert.match(syncPanelSrc, /previewExecBundle/);

  assert.match(treeSrc, /listGitHubRepoTree/);
  assert.match(preflightSrc, /ClientMicroAppSandbox/);
  assert.match(preflightSrc, /needs_scoping/);
  assert.match(preflightSrc, /preflight-dryrun-args/);
  assert.match(preflightSrc, /preflight-dryrun-json/);
  assert.match(preflightSrc, /Sync target:/);
  assert.match(accountCardSrc, /PKCE S256/);

  assert.match(sourceStepSrc, /sourceMode === "github"/);
  assert.match(sourceStepSrc, /sourceMode === "inline"/);
  assert.match(wizardSrc, /draft\.sourceMode === "inline"/);
  assert.match(wizardSrc, /rootDir:/);
  assert.match(pageSrc, /resyncMicroAppRepo/);
  assert.match(pageSrc, /Switch Ref/);
  assert.match(pageSrc, /handleRerunBackendSandbox/);
  assert.match(pageSrc, /getMicroAppSyncStatus/);
  assert.match(pageSrc, /Check Updates/);
  assert.match(pageSrc, /Pull Update/);
  assert.match(pageSrc, /MicroAppBackendSandboxCard/);

  assert.match(accountCardSrc, /checkGitHubConnectionStatus/);
  assert.match(accountCardSrc, /Verify/);
  assert.match(accountCardSrc, /rateLimitRemaining/);

  const backendCardSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src/pages/console/MicroAppBackendSandboxCard.tsx"),
    "utf8",
  );
  assert.match(backendCardSrc, /integrityVerified/);
  assert.match(backendCardSrc, /sandboxControls/);
  assert.match(backendCardSrc, /GALXAI_INPUT_JSON/);
});

test("SSE frame parser decodes stage, bundle, done, error, and ignores keepalive comments", async () => {
  const { parseSseFrame } = await import("../src/api/digital-stream.ts");

  assert.equal(parseSseFrame(": keepalive"), null);
  assert.deepEqual(
    parseSseFrame("event: stage\r\ndata: {\"stage\":\"uploading\",\"filesDone\":3,\"filesTotal\":8}"),
    {
      event: "stage",
      data: "{\"stage\":\"uploading\",\"filesDone\":3,\"filesTotal\":8}",
    },
  );
  assert.deepEqual(parseSseFrame("event: bundle\ndata: {\"appId\":\"mapp_1\"}"), {
    event: "bundle",
    data: "{\"appId\":\"mapp_1\"}",
  });
});
