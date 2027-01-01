// [LAYER: UI]
import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import type { AddressInfo } from "node:net";
import {
  confirmPlatformPasswordReset,
  loginPlatformAccount,
  requestPlatformPasswordReset,
  signupPlatformAccount,
} from "../src/api/auth.ts";
import { apiFetch, ApiError } from "../src/api/http.ts";

test("API client executes auth contracts and surfaces structured ApiError", async () => {
  const seen: { method: string; url: string; auth?: string; body?: unknown }[] = [];

  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
    const raw = Buffer.concat(chunks).toString("utf8");
    const body = raw ? JSON.parse(raw) : undefined;
    seen.push({
      method: req.method ?? "GET",
      url: req.url ?? "",
      auth: req.headers.authorization,
      body,
    });

    res.setHeader("Content-Type", "application/json");
    if (req.method === "POST" && req.url === "/v1/auth/signup") {
      res.writeHead(201);
      res.end(
        JSON.stringify({
          account_id: "acct_1",
          email: "merchant@acme.dev",
          display_name: "Acme Merchant",
          tenant_id: "ten_acme",
          tenant_name: "Acme",
          tenant_slug: "acme",
          plan_tier: "pro",
          role_id: "tenant_owner",
          permissions: ["accounts:read"],
          token_id: "tok_1",
          bearer_token: "gx_secret",
          expires_at: null,
        }),
      );
      return;
    }

    if (req.method === "POST" && req.url === "/v1/auth/login") {
      if ((body as { password?: string })?.password === "bad") {
        res.writeHead(401);
        res.end(JSON.stringify({ error: { code: "UNAUTHORIZED", message: "Invalid credentials" } }));
        return;
      }
      res.writeHead(200);
      res.end(JSON.stringify({ bearer_token: "gx_login_tok", tenant_id: "ten_acme" }));
      return;
    }

    if (req.method === "GET" && req.url === "/v1/quotas") {
      res.writeHead(200);
      res.end(JSON.stringify({ tenant_id: "ten_acme", tier: "pro" }));
      return;
    }

    if (req.method === "POST" && req.url === "/v1/auth/forgot-password") {
      res.writeHead(200);
      res.end(JSON.stringify({ status: "ok", message: "If an account exists for that email, a password reset link has been sent." }));
      return;
    }

    if (req.method === "POST" && req.url === "/v1/auth/reset-password") {
      res.writeHead(200);
      res.end(JSON.stringify({ status: "ok", email: "merchant@acme.dev", message: "Updated." }));
      return;
    }

    res.writeHead(404);
    res.end(JSON.stringify({ error: { message: "Not found" } }));
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const conn = { apiBaseUrl: `http://127.0.0.1:${port}`, bearerToken: "" };

  try {
    const signup = await signupPlatformAccount(
      { email: "merchant@acme.dev", display_name: "Acme Merchant", password: "pw" },
      conn,
    );
    assert.equal(signup.tenant_id, "ten_acme");
    assert.equal(signup.bearer_token, "gx_secret");

    await assert.rejects(
      () => loginPlatformAccount({ email: "merchant@acme.dev", password: "bad" }, conn),
      (err: unknown) => err instanceof ApiError && err.status === 401 && err.message === "Invalid credentials",
    );

    const quota = await apiFetch<{ tier: string }>("/v1/quotas", {
      settings: { apiBaseUrl: conn.apiBaseUrl, bearerToken: "gx_secret" },
    });
    assert.equal(quota.tier, "pro");
    assert.equal(seen[2]?.auth, "Bearer gx_secret");

    const forgot = await requestPlatformPasswordReset({ email: "merchant@acme.dev" }, conn);
    assert.equal(forgot.status, "ok");

    const reset = await confirmPlatformPasswordReset(
      { token: "rst_demo", new_password: "NewPassword123!" },
      conn,
    );
    assert.equal(reset.status, "ok");
  } finally {
    server.close();
  }
});
