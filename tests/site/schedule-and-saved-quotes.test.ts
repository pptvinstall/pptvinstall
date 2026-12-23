import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import sharp from "sharp";
import { pricingData } from "../../client/src/data/pricing-data.ts";
import { servicePages } from "../../client/src/data/service-pages.ts";
import { checkPromo, withPromoLine } from "../../client/src/lib/promo.ts";
import { calculateQuote, createDefaultQuoteFormState, createDefaultTVConfig, type TVConfig } from "../../client/src/lib/quote-calculator.ts";
import { decodeQuote, encodeQuote } from "../../client/src/lib/saved-quote.ts";
import { createDefaultStandaloneServices } from "../../client/src/components/ui/quote-tool/shared.ts";
import { buildAiQuotePrompt } from "../../server/services/aiQuoteService.ts";
import { quotePhotos } from "../../server/services/quotePhotos.ts";
import { generateICS } from "../../server/services/calendarService.ts";
import { promoAppliedTwice, bookingNeedsReview } from "../../shared/booking-review.ts";
import { blockedStarts, blockMinutesFor, needsSecondInstaller, savedBlockMinutes, stampSchedule, startFits, startsForDate } from "../../shared/schedule.ts";

const tv = (change: Partial<TVConfig> = {}): TVConfig => ({ ...createDefaultTVConfig(), sizeChoice: "56-85", ...change });
const quote = (...tvs: TVConfig[]) => calculateQuote({ ...createDefaultQuoteFormState(), zipCode: "30034", tvs });
const block = (...tvs: TVConfig[]) => blockMinutesFor({ quoteGroups: quote(...tvs).groups });

test("mount prices: one list, owner's starting prices, same in the AI prompt and on every page", () => {
  const m = pricingData.tvMounts;
  assert.deepEqual([m.fixedSmall.price, m.tiltingSmall.price, m.fullMotionSmall.price, m.heavyDuty.price], [30, 50, 75, 150]);
  for (const [type, price] of [["fixed", 30], ["tilting", 50], ["fullMotion", 75]] as const) {
    assert.equal(quote(tv({ size: "32-55", sizeChoice: null, hasMount: false, mountType: type })).total, 100 + price);
  }
  // A bigger TV never gets a cheaper mount than a smaller one.
  assert.ok(m.fixedBig.price >= 30 && m.tiltingBig.price >= 50 && m.fullMotionBig.price >= 75);
  const prompt = buildAiQuotePrompt("mount my tv");
  assert.match(prompt, /fixed 32–55 \$30, tilt 32–55 \$50, full motion 32–55 \$75/);
  assert.match(prompt, /heavy-duty mount, from \$150/);
  assert.match(JSON.stringify(servicePages), /fixed from \$30, tilt from \$50, full-motion from \$75/);
});

test("the $75 minimum is not on the public site", () => {
  for (const file of ["client/src/pages/faq.tsx", "client/src/data/service-pages.ts", "client/src/pages/services.tsx", "client/src/pages/home-v2.tsx"]) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /\$75 minimum/);
  }
});

test("job length follows the owner's ranges", () => {
  assert.equal(block(tv()), 90);
  assert.equal(block(tv({ sizeChoice: "91-98" })), 150);
  assert.equal(block(tv({ location: "fireplace" })), 150);
  assert.ok(block(tv(), tv()) > 90);
  assert.ok(block(tv({ wireConcealment: true })) > 90);
  assert.equal(block(tv(), tv({ location: "fireplace" })), block(tv({ location: "fireplace" }), tv()), "order must not matter");
  assert.ok(block(...Array.from({ length: 12 }, () => tv({ wireConcealment: true }))) <= 600);
  assert.equal(blockMinutesFor({ source: "direct_booking", quickDetails: { tvCount: 1 } }), 90);
  assert.equal(blockMinutesFor({ source: "direct_booking", quickDetails: { tvCount: 1, fireplace: true } }), 150);
  assert.equal(blockMinutesFor("not json"), 120);
});

test("travel time, closing time and existing jobs are respected", () => {
  const saturday = "2026-12-19";
  const job = (appointmentTime: string, blockMinutes?: number) => ({ appointmentTime, pricingBreakdown: JSON.stringify({ blockMinutes }) });
  // 1:00–2:30 job: next start is 3:00; an earlier 90-minute job must end by 12:30.
  assert.equal(startFits("2:30 PM", 90, [job("1:00 PM", 90)]), false);
  assert.equal(startFits("3:00 PM", 90, [job("1:00 PM", 90)]), true);
  assert.equal(startFits("11:00 AM", 90, [job("1:00 PM", 90)]), true);
  assert.equal(startFits("11:30 AM", 90, [job("1:00 PM", 90)]), false);
  assert.equal(startFits("7:00 PM", 120, []), true);
  assert.equal(startFits("7:00 PM", 150, []), false);
  assert.ok(blockedStarts(saturday, 90, [job("1:00 PM", 90)]).includes("1:00 PM"));
  assert.deepEqual(startsForDate("2026-12-17"), ["5:30 PM", "6:00 PM", "6:30 PM", "7:00 PM"]);
  assert.equal(startsForDate(saturday)[0], "11:00 AM");
});

