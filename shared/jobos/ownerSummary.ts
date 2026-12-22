import { addDateKeyDays, atlantaDateKey } from "../atlantaTime";
import type { InvoiceRecord, JobRecord, PaymentRecord } from "./types";

// Owner money view. A read model over the canonical Job OS records; it never writes and never
// infers payment from a booking or job status. "Collected" means payments recorded in Job OS
// (owner-entered or Stripe-reconciled), grouped by the day they were received in America/New_York.
// Booking prices are estimates and are never added to collected money.

export interface PeriodRange {
  /** First day, YYYY-MM-DD (America/New_York). */
  start: string;
  /** Last day so far (today), YYYY-MM-DD. */
  end: string;
}

export interface PeriodMoney {
  range: PeriodRange;
  /** Sum of invoice payments received in the period. Tips are not included. */
  collectedCents: number;
  tipsCents: number;
  paymentCount: number;
  /** Distinct jobs with at least one payment in the period. */
  paidJobCount: number;
  /** collectedCents / paidJobCount, or null when no job was paid. */
  averagePerPaidJobCents: number | null;
  byMethod: Record<string, number>;
}

export interface OpenInvoiceSummary {
  /** Sent or partially paid invoices with money still owed. */
  count: number;
  balanceCents: number;
  overdueCount: number;
  overdueBalanceCents: number;
  /** Created but never sent: not yet owed by the customer. */
  draftCount: number;
  draftTotalCents: number;
}

export interface BookingInvoiceRef {
  invoiceId: string;
  invoiceNumber: string;
  status: InvoiceRecord["status"];
  totalCents: number;
  paidCents: number;
}

export interface BookingReceiptState {
  jobIds: string[];
  /** Non-void invoices on jobs linked to the booking, oldest first. */
  invoices: BookingInvoiceRef[];
}

export interface OwnerMoneySummary {
  generatedAt: string;
  timeZone: "America/New_York";
  today: string;
  week: PeriodMoney;
  month: PeriodMoney;
  /** This week and the three before it, newest first. */
  recentWeeks: Array<{ range: PeriodRange; collectedCents: number; tipsCents: number }>;
  open: OpenInvoiceSummary;
  /** Keyed by booking id. Only bookings linked to a (non-synthetic) Job OS job appear. */
  bookings: Record<string, BookingReceiptState>;
  excluded: { syntheticJobs: number; voidInvoices: number; orphanPayments: number };
}

/** Monday-start week containing `today`, through today. */
export function weekRange(today: string): PeriodRange {
  const [y, m, d] = today.split("-").map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay(); // 0 = Sunday
  const back = (weekday + 6) % 7;
  return { start: addDateKeyDays(today, -back), end: today };
}

export function monthRange(today: string): PeriodRange {
  return { start: `${today.slice(0, 8)}01`, end: today };
}

function inRange(day: string, r: PeriodRange) {
  return day >= r.start && day <= r.end;
}

function periodMoney(range: PeriodRange, payments: Array<PaymentRecord & { jobId: string }>): PeriodMoney {
  const rows = payments.filter((p) => inRange(atlantaDateKey(new Date(p.receivedAt)), range));
  const collectedCents = rows.reduce((s, p) => s + p.amountCents, 0);
  const jobs = new Set(rows.map((p) => p.jobId));
  const byMethod: Record<string, number> = {};
  for (const p of rows) byMethod[p.method] = (byMethod[p.method] ?? 0) + p.amountCents;
  return {
    range,
    collectedCents,
    tipsCents: rows.reduce((s, p) => s + p.tipCents, 0),
    paymentCount: rows.length,
    paidJobCount: jobs.size,
    averagePerPaidJobCents: jobs.size ? Math.round(collectedCents / jobs.size) : null,
    byMethod,
  };
}

