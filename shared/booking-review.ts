import { UNPRICED_LINE } from "./quote-request";

/**
 * True when a booking request carries a quote that still needs a technical
 * check or a price. Such a quote can be sent to us, but never booked as final.
 */
export function bookingNeedsReview(pricingBreakdown: unknown): boolean {
  if (typeof pricingBreakdown !== "string") return false;
  let data: any;
  try { data = JSON.parse(pricingBreakdown); } catch { return false; }
  if (!data || typeof data !== "object") return false;
  if (data.requiresReview === true || data.quoteSnapshot?.requiresReview === true) return true;
  if (data.source === "direct_booking") {
    const q = data.quickDetails ?? {};
    return q.largeTv === true || (q.fireplace === true && (q.brick === true || q.concealment === true)) || (q.brick === true && q.concealment === true) || data.entryMode === "smart_home";
  }
  const groups = Array.isArray(data.quoteGroups) ? data.quoteGroups : [];
  return groups.some((group: any) =>
    (Array.isArray(group?.items) ? group.items : []).some(
      (item: any) => Number(item?.lineTotal) === 0 && UNPRICED_LINE.test(String(item?.name ?? "")),
    ),
  );
}

/** True when a quote has its promo taken off more than once. Such a booking is refused. */
export function promoAppliedTwice(pricingBreakdown: unknown): boolean {
  if (typeof pricingBreakdown !== "string") return false;
  let data: any;
  try { data = JSON.parse(pricingBreakdown); } catch { return false; }
  const groups = Array.isArray(data?.quoteGroups) ? data.quoteGroups : [];
  return groups.filter((group: any) => group?.title === "Promo code").flatMap((group: any) => group.items ?? []).length > 1;
}
