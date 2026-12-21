import { parseCalendarJobs, type CalendarJob } from "@shared/jobos/calendarJobs";

// Read-only Google Calendar feed for My Day. JOBS_CALENDAR_URL is the calendar's
// "Secret address in iCal format". It works like a password: never log it or send it anywhere.

export interface JobsCalendarResult { state: "off" | "ok" | "error"; jobs: CalendarJob[] }
const DAY = 86_400_000;
const MAX_BYTES = 15_000_000;

export function createJobsCalendar(opts: { url: () => string | undefined; fetch?: typeof fetch; now?: () => Date; cacheMs?: number }) {
  const now = opts.now ?? (() => new Date());
  let last: { at: number; jobs: CalendarJob[] } | null = null;
  let pending: Promise<JobsCalendarResult> | null = null;

  async function load(url: string): Promise<JobsCalendarResult> {
    try {
      if (!/^https:\/\/calendar\.google\.com\/calendar\/ical\/\S+\.ics$/.test(url)) throw new Error("bad_address");
      const res = await (opts.fetch ?? fetch)(url, { redirect: "error", signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error(`status_${res.status}`);
      if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) throw new Error("too_large");
      const text = await res.text();
      if (text.length > MAX_BYTES) throw new Error("too_large");
      const at = now().getTime();
      last = { at, jobs: parseCalendarJobs(text, { from: new Date(at - 14 * DAY), to: new Date(at + 60 * DAY) }) };
      return { state: "ok", jobs: last.jobs };
    } catch (err) {
      // Never log the error itself: fetch errors can contain the secret address.
      const message = err instanceof Error ? err.message : "";
      console.error("[jobs-calendar] read failed:", /^(bad_address|too_large|status_\d+)$/.test(message) ? message : "unavailable");
      return { state: "error", jobs: last?.jobs ?? [] };
    }
  }

  return async (): Promise<JobsCalendarResult> => {
    const url = opts.url()?.trim();
    if (!url) return { state: "off", jobs: [] };
    if (last && now().getTime() - last.at < (opts.cacheMs ?? 60_000)) return { state: "ok", jobs: last.jobs };
    pending ??= load(url).finally(() => { pending = null; });
    return pending;
  };
}
