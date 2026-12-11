import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { getTableColumns } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { bookings } from "../../shared/schema";

test("additive migration preserves booking history and confirmation follows the appointment slot", async () => {
  process.env.DATABASE_URL = ["postgres:", "", "127.0.0.1:1/isolated-test"].join("/");
  const { DatabaseStorage } = await import("../../server/storage.db");
  const client = new PGlite();
  try {
    const columns = Object.values(getTableColumns(bookings)).filter(column => column.name !== "confirmed_at");
    await client.exec(`CREATE TABLE bookings (${columns.map(column =>
      `"${column.name}" ${column.name === "id" ? "integer PRIMARY KEY" : column.getSQLType()}`).join(", ")});`);
    await client.exec(`INSERT INTO bookings (id, name, preferred_date, appointment_time, status)
      VALUES (1, 'Synthetic legacy booking', '2099-12-11', '5:30 PM', 'active'),
             (2, 'Synthetic cancellation', '2099-12-11', '6:30 PM', 'cancelled');`);
    const migration = readFileSync(new URL("../../scripts/migrate-booking-confirmation.sql", import.meta.url), "utf8");
    await client.exec(migration);
    const storage = new DatabaseStorage(drizzle(client));
    const before = await storage.getBookingById(1);
    assert.equal(before?.name, "Synthetic legacy booking");
    assert.equal(before?.confirmedAt, undefined);
    assert.equal(await storage.confirmBooking(2, "2099-12-11", "6:30 PM"), null);
    assert.equal(await storage.confirmBooking(1, "2099-12-11", "6:30 PM"), null);
    const confirmed = await storage.confirmBooking(1, "2099-12-11", "5:30 PM");
    assert.ok(confirmed?.confirmedAt);
    await client.exec(migration);
    assert.deepEqual(await storage.confirmBooking(1, "2099-12-11", "5:30 PM"), confirmed);
    const moved = await storage.rescheduleBookingIfAvailable(1, "2099-12-12", "6:30 PM");
    assert.equal(moved?.confirmedAt, undefined);
    assert.equal(await storage.confirmBooking(1, "2099-12-11", "5:30 PM"), null);
    assert.equal((await storage.getBookingById(2))?.status, "cancelled");
  } finally {
    await client.close();
  }
});
