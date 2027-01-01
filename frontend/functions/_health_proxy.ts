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

export async function proxyPagesHealthRequest(context: PagesProxyContext): Promise<Response> {
  const { request, env } = context;
  const incomingUrl = new URL(request.url);
  const targetUrl = `https://api.galx.ai${incomingUrl.pathname}${incomingUrl.search}`;
  const headers = new Headers(request.headers);
  headers.set("x-forwarded-host", incomingUrl.host);
  headers.set("x-forwarded-proto", "https");

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const forwarded = new Request(targetUrl, {
    method: request.method,
    headers,
    body: hasBody ? request.body : undefined,
    redirect: "manual",
  });

  if (env.GALXAI_API && typeof env.GALXAI_API.fetch === "function") {
    return env.GALXAI_API.fetch(forwarded);
  }
  return fetch(forwarded);
}
