import assert from "node:assert/strict";
import test from "node:test";
import { buildAugmentedQuote, createDefaultStandaloneServices, quoteDisplayState } from "../../client/src/components/ui/quote-tool/shared";
import { calculateQuote, createDefaultQuoteFormState, createDefaultTVConfig } from "../../client/src/lib/quote-calculator";
import { quoteIsEmpty } from "../../client/src/lib/quote-calculator";
import { estimateInstallTime } from "../../shared/install-time";
import { blockMinutesFor } from "../../shared/schedule";
import { quoteRequestItemsText, quoteRequestNeedsPrice, quoteRequestPrice } from "../../shared/quote-request";

const tv = { ...createDefaultTVConfig(), size: "56+" as const, sizeChoice: "56-85" as const };
const form = { ...createDefaultQuoteFormState(), tvs: [tv], zipCode: "30034" };
const none = createDefaultStandaloneServices();

test("a soundbar adds time to the job and to the calendar hold", () => {
  const alone = calculateQuote(form).groups;
  const withBar = calculateQuote({ ...form, soundbar: true }).groups;
  assert.deepEqual(estimateInstallTime(alone), { low: 60, high: 90 });
  assert.deepEqual(estimateInstallTime(withBar), { low: 90, high: 135 });
  assert.equal(blockMinutesFor({ quoteGroups: alone }), 90);
  assert.equal(blockMinutesFor({ quoteGroups: withBar }), 150);
});

test("a soundbar-only job gets a time instead of 'we'll tell you'", () => {
  const groups = calculateQuote({ ...form, tvs: [], soundbar: true }).groups;
  assert.deepEqual(estimateInstallTime(groups), { low: 30, high: 45 });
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
