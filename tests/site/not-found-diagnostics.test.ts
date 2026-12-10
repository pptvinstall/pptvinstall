import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyNotFoundClient, classifyNotFoundOutcome, classifyNotFoundPath, createNotFoundRecorder } from "../../server/notFoundDiagnostics.ts";

function fakeClock() {
  let timestamp = 1_000;
  const timers: Array<{ callback: () => void; dueAt: number; cancelled: boolean }> = [];
  return {
    now: () => timestamp,
    timers,
    schedule(callback: () => void, delayMs: number) {
      const timer = { callback, dueAt: timestamp + delayMs, cancelled: false };
      timers.push(timer);
      return timer;
    },
    cancel(timer: unknown) {
      (timer as { cancelled: boolean }).cancelled = true;
    },
    advance(ms: number) {
      const target = timestamp + ms;
      while (true) {
        const next = timers.filter(timer => !timer.cancelled && timer.dueAt <= target).sort((a, b) => a.dueAt - b.dueAt)[0];
        if (!next) break;
        next.cancelled = true;
        timestamp = next.dueAt;
        next.callback();
      }
      timestamp = target;
    },
  };
}

test("404 path classes distinguish common probe patterns from app and asset misses", () => {
  assert.equal(classifyNotFoundPath("/.env", "*/*"), "common_probe_pattern");
  assert.equal(classifyNotFoundPath("/wp-login.php", "text/html"), "common_probe_pattern");
  assert.equal(classifyNotFoundPath("/api/next-slot", "application/json"), "availability_no_opening");
  assert.equal(classifyNotFoundOutcome("availability_no_opening"), "normal_booking_unavailability");
  assert.equal(classifyNotFoundPath("/api/bookings/123", "application/json"), "booking_lookup");
  assert.equal(classifyNotFoundPath("/assets/removed-AbCd1234.js", "*/*"), "build_asset");
  assert.equal(classifyNotFoundOutcome("build_asset"), "potential_site_asset_failure");
  assert.equal(classifyNotFoundOutcome("document_route"), "unclassified_404");
  assert.equal(classifyNotFoundPath("/old-service-page", "text/html"), "document_route");
  assert.equal(classifyNotFoundPath("/mystery", "application/json"), "other_request");
});

test("404 client classification is heuristic and stores no raw user-agent", () => {
  assert.equal(classifyNotFoundClient("Googlebot/2.1"), "search_crawler");
  assert.equal(classifyNotFoundClient("Mozilla/5.0 Chrome/130.0"), "browser");
  assert.equal(classifyNotFoundClient("python-requests/2.31"), "scripted_client");
  assert.equal(classifyNotFoundClient(""), "unknown_client");
});

test("pending sparse 404 counts flush at the reporting interval even after traffic stops", () => {
  const clock = fakeClock();
  const emitted: unknown[] = [];
  const record = createNotFoundRecorder({ now: clock.now, schedule: clock.schedule, cancel: clock.cancel, sampleIntervalMs: 60_000, emit: (entry) => emitted.push(entry) });
  const request = {
    pathname: "/q/private-customer-token",
    method: "GET",
    accept: "text/html",
    userAgent: "Mozilla/5.0 Chrome/130.0",
  };

  record(request);
  assert.equal(emitted.length, 1, "the first observation is reported immediately");
  assert.equal(clock.timers.filter(timer => !timer.cancelled).length, 0, "no timer runs while there are no pending counts");
  clock.advance(15_000);
  record(request);
  record(request);
  assert.equal(emitted.length, 1, "pending observations are aggregated during the interval");
  clock.advance(45_000);
  assert.equal(emitted.length, 2, "the pending counts flush without another request");
  assert.deepEqual(emitted[1], {
    event: "http_404_diagnostic",
    status: 404,
    pathClass: "document_route",
    outcomeClass: "unclassified_404",
    clientClass: "browser",
    method: "GET",
    requests: 2,
    windowSeconds: 60,
  });
  assert.doesNotMatch(JSON.stringify(emitted), /private-customer-token|customer-id/);
  assert.equal(clock.timers.filter(timer => !timer.cancelled).length, 0, "the timer is cleared after all counts flush");
});

test("categories keep independent interval boundaries and counts", () => {
  const clock = fakeClock();
  const emitted: unknown[] = [];
  const record = createNotFoundRecorder({ now: clock.now, schedule: clock.schedule, cancel: clock.cancel, sampleIntervalMs: 60_000, emit: entry => emitted.push(entry) });
  const browserPage = { pathname: "/old-page", method: "GET", accept: "text/html", userAgent: "Chrome/130" };
  const probe = { pathname: "/wp-login.php", method: "GET", accept: "text/html", userAgent: "curl/8" };

  record(browserPage);
  clock.advance(10_000);
  record(browserPage);
  clock.advance(10_000);
  record(probe);
  clock.advance(5_000);
  record(probe);

  clock.advance(35_000);
  assert.equal(emitted.length, 3, "the first category flushes at its own interval boundary");
  clock.advance(20_000);
  assert.equal(emitted.length, 4, "the later category flushes at its own interval boundary");
  assert.equal((emitted[2] as { requests: number; pathClass: string }).requests, 1);
  assert.equal((emitted[2] as { requests: number; pathClass: string }).pathClass, "document_route");
  assert.equal((emitted[3] as { requests: number; pathClass: string }).requests, 1);
  assert.equal((emitted[3] as { requests: number; pathClass: string }).pathClass, "common_probe_pattern");
});
