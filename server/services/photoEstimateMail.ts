import { createHash } from "node:crypto";
import type { PhotoEstimate } from "../../shared/pricing/photoEstimate";

const dollars = (n: number | null) => n === null ? "To confirm" : "$" + n.toFixed(2);
const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const estimateSubject = "Your preliminary TV installation estimate | Picture Perfect TV Install";

export function renderPhotoEstimate(estimate: PhotoEstimate) {
  const totalLabel = estimate.partial ? "Priced items only" : "Preliminary estimated total";
  const total = estimate.pricedSubtotal > 0 ? dollars(estimate.pricedSubtotal) : "Awaiting scope review";
  const intro = "Thank you for your request. This estimate uses the details you selected, not an automated interpretation of your photos. Our team reviews the photos and confirms the scope and price before work begins. No appointment or payment has been made.";
  const caveats = [...estimate.caveats, "Additional requests in your description and any unconfirmed work are not included until our technician reviews them.", "Final price depends on safe access, mount compatibility, wall conditions and any required licensed electrical work."];
  const text = ["PICTURE PERFECT TV INSTALL", intro, "", ...estimate.lines.map(l => l.label + " | Qty " + l.quantity + " | Unit " + dollars(l.unitPrice) + " | Subtotal " + dollars(l.subtotal)), "", totalLabel + ": " + total, ...caveats.map(c => "- " + c), "Questions? Call or text 404-702-4748."].join("\n");
  const html = '<div style="font-family:Arial,sans-serif;background:#f1f5f9;padding:16px;color:#0f172a"><div style="max-width:680px;margin:auto;background:white;padding:24px;border-radius:16px"><p style="color:#1d4ed8;font-weight:bold">PICTURE PERFECT <span style="color:#b91c1c">TV INSTALL</span></p><h1 style="font-size:24px">Your preliminary estimate</h1><p style="line-height:1.6">' + escape(intro) + '</p><table style="width:100%;border-collapse:collapse;font-size:14px"><thead><tr style="background:#e2e8f0"><th style="text-align:left;padding:8px">Service</th><th>Qty</th><th>Unit</th><th>Subtotal</th></tr></thead><tbody>' + estimate.lines.map(l => '<tr style="border-bottom:1px solid #e2e8f0"><td style="padding:8px">' + escape(l.label) + '</td><td style="text-align:center">' + l.quantity + '</td><td style="text-align:right">' + dollars(l.unitPrice) + '</td><td style="text-align:right;padding:8px">' + dollars(l.subtotal) + '</td></tr>').join("") + '</tbody></table><h2 style="font-size:19px;color:#1d4ed8">' + totalLabel + ': ' + total + '</h2><h3>Before we confirm</h3><ul style="line-height:1.6">' + caveats.map(c => '<li>' + escape(c) + '</li>').join("") + '</ul><p>Questions? Call or text <a href="tel:4047024748">404-702-4748</a>.</p></div></div>';
  return { text, html };
}

// One recipient and one request at a time; no recipient or photo data held in
// plaintext in this short-lived single-instance guard. Existing HTTP/IP limiter
// provides a separate abuse boundary. Suppressed/test delivery never contacts SMTP.
const HOUR = 60 * 60 * 1000;
const MAX_DELIVERIES_PER_HOUR = 30;
type Result = { success: boolean; error?: string; method?: string; photosFailed?: number; customerEstimate?: "sent" | "failed" | "suppressed" };
type Entry = { expires: number; result: Promise<Result> };

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
export function createEstimateDeliveryGuard() {
  const requests = new Map<string, Entry>();
  const recipients = new Map<string, number[]>();
  return async (payload: unknown, email: string, deliver: () => Promise<Result>, now = Date.now()): Promise<Result> => {
    const key = hash(JSON.stringify(payload));
    const recipient = hash(email.toLowerCase());
    for (const [k, v] of Array.from(requests)) if (v.expires <= now) requests.delete(k);
    for (const [k, v] of Array.from(recipients)) {
      const recent = v.filter(t => t + HOUR > now);
      if (recent.length) recipients.set(k, recent); else recipients.delete(k);
    }
    const previous = requests.get(key);
    if (previous) return previous.result;
    const recent = recipients.get(recipient) ?? [];
    if (recent.length >= 2 || requests.size >= MAX_DELIVERIES_PER_HOUR) return { success: false, error: "Too many estimate requests. Please call or text 404-702-4748." };
    recipients.set(recipient, [...recent, now]);
    const result = Promise.resolve().then(deliver).catch(() => ({ success: false, error: "Could not send notification" }));
    requests.set(key, { expires: now + HOUR, result });
    return result;
  };
}
export const sendPhotoEstimateOnce = createEstimateDeliveryGuard();
