import assert from "node:assert/strict";
import test from "node:test";
import { DbJobOsStore } from "../../server/jobos/dbStore";
import { MemoryJobOsStore } from "../../server/jobos/memoryStore";
import { JobOsService } from "../../server/jobos/service";
import { directionsUrl, groupDay, routeUrl } from "../../shared/jobos/ownerDay";
import { dollarsToCents, reviewText, smsHref } from "../../client/src/lib/review-text";
import { createTestDb } from "./pg";

// Synthetic people only. Monday 2026-12-21, 3:00 PM in Atlanta.
const now = () => new Date("2026-12-21T20:00:00.000Z");
const input = { name: "Pat Sample", what: "2 TVs", date: "2026-12-21", time: "17:30", phone: "404-555-0100", street: "1 Test St", city: "Smyrna", zip: "30080", priceCents: 10000 };
const booking = { id: 20, name: "Web Person", phone: "4045550111", streetAddress: "9 Web Rd", city: "Decatur", state: "GA", zipCode: "30030", serviceType: "quote_generated", preferredDate: "2026-12-21", appointmentTime: "7:30 PM", pricingTotal: "109.00", status: "active" };

for (const kind of ["memory", "postgres"] as const) {
  const make = async () => new JobOsService(kind === "memory" ? new MemoryJobOsStore() : new DbJobOsStore((await createTestDb()).db as any), { now, configCacheMs: 0 });

  test(`${kind}: added jobs and website bookings share one list in time order`, async () => {
    const s = await make();
    const job = await s.saveDayJob(input);
    await s.saveDayJob({ ...input, name: "Early Bird", date: "2026-12-22", time: "09:00", zip: "" });
    const g = groupDay(await s.dayItems([booking]), now());
    assert.deepEqual(g.today.map((i) => [i.name, i.timeLabel, i.priceCents]), [["Pat Sample", "5:30 PM", 10000], ["Web Person", "7:30 PM", 10900]]);
    assert.equal(g.today[0].address, "1 Test St, Smyrna, GA 30080");
    assert.equal(g.today[1].what, "TV install booked on the website");
    assert.deepEqual(g.tomorrow.map((i) => [i.name, i.timeLabel]), [["Early Bird", "9:00 AM"]]);
    assert.match(routeUrl(g.today)!, /waypoints=1%20Test/);
    await s.saveDayJob({ ...input, time: "18:15", priceCents: 12000 }, job.id);
    const edited = (await s.dayItems([])).find((i) => i.key === `j${job.id}`)!;
    assert.equal(edited.edit!.time, "18:15");
    assert.equal(edited.priceCents, 12000);
    await s.removeDayJob(job.id);
    assert.equal((await s.dayItems([])).length, 1);
  });

  test(`${kind}: getting paid counts once, tips stay separate, and a price alone is never income`, async () => {
    const s = await make();
    const job = await s.saveDayJob(input);
    assert.equal((await s.ownerMoneySummary()).week.collectedCents, 0);
    const body = { target: { jobId: job.id }, totalCents: 10000, payment: { amountCents: 10000, method: "cash", tipCents: 2000 } };
    const results = await Promise.allSettled([s.settleDayJob(body), s.settleDayJob(body)]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    await assert.rejects(s.settleDayJob(body), /already marked paid/);
    const m = await s.ownerMoneySummary();
    assert.equal(m.week.collectedCents, 10000);
    assert.equal(m.week.tipsCents, 2000);
    const [item] = await s.dayItems([]);
    assert.equal(item.done, true);
    assert.equal(item.money.state, "paid");
    await assert.rejects(s.saveDayJob({ ...input, priceCents: 5000 }, job.id), /price is locked/);
    await assert.rejects(s.removeDayJob(job.id), /can't be removed/);
  });

  test(`${kind}: not yet, then part, then the rest`, async () => {
    const s = await make();
    const target = { bookingId: 20 };
    await s.settleDayJob({ target, totalCents: 10900, payment: null });
    let [item] = await s.dayItems([{ ...booking, status: "completed" }]);
    assert.deepEqual(item.money, { state: "owed", totalCents: 10900, paidCents: 0 });
    // Price fixed before any money came in: the old invoice must not be counted too.
    await s.settleDayJob({ target, totalCents: 20000, payment: { amountCents: 5000, method: "zelle" } });
    [item] = await s.dayItems([{ ...booking, status: "completed" }]);
    assert.deepEqual(item.money, { state: "partial", totalCents: 20000, paidCents: 5000 });
    await assert.rejects(s.settleDayJob({ target, totalCents: 15000, payment: null }), /price is locked/);
    await assert.rejects(s.settleDayJob({ target, totalCents: 20000, payment: { amountCents: 16000, method: "cash" } }), /exceeds/);
    await s.settleDayJob({ target, totalCents: 20000, payment: { amountCents: 15000, method: "apple_pay" } });
    const m = await s.ownerMoneySummary();
    assert.equal(m.week.collectedCents, 20000);
    assert.equal(m.week.paidJobCount, 1);
    await s.markReviewAsked(target);
    [item] = await s.dayItems([{ ...booking, status: "completed" }]);
    assert.ok(item.reviewAskedAt);
    assert.equal((await s.listJobs()).length, 1, "one job record per booking");
  });

  test(`${kind}: money from an old job lands on the day it was paid`, async () => {
    const s = await make();
    const job = await s.saveDayJob({ ...input, date: "2026-11-10" });
    const pay = (receivedOn: string) => ({ target: { jobId: job.id }, totalCents: 10000, payment: { amountCents: 10000, method: "cash", receivedOn } });
    await assert.rejects(s.settleDayJob(pay("2026-12-25")), /future/);
    await s.settleDayJob(pay("2026-11-10"));
    assert.equal((await s.ownerMoneySummary()).month.collectedCents, 0);
  });
}

test("changing the scope keeps the owner's day notes", async () => {
  const s = new JobOsService(new MemoryJobOsStore(), { now, configCacheMs: 0 });
  const job = await s.saveDayJob(input);
  await s.updateScope(job.id, {}, { zip: "30080" });
  assert.equal((await s.dayItems([]))[0].priceCents, 10000);
});

test("bad dates, odd phones and money typos are handled", async () => {
  const s = new JobOsService(new MemoryJobOsStore(), { now, configCacheMs: 0 });
  await assert.rejects(s.saveDayJob({ ...input, date: "2026-02-30" }));
  await assert.rejects(s.saveDayJob({ ...input, name: " " }));
  assert.equal(smsHref("+1 (404) 555-0100"), "sms:+14045550100");
  assert.equal(smsHref("555"), null);
  assert.equal(dollarsToCents("$1,250.50"), 125050);
  assert.equal(dollarsToCents("1.2.3"), null);
  assert.equal(directionsUrl(""), null);
  assert.match(reviewText("Pat Sample"), /^Hey Pat, .*g\.page/);
  assert.doesNotMatch(reviewText("Pat"), /happy|5.star|discount/i);
});
