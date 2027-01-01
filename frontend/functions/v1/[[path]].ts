// [LAYER: UI]
interface PagesProxyEnv {
  GALXAI_API?: {
    fetch: (input: Request | string, init?: RequestInit) => Promise<Response>;
  };
}

interface PagesProxyContext {
  request: Request;
  env: PagesProxyEnv;
}

const MAX_PROXY_BODY_BYTES = 16 * 1024 * 1024;
const DISABLED_CMS_PREFIX = "/v1/cms/sites/";

function canonicalizeProxyPath(rawPath: string): string {
  let decoded = rawPath || "/";
  for (let i = 0; i < 3; i++) {
    try {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    } catch {
      break;
    }
  }
  const segments: string[] = [];
  for (const part of decoded.replace(/\\/g, "/").split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") segments.pop();
    else segments.push(part);
  }
  return `/${segments.join("/")}`;
}

function isDisabledLegacyPaymentPath(canonicalPath: string): boolean {
  const lower = canonicalPath.toLowerCase();
  if (!lower.startsWith(DISABLED_CMS_PREFIX)) return false;
  const rest = lower.slice(DISABLED_CMS_PREFIX.length);
  const slash = rest.indexOf("/");
  if (slash <= 0) return false;
  const sub = rest.slice(slash);
  return (
    sub.startsWith("/ops/payments/") ||
    sub === "/ops/cart/checkout" ||
    sub.startsWith("/creator/stripe/") ||
    sub === "/creator/tip" ||
    sub === "/creator/subscribe" ||
    sub === "/creator/unlock-message" ||
    sub === "/digital/purchase"
  );
}

function encodeCanonicalPath(canonicalPath: string): string {
  if (canonicalPath === "/") return "/";
  return `/${canonicalPath
    .slice(1)
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/")}`;
}

const FORBIDDEN_PATH_SEQ_RE =
  /(?:%(?:25)?(?:2f|5c|00|23|3f)|%(?:25)?2e%(?:25)?2e|\\|(?:^|\/)\.\.(?:\/|$))/i;

export async function onRequest(context: PagesProxyContext): Promise<Response> {
  const { request, env } = context;
  const incomingUrl = new URL(request.url);

  // Reject encoded path traversal and `#`/`?`/NUL delimiter smuggling before canonicalization.
  if (FORBIDDEN_PATH_SEQ_RE.test(incomingUrl.pathname)) {
    return Response.json(
      { error: { code: "invalid_path", message: "invalid path traversal or delimiter sequence" } },
      { status: 400, headers: { "cache-control": "no-store" } }
    );
  }

  const canonicalPath = canonicalizeProxyPath(incomingUrl.pathname);
  // Fail-closed prefix lock: proxy must never escape `/v1` scope.
  if (canonicalPath !== "/v1" && !canonicalPath.startsWith("/v1/")) {
    return Response.json(
      { error: { code: "invalid_path", message: "proxy path escaped /v1 scope" } },
      { status: 400, headers: { "cache-control": "no-store" } }
    );
  }

  if (isDisabledLegacyPaymentPath(canonicalPath)) {
    return Response.json(
      {
        error: {
          code: "breakwater_route_disabled",
          message: "legacy payment route is disabled by Project Breakwater ($0 default exposure policy)",
        },
      },
      { status: 503, headers: { "cache-control": "no-store" } }
    );
  }

  const clRaw = request.headers.get("content-length");
  if (clRaw) {
    const cl = Number(clRaw);
    if (Number.isFinite(cl) && cl > MAX_PROXY_BODY_BYTES) {
      return Response.json(
        { error: { code: "payload_too_large", message: "request payload exceeds proxy cap" } },
        { status: 413, headers: { "cache-control": "no-store" } }
      );
    }
  }

  const targetUrl = `https://api.galx.ai${encodeCanonicalPath(canonicalPath)}${incomingUrl.search}`;
  const headers = new Headers(request.headers);
  // Strip untrusted internal-secret and spoofed host headers before forwarding.
  headers.delete("x-internal-secret");
  headers.delete("host");
  headers.set("x-forwarded-host", incomingUrl.host);
  headers.set("x-forwarded-proto", "https");

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const forwarded = new Request(targetUrl, {
    method: request.method,
    headers,
    body: hasBody ? request.body : undefined,
    redirect: "manual",
  });

  const init: RequestInit = { signal: AbortSignal.timeout(15_000) };
  if (env.GALXAI_API && typeof env.GALXAI_API.fetch === "function") {
    return env.GALXAI_API.fetch(forwarded, init);
  }
  return fetch(forwarded, init);
}
