import assert from "node:assert/strict";
import test from "node:test";
import { buildAugmentedQuote, createDefaultStandaloneServices, quoteDisplayState } from "../../client/src/components/ui/quote-tool/shared";
import { calculateQuote, createDefaultQuoteFormState, createDefaultTVConfig } from "../../client/src/lib/quote-calculator";
import { quoteIsEmpty } from "../../client/src/lib/quote-calculator";
import { estimateInstallTime, installTimeLabel } from "../../shared/install-time";
import { decodeQuote, encodeQuote } from "../../client/src/lib/saved-quote";
import { packagesForFormState } from "../../shared/pricing/formState";
import { publicQuoteRequestSchema, publicRequestToScope } from "../../shared/pricing/publicQuote";
import { scopeToLegacyState } from "../../shared/pricing/legacy";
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

test("soundbar price follows the work: on the TV we hang, on a TV already up, or on the wall", () => {
  const price = (change: object) => {
    const quote = buildAugmentedQuote(calculateQuote({ ...form, ...change }), none);
    return { total: quote.total, state: quoteDisplayState(quote), time: estimateInstallTime(quote.groups) };
  };
  assert.deepEqual(price({ soundbar: true }), { total: 150, state: "firm", time: { low: 75, high: 105 } });
  assert.deepEqual(price({ soundbar: true, soundbarExistingTv: true }), { total: 250, state: "firm", time: { low: 75, high: 105 } });
  assert.deepEqual(price({ soundbarWall: true }), { total: 150, state: "firm", time: { low: 75, high: 120 } });
  // On its own, nothing goes under the $100 visit minimum.
  assert.equal(price({ tvs: [], soundbar: true }).total, 150);
  assert.equal(price({ tvs: [], soundbarWall: true }).total, 100);
  // Brick or stone is never booked as a final price for a wall soundbar.
  assert.equal(price({ tvs: [{ ...tv, wallType: "brick" }], soundbarWall: true }).state, "partial");
});

test("every soundbar choice keeps its price through packages, the server and saved links", () => {
  for (const change of [{ soundbar: true }, { soundbar: true, soundbarExistingTv: true }, { soundbarWall: true }]) {
    const picked = { ...form, ...change };
    const total = calculateQuote(picked).total;
    const essential = packagesForFormState(picked).find((pkg) => pkg.id === "essential")!;
    assert.equal(essential.totalCents, total * 100, JSON.stringify(change));
    const { notes: _notes, ...sent } = picked;
    const request = publicQuoteRequestSchema.parse({ form: sent, standalone: none });
    assert.equal(calculateQuote(request.form as typeof picked).total, total);
    assert.equal(calculateQuote(scopeToLegacyState(publicRequestToScope(request))).total, total);
    assert.equal(calculateQuote(decodeQuote(`#q=${encodeQuote({ form: picked, standalone: none })}`)!.form).total, total);
  }
});

test("time for a single fixed number reads '15 minutes', and old saved lines are still timed", () => {
  assert.equal(installTimeLabel({ low: 15, high: 15 }), "15 minutes");
  assert.deepEqual(estimateInstallTime([{ items: [{ name: "Soundbar mounting and setup" }] }]), { low: 15, high: 15 });
});
