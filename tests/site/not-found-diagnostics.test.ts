import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyNotFoundClient, classifyNotFoundPath, createNotFoundRecorder } from "../../server/notFoundDiagnostics.ts";

test("404 path classes distinguish common probe patterns from app and asset misses", () => {
  assert.equal(classifyNotFoundPath("/.env", "*/*"), "common_probe_pattern");
  assert.equal(classifyNotFoundPath("/wp-login.php", "text/html"), "common_probe_pattern");
  assert.equal(classifyNotFoundPath("/api/next-slot", "application/json"), "availability_no_opening");
  assert.equal(classifyNotFoundPath("/api/bookings/123", "application/json"), "booking_lookup");
  assert.equal(classifyNotFoundPath("/assets/removed-AbCd1234.js", "*/*"), "build_asset");
  assert.equal(classifyNotFoundPath("/old-service-page", "text/html"), "document_route");
  assert.equal(classifyNotFoundPath("/mystery", "application/json"), "other_request");
});

test("404 client classification is heuristic and stores no raw user-agent", () => {
  assert.equal(classifyNotFoundClient("Googlebot/2.1"), "search_crawler");
  assert.equal(classifyNotFoundClient("Mozilla/5.0 Chrome/130.0"), "browser");
  assert.equal(classifyNotFoundClient("python-requests/2.31"), "scripted_client");
  assert.equal(classifyNotFoundClient(""), "unknown_client");
});

test("404 diagnostics aggregate repeated classes and never emit paths or identifiers", () => {
  let timestamp = 1_000;
  const emitted: unknown[] = [];
  const record = createNotFoundRecorder({ now: () => timestamp, sampleIntervalMs: 60_000, emit: (entry) => emitted.push(entry) });
  const request = {
    pathname: "/q/private-customer-token",
    method: "GET",
    accept: "text/html",
    userAgent: "Mozilla/5.0 Chrome/130.0 customer-id=private",
  };

  record(request);
  record(request);
  record(request);
  assert.equal(emitted.length, 1, "same category is rate-limited during the sample window");
  timestamp += 60_000;
  record(request);
  assert.equal(emitted.length, 2);
  assert.deepEqual(emitted[1], {
    event: "http_404_diagnostic",
    status: 404,
    pathClass: "document_route",
    clientClass: "browser",
    method: "GET",
    requests: 3,
    windowSeconds: 60,
  });
  assert.doesNotMatch(JSON.stringify(emitted), /private-customer-token|private@example\.test|customer-id/);
});
