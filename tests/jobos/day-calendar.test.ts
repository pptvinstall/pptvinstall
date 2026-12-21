import assert from "node:assert/strict";
import test from "node:test";
import { DbJobOsStore } from "../../server/jobos/dbStore";
import { MemoryJobOsStore } from "../../server/jobos/memoryStore";
import { JobOsService } from "../../server/jobos/service";
import { createJobsCalendar } from "../../server/services/jobsCalendar";
import { parseCalendarJobs, readJobTitle } from "../../shared/jobos/calendarJobs";
import { groupDay } from "../../shared/jobos/ownerDay";
import { reviewHref } from "../../client/src/lib/review-text";
import { createTestDb } from "./pg";

// Made-up people. Monday 2026-12-21, 3:00 PM in Atlanta.
const now = () => new Date("2026-12-21T20:00:00.000Z");
const ev = (uid: string, title: string, start: string, extra = "") => `BEGIN:VEVENT\r\nDTSTART${start}\r\nUID:${uid}\r\nSUMMARY:${title}\r\n${extra}BEGIN:VALARM\r\nDESCRIPTION:reminder text\r\nEND:VALARM\r\nEND:VEVENT\r\n`;
const ics = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\n" + [
  ev("a@g", "PPTVInstall — Pat Sample | Ring camera", ":20261221T223000Z", "LOCATION:1 Test St\\, Smyrna\\, GA\r\nDESCRIPTION:Bring ladder. $100 quoted. Call 404-555-\r\n 0100\r\n"),
  ev("b@g", "HOLD: PPTVInstall | Lee Sample — 2 TVs", ";TZID=America/New_York:20261221T191500", "LOCATION:2 Test Rd\\, Decatur\\, GA (confirm)\r\nDESCRIPTION:About $400: $100 per TV\r\n"),
  ev("c@g", "Therapy", ":20261221T230000Z", "DESCRIPTION:private\r\n"),
  ev("d@g", "PPTVInstall planning", ":20261222T230000Z", "RRULE:FREQ=WEEKLY\r\n"),
  ev("e@g", "PPTVInstall — Gone", ":20261222T230000Z", "STATUS:CANCELLED\r\n"),
  ev("f@g", "PPTVInstall — All Day", ";VALUE=DATE:20261222"),
  ev("g@g", "PPTVInstall — Ancient", ":20260101T230000Z"),
  ev("pptvbooking20", "PPTV Install — From site", ":20261222T230000Z"),
].join("") + "END:VCALENDAR\r\n";
const range = { from: new Date("2026-12-07T00:00:00Z"), to: new Date("2027-02-01T00:00:00Z") };

test("only one-time install jobs come off the calendar", () => {
  const jobs = parseCalendarJobs(ics, range);
  assert.deepEqual(jobs.map((j) => [j.name, j.what, j.address, j.phone, j.priceCents, j.tentative, j.startsAt]), [
    ["Pat Sample", "Ring camera", "1 Test St, Smyrna, GA", "404-555-0100", 10000, false, "2026-12-21T22:30:00.000Z"],
    ["Lee Sample", "2 TVs", "2 Test Rd, Decatur, GA", "", null, true, "2026-12-22T00:15:00.000Z"],
  ]);
  assert.doesNotMatch(JSON.stringify(jobs), /private|Therapy/);
});

test("titles are read the way they get typed", () => {
  assert.deepEqual(readJobTitle("PPTVInstall | Alpharetta fireplace TV — $200"), { name: "Alpharetta fireplace TV", what: "TV install", priceCents: 20000 });
  assert.deepEqual(readJobTitle("PPTV Install: Sam Sample, 55in art TV mount"), { name: "Sam Sample", what: "55in art TV mount", priceCents: null });
  assert.deepEqual(readJobTitle("PPTVInstall — Queen | 65-inch TV mount ($75)"), { name: "Queen", what: "65-inch TV mount", priceCents: 7500 });
  assert.deepEqual(readJobTitle("PPTVInstall: Mom | TV swap (pending confirmation)"), { name: "Mom", what: "TV swap", priceCents: null });
});

