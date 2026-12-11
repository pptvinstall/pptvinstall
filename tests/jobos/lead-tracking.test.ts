import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import test from "node:test";
import express from "express";
import { addDateKeyDays, atlantaDateKey } from "../../shared/atlantaTime";
import { webLeadFromQuery } from "../../shared/lead-tracking";
import { DbJobOsStore } from "../../server/jobos/dbStore";
import { DbNotificationStore } from "../../server/services/bookingNotifications";
import { createTestDb } from "./pg";

test("a tagged booking and a HomeGuide lead reach completed work through the real routes", async (t) => {
  process.env.DATABASE_URL = "postgres://127.0.0.1:1/isolated-test";
  process.env.ADMIN_API_TOKEN = "local-owner-test-only";
  process.env.JOB_OS_ENABLED = "true";
  process.env.APP_ENV = "staging";
  process.env.OUTBOUND_MODE = "suppress";

  const { db, client } = await createTestDb({ fullSchema: true });
  t.after(() => client.close());
  // Start with the pre-release columns and apply the same migration twice.
  await client.exec("ALTER TABLE bookings DROP COLUMN web_lead; ALTER TABLE jobs DROP COLUMN lead_source, DROP COLUMN work_completed_at");
  const sql = readFileSync(new URL("../../scripts/migrate-lead-tracking.sql", import.meta.url), "utf8");
  await client.exec(sql);
  await client.exec(sql);

  const { DatabaseStorage } = await import("../../server/storage.db");
  const { registerRoutes } = await import("../../server/routes");
  const bookingStorage = new DatabaseStorage(db);
  const app = express();
  app.use(express.json());
  const server = registerRoutes(app, {
    bookingStorage,
    jobOsStore: new DbJobOsStore(db),
    notificationStore: new DbNotificationStore(db),
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const admin = "/api/admin/job-os";

  async function call(path: string, status: number, body?: unknown, authorized = true) {
    const response = await fetch(origin + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { "content-type": "application/json", ...(authorized ? { "x-admin-token": "local-owner-test-only" } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json();
    assert.equal(response.status, status, JSON.stringify(data));
    return data;
  }

  const webLead = webLeadFromQuery("?utm_source=google&utm_medium=cpc&utm_campaign=atlanta-tv&gclid=test-click&email=ignore");
  assert.deepEqual(webLead, { source: "google", medium: "cpc", campaign: "atlanta-tv", adPlatform: "google_ads" });
  assert.equal(webLeadFromQuery("?fbclid=organic-social-click"), undefined);

  const booking = await call("/api/bookings", 200, {
    webLead,
    name: "Isolated web test",
    email: "web@example.invalid",
    phone: "4045550100",
    streetAddress: "Test Street",
    city: "Atlanta",
    state: "GA",
    zipCode: "30301",
    serviceType: "TV",
    preferredDate: addDateKeyDays(atlantaDateKey(), 5),
    appointmentTime: "5:30 PM",
    status: "completed",
  }, false);
  assert.equal(booking.status, "active");
  assert.equal(booking.confirmationEmailSent, false);

  const manual = await call(`${admin}/jobs`, 201, { title: "Isolated manual test", leadSource: "homeguide" });
  assert.equal(manual.status, "lead");
  assert.equal(manual.leadSource, "homeguide");
  await call(`${admin}/jobs/from-booking/${booking.id}`, 201, {});
  await call(`${admin}/jobs`, 201, { title: "Test job excluded", source: "synthetic", leadSource: "homeguide" });

  await call(`${admin}/lead-report`, 401, undefined, false);
  await call(`${admin}/jobs/${manual.id}/complete-lead`, 401, {}, false);
  const pending = await call(`${admin}/lead-report`, 200);
  assert.deepEqual(pending, [
    { source: "google_ads", campaign: "atlanta-tv", leads: 1, completed: 0 },
    { source: "homeguide", campaign: null, leads: 1, completed: 0 },
  ]);

  await call(`/api/admin/bookings/${booking.id}/status`, 409, { status: "completed" });
  // Simulate the appointment having taken place without touching the real calendar.
  await bookingStorage.updateBooking(Number(booking.id), { preferredDate: addDateKeyDays(atlantaDateKey(), -2) });
  await call(`/api/admin/bookings/${booking.id}/status`, 200, { status: "completed" });
  const completed = await call(`${admin}/jobs/${manual.id}/complete-lead`, 200, {});
  const retried = await call(`${admin}/jobs/${manual.id}/complete-lead`, 200, {});
  assert.equal(completed.status, "completed");
  assert.ok(completed.workCompletedAt);
  assert.equal(retried.workCompletedAt, completed.workCompletedAt);
  assert.deepEqual(await call(`${admin}/lead-report`, 200), pending.map((row: object) => ({ ...row, completed: 1 })));
  await call(`/api/admin/bookings/${booking.id}/status`, 200, { status: "active" });
  assert.deepEqual(await call(`${admin}/lead-report`, 200), [pending[0], { ...pending[1], completed: 1 }]);
});
