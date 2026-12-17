import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestDb } from "../jobos/pg.ts";

process.env.DATABASE_URL ||= "postgres://test:test@localhost/test";

// The real storage code against a real Postgres engine (in memory).
test("overlapping jobs are refused in the database, and existing bookings never move", async () => {
  const { db: appDb } = await import("../../server/db.ts");
  const { DatabaseStorage } = await import("../../server/storage.db.ts");
  const { db: testDb } = await createTestDb({ fullSchema: true });
  for (const key of ["select", "insert", "update", "transaction", "execute"] as const) {
    (appDb as any)[key] = (testDb as any)[key].bind(testDb);
  }
  const store = new DatabaseStorage();
  const book = (appointmentTime: string, blockMinutes?: number) => store.createBookingIfAvailable({
    name: "Test", email: "t@example.com", phone: "4040000000", streetAddress: "1 A St", city: "Atlanta", state: "GA", zipCode: "30301",
    serviceType: "quote_generated", preferredDate: "2027-01-09", appointmentTime, pricingTotal: "100", status: "active",
    pricingBreakdown: JSON.stringify(blockMinutes ? { blockMinutes } : {}),
  } as any);

  const old = await book("1:00 PM"); // made before job lengths were saved: holds 1:00–3:00
  assert.ok(old);
  assert.equal(await book("3:00 PM", 90), null, "needs 30 minutes to travel");
  assert.equal(await book("11:30 AM", 90), null);
  const late = await book("3:30 PM", 150); // holds 3:30–6:00
  assert.ok(late);
  assert.equal(await book("6:00 PM", 90), null);
  assert.equal(await book("7:00 PM", 150), null, "would end after 9 PM");

  // Two people sending the same time at once: only one gets it.
  const race = await Promise.all([book("6:30 PM", 90), book("6:30 PM", 90), book("7:00 PM", 90)]);
  assert.equal(race.filter(Boolean).length, 1);

  // The owner can move a job into open time, but not on top of another one.
  assert.equal(await store.rescheduleBookingIfAvailable(Number(late!.id), "2027-01-09", "1:30 PM"), null);
  assert.equal((await store.rescheduleBookingIfAvailable(Number(late!.id), "2027-01-09", "3:30 PM"))!.appointmentTime, "3:30 PM");
  assert.equal((await store.getBookingById(Number(old!.id)))!.appointmentTime, "1:00 PM");

  // Cancelling frees the time.
  await store.updateBooking(Number(late!.id), { status: "cancelled" } as any);
  assert.ok(await book("3:30 PM", 90));
});