test("Christmas Day and Dec 26 hold offer no booking starts, without changing other dates", () => {
  assert.deepEqual(startsForDate("2026-12-25"), []);
  assert.deepEqual(startsForDate("2026-12-28"), ["5:30 PM", "6:00 PM", "6:30 PM", "7:00 PM"]);
  assert.deepEqual(startsForDate("2026-12-26"), []);
  assert.equal(startsForDate("2026-12-27")[0], "11:00 AM");
  assert.ok(startsForDate("2027-12-25").length > 0, "future holiday schedules are not assumed");
});

test("bookings made before this change keep the two hours they were given", () => {
  const old = JSON.stringify({ quoteGroups: quote(tv({ sizeChoice: "91-98" })).groups });
  assert.equal(savedBlockMinutes(old), 120);
  assert.equal(savedBlockMinutes("{}"), 120);
  assert.equal(savedBlockMinutes(null), 120);
});

test("the server sets the job length, whatever the browser sent", () => {
  const groups = quote(tv({ location: "fireplace" })).groups;
  const stamped = stampSchedule(JSON.stringify({ quoteGroups: groups, blockMinutes: 30, secondInstaller: true }));
  assert.equal(savedBlockMinutes(stamped), 150);
  assert.equal(JSON.parse(stamped).secondInstaller, false);
  assert.deepEqual(JSON.parse(stamped).quoteGroups, JSON.parse(JSON.stringify(groups)));
  assert.equal(needsSecondInstaller({ quoteGroups: quote(tv({ sizeChoice: "86-90" })).groups }), true);
});

test("the calendar file ends when the job does", () => {
  const base = { id: 1, customerName: "A", customerEmail: "a@example.com", date: "2026-12-19", time: "1:00 PM", address: "1 A St", city: "Atlanta", zip: "30301", summary: "TV", total: 100 };
  assert.match(generateICS({ ...base, minutes: 90 }), /DTSTART:20261219T180000Z\r\nDTEND:20261219T193000Z/);
  assert.match(generateICS(base), /DTEND:20261219T200000Z/);
});

test("a saved quote link brings back the same choices and price, without personal details", () => {
  const form = { ...createDefaultQuoteFormState(), zipCode: "30034", notes: "gate code 1234", tvs: [tv({ hasMount: false, mountType: "tilting", cableCover: true }), tv({ sizeChoice: "91-98", modelUnknown: true })] };
  const standalone = createDefaultStandaloneServices();
  const hash = `#q=${encodeQuote({ form, standalone })}`;
  const opened = decodeQuote(hash)!;
  assert.equal(calculateQuote(opened.form).total, calculateQuote(form).total);
  assert.equal(opened.form.tvs[1]!.modelUnknown, true);
  assert.equal(opened.form.tvs[0]!.cableCover, true);
  assert.equal(opened.form.notes, "");
  assert.doesNotMatch(Buffer.from(hash.slice(3), "base64url").toString(), /gate code/);
  for (const bad of ["", "#q=", "#q=abc", "#q=%%%", `#q=${Buffer.from('{"form":{"tvs":"x"}}').toString("base64url")}`]) assert.equal(decodeQuote(bad), null);
});

test("a cable cover is never given a price by itself, and can't be booked until we price it", () => {
  const result = quote(tv({ cableCover: true }));
  assert.equal(result.total, 100);
  assert.equal(result.requiresReview, true);
  assert.equal(bookingNeedsReview(JSON.stringify({ quoteGroups: result.groups })), true);
});

test("a promo comes off once: waiting quotes get none, and a doubled line is refused", () => {
  const base = { code: "HOLIDAY20", currentCode: "HOLIDAY20", currentDiscount: "$20 off" };
  const big = quote(tv({ sizeChoice: "91-98" }));
  assert.equal(checkPromo({ ...base, total: big.total, groups: big.groups, priceIsFinal: false })!.amount, 0);
  const firm = quote(tv(), tv());
  const promo = checkPromo({ ...base, total: firm.total, groups: firm.groups, priceIsFinal: true });
  const once = withPromoLine(firm.groups, promo);
  assert.equal(promo!.amount, 20);
  assert.equal(promoAppliedTwice(JSON.stringify({ quoteGroups: once })), false);
  assert.equal(promoAppliedTwice(JSON.stringify({ quoteGroups: withPromoLine(once, promo) })), true);
});

test("photos are cleaned and attached; a bad file never blocks the request", async () => {
  const photo = await sharp({ create: { width: 60, height: 40, channels: 3, background: "#336699" } }).withExif({ IFD0: { Artist: "secret" } }).jpeg().toBuffer();
  const good = { label: "TV 1 model sticker", data: `data:image/jpeg;base64,${photo.toString("base64")}` };
  const result = await quotePhotos([good, { label: "../../x", data: "data:image/jpeg;base64,aGVsbG8=" }, null]);
  assert.equal(result.attachments.length, 1);
  assert.equal(result.failed, 2);
  assert.equal(result.attachments[0]!.filename, "1-tv-1-model-sticker.jpg");
  assert.equal(result.attachments[0]!.content.includes("secret"), false);
  assert.deepEqual(await quotePhotos(undefined), { attachments: [], failed: 0 });
});
