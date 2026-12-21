/**
 * Google Calendar sync for bookings — Batch 1, PR-D (plumbing, ships dark).
 *
 * This module is NOT wired into any route, scheduler, or email path yet.
 * PR-E binds `CalendarSyncStore` to the real booking storage (the calendar
 * columns do not exist in the schema yet) and calls `syncBookingCalendarEvent`
 * from the booking lifecycle hooks.
 *
 * Safety rules baked in here:
 * - One event per booking, owner-only. The customer is never an attendee.
 * - A booking's event ID is deterministic (`pptvbooking<bookingId>`), so a
 *   retry can never create a second event.
 * - An event that already exists on the calendar by hand (a "manual" event)
 *   is linked and updated in place — never duplicated.
 * - If an event with the deterministic ID turns out to belong to a different
 *   booking, it is left completely untouched and the sync is marked failed.
 * - Sync is disabled unless CALENDAR_SYNC_ENABLED=true AND the Google
 *   service-account credentials are configured. Disabled means zero network
 *   calls. Credential material is never logged or put in error messages.
 */
import { needsSecondInstaller, savedBlockMinutes } from "@shared/schedule";
import { signedDollars } from "@shared/signed-dollars";
import { google } from "googleapis";
import { JWT } from "google-auth-library";
import { atlantaSlotInstant } from "@shared/atlantaTime";

export const CALENDAR_TIME_ZONE = "America/New_York";

export type CalendarSyncStatus =
  | "pending"
  | "synced"
  | "failed"
  | "disabled"
  | "cancelled";

export type CalendarSyncChangeKind =
  | "created"
  | "rescheduled"
  | "cancelled"
  | "status"
  | "reconcile";

/** The booking fields calendar sync needs. Matches the `bookings` table shape. */
export interface CalendarBooking {
  id: number;
  name: string;
  phone?: string | null;
  streetAddress: string;
  addressLine2?: string | null;
  city: string;
  state: string;
  zipCode: string;
  serviceType: string;
  preferredDate: string; // YYYY-MM-DD
  appointmentTime: string; // e.g. "5:30 PM"
  pricingTotal?: string | number | null;
  pricingBreakdown?: string | null;
  specialInstructions?: string | null;
  notes?: string | null;
}

/** The per-booking calendar state PR-E will persist on the bookings row. */
export interface BookingCalendarState {
  calendarEventId: string | null;
  calendarSyncStatus: CalendarSyncStatus | null;
  calendarSyncedAt: Date | null;
  calendarLastError: string | null;
}

/**
 * Storage seam. PR-D defines the shape only; PR-E provides the real
 * implementation backed by the bookings table's calendar columns.
 */
export interface CalendarSyncStore {
  getBooking(bookingId: number): Promise<CalendarBooking | null>;
  getCalendarState(bookingId: number): Promise<BookingCalendarState>;
  updateCalendarState(
    bookingId: number,
    update: Partial<BookingCalendarState>,
  ): Promise<void>;
}

export interface CalendarEventDateTime {
  dateTime: string;
  timeZone: string;
}

export interface CalendarEventPayload {
  summary: string;
  location: string;
  description: string;
  status: "confirmed";
  start: CalendarEventDateTime;
  end: CalendarEventDateTime;
  extendedProperties: { private: Record<string, string> };
}

export interface CalendarEvent extends CalendarEventPayload {
  id: string;
}

/** The slice of the Google Calendar API this service uses. Faked in tests. */
export interface CalendarClient {
  getEvent(eventId: string): Promise<CalendarEvent>;
  listEvents(timeMin: string, timeMax: string): Promise<CalendarEvent[]>;
  insertEvent(event: CalendarEventPayload & { id: string }): Promise<CalendarEvent>;
  patchEvent(
    eventId: string,
    patch: Partial<CalendarEventPayload>,
  ): Promise<CalendarEvent>;
  deleteEvent(eventId: string): Promise<void>;
}

