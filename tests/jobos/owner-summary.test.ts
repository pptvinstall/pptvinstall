import assert from "node:assert/strict";
import test from "node:test";

import { buildOwnerMoneySummary, countCompletedBookings, monthRange, receiptActionFor, weekRange } from "../../shared/jobos/ownerSummary";
import type { InvoiceRecord, JobRecord, PaymentRecord } from "../../shared/jobos/types";

// Synthetic records only.
const tax = { enabled: false, rateBps: 0, label: "" } as unknown as InvoiceRecord["taxConfigSnapshot"];
const job = (id: string, bookingId: number | null, source: JobRecord["source"] = "booking") => ({ id, bookingId, source });
const invoice = (id: string, jobId: string, over: Partial<InvoiceRecord> = {}): InvoiceRecord => ({
  id,
  jobId,
  quoteVersionId: null,
  invoiceNumber: `INV-2026-${id}`,
  status: "sent",
  lines: [{ description: "Mount", qty: 1, unitCents: 30000 }],
  subtotalCents: 30000,
  discountCents: 0,
  taxCents: 0,
  totalCents: 30000,
  paidCents: 0,
  taxConfigSnapshot: tax,
  sentAt: "2026-11-20T15:00:00.000Z",
  voidedAt: null,
  dueDate: "2026-12-10",
  notes: null,
  createdAt: "2026-11-20T15:00:00.000Z",
  ...over,
});
const payment = (id: string, invoiceId: string, amountCents: number, receivedAt: string, over: Partial<PaymentRecord> = {}): PaymentRecord => ({
  id,
  invoiceId,
  amountCents,
  method: "zelle",
  tipCents: 0,
  reference: null,
  receivedAt,
  createdAt: receivedAt,
  ...over,
});

// Tuesday 2026-12-01, 10:00 in Atlanta.
const now = new Date("2026-12-01T15:00:00.000Z");

test("week starts Monday and month starts on the 1st, in Atlanta time", () => {
  assert.deepEqual(weekRange("2026-12-01"), { start: "2026-11-30", end: "2026-12-01" });
  assert.deepEqual(weekRange("2026-11-30"), { start: "2026-11-30", end: "2026-11-30" });
  assert.deepEqual(weekRange("2026-12-06"), { start: "2026-11-30", end: "2026-12-06" });
  assert.deepEqual(monthRange("2026-12-01"), { start: "2026-12-01", end: "2026-12-01" });
});

test("collected uses the Atlanta day the payment was received, excludes tips, and counts each payment once", () => {
  const s = buildOwnerMoneySummary({
    jobs: [job("j1", 11), job("j2", 12)],
    invoices: [invoice("1", "j1", { status: "paid", paidCents: 30000 }), invoice("2", "j2", { status: "partially_paid", paidCents: 10000 })],
    payments: [
      // 2026-12-01 01:30 UTC is still Nov 30 in Atlanta: this week, last month.
      payment("p1", "1", 30000, "2026-12-01T01:30:00.000Z", { tipCents: 2000, method: "cash" }),
      payment("p2", "2", 10000, "2026-12-01T14:00:00.000Z"),
      // duplicate row from a retried read must not double count
      payment("p2", "2", 10000, "2026-12-01T14:00:00.000Z"),
      // last week
      payment("p0", "2", 5000, "2026-11-28T14:00:00.000Z"),
    ],
    now,
  });
  assert.equal(s.today, "2026-12-01");
  assert.equal(s.week.collectedCents, 40000);
  assert.equal(s.week.tipsCents, 2000);
  assert.equal(s.week.paymentCount, 2);
  assert.equal(s.week.paidJobCount, 2);
  assert.equal(s.week.averagePerPaidJobCents, 20000);
  assert.deepEqual(s.week.byMethod, { cash: 30000, zelle: 10000 });
  assert.equal(s.month.collectedCents, 10000);
  assert.equal(s.month.paidJobCount, 1);
  assert.equal(s.month.averagePerPaidJobCents, 10000);
});