export function buildOwnerMoneySummary(args: {
  jobs: Pick<JobRecord, "id" | "source" | "bookingId">[];
  invoices: InvoiceRecord[];
  payments: PaymentRecord[];
  now: Date;
}): OwnerMoneySummary {
  const today = atlantaDateKey(args.now);
  const realJobs = new Map(args.jobs.filter((j) => j.source !== "synthetic").map((j) => [j.id, j]));
  const syntheticJobs = args.jobs.length - realJobs.size;

  const invoiceById = new Map<string, InvoiceRecord>();
  let voidInvoices = 0;
  for (const inv of args.invoices) {
    if (!realJobs.has(inv.jobId)) continue;
    if (inv.status === "void") {
      voidInvoices += 1;
      continue;
    }
    invoiceById.set(inv.id, inv);
  }

  // Each payment row is counted once, through its own invoice. Payments on synthetic or unknown invoices are left out.
  let orphanPayments = 0;
  const payments: Array<PaymentRecord & { jobId: string }> = [];
  const seen = new Set<string>();
  for (const p of args.payments) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    const inv = invoiceById.get(p.invoiceId);
    if (!inv) {
      if (!args.invoices.some((i) => i.id === p.invoiceId)) orphanPayments += 1;
      continue;
    }
    payments.push({ ...p, jobId: inv.jobId });
  }

  const open: OpenInvoiceSummary = { count: 0, balanceCents: 0, overdueCount: 0, overdueBalanceCents: 0, draftCount: 0, draftTotalCents: 0 };
  for (const inv of Array.from(invoiceById.values())) {
    const balance = Math.max(0, inv.totalCents - inv.paidCents);
    if (inv.status === "draft") {
      open.draftCount += 1;
      open.draftTotalCents += balance;
    } else if ((inv.status === "sent" || inv.status === "partially_paid") && balance > 0) {
      open.count += 1;
      open.balanceCents += balance;
      if (inv.dueDate && inv.dueDate < today) {
        open.overdueCount += 1;
        open.overdueBalanceCents += balance;
      }
    }
  }

  const bookings: Record<string, BookingReceiptState> = {};
  for (const job of Array.from(realJobs.values())) {
    if (!job.bookingId) continue;
    const key = String(job.bookingId);
    const entry = (bookings[key] ??= { jobIds: [], invoices: [] });
    entry.jobIds.push(job.id);
  }
  for (const inv of Array.from(invoiceById.values()).sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const bookingId = realJobs.get(inv.jobId)?.bookingId;
    if (!bookingId) continue;
    bookings[String(bookingId)].invoices.push({ invoiceId: inv.id, invoiceNumber: inv.invoiceNumber, status: inv.status, totalCents: inv.totalCents, paidCents: inv.paidCents });
  }

  return {
    generatedAt: args.now.toISOString(),
    timeZone: "America/New_York",
    today,
    week: periodMoney(weekRange(today), payments),
    month: periodMoney(monthRange(today), payments),
    recentWeeks: [0, 1, 2, 3].map((back) => {
      const current = weekRange(today);
      const start = addDateKeyDays(current.start, -7 * back);
      const { range, collectedCents, tipsCents } = periodMoney(back ? { start, end: addDateKeyDays(start, 6) } : current, payments);
      return { range, collectedCents, tipsCents };
    }),
    open,
    bookings,
    excluded: { syntheticJobs, voidInvoices, orphanPayments },
  };
}

export type ReceiptAction =
  | { kind: "ready"; invoice: BookingInvoiceRef }
  | { kind: "choose"; invoices: BookingInvoiceRef[] }
  | { kind: "not_paid"; invoice: BookingInvoiceRef }
  | { kind: "no_invoice" }
  | { kind: "no_job" };

/** What "Make receipt" can do for one booking. Only a fully paid invoice can produce a receipt. */
export function receiptActionFor(state: BookingReceiptState | undefined): ReceiptAction {
  if (!state || !state.jobIds.length) return { kind: "no_job" };
  const paid = state.invoices.filter((i) => i.status === "paid");
  if (paid.length === 1) return { kind: "ready", invoice: paid[0] };
  if (paid.length > 1) return { kind: "choose", invoices: paid };
  const owing = state.invoices[state.invoices.length - 1];
  return owing ? { kind: "not_paid", invoice: owing } : { kind: "no_invoice" };
}

/**
 * Bookings the owner marked "completed" whose appointment date falls in the range.
 * Bookings have no completion timestamp, so the appointment date is the only date available.
 */
export function countCompletedBookings(bookings: Array<{ status?: string | null; preferredDate?: string | null }>, range: PeriodRange): number {
  return bookings.filter((b) => b.status === "completed" && typeof b.preferredDate === "string" && inRange(b.preferredDate, range)).length;
}
