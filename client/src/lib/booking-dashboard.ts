import { atlantaSlotInstant } from "@shared/atlantaTime";
import { savedBlockMinutes } from "@shared/schedule";

export type BookingBucket =
  | "upcoming"
  | "in_progress"
  | "past_due"
  | "completed"
  | "cancelled"
  | "needs_review";

export type BookingFilter = "actionable" | "upcoming" | "follow_up" | "completed" | "cancelled" | "all";

export interface DashboardBooking {
  status?: string | null;
  preferredDate?: string | null;
  appointmentTime?: string | null;
  pricingTotal?: string | number | null;
  pricingBreakdown?: unknown;
  name?: string | null;
  serviceType?: string | null;
  streetAddress?: string | null;
  city?: string | null;
  state?: string | null;
  zipCode?: string | null;
}

/** How long this job is booked for. */
const windowMs = (booking: DashboardBooking) => savedBlockMinutes(booking.pricingBreakdown) * 60_000;

/** Say how the booking came in, without showing the saved internal code. */
export function bookingServiceLabel(serviceType?: string | null): string {
  const value = String(serviceType ?? "").trim();
  if (value === "quote_generated" || value === "guided_quote") return "Booked from an online quote";
  if (!value || /^booking_[a-z_]+$/.test(value)) return "Booked on the website";
  return value;
}

/** "2026-10-22" becomes "Thu, Oct 22, 2026". Anything unreadable is shown as saved. */
export function bookingDateLabel(date?: string | null): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date ?? ""));
  if (!match) return String(date ?? "") || "No date";
  const [year, month, day] = match.slice(1).map(Number);
  const value = new Date(Date.UTC(year, month - 1, day));
  if (value.getUTCMonth() !== month - 1 || value.getUTCDate() !== day) return String(date);
  return value.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

/** Keep observed IDs across stale feed responses; first load never alerts. */
export function observeBookingIds(previous: Set<string> | null, bookings: unknown[]): { seen: Set<string>; added: string[] } {
  const current = new Set<string>();
  for (const booking of bookings) {
    if (booking && typeof booking === "object" && "id" in booking && booking.id != null) current.add(String(booking.id));
  }
  const added = previous === null ? [] : Array.from(current).filter(id => !previous.has(id));
  const seen = new Set(previous ?? []);
  current.forEach(id => seen.add(id));
  return { seen, added };
}

export function getBookingBucket(booking: DashboardBooking, now = new Date()): BookingBucket {
  if (booking.status === "cancelled") return "cancelled";
  if (booking.status === "completed") return "completed";
  if (booking.status && booking.status !== "active" && booking.status !== "scheduled") {
    return "needs_review";
  }
  try {
    if (!booking.preferredDate || !booking.appointmentTime) return "needs_review";
    const start = atlantaSlotInstant(booking.preferredDate, booking.appointmentTime).getTime();
    if (start > now.getTime()) return "upcoming";
    if (start + windowMs(booking) > now.getTime()) return "in_progress";
    return "past_due";
  } catch {
    return "needs_review";
  }
}

export function bookingSortTime(booking: DashboardBooking): number {
  try {
    if (!booking.preferredDate || !booking.appointmentTime) return 0;
    return atlantaSlotInstant(booking.preferredDate, booking.appointmentTime).getTime();
  } catch {
    return 0;
  }
}

export function bookingMatchesFilter(bucket: BookingBucket, filter: BookingFilter): boolean {
  if (filter === "all") return true;
  if (filter === "actionable") return !["completed", "cancelled"].includes(bucket);
  if (filter === "upcoming") return bucket === "upcoming" || bucket === "in_progress";
  if (filter === "follow_up") return bucket === "past_due" || bucket === "needs_review";
  return bucket === filter;
}

/** Build an owner-reviewable Google Calendar draft. Clicking it does not save an event. */
export function googleCalendarDraftUrl(booking: DashboardBooking): string | null {
  const startMs = bookingSortTime(booking);
  if (!startMs) return null;

  const formatUtc = (millis: number) => new Date(millis).toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const address = [booking.streetAddress, booking.city, booking.state, booking.zipCode].filter(Boolean).join(", ");
  const estimate = bookingEstimate(booking.pricingTotal);
  const description = [
    "Picture Perfect TV Install — owner appointment draft.",
    booking.serviceType ? `Service: ${booking.serviceType}` : "",
    estimate > 0 ? `Estimated total: ${estimate.toFixed(2)} (not payment received)` : "",
    "Review details before saving. This is not automatic calendar sync.",
  ].filter(Boolean).join("\n");

  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `TV Install — ${String(booking.name || "Customer")}`,
    dates: `${formatUtc(startMs)}/${formatUtc(startMs + windowMs(booking))}`,
    details: description,
    location: address,
    sf: "true",
    output: "xml",
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function bookingEstimate(value: DashboardBooking["pricingTotal"]): number {
  if (value == null || value === "") return 0;
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

export function summarizeBookingDashboard(bookings: DashboardBooking[], now = new Date()) {
  const summary = {
    upcomingJobs: 0,
    upcomingEstimate: 0,
    followUpsNeeded: 0,
    completedJobs: 0,
    cancelledJobs: 0,
  };

  for (const booking of bookings) {
    const bucket = getBookingBucket(booking, now);
    if (bucket === "upcoming" || bucket === "in_progress") {
      summary.upcomingJobs += 1;
      summary.upcomingEstimate += bookingEstimate(booking.pricingTotal);
    } else if (bucket === "past_due" || bucket === "needs_review") {
      summary.followUpsNeeded += 1;
    } else if (bucket === "completed") {
      summary.completedJobs += 1;
    } else if (bucket === "cancelled") {
      summary.cancelledJobs += 1;
    }
  }

  return summary;
}
