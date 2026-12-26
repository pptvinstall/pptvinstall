import { z } from "zod";
import { addDateKeyDays, atlantaDateKey, atlantaSlotInstant, isValidDateKey } from "../atlantaTime";
import type { CalendarJob } from "./calendarJobs";
import type { InvoiceRecord, JobRecord } from "./types";

// "My Day": one list of website bookings and jobs the owner added by hand (texts, DMs, calls).
// Read model plus the small owner-only notes kept on a job. Money still comes only from
// recorded invoices and payments; an agreed price is never counted as collected.

export const DAY_PAYMENT_METHODS = ["cash", "zelle", "apple_pay", "venmo", "other"] as const;

/** Kept under `context.day` on the job row. Never part of customer pricing input. */
export interface DayMeta {
  agreedCents?: number;
  doneAt?: string;
  reviewAskedAt?: string;
  /** Google Calendar event this record came from, so it is not listed twice. */
  calendarUid?: string;
  /** Payments taken back with Undo. Kept as a history; never counted. */
  undone?: Array<{ amountCents: number; tipCents: number; method: string; receivedAt: string; undoneAt: string }>;
}
const dayMetaSchema = z.object({
  agreedCents: z.number().int().min(0).max(10_000_000).optional().catch(undefined),
  doneAt: z.string().optional().catch(undefined),
  reviewAskedAt: z.string().optional().catch(undefined),
  calendarUid: z.string().optional().catch(undefined),
  undone: z.array(z.object({ amountCents: z.number(), tipCents: z.number(), method: z.string(), receivedAt: z.string(), undoneAt: z.string() })).optional().catch(undefined),
});
export function dayMeta(job: Pick<JobRecord, "context"> | undefined): DayMeta {
  const parsed = dayMetaSchema.safeParse((job?.context as { day?: unknown } | undefined)?.day ?? {});
  return parsed.success ? parsed.data : {};
}
export function withDayMeta(context: JobRecord["context"], patch: DayMeta): JobRecord["context"] {
  return { ...context, day: { ...dayMeta({ context }), ...patch } } as JobRecord["context"];
}

const blank = z.string().trim().max(0).transform(() => undefined);
export const dayJobSchema = z.object({
  name: z.string().trim().min(1, "Add a name.").max(100),
  phone: z.string().trim().max(20).optional(),
  street: z.string().trim().max(255).optional(),
  city: z.string().trim().max(100).optional(),
  zip: z.union([z.string().trim().regex(/^\d{5}$/, "ZIP should be 5 numbers."), blank]).optional(),
  what: z.string().trim().min(1, "Say what the job is.").max(120),
  date: z.string().refine(isValidDateKey, "Pick a date."),
  /** 24h HH:MM, Atlanta time. */
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Pick a time."),
  priceCents: z.number().int().min(0).max(10_000_000).nullable().optional(),
  notes: z.string().trim().max(1_000).optional(),
}).strict();

export const dayTargetSchema = z.union([
  z.object({ bookingId: z.number().int().positive() }).strict(),
  z.object({ jobId: z.string().uuid() }).strict(),
  z.object({ calendarUid: z.string().min(1).max(300) }).strict(),
]);
export type DayTarget = z.infer<typeof dayTargetSchema>;

export const settleSchema = z.object({
  target: dayTargetSchema,
  /** Full price of the job, before any tip. */
  totalCents: z.number().int().min(1, "Enter the job price.").max(10_000_000),
  /** null = the work is done but nobody has paid yet. */
  payment: z.object({
    amountCents: z.number().int().min(1).max(10_000_000),
    method: z.enum(DAY_PAYMENT_METHODS),
    tipCents: z.number().int().min(0).max(1_000_000).default(0),
    /** Day the money came in (Atlanta). Keeps old jobs out of this week's total. Defaults to now. */
    receivedOn: z.string().refine(isValidDateKey, "Pick the day they paid.").optional(),
  }).nullable(),
}).strict();

/** `paidCents` is what the owner saw, so a double tap can never undo two payments. */
export const undoSchema = z.object({ target: dayTargetSchema, paidCents: z.number().int().min(0) }).strict();