test("the feed is cached, fails safely and never logs the secret address", async () => {
  const secret = "https://calendar.google.com/calendar/ical/x/private-SECRET/basic.ics";
  let calls = 0, fail = false, at = now().getTime();
  const logs: string[] = [];
  const original = console.error;
  console.error = (...a: unknown[]) => { logs.push(a.join(" ")); };
  try {
    const read = createJobsCalendar({ url: () => secret, now: () => new Date(at), fetch: (async () => { calls += 1; if (fail) throw new Error(`failed ${secret}`); return new Response(ics); }) as typeof fetch });
    assert.equal((await read()).jobs.length, 2);
    await read();
    assert.equal(calls, 1);
    fail = true; at += 120_000;
    const stale = await read();
    assert.equal(stale.state, "error");
    assert.equal(stale.jobs.length, 2, "last good list still shows");
    assert.equal((await createJobsCalendar({ url: () => undefined })()).state, "off");
    const other = createJobsCalendar({ url: () => "http://169.254.169.254/x.ics", fetch: (async () => { throw new Error("must not be called"); }) as typeof fetch });
    assert.equal((await other()).state, "error");
    assert.doesNotMatch(logs.join(), /SECRET|must not/);
  } finally { console.error = original; }
});

for (const kind of ["memory", "postgres"] as const) {
  const make = async () => new JobOsService(kind === "memory" ? new MemoryJobOsStore() : new DbJobOsStore((await createTestDb()).db as any), { now, configCacheMs: 0 });
  const calendar = parseCalendarJobs(ics, range);

  test(`${kind}: a calendar job gets paid once, isn't listed twice, and can be undone`, async () => {
    const s = await make();
    assert.equal(groupDay(await s.dayItems([], calendar), now()).today.length, 2);
    const target = { calendarUid: "a@g" };
    const pay = (amountCents: number, method = "cash") => s.settleDayJob({ target, totalCents: 10000, payment: { amountCents, method, tipCents: 500 } }, calendar);
    await pay(4000); await pay(6000, "zelle");
    let items = await s.dayItems([], calendar);
    assert.equal(items.length, 2);
    const pat = items.find((i) => i.name === "Pat Sample")!;
    assert.equal(pat.address, "1 Test St, Smyrna, GA");
    assert.equal(pat.money.state, "paid");
    // A double tap only takes back one payment.
    const twice = await Promise.allSettled([s.undoDayJob({ target, paidCents: 10000 }), s.undoDayJob({ target, paidCents: 10000 })]);
    assert.equal(twice.filter((r) => r.status === "fulfilled").length, 1);
    await assert.rejects(s.undoDayJob({ target, paidCents: 10000 }), /just changed/);
    let week = (await s.ownerMoneySummary()).week;
    assert.deepEqual([week.collectedCents, week.tipsCents], [4000, 500]);
    assert.equal((await s.undoDayJob({ target, paidCents: 4000 })).reopened, true);
    week = (await s.ownerMoneySummary()).week;
    assert.deepEqual([week.collectedCents, week.tipsCents, week.paymentCount], [0, 0, 0]);
    items = await s.dayItems([], calendar);
    assert.deepEqual(items.map((i) => [i.name, i.done, i.money.state]), [["Pat Sample", false, "none"], ["Lee Sample", false, "none"]]);
    await pay(10000);
    assert.equal((await s.ownerMoneySummary()).week.collectedCents, 10000);
    const job = (await s.listJobs())[0];
    assert.equal((job.context as any).day.undone.length, 2, "history of undone payments is kept");
  });

  test(`${kind}: undo works for not yet and for website bookings; hiding a calendar job sticks`, async () => {
    const s = await make();
    const target = { bookingId: 20 };
    await s.settleDayJob({ target, totalCents: 5000, payment: null });
    assert.equal((await s.undoDayJob({ target, paidCents: 0 })).reopened, true);
    assert.equal((await s.ownerMoneySummary()).open.balanceCents, 0);
    await s.hideCalendarJob("b@g", calendar);
    assert.deepEqual((await s.dayItems([], calendar)).map((i) => i.name), ["Pat Sample"]);
    await assert.rejects(s.settleDayJob({ target: { calendarUid: "nope" }, totalCents: 1, payment: null }, calendar), /isn't on your calendar/);
    // Same job typed in by hand: show it once.
    await s.saveDayJob({ name: "Pat S.", what: "Ring", date: "2026-12-21", time: "17:30" });
    assert.equal((await s.dayItems([], calendar)).length, 1);
  });

  test(`${kind}: card payments are refused by undo`, async () => {
    const s = await make();
    const job = await s.saveDayJob({ name: "Card Sample", what: "TV", date: "2026-12-21", time: "17:30" });
    const inv = await s.createInvoice(job.id, { lines: [{ description: "TV", qty: 1, unitCents: 9000 }] });
    await s.recordPayment(inv.id, { amountCents: 9000, method: "card" });
    await assert.rejects(s.undoDayJob({ target: { jobId: job.id }, paidCents: 9000 }), /refunded where/);
  });
}
test("review text still opens without a phone number", () => assert.match(reviewHref("", "Pat"), /^sms:\?&body=Hey%20Pat/));
