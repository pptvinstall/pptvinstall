import assert from "node:assert/strict";
import test from "node:test";
import { greeting, onMyWayText, reviewText, textHref } from "../../client/src/lib/review-text";
import { moneyAhead, type DayItem } from "../../shared/jobos/ownerDay";
import { buildOwnerMoneySummary } from "../../shared/jobos/ownerSummary";

test("greetings use real names and skip calendar titles that aren't names", () => {
  assert.equal(greeting("Pat Sample"), "Hey Pat");
  assert.equal(greeting("Ms. Sample TV mounting"), "Hey Ms. Sample");
  for (const title of ["Alpharetta fireplace TV", "Lee’s mom", "Lee's mom", "2 TVs", ""]) assert.equal(greeting(title), "Hey", title);
  assert.match(reviewText("Alpharetta fireplace TV"), /^Hey, it's Justin/);
});

test("on my way gives an Atlanta arrival time rounded up to 5 minutes", () => {
  const text = onMyWayText("Pat", 20, new Date("2026-12-21T22:23:10Z")); // 5:23 PM
  assert.equal(text, "Hey Pat! It's Justin with Picture Perfect TV Install. I'm on my way, about 20 minutes out. See you around 5:45!");
  assert.match(textHref("", text), /^sms:\?&body=/);
  assert.match(textHref("404-555-0100", text), /^sms:\+14045550100\?&body=/);
});

const item = (over: Partial<DayItem>): DayItem => ({ key: "k", target: { bookingId: 1 }, source: "added", name: "Pat", phone: "", address: "", what: "TV", notes: "", dateKey: "2026-12-21", timeLabel: "", startsAt: "", priceCents: 10000, done: false, money: { state: "none", totalCents: 0, paidCents: 0 }, reviewAskedAt: null, ...over });

test("money ahead lists who owes and only counts jobs left through Sunday", () => {
  const now = new Date("2026-12-23T17:00:00Z"); // Wednesday
  const m = moneyAhead([
    item({ key: "paid", done: true, money: { state: "paid", totalCents: 10000, paidCents: 10000 } }),
    item({ key: "part", done: true, money: { state: "partial", totalCents: 30000, paidCents: 5000 } }),
    item({ key: "asked", done: true, priceCents: 7500 }),
    item({ key: "missed", dateKey: "2026-12-22" }),
    item({ key: "today", dateKey: "2026-12-23" }),
    item({ key: "sun", dateKey: "2026-12-27", priceCents: null }),
    item({ key: "next", dateKey: "2026-12-28" }),
  ], now);
  assert.deepEqual(m.owes.map((o) => [o.key, o.cents]), [["part", 25000], ["asked", 7500]]);
  assert.deepEqual(m.booked, { count: 2, cents: 10000, unpriced: 1 });
  assert.equal(moneyAhead([item({ dateKey: "2026-12-27" })], new Date("2026-12-27T17:00:00Z")).booked.count, 1);
});

test("the last four weeks never overlap", () => {
  const s = buildOwnerMoneySummary({ jobs: [], invoices: [], payments: [], now: new Date("2026-12-23T17:00:00Z") });
  assert.deepEqual(s.recentWeeks.map((w) => [w.range.start, w.range.end]), [["2026-12-21", "2026-12-23"], ["2026-12-14", "2026-12-20"], ["2026-12-07", "2026-12-13"], ["2026-11-30", "2026-12-06"]]);
});
