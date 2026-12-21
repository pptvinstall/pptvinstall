import assert from "node:assert/strict";
import test from "node:test";

import { tvPriceTiers, tvTierForInches } from "../../client/src/data/tv-prices";
import { pricingData } from "../../client/src/data/pricing-data";
import { calculateQuote, type QuoteFormState, type TVConfig } from "../../client/src/lib/quote-calculator";
import { checkPromo } from "../../client/src/lib/promo";
import { lineReason, quoteDisplayState, quoteHasUnpricedLines, quoteTotalLabel } from "../../client/src/components/ui/quote-tool/shared";
import { buildReviewItems, calculateRoughEstimate, createInitialQuickDetails, directBookingNeedsQuote } from "../../client/src/pages/booking/shared";
import { packagesForFormState } from "../../shared/pricing/formState";
import { createWebsiteQuoteSnapshot, verifyWebsiteQuoteSnapshot } from "../../shared/pricing/websiteSnapshot";
import { estimateInstallTime, installTimeLabel } from "../../shared/install-time";
import { bookingNeedsReview } from "../../shared/booking-review";
import { applyDeterministicPricing, buildAiQuotePrompt } from "../../server/services/aiQuoteService";
import { bookingInstallTime } from "../../server/email";

const tv = (o: Partial<TVConfig> = {}): TVConfig => ({ id: "t", size: "56+", wallType: "drywall", location: "standard", hasMount: true, mountType: null, wireConcealment: false, outletDistance: null, unmounting: false, sizeChoice: null, exactInches: null, model: "", ...o });
const state = (tvs: TVConfig[]): QuoteFormState => ({ tvs, cameras: [], doorbell: false, doorbellBrand: "", soundbar: false, surroundSound: false, floodlight: false, handymanMinutes: 0, moveProject: { enabled: false, previousZipCode: "", oldHomeTvUnmountCount: 0, oldHomeMountRemovalCount: 0, rackTeardownLevel: "none" }, zipCode: "30034", notes: "" });
const quote = (o: Partial<TVConfig>) => calculateQuote(state([tv(o)]));

// The owner's approved table, typed out on purpose so an accidental edit fails here.
const TABLE: Array<[number, number, number]> = [[56, 100, 200], [85, 100, 200], [86, 175, 275], [90, 175, 275], [91, 225, 325], [98, 225, 325], [99, 250, 350], [115, 250, 350]];

test("every size and wall matches the approved price table", () => {
  for (const [inches, standard, fireplace] of TABLE) {
    assert.equal(quote({ exactInches: inches }).total, standard, `${inches}" standard`);
    assert.equal(quote({ exactInches: inches, location: "fireplace" }).total, fireplace, `${inches}" fireplace`);
    assert.equal(quote({ exactInches: inches }).requiresReview, inches >= 86, `${inches}" review`);
  }
  assert.equal(pricingData.tvMounting.standard.price, 100);
  assert.equal(pricingData.tvMounting.fireplace.price, 200);
});

test("size buttons give the same price as typing the size", () => {
  for (const tier of tvPriceTiers) {
    assert.equal(quote({ sizeChoice: tier.range }).total, tier.standard);
    assert.equal(quote({ sizeChoice: tier.range, location: "fireplace" }).total, tier.fireplace);
  }
  assert.equal(tvTierForInches(85.6).range, "56-85");
});

test("a size that disagrees with its button is never priced", () => {
  for (const o of [{ sizeChoice: "86-90", exactInches: 98 }, { sizeChoice: "91-98", exactInches: 88 }, { sizeChoice: "99+", exactInches: 98 }] as const) {
    assert.equal(quote(o).total, 0);
    assert.equal(quote(o).requiresReview, true);
  }
});

test("a mount from us for a large TV is a $150+ heavy-duty mount, and still needs our review", () => {
  const q = quote({ exactInches: 98, hasMount: false, mountType: "fixed" });
  assert.equal(q.total, 225 + 150);
  assert.equal(quoteTotalLabel(q, q.total), "$375+");
  assert.equal(q.requiresReview, true);
});

test("99 inches and up shows a plus sign; smaller sizes don't", () => {
  assert.equal(quoteTotalLabel(quote({ exactInches: 100 }), 250), "$250+");
  assert.equal(quoteTotalLabel(quote({ exactInches: 98 }), 225), "$225");
});

test("packages price a large TV by its size", () => {
  for (const pkg of packagesForFormState(state([tv({ exactInches: 98 })]))) assert.ok(pkg.totalCents >= 22_500, pkg.name);
});

