import { addDays, format } from "date-fns";

import { pricingData } from "@/data/pricing-data";
import { startsForDate } from "@shared/schedule";

export type QuoteItem = { name: string; lineTotal: number; qty?: number };
export type QuoteGroup = { title: string; items: QuoteItem[] };
import type { WebsiteQuoteSnapshot } from "@shared/pricing/websiteSnapshot";

export type PendingQuote = { guidedScope?: import("@shared/pricing/guidedQuote").GuidedQuoteInput; total: number; summary: string; groups: QuoteGroup[]; flags?: string[]; followUp?: string; promoCode?: string; zipCode?: string; requiresReview?: boolean; reviewReasons?: string[]; quoteSnapshot?: WebsiteQuoteSnapshot };
export type Details = {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  streetAddress: string;
  city: string;
  state: string;
  zipCode: string;
  notes: string;
  birthday: string;
  emailMarketingOptIn: boolean;
  transactionalSmsOptIn: boolean;
  smsMarketingOptIn: boolean;
  birthdayPromoOptIn: boolean;
};
export type EntryMode = "mount_one" | "mount_multiple" | null;
export type BookingStep = 1 | 2 | 3;

export type QuickDetails = {
  tvCount: number;
  fireplace: boolean;
  brick: boolean;
  concealment: boolean;
  mountProvided: boolean;
  /** Any TV 86" or larger. These need a model and mount check, so they go through the quote tool. */
  largeTv: boolean;
};

export const QUOTE_KEY = "pptvinstall_pending_quote";

/** Extra work a customer can ask about while booking. We price it before doing it. */
export const EXTRA_SERVICES = ["Hide the cords", "Soundbar", "Take down an old TV", "Another TV", "Camera or doorbell", "Streaming or remote setup"];

/** Adds the extras to the notes so they reach every email and the calendar. */
export function notesWithExtras(notes: string, extras: string[]): string {
  return [notes.trim(), extras.length ? `Also wants a price for: ${extras.join(", ")}.` : ""].filter(Boolean).join("\n");
}

export const ENTRY_CARDS = [
  { id: "mount_one" as const, icon: "📺", title: "Mount 1 TV", subtitle: `Starting at $${pricingData.tvMounting.standard.price}` },
  { id: "mount_multiple" as const, icon: "📺📺", title: "Mount multiple TVs", subtitle: `Starting at $${pricingData.tvMounting.standard.price}/TV` },
];

export function createInitialDetails(): Details {
  return {
    firstName: "",
    lastName: "",
    phone: "",
    email: "",
    streetAddress: "",
    city: "",
    state: "GA",
    zipCode: "",
    notes: "",
    birthday: "",
    emailMarketingOptIn: false,
    transactionalSmsOptIn: false,
    smsMarketingOptIn: false,
    birthdayPromoOptIn: false,
  };
}

export function createInitialQuickDetails(): QuickDetails {
  return {
    tvCount: 1,
    fireplace: false,
    brick: false,
    concealment: false,
    mountProvided: false,
    largeTv: false,
  };
}

export function parseSlotTime(date: Date, slot: string): Date {
  const [timePart, meridiemPart] = slot.split(" ");
  const [hoursPart, minutesPart] = timePart.split(":");
  let hours = Number(hoursPart);
  const minutes = Number(minutesPart);
  const meridiem = meridiemPart.toUpperCase();
  if (meridiem === "PM" && hours !== 12) hours += 12;
  if (meridiem === "AM" && hours === 12) hours = 0;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), hours, minutes, 0, 0);
}

export function getAllSlots(date: Date): string[] {
  return startsForDate(format(date, "yyyy-MM-dd"));
}

export function getAvailableSlots(date: Date, bookedSlots: string[]): string[] {
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  let allSlots = getAllSlots(date);
  if (isToday) {
    const twoHoursFromNow = new Date(now.getTime() + 2 * 60 * 60 * 1000);
    allSlots = allSlots.filter((slot) => parseSlotTime(date, slot) >= twoHoursFromNow);
  }
  return allSlots.filter((slot) => !bookedSlots.includes(slot));
}

export function validPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits.length === 10 || (digits.length === 11 && digits.startsWith("1"));
}

export function validEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function nextAvailableDate(fromDate: Date, bookedSlotsByDate: Record<string, string[]>): { date: Date; slot: string } | null {
  for (let offset = 0; offset < 21; offset += 1) {
    const candidate = addDays(fromDate, offset);
    const booked = bookedSlotsByDate[format(candidate, "yyyy-MM-dd")] ?? [];
    const available = getAvailableSlots(candidate, booked);
    if (available.length > 0) return { date: candidate, slot: available[0] };
  }
  return null;
}

