import assert from "node:assert/strict";
import test, { after, before, beforeEach } from "node:test";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import nodemailer from "nodemailer";
import { bookingDateLabel, bookingServiceLabel, getBookingBucket } from "../../client/src/lib/booking-dashboard";

process.env.DATABASE_URL = ["postgres:", "", "127.0.0.1:1/isolated-test"].join("/");
process.env.ADMIN_API_TOKEN = "local-owner-test-only";
process.env.ADMIN_PASSWORD = "local-legacy-test-only";
process.env.NODE_ENV = "test";
process.env.APP_ENV = "production"; // let the fake mailer be reached, so silence is proven
process.env.OUTBOUND_MODE = "live";
process.env.GMAIL_USER = "owner@example.invalid";
process.env.GMAIL_APP_PASSWORD = "not-a-real-password";
process.env.JOBOS_STORE = "memory";
process.env.JOB_OS_ENABLED = "false";

let mails = 0;
(nodemailer as any).createTransport = () => ({ verify: async () => true, sendMail: async (m: any) => { mails++; return { accepted: [m.to], rejected: [] }; } });

let server: Server, base: string, row: any;
const reset = (o = {}) => { mails = 0; row = { id: "20", name: "Local Only", email: "local@example.invalid", phone: "4045550100", streetAddress: "Test", city: "Atlanta", state: "GA", zipCode: "30301", serviceType: "quote_generated", preferredDate: "2026-10-22", appointmentTime: "5:30 PM", status: "active", ...o }; };
const post = (path: string, body: unknown = {}, token = "local-owner-test-only") => fetch(`${base}/api/admin/bookings/${path}`, { method: "POST", headers: { "content-type": "application/json", "x-admin-token": token }, body: JSON.stringify(body) });
const settle = () => new Promise(r => setTimeout(r, 60));

before(async () => {
  const { storage } = await import("../../server/storage");
  storage.getBookingById = async id => id === 20 ? row : null;
  storage.updateBooking = async (_id, u) => (row = { ...row, ...u });
  const { registerRoutes } = await import("../../server/routes");
  const express = (await import("express")).default;
  const app = express(); app.use(express.json());
  server = registerRoutes(app);
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
beforeEach(() => reset());
after(() => new Promise<void>(r => server.close(() => r())));

test("Cancel emails the customer once, and a second tap does not email again", async () => {
  assert.equal((await post("20/cancel")).status, 200); await settle();
  assert.ok(mails > 0, "the fake mailer must be reachable for the silence tests to mean anything");
  const first = mails;
  assert.equal((await post("20/cancel")).status, 200); await settle();
  assert.equal(mails, first);
});
test("Never happened closes the booking and messages nobody", async () => {
  assert.equal((await post("20/never-happened")).status, 200); await settle();
  assert.equal(row.status, "cancelled"); assert.equal(row.cancellationReason, "Never happened");
  assert.equal(getBookingBucket(row), "cancelled"); assert.equal(mails, 0);
  assert.equal((await post("20/never-happened")).status, 200);
});
test("Undo brings it back silently, but a real cancellation stays closed", async () => {
  await post("20/never-happened");
  assert.equal((await post("20/status", { status: "completed" })).status, 409);
  assert.equal((await post("20/status", { status: "active" })).status, 200); await settle();
  assert.equal(row.status, "active"); assert.equal(row.cancellationReason, ""); assert.equal(mails, 0);
  reset({ status: "cancelled", cancellationReason: "Customer asked" });
  assert.equal((await post("20/status", { status: "active" })).status, 409);
  assert.equal((await post("20/never-happened")).status, 409);
});
test("upcoming, finished, unreadable, missing and signed-out requests are refused", async () => {
  reset({ preferredDate: "2099-12-11" }); assert.equal((await post("20/never-happened")).status, 409); assert.equal(row.status, "active");
  reset({ status: "completed" }); assert.equal((await post("20/never-happened")).status, 409);
  reset({ preferredDate: "nope" }); assert.equal((await post("20/never-happened")).status, 422);
  assert.equal((await post("21/never-happened")).status, 404); assert.equal((await post("x/never-happened")).status, 400);
  assert.equal((await post("21/cancel")).status, 404);
  assert.equal((await post("20/never-happened", {}, "wrong")).status, 401);
});
test("saved codes never show as the service name", () => {
  assert.equal(bookingServiceLabel("quote_generated"), "Booked from an online quote");
  assert.equal(bookingServiceLabel("booking_custom"), "Booked on the website");
  assert.equal(bookingServiceLabel("TV mounting"), "TV mounting");
});
test("dates read like a calendar and bad ones are left alone", () => {
  assert.equal(bookingDateLabel("2026-10-22"), "Thu, Oct 22, 2026");
  assert.equal(bookingDateLabel("2026-02-31"), "2026-02-31");
  assert.equal(bookingDateLabel(null), "No date");
});
