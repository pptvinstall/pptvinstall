import { GOOGLE_WRITE_REVIEW_URL } from "./business";

/**
 * Same neutral ask for every finished job: no reward, and no "only if you were happy"
 * (Google does not allow either). Opens the owner's own Messages app; nothing sends itself.
 */
export function reviewText(name: string): string {
  const first = name.trim().split(/\s+/)[0] || "there";
  return `Hey ${first}, it's Justin with Picture Perfect TV Install. Thanks for having me out! If you have a minute, a quick Google review really helps my small business: ${GOOGLE_WRITE_REVIEW_URL}`;
}
/** Without a number, Messages opens with the text ready and the owner picks the person. */
export function reviewHref(phone: string, name: string): string {
  return smsHref(phone, reviewText(name)) ?? `sms:?&body=${encodeURIComponent(reviewText(name))}`;
}
export function smsHref(phone: string, body?: string): string | null {
  const digits = phone.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  if (digits.length !== 10) return null;
  return `sms:+1${digits}${body ? `?&body=${encodeURIComponent(body)}` : ""}`;
}
/** "$1,250.50" -> 125050. Null when it isn't a real dollar amount. */
export function dollarsToCents(value: string): number | null {
  const clean = value.replace(/[$,\s]/g, "");
  return /^\d{1,6}(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : null;
}
