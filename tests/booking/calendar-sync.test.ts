import assert from "node:assert/strict";
import test from "node:test";
import {
  CalendarApiError,
  CalendarSyncService,
  buildCalendarEventPayload,
  calendarSyncConfigFromEnv,
  createCalendarSyncServiceFromEnv,
  deterministicCalendarEventId,
  type BookingCalendarState,
  type CalendarBooking,
  type CalendarClient,
  type CalendarEvent,
  type CalendarEventPayload,
  type CalendarSyncStore,
} from "../../server/services/calendarSyncService.ts";

// --- Fakes ---------------------------------------------------------------

class FakeCalendarClient implements CalendarClient {
  events = new Map<string, CalendarEvent>();
  insertCalls = 0;
  patchCalls = 0;
  getCalls = 0;
  listCalls = 0;
  deleteCalls = 0;
  patches: { id: string; patch: Partial<CalendarEventPayload> }[] = [];

  seed(event: CalendarEvent): void {
    this.events.set(event.id, structuredClone(event));
  }

  async getEvent(eventId: string): Promise<CalendarEvent> {
    this.getCalls++;
    const event = this.events.get(eventId);
    if (!event) throw new CalendarApiError(404);
    return structuredClone(event);
  }

  async listEvents(timeMin: string, timeMax: string): Promise<CalendarEvent[]> {
    this.listCalls++;
    const min = new Date(timeMin).getTime();
    const max = new Date(timeMax).getTime();
    return [...this.events.values()]
      .filter((event) => {
        const start = new Date(event.start.dateTime).getTime();
        return start >= min && start < max;
      })
      .map((event) => structuredClone(event));
  }

  async insertEvent(
    event: CalendarEventPayload & { id: string },
  ): Promise<CalendarEvent> {
    this.insertCalls++;
    if (this.events.has(event.id)) throw new CalendarApiError(409);
    this.events.set(event.id, structuredClone(event));
    return structuredClone(event);
  }

  async patchEvent(
    eventId: string,
    patch: Partial<CalendarEventPayload>,
  ): Promise<CalendarEvent> {
    this.patchCalls++;
    const event = this.events.get(eventId);
    if (!event) throw new CalendarApiError(404);
    const updated = { ...event, ...patch, id: eventId };
    this.events.set(eventId, updated);
    this.patches.push({ id: eventId, patch });
    return structuredClone(updated);
  }

  async deleteEvent(eventId: string): Promise<void> {
    this.deleteCalls++;
    if (!this.events.delete(eventId)) throw new CalendarApiError(404);
  }
}

class MemoryStore implements CalendarSyncStore {
  bookings = new Map<number, CalendarBooking>();
  states = new Map<number, BookingCalendarState>();

  async getBooking(bookingId: number): Promise<CalendarBooking | null> {
    return this.bookings.get(bookingId) ?? null;
  }

  async getCalendarState(bookingId: number): Promise<BookingCalendarState> {
    return (
      this.states.get(bookingId) ?? {
        calendarEventId: null,
        calendarSyncStatus: null,
        calendarSyncedAt: null,
        calendarLastError: null,
      }
    );
  }

  async updateCalendarState(
    bookingId: number,
    update: Partial<BookingCalendarState>,
  ): Promise<void> {
    this.states.set(bookingId, {
      ...(await this.getCalendarState(bookingId)),
      ...update,
    });
  }
}

// --- Fixtures --------------------------------------------------------------

const garland: CalendarBooking = {
  id: 22,
  name: "John Garland",
  phone: "404-431-7979",
  streetAddress: "3151 Maple Dr. NE",
  addressLine2: null,
  city: "Atlanta",
  state: "GA",
  zipCode: "30305",
  serviceType: "TV Mounting",
  preferredDate: "2026-12-11",
  appointmentTime: "5:30 PM",
  pricingTotal: "225",
  pricingBreakdown: null,
  specialInstructions: null,
  notes: null,
};

// The event Luna created by hand for booking #22 on Nov 30, 2026.
const manualGarlandEvent: CalendarEvent = {
  id: "7i91o8cjh1p3unv0lu56hk3fcc",
  summary: "PPTV Install — John Garland ($225 est.)",
  location: "3151 Maple Dr. NE, Atlanta, GA 30305",
  description: "",
  status: "confirmed",
  start: { dateTime: "2026-12-11T22:30:00.000Z", timeZone: "America/New_York" },
  end: { dateTime: "2026-12-12T00:30:00.000Z", timeZone: "America/New_York" },
  extendedProperties: { private: {} },
};

