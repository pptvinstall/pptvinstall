import assert from "node:assert/strict";
import test from "node:test";
import { createCustomerStatusGrant, readCustomerStatusGrant, customerStatusLookupHash, projectCustomerJobStatus } from "../../server/jobos/customerStatus";
import type { CustomerStatusEvidence } from "../../server/jobos/customerStatus";
const now = new Date("2026-12-25T20:00:00Z");
const jobId = "83de0e2f-cc9e-4f17-a195-d6216deec308";
const otherId = "70acb5c3-4101-4f37-8a69-d45124c44df0";
const base: CustomerStatusEvidence = { job: { id: jobId, source: "manual", status: "scheduled", scheduledFor: "2026-12-27T17:00:00Z", bookingId: null, context: {} }, booking: null, actuals: null, invoices: [], payments: [] };
const paidInvoice = { id: "invoice-1", jobId, status: "paid" as const, totalCents: 25000, paidCents: 25000, invoiceNumber: "INV-2026-0001" };
const payment = { invoiceId: "invoice-1", amountCents: 25000, method: "cash" as const, receivedAt: "2026-12-24T20:00:00Z" };

test("status capabilities are random, hashed, scoped, expire and can be revoked", () => {
  const a = createCustomerStatusGrant(jobId, now), b = createCustomerStatusGrant(otherId, now);
  assert.notEqual(a.token, b.token);
  assert.equal(a.token.length, 43);
  assert.equal(a.record.tokenHash.length, 64);
  assert.equal(customerStatusLookupHash(a.token), a.record.tokenHash);
  assert.equal(customerStatusLookupHash("invalid"), null);
  assert.ok(!JSON.stringify(a.record).includes(a.token));
  assert.equal(readCustomerStatusGrant(a.token, a.record, now), jobId);
  assert.equal(readCustomerStatusGrant(a.token, b.record, now), null);
  assert.equal(readCustomerStatusGrant("invalid", a.record, now), null);
  assert.equal(readCustomerStatusGrant(a.token, a.record, new Date(a.record.expiresAt)), null);
  assert.equal(readCustomerStatusGrant(a.token, { ...a.record, revokedAt: now.toISOString() }, now), null);
  assert.equal(readCustomerStatusGrant(a.token, { ...a.record, expiresAt: "invalid" }, now), null);
  assert.equal(readCustomerStatusGrant(a.token, { ...a.record, scope: "quote" as any }, now), null);
  assert.equal(readCustomerStatusGrant(a.token, null, now), null);
});
test("verified manual schedule displays no private fields and no payment without recorded facts", () => {
  const record = { ...base, job: { ...base.job, title: "private name", notes: "gate 8888", contact: { phone: "private" } } };
  assert.deepEqual(projectCustomerJobStatus(jobId, record, now), { status: "scheduled", appointmentAt: new Date(base.job.scheduledFor!).toISOString(), receipt: null });
  assert.equal(projectCustomerJobStatus(otherId, record, now), null);
  assert.equal(projectCustomerJobStatus(jobId, { ...base, job: { ...base.job, source: "synthetic" } }, now), null);
});
test("stale or missing booking authority cannot claim an appointment", () => {
  const linked = { ...base, job: { ...base.job, bookingId: 1, source: "booking" as const } };
  assert.equal(projectCustomerJobStatus(jobId, linked, now)?.status, "review_required");
  assert.equal(projectCustomerJobStatus(jobId, { ...linked, booking: { id: 2, status: "completed", preferredDate: "2026-12-24", appointmentTime: "1:00 PM" } }, now)?.status, "review_required");
  assert.equal(projectCustomerJobStatus(jobId, { ...linked, booking: { id: 1, status: "cancelled", preferredDate: "2026-12-27", appointmentTime: "1:00 PM" } }, now)?.status, "cancelled");
  assert.equal(projectCustomerJobStatus(jobId, { ...linked, booking: { id: 1, status: "active", preferredDate: "2026-12-27", appointmentTime: "1:00 PM" } }, now)?.status, "review_required");
  assert.equal(projectCustomerJobStatus(jobId, { ...base, job: { ...base.job, scheduledFor: "2026-12-24T20:00:00Z" } }, now)?.status, "review_required");
});
test("payment alone is not completion; only a single, reconciled, paid invoice can yield a minimal receipt", () => {
  const record = { ...base, job: { ...base.job, status: "paid" as const }, invoices: [paidInvoice], payments: [payment] };
  assert.deepEqual(projectCustomerJobStatus(jobId, record, now), { status: "review_required", appointmentAt: null, receipt: null });
  const complete = { ...record, job: { ...record.job, context: { day: { doneAt: "2026-12-24T20:00:00Z" } } } };
  const enriched = { ...complete, invoices: [{ ...paidInvoice, notes: "private notes", lines: [{ description: "private address" }] }], payments: [{ ...payment, reference: "private ref", tipCents: 1000 }] };
  assert.deepEqual(projectCustomerJobStatus(jobId, enriched, now), { status: "completed", appointmentAt: null, receipt: { number: "INV-2026-0001", totalCents: 25000, paidDate: "2026-12-24", methods: ["Cash"] } });
  for (const invoices of [[{ ...paidInvoice, status: "partially_paid" as const }], [{ ...paidInvoice, jobId: otherId }], [paidInvoice, { ...paidInvoice, id: "another" }], [{ ...paidInvoice, status: "void" as const }]]) assert.equal(projectCustomerJobStatus(jobId, { ...complete, invoices }, now)?.receipt, null);
  assert.equal(projectCustomerJobStatus(jobId, { ...complete, payments: [{ ...payment, amountCents: 1 }] }, now)?.receipt, null);
  assert.equal(projectCustomerJobStatus(jobId, { ...complete, payments: [{ ...payment, invoiceId: "another" }] }, now)?.receipt, null);
  assert.deepEqual(projectCustomerJobStatus(jobId, { ...complete, job: { ...complete.job, status: "cancelled" } }, now), { status: "cancelled", appointmentAt: null, receipt: null });
});


test("confirmed linked appointment and completed booking use only matching canonical evidence", () => {
  const linked = { ...base, job: { ...base.job, bookingId: 1, source: "booking" as const }, booking: { id: 1, status: "scheduled", preferredDate: "2026-12-27", appointmentTime: "1:00 PM" } };
  assert.deepEqual(projectCustomerJobStatus(jobId, linked, now), { status: "scheduled", appointmentAt: "2026-12-27T18:00:00.000Z", receipt: null });
  assert.deepEqual(projectCustomerJobStatus(jobId, { ...linked, booking: { ...linked.booking, status: "completed" } }, now), { status: "completed", appointmentAt: null, receipt: null });
  assert.equal(projectCustomerJobStatus(jobId, { ...base, job: { ...base.job, context: { day: { calendarUid: "tentative" } } } }, now)?.status, "review_required");
 });