/** An error from the calendar API, carrying only a status code — never a body. */
export class CalendarApiError extends Error {
  readonly status?: number;
  constructor(status?: number) {
    super(
      status
        ? `Calendar request failed (status ${status})`
        : "Calendar request failed",
    );
    this.name = "CalendarApiError";
    this.status = status;
  }
}

function apiStatus(error: unknown): number | undefined {
  if (error instanceof CalendarApiError) return error.status;
  if (error && typeof error === "object") {
    const candidate = error as {
      status?: unknown;
      code?: unknown;
      response?: { status?: unknown };
    };
    if (typeof candidate.status === "number") return candidate.status;
    if (typeof candidate.response?.status === "number") {
      return candidate.response.status;
    }
    if (typeof candidate.code === "number") return candidate.code;
  }
  return undefined;
}

function isApiStatus(error: unknown, status: number): boolean {
  return apiStatus(error) === status;
}

/** Error text safe to store on a booking: plain words, no secrets, no PII. */
function syncErrorText(error: unknown): string {
  const status = apiStatus(error);
  return status
    ? `Calendar request failed (status ${status}).`
    : "Calendar request failed.";
}

/**
 * The one event ID a booking will ever get from sync. Google requires
 * 5–1024 characters from the base32hex alphabet (a–v, 0–9); "pptvbooking"
 * plus the numeric booking ID always qualifies and never changes, even when
 * the appointment is rescheduled.
 */
export function deterministicCalendarEventId(bookingId: number): string {
  return `pptvbooking${bookingId}`;
}

interface LineItem {
  name: string;
  total: number;
}

/**
 * Same parsing approach as `parseLineItems` in server/email.ts (kept local:
 * PR-D does not touch email.ts; the two can be unified in a later batch).
 */
function parseLineItems(booking: CalendarBooking): LineItem[] {
  try {
    const data = JSON.parse(booking.pricingBreakdown || "{}");
    if (Array.isArray(data.items)) {
      return data.items.map((item: any) => ({
        name: item.name || "Service",
        total: Number(item.lineTotal ?? item.price ?? 0),
      }));
    }
    if (Array.isArray(data.quoteGroups)) {
      return data.quoteGroups.flatMap((group: any) =>
        (group.items || []).map((item: any) => ({
          name:
            group.title === "Shared Services"
              ? item.name
              : `${group.title} - ${item.name}`,
          total: Number(item.lineTotal ?? 0),
        })),
      );
    }
  } catch {
    // Fall through to the single-line summary below.
  }
  return [
    {
      name: booking.serviceType || "Service",
      total: Number(booking.pricingTotal || 0),
    },
  ];
}

export function buildEventLocation(booking: CalendarBooking): string {
  const parts = [
    booking.streetAddress,
    booking.addressLine2?.trim() || null,
    booking.city,
    `${booking.state} ${booking.zipCode}`,
  ].filter(Boolean);
  return parts.join(", ");
}

/** Pure booking → calendar event mapping. No attendees, ever. */
export function buildCalendarEventPayload(
  booking: CalendarBooking,
): CalendarEventPayload {
  const start = atlantaSlotInstant(booking.preferredDate, booking.appointmentTime);
  const end = new Date(start.getTime() + savedBlockMinutes(booking.pricingBreakdown) * 60_000);
  const items = parseLineItems(booking);
  const total = Number(booking.pricingTotal || 0);

  const descriptionLines: string[] = ["Services:"];
  for (const item of items) {
    descriptionLines.push(`- ${item.name}: ${signedDollars(item.total)}`);
  }
  if (total) descriptionLines.push(`Estimated total: $${Math.abs(total)}`);
  if (needsSecondInstaller(booking.pricingBreakdown)) descriptionLines.push("Needs a second installer.");
  if (booking.phone) descriptionLines.push(`Phone: ${booking.phone}`);
  const instructions =
    booking.specialInstructions?.trim() || booking.notes?.trim();
  if (instructions) {
    descriptionLines.push(`Special instructions: ${instructions}`);
  }
  descriptionLines.push(`Booking #${booking.id}`);

  return {
    summary: `PPTV Install — ${booking.name} (#${booking.id})`,
    location: buildEventLocation(booking),
    description: descriptionLines.join("\n"),
    status: "confirmed",
    start: { dateTime: start.toISOString(), timeZone: CALENDAR_TIME_ZONE },
    end: { dateTime: end.toISOString(), timeZone: CALENDAR_TIME_ZONE },
    extendedProperties: {
      private: {
        pptvBookingId: String(booking.id),
        pptvSource: "pptvinstall-web",
      },
    },
  };
}

