export type TakenSlotRow = { preferredDate: string; appointmentTime: string };
export type TakenSlotsByDate = Record<string, string[]>;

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
