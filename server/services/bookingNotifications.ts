import { createHash } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { bookingNotificationDeliveries as deliveries } from "@shared/booking-notifications-schema";
import { notificationChannels, type NotificationChannel, type NotificationDelivery, type NotificationOutcome } from "@shared/booking-notifications";
import { atlantaSlotInstant } from "@shared/atlantaTime";

type Db = PgDatabase<PgQueryResultHKT, any>;
type Row = typeof deliveries.$inferSelect;
export type NotificationBooking = { id?: string | number; status?: string | null; preferredDate: string; appointmentTime: string; [key: string]: unknown };

function fingerprint(booking: NotificationBooking): string {
  const fields = ["id", "name", "email", "phone", "preferredDate", "appointmentTime", "status", "streetAddress", "addressLine2", "city", "state", "zipCode", "serviceType", "pricingTotal", "pricingBreakdown", "notes", "specialInstructions"];
  return createHash("sha256").update(JSON.stringify(fields.map(key => booking[key] ?? null))).digest("hex");
}
function publicRow(row: Row): NotificationDelivery {
  return { bookingId: row.bookingId, channel: row.channel, status: row.status, attempts: row.attempts, code: row.code, updatedAt: row.updatedAt.toISOString() };
}
export class NotificationConflict extends Error {}

export class DbNotificationStore {
  constructor(private db: Db) {}
  async ensure(booking: NotificationBooking): Promise<void> {
    await this.db.insert(deliveries).values(notificationChannels.map(channel => ({
      bookingId: Number(booking.id), channel, fingerprint: fingerprint(booking),
    }))).onConflictDoNothing();
  }
  async list(): Promise<NotificationDelivery[]> {
    return (await this.db.select().from(deliveries)).map(publicRow);
  }
  async get(bookingId: number, channel: NotificationChannel): Promise<Row | undefined> {
    return (await this.db.select().from(deliveries).where(and(eq(deliveries.bookingId, bookingId), eq(deliveries.channel, channel))))[0];
  }
  async claim(bookingId: number, channel: NotificationChannel, expectedAttempt: number, retry: boolean): Promise<Row | undefined> {
    // A committed claim precedes SMTP. A crashed/uncertain attempt stays blocked;
    // SMTP has no exactly-once guarantee, so never reclaim by elapsed time.
    return (await this.db.update(deliveries).set({ status: "sending", attempts: sql`${deliveries.attempts} + 1`, code: null, updatedAt: new Date() })
      .where(and(eq(deliveries.bookingId, bookingId), eq(deliveries.channel, channel), eq(deliveries.attempts, expectedAttempt),
        inArray(deliveries.status, retry ? ["failed", "suppressed", "not_configured"] : ["pending"])))
      .returning())[0];
  }
  async finish(claim: Row, outcome: NotificationOutcome): Promise<NotificationDelivery> {
    const [row] = await this.db.update(deliveries).set({ ...outcome, code: outcome.code ?? null, updatedAt: new Date() })
      .where(and(eq(deliveries.bookingId, claim.bookingId), eq(deliveries.channel, claim.channel), eq(deliveries.attempts, claim.attempts), eq(deliveries.status, "sending"))).returning();
    if (!row) throw new NotificationConflict("This email's status just changed. Refresh and check before sending again.");
    return publicRow(row);
  }
}

export class BookingNotifications {
  constructor(private store: DbNotificationStore, private send: (booking: NotificationBooking, channel: NotificationChannel) => Promise<NotificationOutcome>) {}
  async initial(booking: NotificationBooking): Promise<NotificationDelivery[]> {
    try {
      await this.store.ensure(booking);
    } catch {
      // Tracking storage is unavailable (e.g. the reviewed migration has not
      // been applied yet). No row was written, so nothing has been claimed or
      // sent: send each channel exactly once, untracked, as before tracking
      // existed. A saved booking must never silently lose its receipts.
      console.error("[booking-email] notification tracking unavailable; sending untracked", { bookingId: booking.id });
      return Promise.all(notificationChannels.map(async channel => {
        let outcome: NotificationOutcome;
        try { outcome = await this.send(booking, channel); }
        catch { outcome = { status: "unknown", code: "transport_unknown" }; }
        return { bookingId: Number(booking.id), channel, status: outcome.status, attempts: 1, code: outcome.code ?? null, updatedAt: new Date().toISOString() };
      }));
    }
    return Promise.all(notificationChannels.map(channel => this.attempt(booking, channel, 0, false)));
  }
  async retry(booking: NotificationBooking, channel: NotificationChannel, expectedAttempt: number): Promise<NotificationDelivery> {
    if (!["active", "scheduled"].includes(String(booking.status)) || atlantaSlotInstant(booking.preferredDate, booking.appointmentTime).getTime() <= Date.now()) {
      throw new NotificationConflict("You can only resend for upcoming, active bookings.");
    }
    if (!Number.isInteger(expectedAttempt) || expectedAttempt < 1) throw new NotificationConflict("Refresh the page, then try again.");
    return this.attempt(booking, channel, expectedAttempt, true);
  }
  private async attempt(booking: NotificationBooking, channel: NotificationChannel, expectedAttempt: number, retry: boolean): Promise<NotificationDelivery> {
    const existing = await this.store.get(Number(booking.id), channel);
    if (!existing || existing.fingerprint !== fingerprint(booking)) throw new NotificationConflict("This booking changed since the email went out, so it can't be resent automatically. Contact the customer directly.");
    const claim = await this.store.claim(Number(booking.id), channel, expectedAttempt, retry);
    if (!claim) throw new NotificationConflict("This email was already sent or is still being sent. Refresh before trying again so the customer doesn't get it twice.");
    let outcome: NotificationOutcome;
    try { outcome = await this.send(booking, channel); }
    catch { outcome = { status: "unknown", code: "transport_unknown" }; }
    return this.store.finish(claim, outcome);
  }
}