function customerSurname(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (parts[parts.length - 1] || "").toLowerCase();
}

/**
 * A calendar event counts as this booking's hand-made event only when it
 * starts at the exact appointment time AND names the customer or sits at
 * the job address. Anything weaker is a guess, and sync never guesses.
 */
function isAdoptionCandidate(
  event: CalendarEvent,
  booking: CalendarBooking,
  payload: CalendarEventPayload,
): boolean {
  const eventStart = new Date(event.start.dateTime).getTime();
  const bookingStart = new Date(payload.start.dateTime).getTime();
  if (Number.isNaN(eventStart) || eventStart !== bookingStart) return false;
  const surname = customerSurname(booking.name);
  const summaryMatches =
    surname.length > 0 &&
    (event.summary || "").toLowerCase().includes(surname);
  const locationMatches = (event.location || "")
    .toLowerCase()
    .includes(booking.streetAddress.trim().toLowerCase());
  return summaryMatches || locationMatches;
}

export interface CalendarSyncConfig {
  /** True only when the owner has turned sync on AND credentials exist. */
  enabled: boolean;
  calendarId: string | null;
}

export interface CalendarSyncResult {
  status: CalendarSyncStatus;
  eventId: string | null;
}

export class CalendarSyncService {
  private readonly store: CalendarSyncStore;
  private readonly client: CalendarClient | null;
  private readonly config: CalendarSyncConfig;

  constructor(deps: {
    store: CalendarSyncStore;
    client: CalendarClient | null;
    config: CalendarSyncConfig;
  }) {
    this.store = deps.store;
    this.client = deps.client;
    this.config = deps.config;
  }

  get enabled(): boolean {
    return this.config.enabled && this.client !== null;
  }

  /**
   * Bring the calendar in line with the booking. Idempotent: calling it
   * again for the same booking updates the same event. Never throws for a
   * calendar-side problem — the outcome is recorded on the booking instead,
   * so a calendar failure can never break or block a booking.
   */
  async syncBookingCalendarEvent(
    bookingId: number,
    changeKind: CalendarSyncChangeKind,
  ): Promise<CalendarSyncResult> {
    const booking = await this.store.getBooking(bookingId);
    if (!booking) {
      return { status: "failed", eventId: null };
    }

    if (!this.enabled || !this.client) {
      await this.store.updateCalendarState(bookingId, {
        calendarSyncStatus: "disabled",
      });
      return { status: "disabled", eventId: null };
    }

    try {
      if (changeKind === "cancelled") {
        return await this.removeBookingEvent(bookingId);
      }
      return await this.upsertBookingEvent(booking);
    } catch (error) {
      await this.store.updateCalendarState(bookingId, {
        calendarSyncStatus: "failed",
        calendarLastError: syncErrorText(error),
      });
      return { status: "failed", eventId: null };
    }
  }

  private async removeBookingEvent(
    bookingId: number,
  ): Promise<CalendarSyncResult> {
    const state = await this.store.getCalendarState(bookingId);
    if (state.calendarEventId) {
      try {
        await this.client!.deleteEvent(state.calendarEventId);
      } catch (error) {
        // Already gone from the calendar is the result we wanted.
        if (!isApiStatus(error, 404)) throw error;
      }
    }
    await this.store.updateCalendarState(bookingId, {
      calendarEventId: null,
      calendarSyncStatus: "cancelled",
      calendarLastError: null,
    });
    return { status: "cancelled", eventId: null };
  }

