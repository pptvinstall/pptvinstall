import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { atlantaSlotInstant, isValidDateKey } from "@shared/atlantaTime";
import { localDate } from "@shared/jobos/documents";
import { dayMeta } from "@shared/jobos/ownerDay";
import type { DayBooking } from "@shared/jobos/ownerDay";
import type { InvoiceRecord, JobActualsRecord, JobRecord, PaymentRecord } from "@shared/jobos/types";

// Foundation only. No HTTP route, persistence or public capability issuance is enabled.
// These grants are distinct from the existing permanent quote links.
const SCOPE = "customer-job-status-v1" as const;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const HASH = /^[0-9a-f]{64}$/;
const hash = (token: string) => createHash("sha256").update(token, "ascii").digest("hex");
export const customerStatusLookupHash = (token: unknown): string | null => typeof token === "string" && TOKEN.test(token) ? hash(token) : null;

export interface CustomerStatusGrant {
  jobId: string;
  scope: typeof SCOPE;
  tokenHash: string;
  issuedAt: string;
  expiresAt: string;
  revokedAt: string | null;
}

/** Return token once to the authenticated owner, persist ONLY record. */
export function createCustomerStatusGrant(jobId: string, now: Date): { token: string; record: CustomerStatusGrant } {
  if (!UUID.test(jobId) || !Number.isFinite(now.getTime())) throw new Error("Invalid grant target");
  const token = randomBytes(32).toString("base64url");
  return { token, record: { jobId, scope: SCOPE, tokenHash: hash(token), issuedAt: now.toISOString(), expiresAt: new Date(now.getTime() + MAX_AGE_MS).toISOString(), revokedAt: null } };
}

/** Future lookup will use the hash only. Tokens have one scope and one job. */
export function readCustomerStatusGrant(token: string, record: CustomerStatusGrant | null, now: Date): string | null {
  if (typeof token !== "string" || !TOKEN.test(token) || !record || record.scope !== SCOPE || !UUID.test(record.jobId) || !HASH.test(record.tokenHash) || record.revokedAt !== null) return null;
  const issued = Date.parse(record.issuedAt), expires = Date.parse(record.expiresAt), time = now.getTime();
  if (![issued, expires, time].every(Number.isFinite) || issued > time || expires <= time || expires - issued > MAX_AGE_MS || expires <= issued) return null;
  return timingSafeEqual(Buffer.from(hash(token), "hex"), Buffer.from(record.tokenHash, "hex")) ? record.jobId : null;
}

export interface CustomerStatusEvidence {
  job: Pick<JobRecord, "id" | "source" | "status" | "scheduledFor" | "bookingId" | "context">;
  booking: Pick<DayBooking, "id" | "status" | "preferredDate" | "appointmentTime"> | null;
  actuals: Pick<JobActualsRecord, "jobId" | "updatedAt"> | null;
  invoices: Pick<InvoiceRecord, "id" | "jobId" | "status" | "totalCents" | "paidCents" | "invoiceNumber">[];
  payments: Pick<PaymentRecord, "invoiceId" | "amountCents" | "method" | "receivedAt">[];
}
export interface CustomerJobStatusView {
  status: "review_required" | "scheduled" | "completed" | "cancelled";
  appointmentAt: string | null;
  receipt: { number: string; totalCents: number; paidDate: string; methods: string[] } | null;
}
const methodLabels: Record<PaymentRecord["method"], string> = { cash: "Cash", zelle: "Zelle", venmo: "Venmo", apple_pay: "Apple Pay", card: "Credit / debit card", other: "Other" };
function validPast(value: string | undefined | null, now: number): boolean {
  return !!value && Number.isFinite(Date.parse(value)) && Date.parse(value) <= now;
}
function futureAppointment(value: string | null, now: number): string | null {
  return value && Number.isFinite(Date.parse(value)) && Date.parse(value) > now ? new Date(value).toISOString() : null;
}
function receiptFor(evidence: CustomerStatusEvidence, now: number): CustomerJobStatusView["receipt"] {
  // Do not expose anything when data mixes jobs or there are multiple/draft invoices.
  if (evidence.invoices.some(i => i.jobId !== evidence.job.id)) return null;
  const invoices = evidence.invoices.filter(i => i.status !== "void");
  if (invoices.length !== 1) return null;
  const i = invoices[0];
  if (i.status !== "paid" || !Number.isSafeInteger(i.totalCents) || i.totalCents <= 0 || i.paidCents !== i.totalCents || !/^INV-\d{4}-\d{4,}$/.test(i.invoiceNumber)) return null;
  // Payment rows must match the one invoice and agree with fully-paid canonical records.
  const rows = evidence.payments;
  if (!rows.length || rows.some(p => p.invoiceId !== i.id || !Number.isSafeInteger(p.amountCents) || p.amountCents <= 0 || !Object.prototype.hasOwnProperty.call(methodLabels, p.method) || !validPast(p.receivedAt, now))) return null;
  if (rows.reduce((sum, p) => sum + p.amountCents, 0) !== i.totalCents) return null;
  const last = rows.reduce((a, b) => Date.parse(a.receivedAt) > Date.parse(b.receivedAt) ? a : b);
  return { number: i.invoiceNumber, totalCents: i.totalCents, paidDate: localDate(last.receivedAt), methods: Array.from(new Set(rows.map(p => methodLabels[p.method]))) };
}

/** Explicit field projection only; do not spread job, booking, invoice or payment records into a view. */
export function projectCustomerJobStatus(authorizedJobId: string, evidence: CustomerStatusEvidence, now: Date): CustomerJobStatusView | null {
  const { job, booking, actuals } = evidence, time = now.getTime();
  if (job.id !== authorizedJobId || !UUID.test(job.id) || job.source === "synthetic" || !Number.isFinite(time)) return null;
  const neutral: CustomerJobStatusView = { status: "review_required", appointmentAt: null, receipt: null };
  if (job.status === "cancelled") return { ...neutral, status: "cancelled" };
  if (job.bookingId !== null) {
    // Linked booking is the canonical appointment; stale, unlinked or incomplete snapshots fail closed.
    if (!booking || Number(booking.id) !== job.bookingId) return neutral;
    if (booking.status === "cancelled") return { ...neutral, status: "cancelled" };
    if (booking.status === "completed") return { ...neutral, status: "completed", receipt: receiptFor(evidence, time) };
    if (booking.status !== "scheduled" || !booking.preferredDate || !isValidDateKey(booking.preferredDate) || !booking.appointmentTime) return neutral;
    try {
      const appointmentAt = futureAppointment(atlantaSlotInstant(booking.preferredDate, booking.appointmentTime).toISOString(), time);
      if (appointmentAt) return { ...neutral, status: "scheduled", appointmentAt };
    } catch { /* malformed scheduling evidence: fail closed */ }
    return neutral;
  }
  if (booking) return neutral;
  const day = dayMeta(job);
  // Recorded work evidence, not an invoice/payment status alone. Ignore tentative calendar projections.
  if (validPast(day.doneAt, time) || (actuals?.jobId === job.id && validPast(actuals.updatedAt, time) && job.status === "completed")) return { ...neutral, status: "completed", receipt: receiptFor(evidence, time) };
  if (job.status === "scheduled" && job.source === "manual" && !day.calendarUid) {
    const appointmentAt = futureAppointment(job.scheduledFor, time);
    if (appointmentAt) return { ...neutral, status: "scheduled", appointmentAt };
  }
  return neutral;
}


