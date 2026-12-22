import type { DayReceipt } from "@shared/jobos/ownerDay";
import { GOOGLE_WRITE_REVIEW_URL } from "./business";

/**
 * Same neutral ask for every finished job: no reward, and no "only if you were happy"
 * (Google does not allow either). Opens the owner's own Messages app; nothing sends itself.
 */
export function reviewText(name: string): string {
  return `${greeting(name)}, it's Justin with Picture Perfect TV Install. Thanks for having me out! If you have a minute, a quick Google review really helps my small business: ${GOOGLE_WRITE_REVIEW_URL}`;
}
/**
 * "Hey Pat", "Hey Ms. Thomas", or just "Hey" when the calendar title isn't really a name
 * ("Alpharetta fireplace TV", "Shikiera's mom").
 */
export function greeting(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length || /\d|['’]s\b|\b(tvs?|mount\w*|install\w*|fireplace|outlets?|camera|swap|job|customer|client|repeat|booking)\b/i.test(name.replace(/^((mr|mrs|ms|dr)\.?\s+\S+).*/i, "$1"))) return "Hey";
  const titled = /^(mr|mrs|ms|miss|dr|pastor)\.?$/i.test(words[0]) && words[1];
  return `Hey ${titled ? `${words[0]} ${words[1]}` : words[0]}`;
}

/** A short receipt the owner sends from his own Messages app. */
export function receiptText(name: string, r: DayReceipt): string {
  const usd = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 ? 2 : 0 })}`;
  const day = new Date(`${r.paidDate}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
  const how = r.methods.filter((m) => m !== "Other").join(" and ");
  return `${greeting(name)}! Here's your receipt from Picture Perfect TV Install. ${r.what}: ${usd(r.totalCents)}${r.tipCents ? `, plus a ${usd(r.tipCents)} tip` : ""}. Paid in full on ${day}${how ? ` by ${how}` : ""}. Receipt ${r.number}. Thank you!`;
}

/** Opens as a draft the owner sends. Never mentions where he is coming from. */
export function onMyWayText(name: string, minutes: number, now: Date): string {
  // Round to the next 5 minutes so the time reads like a person wrote it.
  const at = new Date(Math.ceil((now.getTime() + minutes * 60_000) / 300_000) * 300_000);
  const time = at.toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }).replace(/\s?[AP]M$/i, "");
  return `${greeting(name)}! It's Justin with Picture Perfect TV Install. I'm on my way, about ${minutes} minutes out. See you around ${time}!`;
}

/** Without a number, Messages opens with the text ready and the owner picks the person. */
export function reviewHref(phone: string, name: string): string {
  return textHref(phone, reviewText(name));
}
export function textHref(phone: string, body: string): string {
  return smsHref(phone, body) ?? `sms:?&body=${encodeURIComponent(body)}`;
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
