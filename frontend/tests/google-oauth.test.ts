// [LAYER: UI]
import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import type { AddressInfo } from "node:net";
import {
  buildGoogleOAuthStartUrl,
  getGoogleOAuthConfig,
  invalidateGoogleOAuthConfigCache,
} from "../src/api/auth.ts";
import { humanizeGoogleOAuthError } from "../src/lib/onboarding.ts";

test("Google OAuth client helpers fetch/cache config, sanitize returnTo, and humanize errors", async () => {
  invalidateGoogleOAuthConfigCache();
  let configCalls = 0;

  const server = http.createServer((req, res) => {
    res.setHeader("Content-Type", "application/json");
    if (req.method === "GET" && req.url === "/v1/auth/google/config") {
      configCalls += 1;
      res.writeHead(200);
      res.end(JSON.stringify({ configured: true }));
      return;
    }
    res.writeHead(404);
    res.end(JSON.stringify({ error: { code: "not_found", message: "not found" } }));
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as AddressInfo).port;
  const settings = { apiBaseUrl: `http://127.0.0.1:${port}`, bearerToken: "" };

  try {
    const cfg1 = await getGoogleOAuthConfig(settings);
    assert.deepEqual(cfg1, { configured: true });
    const cfg2 = await getGoogleOAuthConfig(settings);
    assert.deepEqual(cfg2, { configured: true });
    assert.equal(configCalls, 1);

    const safeUrl = buildGoogleOAuthStartUrl(
      { returnTo: "/console/products", mode: "signup" },
      settings,
    );
    assert.equal(
      safeUrl,
      `http://127.0.0.1:${port}/v1/auth/google/start?return_to=%2Fconsole%2Fproducts&mode=signup`,
    );

    const sanitizedUrl = buildGoogleOAuthStartUrl(
      { returnTo: "https://evil.example/phish", mode: "login" },
      settings,
    );
    assert.equal(
      sanitizedUrl,
      `http://127.0.0.1:${port}/v1/auth/google/start?return_to=%2Fconsole&mode=login`,
    );

    assert.equal(humanizeGoogleOAuthError("cancelled").title, "Google sign-in cancelled");
    assert.equal(humanizeGoogleOAuthError("email_unverified").canRetry, false);
    assert.equal(humanizeGoogleOAuthError("account_suspended").title, "Account suspended");
    assert.equal(humanizeGoogleOAuthError("state_reused").canRetry, true);
  } finally {
    invalidateGoogleOAuthConfigCache();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
