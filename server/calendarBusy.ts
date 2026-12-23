import { atlantaDateKey } from "@shared/atlantaTime";
import type { CalendarJob } from "@shared/jobos/calendarJobs";
import type { DayBooking } from "@shared/schedule";
import type { JobsCalendarResult } from "./services/jobsCalendar";

const timeLabel = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit", hour12: true });

/** Installs booked by text or DM live on the Google Calendar. Group the firm ones by Atlanta day. */
export function calendarJobsByDate(jobs: CalendarJob[]): Record<string, DayBooking[]> {
  const days: Record<string, DayBooking[]> = {};
  for (const job of jobs) {
    if (job.tentative) continue;
    const start = new Date(job.startsAt);
    const minutes = job.endsAt ? Math.round((new Date(job.endsAt).getTime() - start.getTime()) / 60_000) : NaN;
    const blockMinutes = minutes >= 30 && minutes <= 720 ? minutes : undefined;
    (days[atlantaDateKey(start)] ??= []).push({
      appointmentTime: timeLabel.format(start).replace(/\s/g, " "),
      pricingBreakdown: { blockMinutes },
    });
  }
  return days;
}

/**
 * Busy times from the calendar, for the booking page. A slow or broken calendar must never stop
 * a customer from booking, so after a short wait this answers with the last times it knew.
 */
export function createCalendarBusy(read: () => Promise<JobsCalendarResult>, waitMs = 3_000) {
  let last: Record<string, DayBooking[]> = {};
  return async (): Promise<Record<string, DayBooking[]>> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fresh = read().then((result) => { last = calendarJobsByDate(result.jobs); }).catch(() => undefined);
    await Promise.race([fresh, new Promise<void>((done) => { timer = setTimeout(done, waitMs); })]);
    clearTimeout(timer);
    return last;
  };
}
