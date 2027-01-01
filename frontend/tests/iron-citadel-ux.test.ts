// [LAYER: UI]
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { ApiError, parseRetryAfterHeader } from "../src/api/http.ts";
import { EN_MESSAGES } from "../src/i18n/packs/en.ts";
import { ingestAdminProviderUsage } from "../src/api/admin.ts";
import { classifySecurityError } from "../src/lib/auth-errors.ts";
import { formatRetryCountdown, humanizeAuthError } from "../src/lib/onboarding.ts";

test("parseRetryAfterHeader parses delta-seconds, HTTP dates, and clamps invalid values", () => {
  assert.equal(parseRetryAfterHeader("45"), 45);
  assert.equal(parseRetryAfterHeader(" 120 "), 120);
  assert.equal(parseRetryAfterHeader("0"), undefined);
  assert.equal(parseRetryAfterHeader("-5"), undefined);
  assert.equal(parseRetryAfterHeader("999999"), 86400);
  assert.equal(parseRetryAfterHeader("not-a-date"), undefined);

  const futureDate = new Date(Date.now() + 30_000).toUTCString();
  const parsedDate = parseRetryAfterHeader(futureDate);
  assert.ok(parsedDate !== undefined && parsedDate >= 25 && parsedDate <= 35);
});

test("formatRetryCountdown formats seconds, minutes, and hours clearly", () => {
  assert.equal(formatRetryCountdown(5), "5s");
  assert.equal(formatRetryCountdown(60), "1m");
  assert.equal(formatRetryCountdown(95), "1m 35s");
  assert.equal(formatRetryCountdown(3600), "1h");
  assert.equal(formatRetryCountdown(5400), "1h 30m");
});

test("humanizeAuthError surfaces Retry-After countdowns, disposable email guidance, 503 busy state, and requestId", () => {
  const rlErr = new ApiError(
    "too many signup requests; retry shortly",
    429,
    "rate_limited",
    undefined,
    45,
    "req_abc123",
  );
  const rlFriendly = humanizeAuthError(rlErr, "signup");
  assert.equal(rlFriendly.isRateLimited, true);
  assert.equal(rlFriendly.retryAfterSecs, 45);
  assert.equal(rlFriendly.requestId, "req_abc123");
  assert.match(rlFriendly.message, /45s/);

  const dispErr = new ApiError(
    "disposable email domains are not permitted for account registration",
    400,
    "bad_request",
  );
  const dispFriendly = humanizeAuthError(dispErr, "signup");
  assert.equal(dispFriendly.isDisposableEmail, true);
  assert.match(dispFriendly.title, /Permanent email/i);

  const busyErr = new ApiError(
    "authentication capacity saturated; retry shortly",
    503,
    "service_overloaded",
    undefined,
    5,
    "req_busy99",
  );
  const busyFriendly = humanizeAuthError(busyErr, "login");
  assert.equal(busyFriendly.isOverloaded, true);
  assert.equal(busyFriendly.retryAfterSecs, 5);
  assert.equal(busyFriendly.requestId, "req_busy99");
  assert.match(busyFriendly.message, /5s/);
});

