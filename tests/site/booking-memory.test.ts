import assert from "node:assert/strict";
import { test } from "node:test";
import { BOOKING_MEMORY_KEY, BOOKING_MEMORY_TTL, forgetBookingDetails, loadBookingDetails, rememberBookingDetails } from "../../client/src/lib/booking-memory.ts";
import type { Details } from "../../client/src/pages/booking/shared.ts";

function storage() {
  const map = new Map<string, string>();
  return { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => { map.set(key, value); }, removeItem: (key: string) => { map.delete(key); } };
}
const details: Details = { firstName: "Test", lastName: "Person", phone: "4045550100", email: "test@example.test", streetAddress: "123 Example St", city: "Atlanta", state: "GA", zipCode: "30301", notes: "gate code 1234", birthday: "1990-01-01", emailMarketingOptIn: true, transactionalSmsOptIn: true, smsMarketingOptIn: true, birthdayPromoOptIn: true };

test("remembered booking details are whitelisted, reusable and removable", () => {
  const store = storage();
  assert.equal(loadBookingDetails(store, 1000), null);
  assert.equal(rememberBookingDetails(details, store, 1000), true);
  const saved = loadBookingDetails(store, 1001);
  assert.equal(saved?.firstName, "Test");
  assert.equal(saved?.streetAddress, details.streetAddress);
  assert.doesNotMatch(store.getItem(BOOKING_MEMORY_KEY)!, /gate code|birthday|OptIn/);
  assert.equal(forgetBookingDetails(store), true);
  assert.equal(loadBookingDetails(store, 1001), null);
});

test("expired, malformed and inaccessible saved data never block booking", () => {
  const store = storage();
  rememberBookingDetails(details, store, 1000);
  assert.equal(loadBookingDetails(store, 1000 + BOOKING_MEMORY_TTL), null);
  assert.equal(store.getItem(BOOKING_MEMORY_KEY), null);
  store.setItem(BOOKING_MEMORY_KEY, "broken");
  assert.equal(loadBookingDetails(store, 1001), null);
  assert.equal(loadBookingDetails(null), null);
  assert.equal(rememberBookingDetails(details, null), false);
});
