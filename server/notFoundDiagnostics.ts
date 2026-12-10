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
  outcomeClass: string;
  clientClass: string;
  method: "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE" | "OTHER";
  requests: number;
  windowSeconds: number;
};

const SAMPLE_INTERVAL_MS = 60_000;
const PROBE_PATH = /(?:^|\/)(?:\.env(?:\.|\/|$)|\.git(?:\/|$)|wp-[^/]*(?:\/|$)|xmlrpc\.php(?:\/|$)|phpmyadmin(?:\/|$)|adminer(?:\.php|\/|$)|cgi-bin(?:\/|$)|actuator(?:\/|$)|server-status(?:\/|$))/i;
type NotFoundBucket = {
  pathClass: string;
  outcomeClass: string;
  clientClass: string;
  method: NotFoundDiagnostic["method"];
  count: number;
  windowStartedAt: number;
  lastEmittedAt: number;
};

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

export function classifyNotFoundOutcome(pathClass: string): string {
  if (pathClass === "availability_no_opening") return "normal_booking_unavailability";
  if (pathClass === "common_probe_pattern") return "likely_probe";
  if (pathClass === "build_asset" || pathClass === "static_file") return "potential_site_asset_failure";
  return "unclassified_404";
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
  schedule?: (callback: () => void, delayMs: number) => unknown;
  cancel?: (timer: unknown) => void;
} = {}) {
  const emit = options.emit ?? ((diagnostic) => console.info(JSON.stringify(diagnostic)));
  const now = options.now ?? Date.now;
  const sampleIntervalMs = options.sampleIntervalMs ?? SAMPLE_INTERVAL_MS;
  const schedule = options.schedule ?? ((callback, delayMs) => {
    const timer = setTimeout(callback, delayMs);
    timer.unref();
    return timer;
  });
  const cancel = options.cancel ?? ((timer) => clearTimeout(timer as ReturnType<typeof setTimeout>));
  const buckets = new Map<string, NotFoundBucket>();
  let flushTimer: unknown;
  let flushDueAt: number | undefined;

  function emitBucket(bucket: NotFoundBucket, timestamp: number) {
    emit({
      event: "http_404_diagnostic",
      status: 404,
      pathClass: bucket.pathClass,
      outcomeClass: bucket.outcomeClass,
      clientClass: bucket.clientClass,
      method: bucket.method,
      requests: bucket.count,
      windowSeconds: Math.max(1, Math.round((timestamp - bucket.windowStartedAt) / 1000)),
    });
    bucket.count = 0;
    bucket.windowStartedAt = timestamp;
    bucket.lastEmittedAt = timestamp;
  }

  function scheduleNextFlush() {
    let nextDueAt: number | undefined;
    buckets.forEach(bucket => {
      if (bucket.count === 0) return;
      const dueAt = bucket.lastEmittedAt + sampleIntervalMs;
      nextDueAt = nextDueAt === undefined ? dueAt : Math.min(nextDueAt, dueAt);
    });

    if (nextDueAt === undefined) {
      if (flushTimer !== undefined) cancel(flushTimer);
      flushTimer = undefined;
      flushDueAt = undefined;
      return;
    }
    if (flushTimer !== undefined && flushDueAt === nextDueAt) return;
    if (flushTimer !== undefined) cancel(flushTimer);

    flushDueAt = nextDueAt;
    flushTimer = schedule(() => {
      flushTimer = undefined;
      flushDueAt = undefined;
      const timestamp = now();
      buckets.forEach(bucket => {
        if (bucket.count > 0 && timestamp - bucket.lastEmittedAt >= sampleIntervalMs) {
          emitBucket(bucket, timestamp);
        }
      });
      scheduleNextFlush();
    }, Math.max(0, nextDueAt - now()));
  }

  return (request: NotFoundRequest) => {
    const pathClass = classifyNotFoundPath(request.pathname, request.accept);
    const outcomeClass = classifyNotFoundOutcome(pathClass);
    const clientClass = classifyNotFoundClient(request.userAgent);
    const method = normalizedMethod(request.method);
    const key = `${pathClass}|${clientClass}|${method}`;
    const timestamp = now();
    const bucket = buckets.get(key);

    if (!bucket) {
      const first = { pathClass, outcomeClass, clientClass, method, count: 1, windowStartedAt: timestamp, lastEmittedAt: timestamp };
      buckets.set(key, first);
      emit({ event: "http_404_diagnostic", status: 404, pathClass, outcomeClass, clientClass, method, requests: 1, windowSeconds: 0 });
      first.count = 0;
      return;
    }

    bucket.count += 1;
    if (timestamp - bucket.lastEmittedAt >= sampleIntervalMs) emitBucket(bucket, timestamp);
    scheduleNextFlush();
  };
}
