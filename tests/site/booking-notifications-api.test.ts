import assert from "node:assert/strict";
import test, { before, after } from "node:test";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { DbNotificationStore } from "../../server/services/bookingNotifications";

process.env.DATABASE_URL = ["postgres:", "", "127.0.0.1:1/isolated-test"].join("/");
process.env.ADMIN_API_TOKEN = "local-owner-test-only";
process.env.ADMIN_PASSWORD = "local-legacy-test-only";
process.env.APP_ENV = "staging";
process.env.OUTBOUND_MODE = "suppress";
process.env.NODE_ENV = "test";
process.env.JOBOS_STORE = "memory";
process.env.JOB_OS_ENABLED = "false";

let server: Server;
let base: string;
let client: PGlite;
let store: DbNotificationStore;
let saved = 0;
let confirmRequests = 0;
const fixture = { id: "100", name: "Local Only", email: "local@example.invalid", phone: "4045550100", streetAddress: "Test Street", city: "Atlanta", state: "GA", zipCode: "30301", serviceType: "TV", preferredDate: "2099-12-11", appointmentTime: "5:30 PM", status: "active" as const };
async function call(path: string, method = "GET", body?: unknown, token = "local-owner-test-only") {
  return fetch(base + path, { method, headers: { "content-type": "application/json", "x-admin-token": token }, body: body === undefined ? undefined : JSON.stringify(body) });
}
before(async () => {
  client = new PGlite();
  await client.exec(readFileSync(new URL("../../scripts/migrate-booking-notifications.sql", import.meta.url), "utf8"));
  store = new DbNotificationStore(drizzle(client));
  const { storage } = await import("../../server/storage");
  storage.createBookingIfAvailable = async () => { saved++; return fixture; };
  const { MemStorage } = await import("../../server/storage");
  const memory = new MemStorage();
  await memory.createBooking(fixture);
  storage.confirmBooking = async (...args) => {
    confirmRequests++;
    return memory.confirmBooking(...args);
  };
  storage.getBookingById = async id => id === 100 ? fixture : null;
  const { registerRoutes } = await import("../../server/routes");
  const express = (await import("express")).default;
  const app = express();
  app.use(express.json());
  server = registerRoutes(app, { notificationStore: store });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
  await new Promise<void>(resolve => server.close(() => resolve()));
  await client.close();
});

test("notification reads, readiness tests and retries require owner authorization", async () => {
  for (const token of ["", "wrong"]) for (const [path, method] of [["/api/admin/booking-notifications", "GET"], ["/api/admin/booking-notifications/test", "POST"], ["/api/admin/bookings/100/notifications/retry", "POST"]]) {
    assert.equal((await call(path, method, method === "POST" ? {} : undefined, token)).status, 401);
  }
});

test("safe configuration test creates no booking, tracking row, or outbound mail", async () => {
  const { getOutbox, clearOutbox } = await import("../../server/outbound");
  clearOutbox();
  const res = await call("/api/admin/booking-notifications/test", "POST", {});
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const data = await res.json();
  assert.equal(data.sent, false);
  assert.equal(data.bookingCreated, false);
  assert.equal(data.authenticationVerified, false);
  assert.equal(saved, 0);
  assert.deepEqual(await store.list(), []);
  assert.deepEqual(getOutbox(), []);
});

test("a saved booking remains successful while both channels are suppressed, and retries need explicit confirmation", async () => {
  const res = await call("/api/bookings", "POST", fixture);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).confirmationEmailSent, false);
  assert.equal(saved, 1);
  assert.ok((await store.list()).every(row => row.status === "suppressed" && row.attempts === 1));
  const path = "/api/admin/bookings/100/notifications/retry";
  const retry = { channel: "customer_email", expectedAttempt: 1 };
  assert.equal((await call(path, "POST", retry)).status, 400);
  assert.equal((await call(path, "POST", { ...retry, channel: "sms", confirmSend: true })).status, 400);
  assert.equal((await call(path, "POST", { ...retry, confirmSend: true })).status, 200);
  assert.equal((await call(path, "POST", { ...retry, confirmSend: true })).status, 409);
  const statuses = await call("/api/admin/booking-notifications");
  const payload = await statuses.json();
  assert.equal(payload.deliveries.find((row: any) => row.channel === "customer_email").attempts, 2);
  assert.doesNotMatch(JSON.stringify(payload), /fingerprint|local@example|managementToken/);
});

test("recording confirmation is owner-only, checks the slot, and sends nothing", async () => {
  const { getOutbox, clearOutbox } = await import("../../server/outbound");
  clearOutbox();
  const path = "/api/admin/bookings/1/confirm";
  const details = { date: fixture.preferredDate, time: fixture.appointmentTime };
  assert.equal((await call(path, "POST", details, "wrong")).status, 401);
  assert.equal(confirmRequests, 0);
  assert.equal((await call(path, "POST", { ...details, time: "6:30 PM" })).status, 409);
  const first = await call(path, "POST", details);
  assert.equal(first.status, 200);
  const result = await first.json();
  assert.ok(result.confirmedAt);
  assert.deepEqual(await (await call(path, "POST", details)).json(), result);
  assert.deepEqual(getOutbox(), []);
});

test("missing tracking schema fails visibly but does not fail a saved booking or attempt outbound", async () => {
  await client.exec("DROP TABLE booking_notification_deliveries");
  const res = await call("/api/bookings", "POST", fixture);
  assert.equal(res.status, 200);
  const result = await res.json();
  assert.equal(result.confirmationEmailSent, false);
  assert.equal(result.notificationTrackingAvailable, false);
  assert.equal(saved, 2);
  assert.equal((await call("/api/admin/booking-notifications")).status, 503);
});
