import assert from "node:assert/strict";
import test from "node:test";

import { checkPromo, promoDollars, withPromoLine } from "../../client/src/lib/promo";
import { signedDollars } from "../../shared/signed-dollars";
import { buildCalendarEventPayload } from "../../server/services/calendarSyncService";

const group = (title: string, name: string, amount: number) => ({ title, items: [{ name, price: amount, qty: 1, lineTotal: amount }], subtotal: amount });
const standard = group("TV 1", "Standard TV Mounting", 100);
const fireplace = group("TV 1", "Over Fireplace TV Mounting", 200);
const check = (total: number, groups: any[], extra = {}) =>
  checkPromo({ code: "HOLIDAY20", currentCode: "HOLIDAY20", currentDiscount: "$20 off", total, groups, priceIsFinal: true, ...extra });

test("two $100 TVs with HOLIDAY20 come to $180", () => {
  const promo = check(200, [standard, standard]);
  assert.equal(promo?.status, "applied");
  assert.equal(200 - promo!.amount, 180);
  const lines = withPromoLine([standard, standard], promo);
  assert.equal(lines.reduce((sum, g) => sum + g.subtotal, 0), 180);
});

test("the code never takes a job below $100, or a fireplace job below $200", () => {
  assert.equal(check(100, [standard])?.status, "too_small");
  assert.equal(check(119, [standard])?.amount, 0);
  assert.equal(check(120, [standard])?.amount, 20);
  assert.equal(check(200, [fireplace])?.status, "too_small");
  assert.equal(check(200, [fireplace])?.minimumTotal, 220);
  assert.equal(check(300, [fireplace, standard])?.amount, 20);
});

test("percent codes, old codes and unfinished prices are left for the owner to check", () => {
  assert.equal(promoDollars("15% off"), null);
  assert.equal(check(200, [standard], { currentDiscount: "15% off" })?.status, "confirm");
  assert.equal(check(200, [standard], { code: "NEWYEAR25" })?.status, "confirm");
  assert.equal(check(200, [standard], { priceIsFinal: false })?.status, "confirm");
  assert.equal(check(200, [standard], { code: " " }), null);
});

test("the discount shows as a minus, not an extra charge", () => {
  assert.equal(signedDollars(-20), "-$20");
  assert.equal(signedDollars(100), "$100");
  const groups = withPromoLine([standard, standard], check(200, [standard, standard]));
  const event = buildCalendarEventPayload({ id: 1, name: "Test", preferredDate: "2026-12-20", appointmentTime: "5:30 PM", streetAddress: "1 A St", city: "Decatur", state: "GA", zipCode: "30034", pricingTotal: "180", pricingBreakdown: JSON.stringify({ quoteGroups: groups }) } as any);
  assert.match(event.description, /Promo code - HOLIDAY20: -\$20/);
  assert.match(event.description, /Estimated total: \$180/);
});
