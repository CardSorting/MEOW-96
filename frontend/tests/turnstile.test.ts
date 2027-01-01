// [LAYER: UI]
import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import type { AddressInfo } from "node:net";
import {
  getTurnstileConfig,
  invalidateTurnstileConfigCache,
  loginPlatformAccount,
  signupPlatformAccount,
} from "../src/api/auth.ts";
import { loginCustomerAccount, registerCustomerAccount } from "../src/api/storefront.ts";
import { humanizeAuthError } from "../src/lib/onboarding.ts";

test("Turnstile config & auth clients forward turnstile_token", async () => {
  invalidateTurnstileConfigCache();
  const seen: { method: string; url: string; body?: Record<string, unknown> }[] = [];

  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
    const raw = Buffer.concat(chunks).toString("utf8");
    const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : undefined;
    seen.push({ method: req.method ?? "GET", url: req.url ?? "", body });

    res.setHeader("Content-Type", "application/json");
    if (req.method === "GET" && req.url === "/v1/auth/turnstile") {
      res.writeHead(200);
      res.end(JSON.stringify({ enabled: true, site_key: "1x00000000000000000000AA" }));
      return;
    }
    if (req.method === "POST" && (req.url === "/v1/auth/signup" || req.url === "/v1/auth/login")) {
      res.writeHead(200);
      res.end(
        JSON.stringify({
          account_id: "acct_1",
          email: "merchant@acme.dev",
          display_name: "Acme",
          tenant_id: "ten_acme",
          tenant_name: "Acme",
          tenant_slug: "acme",
          plan_tier: "free",
          role_id: "tenant_owner",
          permissions: ["accounts:read"],
          token_id: "tok_1",
          bearer_token: "gx_secret",
          expires_at: null,
        }),
      );
      return;
    }
    res.writeHead(404);
    res.end(JSON.stringify({ error: { code: "not_found", message: "not found" } }));
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as AddressInfo).port;
  const settings = { apiBaseUrl: `http://127.0.0.1:${port}`, bearerToken: "" };

  try {
    const cfg = await getTurnstileConfig(settings);
    assert.deepEqual(cfg, { enabled: true, site_key: "1x00000000000000000000AA" });

    // Cached on second call
    const cfg2 = await getTurnstileConfig(settings);
    assert.deepEqual(cfg2, cfg);
    assert.equal(seen.filter((s) => s.url === "/v1/auth/turnstile").length, 1);

    await signupPlatformAccount(
      {
        email: "merchant@acme.dev",
        display_name: "Acme",
        password: "password123",
        turnstile_token: "ts_signup_tok",
      },
      settings,
    );
    await loginPlatformAccount(
      {
        email: "merchant@acme.dev",
        password: "password123",
        turnstile_token: "ts_login_tok",
      },
      settings,
    );

    assert.equal(seen[1].body?.turnstile_token, "ts_signup_tok");
    assert.equal(seen[2].body?.turnstile_token, "ts_login_tok");
  } finally {
    invalidateTurnstileConfigCache();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  // Verify humanizeAuthError maps Turnstile errors cleanly
  const friendly = humanizeAuthError(new Error("bot verification failed; please retry"), "login");
  assert.equal(friendly.title, "Verification required");
  assert.equal(friendly.canRetry, true);
  assert.equal(typeof registerCustomerAccount, "function");
  assert.equal(typeof loginCustomerAccount, "function");
});
