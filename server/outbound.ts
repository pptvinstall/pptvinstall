import nodemailer from "nodemailer";

// Outbound safety layer: the single place that decides whether the app may talk to the
// outside world (customer email, SMS, push, AI providers). In staging, outbound is
// SUPPRESSED by default so a staging deploy can never email, text or notify a real
// customer, even if production-like credentials are present by mistake. Suppressed
// messages are recorded in a bounded in-memory outbox (recipients masked) for inspection.

export type AppEnv = "development" | "staging" | "production";
export type OutboundChannel = "email" | "sms" | "push" | "ai";

export function getAppEnv(): AppEnv {
  const explicit = (process.env.APP_ENV || "").trim().toLowerCase();
  if (explicit === "staging" || explicit === "production" || explicit === "development") return explicit;
  return process.env.NODE_ENV === "production" ? "production" : "development";
}

/**
 * OUTBOUND_MODE=suppress|live overrides everything. Otherwise staging suppresses and
 * development/production send (development usually has no credentials, so sends fail closed).
 */
export function outboundSuppressed(): boolean {
  const mode = (process.env.OUTBOUND_MODE || "").trim().toLowerCase();
  if (mode === "suppress") return true;
  if (mode === "live") return getAppEnv() === "staging" && process.env.STAGING_ALLOW_LIVE_OUTBOUND !== "true";
  return getAppEnv() === "staging";
}

export interface OutboxEntry {
  at: string;
  channel: OutboundChannel;
  to: string;
  summary: string;
}

const MAX_OUTBOX = 200;
const outbox: OutboxEntry[] = [];

export function maskRecipient(to: unknown): string {
  const raw = Array.isArray(to) ? String(to[0] ?? "") : String(to ?? "");
  if (raw.includes("@")) return `***@${raw.split("@")[1] ?? "?"}`;
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 4 ? `***${digits.slice(-2)}` : "***";
}

export function recordSuppressed(channel: OutboundChannel, to: unknown, summary: string): void {
  outbox.push({ at: new Date().toISOString(), channel, to: maskRecipient(to), summary: summary.slice(0, 120) });
  if (outbox.length > MAX_OUTBOX) outbox.shift();
  console.log(`[outbound:suppressed] ${channel} -> ${maskRecipient(to)}`);
}

export function getOutbox(): OutboxEntry[] {
  return outbox.slice();
}
export function clearOutbox(): void {
  outbox.length = 0;
}

export type SmtpAuthenticationStatus =
  | "not_configured"
  | "not_verified"
  | "stale"
  | "connected"
  | "authentication_failed"
  | "connection_failed"
  | "suppressed";

let lastSmtpStatus: SmtpAuthenticationStatus = "not_verified";
let lastSmtpCheckedAt: string | null = null;

function setSmtpStatus(status: SmtpAuthenticationStatus): void {
  lastSmtpStatus = status;
  lastSmtpCheckedAt = new Date().toISOString();
}

function recordSmtpFailure(error: unknown, verifying = false): void {
  const code = error && typeof error === "object" && "code" in error
    ? String((error as { code?: unknown }).code)
    : "unknown";
  if (code === "EAUTH") setSmtpStatus("authentication_failed");
  else if (verifying || ["ECONNECTION", "ETIMEDOUT", "ESOCKET", "EDNS", "ETLS"].includes(code)) {
    setSmtpStatus("connection_failed");
  }
}

// The last successful observation is useful for a day, then requires review.
const SMTP_VERIFICATION_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export function getSmtpAuthenticationState(now = Date.now()) {
  const configured = Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
  if (!configured) return { configured, status: "not_configured" as const, checkedAt: null };
  if (outboundSuppressed()) return { configured, status: "suppressed" as const, checkedAt: null };
  const checkedAt = lastSmtpCheckedAt;
  const stale = lastSmtpStatus === "connected" && checkedAt !== null &&
    now - Date.parse(checkedAt) >= SMTP_VERIFICATION_MAX_AGE_MS;
  return { configured, status: stale ? "stale" as const : lastSmtpStatus, checkedAt };
}

type MailOptions = { to?: unknown; subject?: string } & Record<string, unknown>;

/** Drop-in replacement for nodemailer.createTransport that honours outbound suppression. */
export function createGuardedTransport(options: Record<string, unknown>) {
  const real = nodemailer.createTransport(options as never);
  return {
    // Auth-only SMTP handshake; does not send an email.
    async verify(): Promise<boolean> {
      if (outboundSuppressed()) {
        return false;
      }
      try {
        const verified = await real.verify();
        setSmtpStatus(verified ? "connected" : "connection_failed");
        return verified;
      } catch (error) {
        recordSmtpFailure(error, true);
        throw error;
      }
    },
    async sendMail(mail: MailOptions) {
      if (outboundSuppressed()) {
        recordSuppressed("email", mail.to, String(mail.subject ?? "(no subject)"));
        return { messageId: "suppressed", accepted: [], rejected: [], suppressed: true } as unknown as Awaited<ReturnType<typeof real.sendMail>>;
      }
      try {
        const response = await real.sendMail(mail as Parameters<typeof real.sendMail>[0]);
        setSmtpStatus("connected");
        return response;
      } catch (error) {
        // Recipient-specific rejections don't prove the SMTP login is broken.
        recordSmtpFailure(error);
        throw error;
      }
    },
  };
}

/** Refuse to boot staging against what looks like the production database. */
export function assertSafeBoot(env: NodeJS.ProcessEnv = process.env): void {
  if (getAppEnv() !== "staging") return;
  const prodHost = (env.PRODUCTION_DB_HOST || "").trim();
  const dbUrl = env.DATABASE_URL || "";
  if (prodHost && dbUrl.includes(prodHost)) {
    throw new Error("Refusing to start in staging: DATABASE_URL points at the production database host (PRODUCTION_DB_HOST).");
  }
  if (!env.ADMIN_API_TOKEN) {
    throw new Error("Refusing to start in staging without ADMIN_API_TOKEN (admin routes must never be open).");
  }
}

export function describeOutboundState() {
  return { appEnv: getAppEnv(), outboundSuppressed: outboundSuppressed() };
}
