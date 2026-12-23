import { atlantaSlotInstant } from "../atlantaTime";

// Reads install jobs out of a Google Calendar feed. Only one-time events whose title names
// PPTVInstall are kept. Everything else on the calendar (appointments, family, bills) is dropped
// here and never stored, returned or logged.

export interface CalendarJob {
  uid: string;
  name: string;
  what: string;
  address: string;
  phone: string;
  notes: string;
  startsAt: string;
  /** Null when the event has no usable end time. */
  endsAt: string | null;
  priceCents: number | null;
  /** Title says HOLD or pending: a plan, not a firm booking. */
  tentative: boolean;
}

const JOB_TITLE = /\bPPTV\s*Install\b|Picture Perfect TV/i;
const unescapeText = (v: string) => v.replace(/\\([nN,;\\])/g, (_m, c: string) => (c === "n" || c === "N" ? "\n" : c));
const plain = (v: string) => v.replace(/<br\s*\/?>|<\/p>|<\/li>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\n{3,}/g, "\n\n").trim();

function startInstant(params: string, value: string): Date | null {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})\d{2}(Z?)$/.exec(value);
  if (!m) return null; // all-day
  const [, y, mo, d, h, mi, z] = m;
  if (z) return new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi));
  if (!/TZID="?America\/New_York/.test(params)) return null;
  const hour = +h;
  return atlantaSlotInstant(`${y}-${mo}-${d}`, `${hour % 12 || 12}:${mi} ${hour < 12 ? "AM" : "PM"}`);
}

/** "HOLD: PPTVInstall | Larry — 2 TVs ($200)" -> name, job and price. */
export function readJobTitle(title: string) {
  const price = /\$\s?(\d[\d,]*)/.exec(title);
  const cleaned = title
    .replace(/^\s*HOLD\s*[:\-—–]?\s*/i, "")
    .replace(/^.*?(?:PPTV\s*Install|Picture Perfect TV(?: Install\w*)?)\s*[:|\-—–]*\s*/i, "")
    .replace(/\((?:pending|tentative)[^)]*\)/gi, "")
    .replace(/\(?\$\s?\d[\d,]*\)?/g, "")
    .trim();
  const [name, ...rest] = cleaned.split(/\s*[|—–]\s*|\s+-\s+|,\s+/).map((s) => s.trim()).filter(Boolean);
  return { name: name || "TV install", what: rest.join(", ") || "TV install", priceCents: price ? Number(price[1].replace(/,/g, "")) * 100 : null };
}
/** A price from the notes, only when there is exactly one and it isn't described as unsettled. */
function priceFromNotes(notes: string): number | null {
  if (/not quoted|proposed|approximately/i.test(notes)) return null;
  const found = Array.from(new Set(Array.from(notes.matchAll(/\$\s?(\d[\d,]*)/g), (m) => Number(m[1].replace(/,/g, "")))));
  return found.length === 1 ? found[0] * 100 : null;
}

export function parseCalendarJobs(ics: string, range: { from: Date; to: Date }): CalendarJob[] {
  if (!ics.startsWith("BEGIN:VCALENDAR")) throw new Error("Not a calendar feed");
  const jobs: CalendarJob[] = [];
  let event: Record<string, { params: string; value: string }> | null = null;
  let nested = 0;
  for (const line of ics.replace(/\r?\n[ \t]/g, "").split(/\r?\n/)) {
    if (line === "BEGIN:VEVENT") { event = {}; nested = 0; continue; }
    if (!event) continue;
    if (line === "END:VEVENT") {
      const e = event;
      event = null;
      const title = unescapeText(e.SUMMARY?.value ?? "");
      if (!e.UID || !e.DTSTART || !JOB_TITLE.test(title) || e.RRULE || e["RECURRENCE-ID"] || e.STATUS?.value === "CANCELLED") continue;
      if (e.UID.value.startsWith("pptvbooking")) continue; // already in website bookings
      const start = startInstant(e.DTSTART.params, e.DTSTART.value);
      if (!start || start < range.from || start > range.to) continue;
      const end = e.DTEND ? startInstant(e.DTEND.params, e.DTEND.value) : null;
      const notes = plain(unescapeText(e.DESCRIPTION?.value ?? "")).slice(0, 1_000);
      const t = readJobTitle(title);
      jobs.push({
        uid: e.UID.value, name: t.name.slice(0, 100), what: t.what.slice(0, 120),
        address: unescapeText(e.LOCATION?.value ?? "").replace(/\s*\([^)]*\)\s*$/, "").replace(/\s*\n\s*/g, ", ").trim().slice(0, 255),
        phone: /(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/.exec(notes)?.[0] ?? "",
        notes, startsAt: start.toISOString(), endsAt: end && end > start ? end.toISOString() : null, priceCents: t.priceCents ?? priceFromNotes(notes),
        tentative: /^\s*HOLD\b|\((?:pending|tentative)/i.test(title),
      });
      continue;
    }
    if (line.startsWith("BEGIN:")) { nested += 1; continue; }
    if (line.startsWith("END:")) { nested -= 1; continue; }
    if (nested) continue;
    const m = /^([A-Z-]+)((?:;[^:;=]+=(?:"[^"]*"|[^:;]*))*):(.*)$/.exec(line);
    if (m && !event[m[1]]) event[m[1]] = { params: m[2], value: m[3] };
  }
  return jobs;
}
