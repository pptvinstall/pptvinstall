export const notificationChannels = ["customer_email", "owner_email"] as const;
export type NotificationChannel = typeof notificationChannels[number];
export type NotificationStatus = "pending" | "sending" | "accepted" | "failed" | "unknown" | "suppressed" | "not_configured";
export interface NotificationOutcome {
  status: Exclude<NotificationStatus, "pending" | "sending">;
  code?: string;
}
export interface NotificationDelivery {
  bookingId: number;
  channel: NotificationChannel;
  status: NotificationStatus;
  attempts: number;
  code: string | null;
  updatedAt: string;
}
export function notificationRetryAllowed(status: NotificationStatus): boolean {
  return status === "pending" || status === "failed" || status === "suppressed" || status === "not_configured";
}