test("no payments gives null average, not a fake zero", () => {
  const s = buildOwnerMoneySummary({ jobs: [], invoices: [], payments: [], now });
  assert.equal(s.month.collectedCents, 0);
  assert.equal(s.month.paymentCount, 0);
  assert.equal(s.month.averagePerPaidJobCents, null);
});

test("still owed counts sent and partly paid balances; drafts, void, paid and synthetic are left out", () => {
  const s = buildOwnerMoneySummary({
    jobs: [job("j1", 1), job("j2", 2), job("j3", 3), job("j4", 4), job("j5", 5, "synthetic"), job("j6", null, "manual")],
    invoices: [
      invoice("1", "j1", { status: "sent", dueDate: "2026-11-25" }), // overdue 300
      invoice("2", "j2", { status: "partially_paid", paidCents: 10000 }), // 200 owed
      invoice("3", "j3", { status: "draft", sentAt: null }),
      invoice("4", "j4", { status: "void", voidedAt: "2026-11-21T00:00:00.000Z" }),
      invoice("5", "j5", { status: "sent" }),
      invoice("6", "j6", { status: "paid", paidCents: 30000 }),
    ],
    payments: [payment("x", "5", 30000, "2026-12-01T14:00:00.000Z"), payment("y", "missing", 100, "2026-12-01T14:00:00.000Z")],
    now,
  });
  assert.equal(s.open.count, 2);
  assert.equal(s.open.balanceCents, 50000);
  assert.equal(s.open.overdueCount, 1);
  assert.equal(s.open.overdueBalanceCents, 30000);
  assert.equal(s.open.draftCount, 1);
  assert.equal(s.open.draftTotalCents, 30000);
  assert.equal(s.week.collectedCents, 0, "synthetic and orphan payments are not money collected");
  assert.deepEqual(s.excluded, { syntheticJobs: 1, voidInvoices: 1, orphanPayments: 1 });
  assert.equal(s.bookings["5"], undefined, "synthetic jobs never link to bookings");
});

test("receipt action is ready only for a fully paid invoice", () => {
  const s = buildOwnerMoneySummary({
    jobs: [job("j1", 1), job("j2", 2), job("j3", 3), job("j4a", 4), job("j4b", 4)],
    invoices: [
      invoice("1", "j1", { status: "paid", paidCents: 30000 }),
      invoice("2", "j2", { status: "partially_paid", paidCents: 10000 }),
      invoice("4a", "j4a", { status: "paid", paidCents: 30000, createdAt: "2026-11-01T00:00:00.000Z" }),
      invoice("4b", "j4b", { status: "paid", paidCents: 30000 }),
    ],
    payments: [],
    now,
  });
  assert.equal(receiptActionFor(s.bookings["1"]).kind, "ready");
  const notPaid = receiptActionFor(s.bookings["2"]);
  assert.equal(notPaid.kind, "not_paid");
  assert.equal(receiptActionFor(s.bookings["3"]).kind, "no_invoice");
  assert.equal(receiptActionFor(s.bookings["99"]).kind, "no_job");
  const choose = receiptActionFor(s.bookings["4"]);
  assert.equal(choose.kind, "choose");
  assert.deepEqual(choose.kind === "choose" && choose.invoices.map((i) => i.invoiceId), ["4a", "4b"]);
});

test("jobs done counts completed bookings by appointment date", () => {
  const bookings = [
    { status: "completed", preferredDate: "2026-11-30" },
    { status: "completed", preferredDate: "2026-11-02" },
    { status: "active", preferredDate: "2026-12-01" },
    { status: "cancelled", preferredDate: "2026-12-01" },
    { status: "completed", preferredDate: null },
  ];
  assert.equal(countCompletedBookings(bookings, weekRange("2026-12-01")), 1);
  assert.equal(countCompletedBookings(bookings, { start: "2026-11-01", end: "2026-11-30" }), 2);
});
