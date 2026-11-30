import type { NotificationOutcome } from "@shared/booking-notifications";

type Mail = { to?: unknown; subject?: string } & Record<string, unknown>;
type Transport = { sendMail: (mail: Mail) => Promise<unknown> };

/** SMTP acceptance is evidence of handoff, never evidence of inbox delivery. */
export async function sendTrackedMail(transport: Transport, mail: Mail, safety: { suppressed: boolean; configured: boolean }): Promise<NotificationOutcome> {
  if (safety.suppressed) return { status: "suppressed", code: "outbound_suppressed" };
  if (!safety.configured) return { status: "not_configured", code: "smtp_not_configured" };
  try {
    const response = await transport.sendMail(mail) as { accepted?: unknown[]; rejected?: unknown[]; suppressed?: boolean };
    if (response?.suppressed) return { status: "suppressed", code: "outbound_suppressed" };
    const address = (value: unknown) => String(typeof value === "object" && value && "address" in value ? value.address : value).trim().toLowerCase();
    if (response?.accepted?.some(value => address(value) === address(mail.to))) return { status: "accepted", code: "smtp_accepted" };
    if (response?.rejected?.some(value => address(value) === address(mail.to))) return { status: "failed", code: "recipient_rejected" };
    return { status: "unknown", code: "acceptance_unverified" };
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "unknown";
    if (code === "EAUTH") return { status: "failed", code: "authentication_failed" };
    // Nodemailer also uses ECONNECTION for a disconnect after DATA. Neither
    // that code nor a timeout proves that Gmail did not accept the message.
    if (code === "EENVELOPE") return { status: "failed", code: "recipient_rejected" };
    return { status: "unknown", code: "transport_unknown" };
  }
}
