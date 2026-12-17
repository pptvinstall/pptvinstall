import type { DayBooking } from "@shared/schedule";

export type TakenSlotRow = { preferredDate: string; appointmentTime: string };
export type TakenSlotsByDate = Record<string, string[]>;
export type BookingsByDate = Record<string, DayBooking[]>;

/** Saved bookings grouped by day, with what is needed to know how long each one runs. */
export function groupBookingsByDate(rows: Array<TakenSlotRow & { pricingBreakdown?: unknown }>): BookingsByDate {
  const days: BookingsByDate = {};
  for (const { preferredDate, appointmentTime, pricingBreakdown } of rows) (days[preferredDate] ??= []).push({ appointmentTime, pricingBreakdown });
  return days;
}

export function isTakenBookingInDateRange(
  booking: { preferredDate: string; status?: string | null },
  startDate: string,
  endDate: string,
): boolean {
  return booking.status !== "cancelled" && booking.preferredDate >= startDate && booking.preferredDate <= endDate;
}

export function groupTakenSlotsByDate(rows: TakenSlotRow[]): TakenSlotsByDate {
  const taken: TakenSlotsByDate = {};
  for (const row of rows) (taken[row.preferredDate] ??= []).push(row.appointmentTime);
  return taken;
}
