import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchNextAvailableSlot, fetchTakenSlots } from "../../client/src/lib/availability.ts";

test("valid availability preserves taken slots and bypasses browser cache", async () => {
  const controller = new AbortController();
  const request: typeof fetch = async (url, options) => {
    assert.equal(url, "/api/availability?date=2026-11-27");
    assert.equal(options?.cache, "no-store");
    assert.ok(options?.signal);
    assert.notEqual(options?.signal, controller.signal);
    assert.equal(options?.signal?.aborted, false);
    return Response.json(["11:00 AM"]);
  };
  assert.deepEqual(await fetchTakenSlots("2026-11-27", controller.signal, request), ["11:00 AM"]);
});
test("empty successful availability is valid", async () => {
  assert.deepEqual(await fetchTakenSlots("2026-11-27", undefined, async () => Response.json([])), []);
});
test("HTTP failures and malformed payloads cannot appear bookable", async () => {
  for (const response of [
    Response.json({ message: "Rate limited" }, { status: 429 }),
    Response.json({ message: "Database offline" }, { status: 503 }),
    Response.json({ slots: [] }),
    Response.json([123]),
    new Response("not JSON"),
  ]) {
    await assert.rejects(() => fetchTakenSlots("2026-11-27", undefined, async () => response));
  }
});
test("network failures propagate for visible retry handling", async () => {
  await assert.rejects(() => fetchTakenSlots("2026-11-27", undefined, async () => { throw new TypeError("offline"); }));
});
test("aborted requests cannot produce availability", async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(() => fetchTakenSlots("2026-11-27", controller.signal, async (_url, options) => {
    options?.signal?.throwIfAborted();
    return Response.json([]);
  }), { name: "AbortError" });
});

test("slow availability requests abort at the client timeout", async () => {
  await assert.rejects(() => fetchTakenSlots("2026-11-27", undefined, async (_url, options) => {
    return await new Promise<Response>((_resolve, reject) => {
      const requestSignal = options?.signal;
      if (!requestSignal) return reject(new Error("Expected a timeout signal."));
      requestSignal.addEventListener("abort", () => reject(requestSignal.reason), { once: true });
    });
  }, 10), { name: "TimeoutError" });
});

test("earliest-slot lookup bypasses cache and validates the response", async () => {
  const result = await fetchNextAvailableSlot(undefined, async (url, options) => {
    assert.equal(url, "/api/next-slot");
    assert.equal(options?.cache, "no-store");
    return Response.json({ date: "2026-11-27", time: "6:30 PM" });
  });
  assert.deepEqual(result, { date: "2026-11-27", time: "6:30 PM" });

  for (const body of [
    { date: "2026-02-30", time: "6:30 PM" },
    { date: "2026-11-27", time: "99:99 PM" },
    { date: "2026-11-27" },
  ]) {
    await assert.rejects(() => fetchNextAvailableSlot(undefined, async () => Response.json(body)));
  }
  await assert.rejects(
    () => fetchNextAvailableSlot(undefined, async () => Response.json({ message: "No slots found soon" }, { status: 404 })),
    /NO_OPEN_SLOTS/,
  );
  await assert.rejects(
    () => fetchNextAvailableSlot(undefined, async () => Response.json({ message: "Try again" }, { status: 503 })),
    /EARLIEST_AVAILABILITY_FAILED/,
  );
});