  private async upsertBookingEvent(
    booking: CalendarBooking,
  ): Promise<CalendarSyncResult> {
    const client = this.client!;
    const payload = buildCalendarEventPayload(booking);
    const state = await this.store.getCalendarState(booking.id);

    // A linked event (ours, or a hand-made one we adopted) is authoritative:
    // update it in place, never create a second event.
    if (state.calendarEventId) {
      try {
        await client.getEvent(state.calendarEventId);
        await client.patchEvent(state.calendarEventId, payload);
        return await this.markSynced(booking.id, state.calendarEventId);
      } catch (error) {
        // The linked event was deleted on the calendar side — recreate it
        // through the adoption/insert path below.
        if (!isApiStatus(error, 404)) throw error;
      }
    }

    // No live linked event: first look for a hand-made event to adopt.
    const candidates = (
      await client.listEvents(payload.start.dateTime, payload.end.dateTime)
    ).filter((event) => isAdoptionCandidate(event, booking, payload));

    if (candidates.length > 1) {
      await this.store.updateCalendarState(booking.id, {
        calendarSyncStatus: "failed",
        calendarLastError:
          "More than one calendar event looks like this booking. " +
          "Link the right one by hand — sync will not guess.",
      });
      return { status: "failed", eventId: null };
    }

    if (candidates.length === 1) {
      const manual = candidates[0];
      // Link first, then refresh. Start and summary stay as the owner made
      // them unless they actually differ from the booking.
      await this.store.updateCalendarState(booking.id, {
        calendarEventId: manual.id,
      });
      const patch: Partial<CalendarEventPayload> = {
        description: payload.description,
        extendedProperties: payload.extendedProperties,
      };
      // The owner's own summary is never rewritten at link time — the event
      // stays exactly the appointment he made. (Later syncs through the
      // linked-event path refresh the full payload, per design §2.3.)
      if (
        new Date(manual.start.dateTime).getTime() !==
          new Date(payload.start.dateTime).getTime() ||
        new Date(manual.end.dateTime).getTime() !==
          new Date(payload.end.dateTime).getTime()
      ) {
        patch.start = payload.start;
        patch.end = payload.end;
      }
      if (manual.location !== payload.location) {
        patch.location = payload.location;
      }
      await client.patchEvent(manual.id, patch);
      return await this.markSynced(booking.id, manual.id);
    }

    // Nothing to adopt: create the one event, under its deterministic ID.
    const eventId = deterministicCalendarEventId(booking.id);
    try {
      const created = await client.insertEvent({ ...payload, id: eventId });
      return await this.markSynced(booking.id, created.id || eventId);
    } catch (error) {
      if (!isApiStatus(error, 409)) throw error;
      // A previous attempt created the event but crashed before saving the
      // link. Adopt it only if it provably belongs to this booking.
      const existing = await client.getEvent(eventId);
      const owner = existing.extendedProperties?.private?.pptvBookingId;
      if (owner !== String(booking.id)) {
        await this.store.updateCalendarState(booking.id, {
          calendarSyncStatus: "failed",
          calendarLastError:
            "A calendar event with this booking's ID belongs to a " +
            "different booking. It was left untouched.",
        });
        return { status: "failed", eventId: null };
      }
      await client.patchEvent(eventId, payload);
      return await this.markSynced(booking.id, eventId);
    }
  }

  private async markSynced(
    bookingId: number,
    eventId: string,
  ): Promise<CalendarSyncResult> {
    await this.store.updateCalendarState(bookingId, {
      calendarEventId: eventId,
      calendarSyncStatus: "synced",
      calendarSyncedAt: new Date(),
      calendarLastError: null,
    });
    return { status: "synced", eventId };
  }
}

// ---------------------------------------------------------------------------
// Real Google client (service account — the owner-approved credential model)
// ---------------------------------------------------------------------------

export interface CalendarSyncEnv {
  GOOGLE_SERVICE_ACCOUNT_KEY?: string;
  GOOGLE_CALENDAR_ID?: string;
  CALENDAR_SYNC_ENABLED?: string;
}

