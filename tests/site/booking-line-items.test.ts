import assert from "node:assert/strict";
import test from "node:test";
import { getBookingLineItems } from "../../shared/booking-line-items";

test("a saved travel charge is itemized exactly once, independently of later pricing rules", () => {
  const items = [{ name: "TV mounting", lineTotal: 100 }, { name: "Travel fee", lineTotal: 9 }];
  for (const pricingBreakdown of [{ items }, JSON.stringify({ quoteGroups: [{ title: "Shared Services", items }] })]) {
    const result = getBookingLineItems({ pricingBreakdown, pricingTotal: 109 });
    assert.deepEqual(result, [{ name: "TV mounting", total: 100 }, { name: "Travel fee", total: 9 }]);
    assert.equal(result.reduce((total, item) => total + item.total, 0), 109);
  }
});

test("a historic total by itself does not create a travel charge", () => {
  assert.deepEqual(getBookingLineItems({ serviceType: "TV mounting", pricingTotal: "109", pricingBreakdown: "{}" }),
    [{ name: "TV mounting", total: 109 }]);
});
