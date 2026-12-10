import assert from "node:assert/strict";
import { test } from "node:test";
import worker, { type Env } from "../../prototypes/cloudflare/worker.ts";

function env(origin?: string): Env {
  return { ASSETS: { fetch: async () => new Response("static asset") }, PPTV_ORIGIN: origin };
}

test("serves non-API requests from the static asset binding", async () => {
  const response = await worker.fetch(new Request("https://prototype.invalid/about"), env());
  assert.equal(await response.text(), "static asset");
});

test("API requests fail closed when no backend origin is configured", async () => {
  const response = await worker.fetch(new Request("https://prototype.invalid/api/availability"), env());
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { error: "API origin is not configured." });
});

test("rejects unsafe or malformed backend origins", async () => {
  for (const origin of ["http://backend.example", "https://user:pass@backend.example", "https://backend.example/path"]) {
    const response = await worker.fetch(new Request("https://prototype.invalid/api/health"), env(origin));
    assert.equal(response.status, 503);
  }
});

test("proxies API method, query, body and cookies while removing host headers", async () => {
  const originalFetch = globalThis.fetch;
  let received: { url: string; init: RequestInit } | undefined;
  globalThis.fetch = async (input, init) => {
    received = { url: String(input), init: init ?? {} };
    return Response.json({ ok: true });
  };
  try {
    const request = new Request("https://prototype.invalid/api/bookings?source=site", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: "session=example", host: "prototype.invalid" },
      body: JSON.stringify({ date: "2026-12-11" }),
    });
    const response = await worker.fetch(request, env("https://backend.example"));
    assert.equal(response.status, 200);
    assert.equal(received?.url, "https://backend.example/api/bookings?source=site");
    assert.equal(received?.init.method, "POST");
    assert.equal((received?.init.headers as Headers).get("cookie"), "session=example");
    assert.equal((received?.init.headers as Headers).has("host"), false);
    assert.ok(received?.init.body);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
