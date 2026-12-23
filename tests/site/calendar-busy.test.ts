import assert from "node:assert/strict";
import test from "node:test";
import { calendarJobsByDate, createCalendarBusy } from "../../server/calendarBusy";
import { parseCalendarJobs } from "../../shared/jobos/calendarJobs";
import { blockedStarts, startsForDate } from "../../shared/schedule";

const ev = (uid: string, title: string, start: string, end: string) =>
  `BEGIN:VEVENT\r\nDTSTART;TZID=America/New_York:${start}\r\nDTEND;TZID=America/New_York:${end}\r\nUID:${uid}\r\nSUMMARY:${title}\r\nEND:VEVENT\r\n`;
const jobs = parseCalendarJobs("BEGIN:VCALENDAR\r\n" + [
  ev("a", "PPTVInstall — Pat Sample | 3 TVs ($300)", "20261223T183000", "20261223T204500"),
  ev("b", "HOLD: PPTVInstall — Lee Sample", "20261224T120000", "20261224T140000"),
  ev("c", "Work", "20261223T073000", "20261223T163000"),
].join("") + "END:VCALENDAR\r\n", { from: new Date("2026-12-20T00:00:00Z"), to: new Date("2027-01-10T00:00:00Z") });

test("Dec 23 and 24 open at 10 AM, and only those days", () => {
  assert.equal(startsForDate("2026-12-23")[0], "10:00 AM");
  assert.equal(startsForDate("2026-12-24")[0], "10:00 AM");
  assert.deepEqual(startsForDate("2026-12-25"), []);
  assert.deepEqual(startsForDate("2026-12-26"), []);
  assert.equal(startsForDate("2026-12-27")[0], "11:00 AM");
  assert.equal(startsForDate("2026-12-30")[0], "5:30 PM");
});

test("a firm calendar install blocks clashing website times; holds and other events do not", () => {
  const busy = calendarJobsByDate(jobs);
  assert.deepEqual(busy, { "2026-12-23": [{ appointmentTime: "6:30 PM", pricingBreakdown: { blockMinutes: 135 } }] });
  const blocked = blockedStarts("2026-12-23", 90, busy["2026-12-23"]);
  assert.deepEqual(blocked, ["5:00 PM", "5:30 PM", "6:00 PM", "6:30 PM", "7:00 PM"]);
});

test("a slow or broken calendar never holds up booking and keeps the last known times", async () => {
  let mode: "ok" | "hang" | "throw" = "ok";
  const busy = createCalendarBusy(() => mode === "ok" ? Promise.resolve({ state: "ok", jobs }) : mode === "throw" ? Promise.reject(new Error("x")) : new Promise(() => {}), 20);
  const known = await busy();
  assert.equal(known["2026-12-23"].length, 1);
  mode = "hang"; assert.deepEqual(await busy(), known);
  mode = "throw"; assert.deepEqual(await busy(), known);
});