export function calendarSyncConfigFromEnv(
  env: CalendarSyncEnv,
): CalendarSyncConfig & { configured: boolean } {
  const configured = Boolean(
    env.GOOGLE_SERVICE_ACCOUNT_KEY && env.GOOGLE_CALENDAR_ID,
  );
  return {
    configured,
    enabled: configured && env.CALENDAR_SYNC_ENABLED === "true",
    calendarId: env.GOOGLE_CALENDAR_ID || null,
  };
}

/**
 * Build the real calendar client from the environment. Returns null when
 * credentials are missing or unreadable — sync then reports "disabled"
 * instead of failing. The key is parsed in memory only; it is never
 * logged, returned, or included in an error.
 */
export function createGoogleCalendarClientFromEnv(
  env: CalendarSyncEnv,
): CalendarClient | null {
  const config = calendarSyncConfigFromEnv(env);
  if (!config.configured || !config.calendarId) return null;

  let key: { client_email?: string; private_key?: string };
  try {
    key = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_KEY as string);
  } catch {
    console.error(
      "Calendar sync is off: the saved Google sign-in key could not be read.",
    );
    return null;
  }
  if (!key.client_email || !key.private_key) {
    console.error(
      "Calendar sync is off: the saved Google sign-in key is incomplete.",
    );
    return null;
  }

  const auth = new JWT({
    email: key.client_email,
    key: key.private_key,
    scopes: ["https://www.googleapis.com/auth/calendar.events"],
  });
  const calendar = google.calendar({ version: "v3", auth });
  const calendarId = config.calendarId;

  const toEvent = (data: any): CalendarEvent => ({
    id: data.id,
    summary: data.summary || "",
    location: data.location || "",
    description: data.description || "",
    status: "confirmed",
    start: {
      dateTime: data.start?.dateTime || "",
      timeZone: data.start?.timeZone || CALENDAR_TIME_ZONE,
    },
    end: {
      dateTime: data.end?.dateTime || "",
      timeZone: data.end?.timeZone || CALENDAR_TIME_ZONE,
    },
    extendedProperties: {
      private: { ...(data.extendedProperties?.private || {}) },
    },
  });

  const wrap = async <T>(run: () => Promise<T>): Promise<T> => {
    try {
      return await run();
    } catch (error) {
      throw new CalendarApiError(apiStatus(error));
    }
  };

  return {
    getEvent: (eventId) =>
      wrap(async () => {
        const res = await calendar.events.get({ calendarId, eventId });
        return toEvent(res.data);
      }),
    listEvents: (timeMin, timeMax) =>
      wrap(async () => {
        const res = await calendar.events.list({
          calendarId,
          timeMin,
          timeMax,
          singleEvents: true,
        });
        return (res.data.items || []).map(toEvent);
      }),
    insertEvent: (event) =>
      wrap(async () => {
        const res = await calendar.events.insert({
          calendarId,
          requestBody: event,
        });
        return toEvent(res.data);
      }),
    patchEvent: (eventId, patch) =>
      wrap(async () => {
        const res = await calendar.events.patch({
          calendarId,
          eventId,
          requestBody: patch,
        });
        return toEvent(res.data);
      }),
    deleteEvent: (eventId) =>
      wrap(async () => {
        await calendar.events.delete({ calendarId, eventId });
      }),
  };
}

/**
 * Assemble the service from the environment. With no credentials (or the
 * switch off) the service is disabled and makes no network calls.
 */
export function createCalendarSyncServiceFromEnv(
  store: CalendarSyncStore,
  env: CalendarSyncEnv = {
    GOOGLE_SERVICE_ACCOUNT_KEY: process.env.GOOGLE_SERVICE_ACCOUNT_KEY,
    GOOGLE_CALENDAR_ID: process.env.GOOGLE_CALENDAR_ID,
    CALENDAR_SYNC_ENABLED: process.env.CALENDAR_SYNC_ENABLED,
  },
): CalendarSyncService {
  const config = calendarSyncConfigFromEnv(env);
  return new CalendarSyncService({
    store,
    client: config.enabled ? createGoogleCalendarClientFromEnv(env) : null,
    config,
  });
}
