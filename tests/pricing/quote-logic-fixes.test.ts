import assert from "node:assert/strict";
import test from "node:test";
import { buildAugmentedQuote, createDefaultStandaloneServices, quoteDisplayState } from "../../client/src/components/ui/quote-tool/shared";
import { calculateQuote, createDefaultQuoteFormState, createDefaultTVConfig } from "../../client/src/lib/quote-calculator";
import { quoteIsEmpty } from "../../client/src/lib/quote-calculator";
import { estimateInstallTime, installTimeLabel } from "../../shared/install-time";
import { decodeQuote, encodeQuote } from "../../client/src/lib/saved-quote";
import { bookingNeedsReview } from "../../shared/booking-review";
import { blockMinutesFor } from "../../shared/schedule";
import { quoteRequestItemsText, quoteRequestNeedsPrice, quoteRequestPrice } from "../../shared/quote-request";

const tv = { ...createDefaultTVConfig(), size: "56+" as const, sizeChoice: "56-85" as const };
const form = { ...createDefaultQuoteFormState(), tvs: [tv], zipCode: "30034" };
const none = createDefaultStandaloneServices();

test("a soundbar adds time to the job and to the calendar hold", () => {
  const alone = calculateQuote(form).groups;
  const withBar = calculateQuote({ ...form, soundbar: true }).groups;
  assert.deepEqual(estimateInstallTime(alone), { low: 60, high: 90 });
  assert.deepEqual(estimateInstallTime(withBar), { low: 75, high: 105 });
  assert.equal(blockMinutesFor({ quoteGroups: alone }), 90);
  assert.equal(blockMinutesFor({ quoteGroups: withBar }), 120);
});

test("a soundbar-only job gets a time instead of 'we'll tell you'", () => {
  const groups = calculateQuote({ ...form, tvs: [], soundbar: true }).groups;
  assert.deepEqual(estimateInstallTime(groups), { low: 15, high: 15 });
  assert.equal(blockMinutesFor({ quoteGroups: groups }), 90);
});

test("a soundbar still waiting on a price stays untimed", () => {
  assert.equal(estimateInstallTime([{ items: [{ name: "Soundbar — custom quote" }] }]), null);
});

test("an empty quote is caught, but real requests are not", () => {
  assert.equal(quoteIsEmpty(buildAugmentedQuote(calculateQuote({ ...form, tvs: [] }), none)), true);
  assert.equal(quoteIsEmpty(buildAugmentedQuote(calculateQuote({ ...form, tvs: [], doorbell: true }), none)), false);
  assert.equal(quoteIsEmpty(buildAugmentedQuote(calculateQuote({ ...form, tvs: [] }), { ...none, removalCount: 1 })), false);
  assert.equal(quoteIsEmpty(calculateQuote(form)), false);
});

test("taking down the same TV twice is pointed out, never silently re-priced", () => {
  const state = { ...form, tvs: [{ ...tv, unmounting: true }] };
  const both = buildAugmentedQuote(calculateQuote(state), { ...none, sharedUnmountCount: 1 });
  assert.equal(both.total, 200);
  assert.ok(both.flags.some((flag) => /2 TV take-downs/.test(flag)));
  assert.equal(quoteDisplayState(both), "firm");
  const one = buildAugmentedQuote(calculateQuote(state), none);
  assert.ok(!one.flags.some((flag) => /take-downs/.test(flag)));
});

test("the owner email says when part of a job has no price yet", () => {
  const items = [{ name: "TV 1 - Standard TV Mounting", price: 100, qty: 1 }, { name: "Ring doorbell installation — custom quote", price: 0, qty: 1 }];
  assert.equal(quoteRequestNeedsPrice(items), true);
  assert.equal(quoteRequestPrice(100, items), "$100 so far");
  assert.match(quoteRequestItemsText(items), /Ring doorbell installation — custom quote: NEEDS A PRICE/);
  assert.equal(quoteRequestPrice(0, items.slice(1)), "needs a price");
  const firm = items.slice(0, 1);
  assert.equal(quoteRequestNeedsPrice(firm), false);
  assert.equal(quoteRequestPrice(100, firm), "$100");
  assert.match(quoteRequestItemsText(firm), /Standard TV Mounting: \$100/);
});

test("a soundbar on the TV is $150; a soundbar on the wall is a different job with no price yet", () => {
  const onTv = calculateQuote({ ...form, soundbar: true });
  assert.equal(onTv.total, 250);
  assert.ok(onTv.groups.flatMap((g) => g.items).some((i) => i.name === "Soundbar mounted to your TV" && i.lineTotal === 150));
  const onWall = buildAugmentedQuote(calculateQuote({ ...form, soundbarWall: true }), none);
  assert.equal(onWall.total, 100);
  assert.equal(quoteDisplayState(onWall), "partial");
  assert.equal(estimateInstallTime(onWall.groups), null);
  assert.equal(bookingNeedsReview(JSON.stringify({ source: "quote_generated", quoteGroups: onWall.groups })), true);
  const saved = decodeQuote(`#q=${encodeQuote({ form: { ...form, soundbarWall: true }, standalone: none })}`);
  assert.equal(saved?.form.soundbarWall, true, "a saved link keeps the wall choice");
});

test("time for a single fixed number reads '15 minutes', and old saved lines are still timed", () => {
  assert.equal(installTimeLabel({ low: 15, high: 15 }), "15 minutes");
  assert.deepEqual(estimateInstallTime([{ items: [{ name: "Soundbar mounting and setup" }] }]), { low: 15, high: 15 });
});