/** "17:30" -> "5:30 PM" */
export function slotFromTime(time: string): string {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
export function instantFor(date: string, time: string): Date {
  return atlantaSlotInstant(date, slotFromTime(time));
}
const clock = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
export const atlantaTimeLabel = (at: Date) => clock.format(at).replace(/\u202f/g, " ");

export interface DayMoney {
  state: "none" | "owed" | "partial" | "paid";
  totalCents: number;
  paidCents: number;
  /** The one fully paid invoice a receipt can be made from. */
  receiptInvoiceId?: string;
}
export interface DayReceipt {
  number: string;
  what: string;
  totalCents: number;
  tipCents: number;
  methods: string[];
  paidDate: string;
}
export interface DayItem {
  key: string;
  target: DayTarget;
  source: "website" | "added" | "calendar";
  /** Calendar title says HOLD or pending. */
  tentative?: boolean;
  name: string;
  phone: string;
  address: string;
  what: string;
  notes: string;
  dateKey: string;
  timeLabel: string;
  startsAt: string;
  priceCents: number | null;
  done: boolean;
  money: DayMoney;
  reviewAskedAt: string | null;
  /** Fields for the edit form. Only for jobs added by hand. */
  edit?: { name: string; phone: string; street: string; city: string; zip: string; what: string; date: string; time: string; priceCents: number | null; notes: string };
}
export interface DayBooking {
  id: string | number;
  name?: string | null;
  phone?: string | null;
  streetAddress?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  state?: string | null;
  zipCode?: string | null;
  serviceType?: string | null;
  preferredDate?: string | null;
  appointmentTime?: string | null;
  pricingTotal?: string | number | null;
  status?: string | null;
}

function moneyFor(jobIds: string[], invoices: InvoiceRecord[]): DayMoney {
  const live = invoices.filter((i) => jobIds.includes(i.jobId) && i.status !== "void" && i.status !== "draft");
  const totalCents = live.reduce((s, i) => s + i.totalCents, 0);
  const paidCents = live.reduce((s, i) => s + i.paidCents, 0);
  const state = !live.length ? "none" : paidCents >= totalCents ? "paid" : paidCents > 0 ? "partial" : "owed";
  return { state, totalCents, paidCents, ...(state === "paid" && live.length === 1 ? { receiptInvoiceId: live[0].id } : {}) };
}
function bookingCents(value: DayBooking["pricingTotal"]): number | null {
  const n = Number(String(value ?? "").replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
}
function serviceLabel(serviceType?: string | null) {
  const s = String(serviceType ?? "").trim();
  return !s || s === "quote_generated" || s === "guided_quote" || /^booking_[a-z_]+$/.test(s) ? "TV install booked on the website" : s;
}

export function buildDayItems(args: { bookings: DayBooking[]; jobs: JobRecord[]; invoices: InvoiceRecord[]; calendar?: CalendarJob[] }): DayItem[] {
  const jobs = args.jobs.filter((j) => j.source !== "synthetic" && j.status !== "cancelled");
  const items: DayItem[] = [];
  for (const b of args.bookings) {
    const id = Number(b.id);
    if (!Number.isInteger(id) || id <= 0 || !b.preferredDate || !b.appointmentTime) continue;
    if (!["active", "scheduled", "completed", null, undefined].includes(b.status as any)) continue;
    let start: Date;
    try { start = atlantaSlotInstant(b.preferredDate, b.appointmentTime); } catch { continue; }
    const linked = jobs.filter((j) => j.bookingId === id);
    const meta = linked.map(dayMeta).reduce<DayMeta>((a, m) => ({ ...a, ...Object.fromEntries(Object.entries(m).filter(([, v]) => v !== undefined)) }), {});
    items.push({
      key: `b${id}`, target: { bookingId: id }, source: "website",
      name: b.name || `Booking #${id}`, phone: b.phone || "",
      address: [b.streetAddress, b.addressLine2, b.city, [b.state, b.zipCode].filter(Boolean).join(" ")].filter(Boolean).join(", "),
      what: serviceLabel(b.serviceType), notes: "",
      dateKey: b.preferredDate, timeLabel: b.appointmentTime, startsAt: start.toISOString(),
      priceCents: bookingCents(b.pricingTotal), done: b.status === "completed",
      money: moneyFor(linked.map((j) => j.id), args.invoices), reviewAskedAt: meta.reviewAskedAt ?? null,
    });
  }
  for (const j of jobs) {
    if (j.bookingId || !j.scheduledFor) continue;
    const start = new Date(j.scheduledFor);
    const meta = dayMeta(j);
    const c = j.contact;
    const dateKey = atlantaDateKey(start);
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(start);
    const name = c?.name || j.customerLabel || j.title;
    items.push({
      key: `j${j.id}`, target: { jobId: j.id }, source: "added", name, phone: c?.phone ?? "",
      address: [c?.street, c?.city, [c?.street || c?.city ? c?.state ?? "GA" : "", c?.zip].filter(Boolean).join(" ")].filter(Boolean).join(", "),
      what: j.title, notes: j.notes ?? "",
      dateKey, timeLabel: atlantaTimeLabel(start), startsAt: start.toISOString(),
      priceCents: meta.agreedCents ?? null, done: Boolean(meta.doneAt) || j.status === "completed" || j.status === "paid",
      money: moneyFor([j.id], args.invoices), reviewAskedAt: meta.reviewAskedAt ?? null,
      edit: { name, phone: c?.phone ?? "", street: c?.street ?? "", city: c?.city ?? "", zip: c?.zip ?? "", what: j.title, date: dateKey, time: parts, priceCents: meta.agreedCents ?? null, notes: j.notes ?? "" },
    });
  }
  const saved = new Set(args.jobs.map((j) => dayMeta(j).calendarUid).filter(Boolean));
  const firstName = (name: string) => name.toLowerCase().split(/\s+/)[0];
  const typed = new Set(items.map((i) => `${i.startsAt}|${firstName(i.name)}`));
  for (const c of args.calendar ?? []) {
    if (saved.has(c.uid) || typed.has(`${c.startsAt}|${firstName(c.name)}`)) continue;
    const start = new Date(c.startsAt);
    items.push({
      key: `c${c.uid}`, target: { calendarUid: c.uid }, source: "calendar", tentative: c.tentative,
      name: c.name, phone: c.phone, address: c.address, what: c.what, notes: c.notes,
      dateKey: atlantaDateKey(start), timeLabel: atlantaTimeLabel(start), startsAt: c.startsAt,
      priceCents: c.priceCents, done: false, money: { state: "none", totalCents: 0, paidCents: 0 }, reviewAskedAt: null,
    });
  }
  return items.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

export interface DayGroups { today: DayItem[]; tomorrow: DayItem[]; later: DayItem[]; followUp: DayItem[]; unpaid: DayItem[]; finished: DayItem[] }
/** Today keeps finished jobs so the day's list stays whole; older open work goes to follow up. */
export function groupDay(items: DayItem[], now: Date): DayGroups {
  const today = atlantaDateKey(now);
  const tomorrow = addDateKeyDays(today, 1);
  const recent = addDateKeyDays(today, -30);
  return {
    today: items.filter((i) => i.dateKey === today),
    tomorrow: items.filter((i) => i.dateKey === tomorrow),
    later: items.filter((i) => i.dateKey > tomorrow),
    followUp: items.filter((i) => i.dateKey < today && !i.done),
    unpaid: items.filter((i) => i.dateKey < today && i.done && i.money.state !== "paid"),
    finished: items.filter((i) => i.dateKey < today && i.dateKey >= recent && i.done && i.money.state === "paid").reverse(),
  };
}

export interface MoneyAhead {
  /** Done but not fully paid, most owed first. An unpriced one has cents null. */
  owes: Array<{ key: string; name: string; dateKey: string; cents: number | null }>;
  /** Jobs still to do, today through Sunday. Prices are plans, not income. */
  booked: { count: number; cents: number; unpriced: number };
}
export function moneyAhead(items: DayItem[], now: Date): MoneyAhead {
  const today = atlantaDateKey(now);
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const sunday = addDateKeyDays(today, (7 - weekday) % 7);
  const owes = items
    .filter((i) => i.done && i.money.state !== "paid" && i.dateKey <= today)
    .map((i) => ({ key: i.key, name: i.name, dateKey: i.dateKey, cents: i.money.state === "none" ? i.priceCents : i.money.totalCents - i.money.paidCents }))
    .sort((a, b) => (b.cents ?? 0) - (a.cents ?? 0));
  const ahead = items.filter((i) => !i.done && i.dateKey >= today && i.dateKey <= sunday);
  return { owes, booked: { count: ahead.length, cents: ahead.reduce((s, i) => s + (i.priceCents ?? 0), 0), unpriced: ahead.filter((i) => !i.priceCents).length } };
}

export function directionsUrl(address: string): string | null {
  return address ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}` : null;
}
/** One Google Maps link through the stops still to do, in time order. */
export function routeUrl(items: DayItem[]): string | null {
  const stops = items.filter((i) => !i.done && i.address).map((i) => i.address);
  if (stops.length < 2) return null;
  const last = stops[stops.length - 1];
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(last)}&waypoints=${encodeURIComponent(stops.slice(0, -1).join("|"))}`;
}
