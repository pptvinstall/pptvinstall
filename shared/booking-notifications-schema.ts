import { integer, pgTable, primaryKey, text, timestamp, varchar } from "drizzle-orm/pg-core";
import type { NotificationChannel, NotificationStatus } from "./booking-notifications";

// Deliberately no recipient, message body, provider exception or booking token.
export const bookingNotificationDeliveries = pgTable("booking_notification_deliveries", {
  bookingId: integer("booking_id").notNull(),
  channel: varchar("channel", { length: 30 }).$type<NotificationChannel>().notNull(),
  status: varchar("status", { length: 30 }).$type<NotificationStatus>().notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  fingerprint: text("fingerprint").notNull(),
  code: varchar("code", { length: 50 }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [primaryKey({ columns: [table.bookingId, table.channel] })]);