function setup(bookings: CalendarBooking[], enabled = true) {
  const store = new MemoryStore();
  for (const booking of bookings) store.bookings.set(booking.id, booking);
  const client = new FakeCalendarClient();
  const service = new CalendarSyncService({
    store,
    client,
    config: { enabled, calendarId: "owner@example.com" },
  });
  return { store, client, service };
}

// --- Deterministic ID ------------------------------------------------------

test("deterministic event ID: stable per booking and always a legal Google event ID", () => {
  assert.equal(deterministicCalendarEventId(22), "pptvbooking22");
  for (const id of [1, 22, 500, 987654321]) {
    const eventId = deterministicCalendarEventId(id);
    assert.match(eventId, /^[0-9a-v]+$/, "base32hex alphabet only");
    assert.ok(eventId.length >= 5 && eventId.length <= 1024);
  }
});

// --- Payload builder ---------------------------------------------------------

test("payload builder: Atlanta instant, +2h end, timezone, no attendees, extended properties", () => {
  const payload = buildCalendarEventPayload(garland);
  assert.equal(payload.summary, "PPTV Install — John Garland (#22)");
  assert.equal(payload.location, "3151 Maple Dr. NE, Atlanta, GA 30305");
  // Dec 11, 2026 5:30 PM in Atlanta (EST, UTC-5) is 22:30 UTC.
  assert.equal(payload.start.dateTime, "2026-12-11T22:30:00.000Z");
  assert.equal(payload.end.dateTime, "2026-12-12T00:30:00.000Z");
  assert.equal(payload.start.timeZone, "America/New_York");
  assert.equal(payload.end.timeZone, "America/New_York");
  assert.equal(payload.status, "confirmed");
  assert.ok(!("attendees" in payload), "customers are never attendees");
  assert.equal(payload.extendedProperties.private.pptvBookingId, "22");
  assert.equal(payload.extendedProperties.private.pptvSource, "pptvinstall-web");
  assert.match(payload.description, /Estimated total: \$225/);
  assert.match(payload.description, /Phone: 404-431-7979/);
  assert.match(payload.description, /Booking #22/);
});

test("payload builder: location includes address line 2 when present", () => {
  const payload = buildCalendarEventPayload({
    ...garland,
    addressLine2: "Suite 900",
  });
  assert.equal(
    payload.location,
    "3151 Maple Dr. NE, Suite 900, Atlanta, GA 30305",
  );
});

test("payload builder: line items come from the pricing breakdown", () => {
  const payload = buildCalendarEventPayload({
    ...garland,
    pricingBreakdown: JSON.stringify({
      items: [
        { name: "Standard mount", lineTotal: 125 },
        { name: "Outlet behind TV", lineTotal: 100 },
      ],
    }),
  });
  assert.match(payload.description, /- Standard mount: \$125/);
  assert.match(payload.description, /- Outlet behind TV: \$100/);
});

// --- Create + idempotency ----------------------------------------------------

test("create flow: no existing event inserts once under the deterministic ID and marks synced", async () => {
  const { store, client, service } = setup([garland]);
  const result = await service.syncBookingCalendarEvent(22, "created");
  assert.equal(result.status, "synced");
  assert.equal(result.eventId, "pptvbooking22");
  assert.equal(client.insertCalls, 1);
  assert.equal(client.events.size, 1);
  const state = await store.getCalendarState(22);
  assert.equal(state.calendarEventId, "pptvbooking22");
  assert.equal(state.calendarSyncStatus, "synced");
  assert.ok(state.calendarSyncedAt instanceof Date);
  assert.equal(state.calendarLastError, null);
});

test("idempotency: syncing twice patches the same event — the insert count stays 1", async () => {
  const { client, service } = setup([garland]);
  await service.syncBookingCalendarEvent(22, "created");
  const second = await service.syncBookingCalendarEvent(22, "reconcile");
  assert.equal(second.status, "synced");
  assert.equal(client.insertCalls, 1);
  assert.ok(client.patchCalls >= 1);
  assert.equal(client.events.size, 1);
});

test("create flow: an unrelated event in the window is ignored, not adopted", async () => {
  const { client, service } = setup([garland]);
  client.seed({
    ...manualGarlandEvent,
    id: "unrelated1",
    summary: "Dentist appointment",
    location: "Somewhere else",
  });
  const result = await service.syncBookingCalendarEvent(22, "created");
  assert.equal(result.status, "synced");
  assert.equal(result.eventId, "pptvbooking22");
  assert.equal(client.events.size, 2);
  assert.equal(client.events.get("unrelated1")?.summary, "Dentist appointment");
});

// --- Insert-409 adoption -----------------------------------------------------

test("insert 409 with matching ownership: adopts the existing event and patches it", async () => {
  const { store, client, service } = setup([garland]);
  // A crashed earlier attempt left the deterministic-ID event behind with a
  // stale time, so the adoption search (exact start match) cannot see it —
  // only the insert-409 path can find it.
  client.seed({
    ...buildCalendarEventPayload(garland),
    id: "pptvbooking22",
    summary: "Stale summary from a crashed attempt",
    location: "",
    start: { dateTime: "2026-12-11T20:00:00.000Z", timeZone: "America/New_York" },
    end: { dateTime: "2026-12-11T22:00:00.000Z", timeZone: "America/New_York" },
  });
  const result = await service.syncBookingCalendarEvent(22, "created");
  assert.equal(result.status, "synced");
  assert.equal(client.events.size, 1);
  assert.equal(
    client.events.get("pptvbooking22")?.summary,
    "PPTV Install — John Garland (#22)",
  );
  assert.equal((await store.getCalendarState(22)).calendarEventId, "pptvbooking22");
});

test("insert 409 with different ownership: fails safe and never touches the foreign event", async () => {
  const { store, client, service } = setup([garland]);
  client.seed({
    ...buildCalendarEventPayload({
      ...garland,
      id: 99,
      name: "Other Person",
      streetAddress: "999 Other St",
    }),
    id: "pptvbooking22",
    summary: "Another booking's event",
    extendedProperties: {
      private: { pptvBookingId: "99", pptvSource: "pptvinstall-web" },
    },
  });
  const result = await service.syncBookingCalendarEvent(22, "created");
  assert.equal(result.status, "failed");
  assert.equal(client.patchCalls, 0);
  assert.equal(client.deleteCalls, 0);
  assert.equal(
    client.events.get("pptvbooking22")?.summary,
    "Another booking's event",
  );
  const state = await store.getCalendarState(22);
  assert.equal(state.calendarSyncStatus, "failed");
  assert.equal(state.calendarEventId, null);
  assert.match(state.calendarLastError || "", /left untouched/);
});

// --- Manual-event adoption (the Garland case) --------------------------------

test("adoption: the hand-made Garland event is linked and patched — insert is never called", async () => {
  const { store, client, service } = setup([garland]);
  client.seed(manualGarlandEvent);
  const result = await service.syncBookingCalendarEvent(22, "created");
  assert.equal(result.status, "synced");
  assert.equal(client.insertCalls, 0);
  assert.equal(result.eventId, "7i91o8cjh1p3unv0lu56hk3fcc");
  assert.equal(client.events.size, 1);
  assert.ok(!client.events.has("pptvbooking22"), "no duplicate event created");
  const adopted = client.events.get("7i91o8cjh1p3unv0lu56hk3fcc");
  assert.equal(adopted?.extendedProperties.private.pptvBookingId, "22");
  // The owner's summary and time stay exactly as he made them.
  assert.equal(adopted?.summary, "PPTV Install — John Garland ($225 est.)");
  assert.equal(adopted?.start.dateTime, "2026-12-11T22:30:00.000Z");
  assert.equal(
    (await store.getCalendarState(22)).calendarEventId,
    "7i91o8cjh1p3unv0lu56hk3fcc",
  );
});

test("adoption: two matching hand-made events fail safe — no insert, no patch, no guess", async () => {
  const { store, client, service } = setup([garland]);
  client.seed(manualGarlandEvent);
  client.seed({ ...manualGarlandEvent, id: "anothermanual1" });
  const result = await service.syncBookingCalendarEvent(22, "created");
  assert.equal(result.status, "failed");
  assert.equal(client.insertCalls, 0);
  assert.equal(client.patchCalls, 0);
  const state = await store.getCalendarState(22);
  assert.equal(state.calendarEventId, null);
  assert.match(state.calendarLastError || "", /More than one calendar event/);
});

// --- Linked event lifecycle ----------------------------------------------------

test("linked event deleted on the calendar side: sync recreates it under the deterministic ID", async () => {
  const { store, client, service } = setup([garland]);
  await store.updateCalendarState(22, { calendarEventId: "deleted-event-id" });
  const result = await service.syncBookingCalendarEvent(22, "reconcile");
  assert.equal(result.status, "synced");
  assert.equal(result.eventId, "pptvbooking22");
  assert.equal(client.events.size, 1);
  assert.equal(
    (await store.getCalendarState(22)).calendarEventId,
    "pptvbooking22",
  );
});

test("reschedule: the same event moves to the new slot — no second event", async () => {
  const { store, client, service } = setup([garland]);
  await service.syncBookingCalendarEvent(22, "created");
  store.bookings.set(22, {
    ...garland,
    preferredDate: "2026-12-12",
    appointmentTime: "10:00 AM",
  });
  const result = await service.syncBookingCalendarEvent(22, "rescheduled");
  assert.equal(result.status, "synced");
  assert.equal(result.eventId, "pptvbooking22");
  assert.equal(client.insertCalls, 1);
  assert.equal(client.events.size, 1);
  assert.equal(
    client.events.get("pptvbooking22")?.start.dateTime,
    "2026-12-12T15:00:00.000Z",
  );
});

test("cancel: the linked event is deleted once and the booking is marked cancelled", async () => {
  const { store, client, service } = setup([garland]);
  await service.syncBookingCalendarEvent(22, "created");
  const result = await service.syncBookingCalendarEvent(22, "cancelled");
  assert.equal(result.status, "cancelled");
  assert.equal(client.deleteCalls, 1);
  assert.equal(client.events.size, 0);
  const state = await store.getCalendarState(22);
  assert.equal(state.calendarSyncStatus, "cancelled");
  assert.equal(state.calendarEventId, null);
});

test("cancel: a 404 on delete counts as done — the event is already gone", async () => {
  const { store, service } = setup([garland]);
  await store.updateCalendarState(22, { calendarEventId: "already-gone" });
  const result = await service.syncBookingCalendarEvent(22, "cancelled");
  assert.equal(result.status, "cancelled");
});

// --- Disabled mode ---------------------------------------------------------------

test("disabled mode: switch off means zero calendar calls and status 'disabled'", async () => {
  const { store, client, service } = setup([garland], false);
  const result = await service.syncBookingCalendarEvent(22, "created");
  assert.equal(result.status, "disabled");
  assert.equal(client.getCalls, 0);
  assert.equal(client.listCalls, 0);
  assert.equal(client.insertCalls, 0);
  assert.equal(client.patchCalls, 0);
  assert.equal(client.deleteCalls, 0);
  assert.equal((await store.getCalendarState(22)).calendarSyncStatus, "disabled");
});

test("env config: sync needs credentials AND the switch — either one missing keeps it off", () => {
  assert.equal(calendarSyncConfigFromEnv({}).configured, false);
  assert.equal(calendarSyncConfigFromEnv({}).enabled, false);
  const credsOnly = calendarSyncConfigFromEnv({
    GOOGLE_SERVICE_ACCOUNT_KEY: "{}",
    GOOGLE_CALENDAR_ID: "owner@example.com",
  });
  assert.equal(credsOnly.configured, true);
  assert.equal(credsOnly.enabled, false);
  const switchedOn = calendarSyncConfigFromEnv({
    GOOGLE_SERVICE_ACCOUNT_KEY: "{}",
    GOOGLE_CALENDAR_ID: "owner@example.com",
    CALENDAR_SYNC_ENABLED: "true",
  });
  assert.equal(switchedOn.enabled, true);
});

test("env-built service with no credentials is disabled and makes no calls", async () => {
  const store = new MemoryStore();
  store.bookings.set(22, garland);
  const service = createCalendarSyncServiceFromEnv(store, {});
  const result = await service.syncBookingCalendarEvent(22, "created");
  assert.equal(result.status, "disabled");
  assert.equal((await store.getCalendarState(22)).calendarSyncStatus, "disabled");
});
