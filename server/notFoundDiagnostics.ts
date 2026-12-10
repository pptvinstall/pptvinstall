export type NotFoundRequest = {
  pathname: string;
  method: string;
  accept: string;
  userAgent: string;
};

export type NotFoundDiagnostic = {
  event: "http_404_diagnostic";
  status: 404;
  pathClass: string;
  clientClass: string;
  method: "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE" | "OTHER";
  requests: number;
  windowSeconds: number;
};

const SAMPLE_INTERVAL_MS = 60_000;
const PROBE_PATH = /(?:^|\/)(?:\.env(?:\.|\/|$)|\.git(?:\/|$)|wp-[^/]*(?:\/|$)|xmlrpc\.php(?:\/|$)|phpmyadmin(?:\/|$)|adminer(?:\.php|\/|$)|cgi-bin(?:\/|$)|actuator(?:\/|$)|server-status(?:\/|$))/i;

export function classifyNotFoundPath(pathname: string, accept: string): string {
  const path = pathname.toLowerCase();
  if (PROBE_PATH.test(path)) return "common_probe_pattern";
  if (path === "/api/next-slot") return "availability_no_opening";
  if (/^\/api\/bookings\/\d+\/?$/.test(path)) return "booking_lookup";
  if (path === "/api" || path.startsWith("/api/")) return "api_route_or_resource";
  if (path.startsWith("/assets/")) return "build_asset";
  if (/\.[a-z0-9]{1,10}\/?$/.test(path)) return "static_file";
  if (accept.toLowerCase().includes("text/html")) return "document_route";
  return "other_request";
}

export function classifyNotFoundClient(userAgent: string): string {
  const agent = userAgent.toLowerCase();
  if (!agent) return "unknown_client";
  if (/(googlebot|bingbot|duckduckbot|applebot|yandexbot|baiduspider)/.test(agent)) return "search_crawler";
  if (/(bot|crawler|spider|scraper|headless|archive)/.test(agent)) return "automated_client";
  if (/(mozilla|chrome|safari|firefox|edg\/|iphone|ipad|android)/.test(agent)) return "browser";
  if (/(curl|wget|python|go-http|axios|node\.js|java\/)/.test(agent)) return "scripted_client";
  return "other_client";
}

function normalizedMethod(method: string): NotFoundDiagnostic["method"] {
  const normalized = method.toUpperCase();
  return ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"].includes(normalized)
    ? normalized as NotFoundDiagnostic["method"]
    : "OTHER";
}

export function createNotFoundRecorder(options: {
  emit?: (diagnostic: NotFoundDiagnostic) => void;
  now?: () => number;
  sampleIntervalMs?: number;
} = {}) {
  const emit = options.emit ?? ((diagnostic) => console.info(JSON.stringify(diagnostic)));
  const now = options.now ?? Date.now;
  const sampleIntervalMs = options.sampleIntervalMs ?? SAMPLE_INTERVAL_MS;
  const buckets = new Map<string, { count: number; windowStartedAt: number; lastEmittedAt: number }>();

  return (request: NotFoundRequest) => {
    const pathClass = classifyNotFoundPath(request.pathname, request.accept);
    const clientClass = classifyNotFoundClient(request.userAgent);
    const method = normalizedMethod(request.method);
    const key = `${pathClass}|${clientClass}|${method}`;
    const timestamp = now();
    const bucket = buckets.get(key);

    if (!bucket) {
      buckets.set(key, { count: 0, windowStartedAt: timestamp, lastEmittedAt: timestamp });
      emit({ event: "http_404_diagnostic", status: 404, pathClass, clientClass, method, requests: 1, windowSeconds: 0 });
      return;
    }

    bucket.count += 1;
    if (timestamp - bucket.lastEmittedAt < sampleIntervalMs) return;

    emit({
      event: "http_404_diagnostic",
      status: 404,
      pathClass,
      clientClass,
      method,
      requests: bucket.count,
      windowSeconds: Math.max(1, Math.round((timestamp - bucket.windowStartedAt) / 1000)),
    });
    bucket.count = 0;
    bucket.windowStartedAt = timestamp;
    bucket.lastEmittedAt = timestamp;
  };
}
