interface StaticAssets {
  fetch(request: Request): Promise<Response>;
}

export interface Env {
  ASSETS: StaticAssets;
  PPTV_ORIGIN?: string;
}

const HOP_BY_HOP_HEADERS = [
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "host",
];

function configuredOrigin(value: string | undefined): URL | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password
      || url.pathname !== "/" || url.search || url.hash) return null;
    return url;
  } catch {
    return null;
  }
}

function jsonError(status: number, message: string): Response {
  return Response.json({ error: message }, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const incoming = new URL(request.url);
    if (incoming.pathname === "/api" || incoming.pathname.startsWith("/api/")) {
      const origin = configuredOrigin(env.PPTV_ORIGIN);
      if (!origin) return jsonError(503, "API origin is not configured.");

      const target = new URL(`${incoming.pathname}${incoming.search}`, origin);
      const headers = new Headers(request.headers);
      for (const name of HOP_BY_HOP_HEADERS) headers.delete(name);
      try {
        const upstream = await fetch(target, {
          method: request.method,
          headers,
          body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
          redirect: "manual",
        });
        return upstream;
      } catch {
        return jsonError(502, "API origin could not be reached.");
      }
    }

    return env.ASSETS.fetch(request);
  },
};