export function calculateRoughEstimate(isQuoteFlow: boolean, entryMode: EntryMode, quickDetails: QuickDetails) {
  if (isQuoteFlow || !entryMode) return null;

  const count = quickDetails.tvCount;
  const { tvMounting, tvMounts, wireConcealment } = pricingData;
  // Low end: at least one TV has each thing they picked. High end: every TV does.
  const picked = (quickDetails.fireplace ? tvMounting.fireplace.price - tvMounting.standard.price : 0)
    + (quickDetails.brick ? tvMounting.nonDrywall.price : 0)
    + (quickDetails.concealment ? wireConcealment.standard.price : 0);
  return {
    low: count * tvMounting.standard.price + picked + (quickDetails.mountProvided ? tvMounts.fixedSmall.price : 0),
    high: count * (tvMounting.standard.price + picked + (quickDetails.mountProvided ? tvMounts.fullMotionBig.price : 0)),
  };
}

/** "$200" when the price is known, "$130–$180" when it still depends on details. */
export function estimateLabel(estimate: { low: number; high: number }): string {
  return estimate.low === estimate.high ? `$${estimate.low}` : `$${estimate.low}–$${estimate.high}`;
}

export function buildReviewItems(pendingQuote: PendingQuote | null, entryMode: EntryMode, quickDetails: QuickDetails) {
  if (pendingQuote) {
    return pendingQuote.groups.flatMap((group) =>
      group.items.map((item) => ({
        name: group.title === "Shared Services" ? item.name : `${group.title} - ${item.name}`,
        lineTotal: item.lineTotal,
      })),
    );
  }

  // Lines add up to the top of the rough estimate, which is the total shown.
  const count = quickDetails.tvCount;
  return [
    { name: `${count} TV${count > 1 ? "s" : ""} mounting`, lineTotal: count * pricingData.tvMounting.standard.price },
    ...(quickDetails.fireplace ? [{ name: "Possible fireplace mounting", lineTotal: count * (pricingData.tvMounting.fireplace.price - pricingData.tvMounting.standard.price) }] : []),
    ...(quickDetails.brick ? [{ name: "Possible brick or stone wall", lineTotal: count * pricingData.tvMounting.nonDrywall.price }] : []),
    ...(quickDetails.concealment ? [{ name: "Possible hidden wires", lineTotal: count * pricingData.wireConcealment.standard.price }] : []),
    ...(quickDetails.mountProvided ? [{ name: "Possible mount", lineTotal: count * pricingData.tvMounts.fullMotionBig.price }] : []),
  ];
}

/** Jobs that need a technical check first can't be booked straight from here. */
export function directBookingNeedsQuote(quickDetails: QuickDetails): string | null {
  if (quickDetails.largeTv) return "For TVs 86\" and up, we check the model, weight and mount before we book you in.";
  if (quickDetails.fireplace && quickDetails.brick) return "For brick or stone fireplaces, we look at a photo before we book you in.";
  if (quickDetails.concealment && (quickDetails.fireplace || quickDetails.brick)) return "To hide wires above a fireplace or in brick or stone, we look at a photo first.";
  return null;
}

const DETAIL_FIELD_ORDER: Array<keyof Details> = ["firstName", "lastName", "phone", "email", "streetAddress", "city", "zipCode"];

/** The first box on the page, top to bottom, that still needs fixing. */
export function firstInvalidField(errors: Partial<Record<keyof Details, string>>) {
  return DETAIL_FIELD_ORDER.find((field) => errors[field]) ?? null;
}

export function validateDetails(details: Details) {
  const next: Partial<Record<keyof Details, string>> = {};
  if (!details.firstName.trim()) next.firstName = "First name is required.";
  if (!details.lastName.trim()) next.lastName = "Last name is required.";
  if (!validPhone(details.phone)) next.phone = "Enter a valid phone number.";
  if (!validEmail(details.email)) next.email = "Enter a valid email address.";
  if (!details.streetAddress.trim()) next.streetAddress = "Street address is required.";
  if (!details.city.trim()) next.city = "City is required.";
  if (!/^\d{5}$/.test(details.zipCode)) next.zipCode = "Enter a valid 5-digit ZIP code.";
  return next;
}
