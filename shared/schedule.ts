import { estimateInstallTime } from "./install-time";

/** Owner scheduling rules, in one place. */
export const TRAVEL_BUFFER_MINUTES = 30;
/** Jobs must be done by 9:00 PM. That is where the old 7:00 PM start plus two hours already ended. */
export const LATEST_FINISH_MINUTES = 21 * 60;
/** Bookings made before job lengths were saved keep the two hours they were given. */
export const LEGACY_BLOCK_MINUTES = 120;

export const WEEKDAY_STARTS = ["5:30 PM", "6:00 PM", "6:30 PM", "7:00 PM"];
export const WEEKEND_STARTS = ["11:00 AM", "11:30 AM", "12:00 PM", "12:30 PM", "1:00 PM", "1:30 PM", "2:00 PM", "2:30 PM", "3:00 PM", "3:30 PM", "4:00 PM", "4:30 PM", "5:00 PM", "5:30 PM", "6:00 PM", "6:30 PM", "7:00 PM"];

/** Days Josh is working: same as a weekend, but the first job starts at 10 AM. Owner-confirmed Dec 23, 2026. */
export const DAYTIME_STARTS = ["10:00 AM", "10:30 AM", ...WEEKEND_STARTS];
export const DAYTIME_DATES = ["2026-12-23", "2026-12-24"];

/** Owner-confirmed closures. Dec 26 is closed until Josh says he can work; remove it to reopen. */
export const CLOSED_DATES = ["2026-12-25", "2026-12-26"];

export type DayBooking = { appointmentTime: string; pricingBreakdown?: unknown };

/** dateKey is YYYY-MM-DD. Noon UTC keeps the weekday right in every time zone. */
export function startsForDate(dateKey: string): string[] {
  if (CLOSED_DATES.includes(dateKey)) return [];
  if (DAYTIME_DATES.includes(dateKey)) return DAYTIME_STARTS;
  const day = new Date(`${dateKey}T12:00:00Z`).getUTCDay();
  return day === 0 || day === 6 ? WEEKEND_STARTS : WEEKDAY_STARTS;
}

export function minutesOfDay(label: string): number | null {
  const match = /^(\d{1,2}):(\d{2}) (AM|PM)$/i.exec(label.trim());
  if (!match) return null;
  return (Number(match[1]) % 12 + (/pm/i.test(match[3]!) ? 12 : 0)) * 60 + Number(match[2]);
}

function parse(breakdown: unknown): any {
  if (breakdown && typeof breakdown === "object") return breakdown;
  if (typeof breakdown !== "string") return {};
  try { return JSON.parse(breakdown) ?? {}; } catch { return {}; }
}

/** The quick booking answers, written as quote lines so one rule times every job. */
function quickGroups(q: any) {
  const count = Math.min(12, Math.max(1, Number(q?.tvCount) || 1));
  return Array.from({ length: count }, (_, i) => ({
    title: `TV ${i + 1}`,
    items: [
      { name: q?.largeTv ? (q?.fireplace ? "Large TV Over Fireplace" : "Large TV Mounting") : q?.fireplace ? "Over Fireplace TV Mounting" : "Standard TV Mounting" },
      ...(q?.brick ? [{ name: "Non-Drywall" }] : []),
      ...(q?.concealment ? [{ name: "Outlet Behind TV" }] : []),
    ],
  }));
}

function jobGroups(data: any): any[] {
  if (Array.isArray(data.quoteGroups)) return data.quoteGroups;
  return data.source === "direct_booking" ? quickGroups(data.quickDetails) : [];
}

/** The longest job the site will hold: 10 hours. Bigger jobs are planned by hand. */
export const MAX_BLOCK_MINUTES = 600;

/** Minutes to hold for a NEW job: the long end of the estimate, rounded up to the half hour. */
export function blockMinutesFor(breakdown: unknown): number {
  const time = estimateInstallTime(jobGroups(parse(breakdown)));
  return time ? Math.min(MAX_BLOCK_MINUTES, Math.max(90, Math.ceil(time.high / 30) * 30)) : LEGACY_BLOCK_MINUTES;
}

/** Minutes held by a SAVED booking. Only the length saved at booking time counts, so old bookings never change. */
export function savedBlockMinutes(breakdown: unknown): number {
  const saved = Number(parse(breakdown).blockMinutes);
  return Number.isInteger(saved) && saved >= 30 && saved <= 720 ? saved : LEGACY_BLOCK_MINUTES;
}

/** TVs 86" and up need two people. */
export function needsSecondInstaller(breakdown: unknown): boolean {
  return jobGroups(parse(breakdown)).some((group) => (group?.items ?? []).some((item: any) => /^large tv/i.test(String(item?.name ?? ""))));
}

/** Returns the breakdown with the server's own job length and crew flag. Whatever the browser sent is replaced. */
export function stampSchedule(breakdown: unknown): string {
  const data = parse(breakdown);
  return JSON.stringify({ ...data, blockMinutes: blockMinutesFor(data), secondInstaller: needsSecondInstaller(data) });
}

/** True when a job fits: done by closing time, and clear of every other job plus travel time. */
export function startFits(start: string, minutes: number, others: DayBooking[]): boolean {
  const from = minutesOfDay(start);
  if (from === null || from + minutes > LATEST_FINISH_MINUTES) return false;
  return others.every((other) => {
    const otherFrom = minutesOfDay(other.appointmentTime);
    if (otherFrom === null) return true;
    const otherTo = otherFrom + savedBlockMinutes(other.pricingBreakdown);
    return from >= otherTo + TRAVEL_BUFFER_MINUTES || from + minutes + TRAVEL_BUFFER_MINUTES <= otherFrom;
  });
}

/** Start times that can't hold this job on this day. */
export function blockedStarts(dateKey: string, minutes: number, others: DayBooking[]): string[] {
  return startsForDate(dateKey).filter((start) => !startFits(start, minutes, others));
}

/** "90 minutes", "2 hours", "2.5 hours" */
export function blockLabel(minutes: number): string {
  return minutes < 120 ? `${minutes} minutes` : `${minutes / 60} hours`;
}
