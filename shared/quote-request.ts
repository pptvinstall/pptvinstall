import { signedDollars } from "./signed-dollars";

/** Wording used on quote lines that still need a price from us. One rule for the website, booking checks and emails. */
export const UNPRICED_LINE = /custom quote|scope review|assessment required|to confirm/i;

type RequestItem = { name?: string; price?: number; qty?: number };

const amount = (item: RequestItem) => Number(item.price ?? 0) * Number(item.qty ?? 1);
const isUnpriced = (item: RequestItem) => amount(item) === 0 && UNPRICED_LINE.test(String(item.name ?? ""));

/** True when the customer asked for something we have not priced yet. */
export function quoteRequestNeedsPrice(items: RequestItem[]): boolean {
  return items.some(isUnpriced);
}

/** "$180", "$180 so far" when part of the job has no price yet, or "needs a price" when none of it does. */
export function quoteRequestPrice(total: number, items: RequestItem[]): string {
  if (!quoteRequestNeedsPrice(items)) return `$${total}`;
  return Number(total) > 0 ? `$${total} so far` : "needs a price";
}

/** The service list for the owner email. Work without a price never reads as "$0". */
export function quoteRequestItemsText(items: RequestItem[]): string {
  return items.map((item) => `  • ${item.name ?? "Service"}: ${isUnpriced(item) ? "NEEDS A PRICE" : signedDollars(amount(item))}`).join("\n");
}