test("large and complex jobs can't be booked as final, anywhere", () => {
  const q = quote({ exactInches: 98, model: "X" });
  assert.equal(quoteDisplayState(q), "partial");
  assert.equal(bookingNeedsReview(JSON.stringify({ source: "quote_generated", quoteGroups: q.groups, requiresReview: q.requiresReview })), true);
  assert.equal(bookingNeedsReview(JSON.stringify({ source: "quote_generated", quoteGroups: quote({ exactInches: 65 }).groups, requiresReview: false })), false);
  assert.equal(bookingNeedsReview(JSON.stringify({ source: "quote_generated", quoteGroups: [{ items: [{ name: "Soundbar — custom quote", lineTotal: 0 }] }] })), true);
  assert.equal(bookingNeedsReview(JSON.stringify({ source: "direct_booking", quickDetails: { largeTv: true } })), true);
  assert.equal(bookingNeedsReview(JSON.stringify({ source: "direct_booking", quickDetails: { fireplace: true, brick: true } })), true);
  assert.equal(bookingNeedsReview(JSON.stringify({ source: "direct_booking", quickDetails: { fireplace: true } })), false);
  assert.equal(bookingNeedsReview(undefined), false);
  const quick = createInitialQuickDetails();
  assert.equal(directBookingNeedsQuote(quick), null);
  assert.match(directBookingNeedsQuote({ ...quick, largeTv: true }) ?? "", /check/);
});

test("quick booking lines add up to the total shown", () => {
  const quick = { ...createInitialQuickDetails(), tvCount: 3, fireplace: true, concealment: true, mountProvided: true };
  const sum = buildReviewItems(null, "mount_multiple", quick).reduce((n, i) => n + i.lineTotal, 0);
  assert.equal(sum, calculateRoughEstimate(false, "mount_multiple", quick)?.high);
});

test("promo waits for the check on large TVs and keeps the minimums", () => {
  const base = { code: "HOLIDAY20", currentCode: "HOLIDAY20", currentDiscount: "$20 off" };
  const big = quote({ exactInches: 98 });
  assert.equal(checkPromo({ ...base, total: big.total, groups: big.groups, priceIsFinal: quoteDisplayState(big) === "firm" })?.amount, 0);
  const one = quote({ exactInches: 65 });
  assert.equal(checkPromo({ ...base, total: one.total, groups: one.groups, priceIsFinal: true })?.status, "too_small");
});

test("a quote saved before the change keeps its old price", () => {
  const old = createWebsiteQuoteSnapshot({ form: state([tv({ exactInches: 98 })]), groups: [{ title: "TV 1", items: [{ name: "Agreed price", price: 150, qty: 1, lineTotal: 150 }], subtotal: 150 }], subtotal: 150, discount: 0, total: 150, flags: [], pricingSource: "form:catalog", createdAt: "2026-12-01T00:00:00.000Z" });
  const reopened = JSON.parse(JSON.stringify(old));
  assert.equal(verifyWebsiteQuoteSnapshot(reopened), true);
  assert.equal(reopened.total, 150);
});

test("AI quotes use the same table and never call a large TV confirmed", () => {
  for (const [inches, standard, fireplace] of TABLE) {
    for (const [location, price] of [["standard", standard], ["fireplace", fireplace]] as const) {
      const scope = { form: { tvs: [{ ...tv({ exactInches: inches, location, sizeChoice: null }) }], cameras: [], doorbell: false, doorbellBrand: "", soundbar: false, surroundSound: false, floodlight: false, handymanMinutes: 0, zipCode: "30034" }, standalone: {} };
      const out = JSON.parse(applyDeterministicPricing(JSON.stringify({ groups: [], total: 1, flags: [], scope })));
      assert.equal(out.total, price, `${inches} ${location}`);
      assert.equal(out.requiresReview, inches >= 86);
    }
  }
  const prompt = buildAiQuotePrompt("98 inch TV");
  for (const text of ["$175 / $275", "$225 / $325", "$250+ / $350+"]) assert.ok(prompt.includes(text), text);
  assert.ok(!/must NEVER receive a fixed mounting price/.test(prompt));
});

test("job time follows the work, and custom work gets no time", () => {
  const label = (o: Partial<TVConfig>) => { const t = estimateInstallTime(quote(o).groups); return t && installTimeLabel(t); };
  assert.equal(label({ exactInches: 65 }), "60–90 minutes");
  assert.equal(label({ exactInches: 65, wireConcealment: true }), "90–150 minutes");
  assert.equal(label({ exactInches: 98, location: "fireplace" }), "2–3 hours");
  assert.equal(label({ exactInches: 98 }), "90–150 minutes");
  assert.equal(label({ exactInches: 65, location: "fireplace" }), "90–150 minutes");
  assert.equal(label({ sizeChoice: "unsure" }), null);
  assert.match(bookingInstallTime({ pricingBreakdown: JSON.stringify({ quoteGroups: quote({ exactInches: 65 }).groups }) }), /60–90 minutes/);
  assert.match(bookingInstallTime({ pricingBreakdown: "bad" }), /standard single TV/);
});

test("every extra-cost line explains itself", () => {
  const items = [quote({ exactInches: 98 }), quote({ exactInches: 65, wallType: "brick", wireConcealment: true, hasMount: false, mountType: "fullMotion" }), quote({ exactInches: 65, wallType: "highrise" }), quote({ exactInches: 65, location: "fireplace" })].flatMap((q) => q.groups.flatMap((g) => g.items));
  for (const item of items) if (!/^Standard TV Mounting/.test(item.name)) assert.ok(lineReason(item.name), item.name);
});
