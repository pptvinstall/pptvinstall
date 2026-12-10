import assert from "node:assert/strict";
import { test } from "node:test";
import { groupTakenSlotsByDate, isTakenBookingInDateRange } from "../../server/bookingAvailability.ts";

test("availability range is inclusive and cancelled bookings do not reserve slots", () => {
  assert.equal(isTakenBookingInDateRange({ preferredDate: "2026-11-26", status: "active" }, "2026-11-27", "2026-11-29"), false);
  assert.equal(isTakenBookingInDateRange({ preferredDate: "2026-11-27", status: "active" }, "2026-11-27", "2026-11-29"), true);
  assert.equal(isTakenBookingInDateRange({ preferredDate: "2026-11-29", status: "scheduled" }, "2026-11-27", "2026-11-29"), true);
  assert.equal(isTakenBookingInDateRange({ preferredDate: "2026-11-28", status: "cancelled" }, "2026-11-27", "2026-11-29"), false);
  assert.equal(isTakenBookingInDateRange({ preferredDate: "2026-11-28", status: null }, "2026-11-27", "2026-11-29"), true);
});

test("availability groups only date and time fields for the requested day range", () => {
  assert.deepEqual(groupTakenSlotsByDate([
    { preferredDate: "2026-11-27", appointmentTime: "11:00 AM" },
    { preferredDate: "2026-11-27", appointmentTime: "11:30 AM" },
    { preferredDate: "2026-11-29", appointmentTime: "6:00 PM" },
  ]), {
    "2026-11-27": ["11:00 AM", "11:30 AM"],
    "2026-11-29": ["6:00 PM"],
  });
});