test("CommandPalette, KeyboardShortcutsModal, ConsoleLayout, and auth screens wire navigation & cooldown ergonomics", () => {
  const srcRoot = path.resolve(import.meta.dirname, "../src");
  const consoleLayout = fs.readFileSync(path.join(srcRoot, "layouts/ConsoleLayout.tsx"), "utf8");
  const shortcutsModal = fs.readFileSync(
    path.join(srcRoot, "components/ui/KeyboardShortcutsModal.tsx"),
    "utf8",
  );
  const commandPalette = fs.readFileSync(
    path.join(srcRoot, "components/ui/CommandPalette.tsx"),
    "utf8",
  );
  const consoleAuth = fs.readFileSync(
    path.join(srcRoot, "pages/console/ConsoleAuthPage.tsx"),
    "utf8",
  );
  const storeAccount = fs.readFileSync(
    path.join(srcRoot, "pages/storefront/StoreAccountPage.tsx"),
    "utf8",
  );

  for (const key of ["m: ROUTES.consoleMessages", "u: ROUTES.consoleCustomers", "l: ROUTES.consoleLinks"]) {
    assert.ok(consoleLayout.includes(key), `ConsoleLayout missing chord ${key}`);
  }
  assert.ok(
    shortcutsModal.includes("Platform Admin Go-To Chords") ||
      (shortcutsModal.includes("ui.shortcuts.groupAdmin") &&
        EN_MESSAGES["ui.shortcuts.groupAdmin"] === "Platform Admin Go-To Chords"),
  );
  assert.ok(
    shortcutsModal.includes("Seller Console Go-To Chords") ||
      (shortcutsModal.includes("ui.shortcuts.groupConsole") &&
        EN_MESSAGES["ui.shortcuts.groupConsole"] === "Seller Console Go-To Chords"),
  );
  assert.ok(
    commandPalette.includes("Filter results by category") ||
      (commandPalette.includes("ui.cmd.filterAria") &&
        EN_MESSAGES["ui.cmd.filterAria"] === "Filter results by category"),
  );
  assert.ok(consoleAuth.includes("AuthErrorAlert") && consoleAuth.includes("useRetryCountdown"));
  assert.ok(storeAccount.includes("AuthErrorAlert") && storeAccount.includes("useRetryCountdown"));

  const commandPaletteSrc = commandPalette;
  assert.ok(commandPaletteSrc.includes("admin-security-telemetry"));
  assert.ok(commandPaletteSrc.includes("admin-account-containment"));

  const adminAuditSrc = fs.readFileSync(path.join(srcRoot, "pages/admin/AdminAuditPage.tsx"), "utf8");
  const adminUsersSrc = fs.readFileSync(path.join(srcRoot, "pages/admin/AdminUsersPage.tsx"), "utf8");
  const adminOverviewSrc = fs.readFileSync(
    path.join(srcRoot, "pages/admin/AdminOverviewPage.tsx"),
    "utf8",
  );
  assert.ok(adminAuditSrc.includes("useSearchParams") && adminAuditSrc.includes("useAsyncSequence"));
  assert.ok(adminAuditSrc.includes("getAdminEconomicContainment"));
  const adminTelemetryPanelSrc = fs.readFileSync(
    path.join(srcRoot, "pages/admin/AdminSecurityTelemetryPanel.tsx"),
    "utf8",
  );
  assert.ok(
    adminTelemetryPanelSrc.includes("updateAdminEconomicContainment") &&
      adminTelemetryPanelSrc.includes("platform:ops:write") &&
      (adminTelemetryPanelSrc.includes("Economic Containment") ||
        (adminTelemetryPanelSrc.includes("admin.ext.audit.economicsTitle") &&
          EN_MESSAGES["admin.ext.audit.economicsTitle"].includes("Economic Containment"))),
  );
  assert.ok(adminUsersSrc.includes("useAsyncSequence") && adminUsersSrc.includes("if (busyId) return;"));
  assert.ok(
    adminOverviewSrc.includes("useAsyncSequence") && adminOverviewSrc.includes("?tab=telemetry"),
  );
});

test("classifySecurityError distinguishes all 7 security states without enumerating accounts or thresholds", () => {
  const badCreds = classifySecurityError(
    new ApiError("invalid email or password", 401, "unauthorized"),
    "login",
  );
  assert.equal(badCreds.kind, "invalid_credentials");

  const verReq = classifySecurityError(
    new ApiError("additional verification is required before signing in", 403, "verification_required"),
    "login",
  );
  assert.equal(verReq.kind, "verification_required");

  const restricted = classifySecurityError(
    new ApiError(
      "this account is temporarily restricted due to unusual activity",
      403,
      "account_restricted",
      undefined,
      180,
    ),
    "login",
  );
  assert.equal(restricted.kind, "suspicious_restriction");
  assert.equal(restricted.retryAfterSecs, 180);

  const suspended = classifySecurityError(
    new ApiError("this account has been suspended by an administrator", 403, "account_suspended"),
    "login",
  );
  assert.equal(suspended.kind, "account_suspended");
  assert.equal(suspended.canRetry, false);

  const expired = classifySecurityError(
    new ApiError("token expired", 401, "unauthorized"),
    "authenticated",
  );
  assert.equal(expired.kind, "session_expired");

  const rl = classifySecurityError(
    new ApiError("too many requests", 429, "rate_limited", undefined, 45),
    "login",
  );
  assert.equal(rl.kind, "rate_limited");
  assert.ok(!rl.message.includes("60/min"));

  const busy = classifySecurityError(
    new ApiError("capacity saturated", 503, "service_overloaded", undefined, 5),
    "login",
  );
  assert.equal(busy.kind, "service_overloaded");
});

test("Phase V.5 Admin Security Telemetry Panel renders revision, storage health, budget state, explicit recovery, and expected_revision CAS", () => {
  const srcRoot = path.resolve(import.meta.dirname, "../src");
  const panel = fs.readFileSync(
    path.join(srcRoot, "pages/admin/AdminSecurityTelemetryPanel.tsx"),
    "utf8",
  );
  const adminApi = fs.readFileSync(path.join(srcRoot, "api/admin.ts"), "utf8");
  const adminTypes = fs.readFileSync(path.join(srcRoot, "types/admin.ts"), "utf8");

  assert.ok(panel.includes("Revision v{economics.policy_revision}"));
  assert.ok(panel.includes("economics.policy_storage_healthy"));
  assert.ok(panel.includes("Budget State:"));
  assert.ok(panel.includes("Authorize Recovery"));
  assert.ok(panel.includes("expected_revision: economics.policy_revision"));
  assert.ok(panel.includes("explicit_recovery: true"));
  assert.ok(adminApi.includes("ingestAdminProviderUsage"));
  assert.equal(typeof ingestAdminProviderUsage, "function");
  assert.ok(adminTypes.includes("ProviderUsageObservation"));
});
