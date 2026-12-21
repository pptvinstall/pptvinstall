import type { QuoteGroup } from "@/lib/quote-calculator";

// Owner rules (Dec 17, 2026): show the current promo code on the quote, but never
// let it take a job below $100, or below $200 when a fireplace TV is included.
export const MIN_JOB = 100;
export const MIN_FIREPLACE_JOB = 200;

/** "$20 off" -> 20. Percent and other offers return null: they need an owner check. */
export function promoDollars(promoDiscount: string | null): number | null {
  const match = /^\$(\d+) off$/i.exec(promoDiscount?.trim() ?? "");
  return match ? Number(match[1]) : null;
}

export type PromoResult = {
  code: string;
  amount: number;
  /** applied: taken off. too_small: job is under minimumTotal. confirm: checked by hand. */
  status: "applied" | "too_small" | "confirm";
  minimumTotal: number | null;
};

export function checkPromo(args: {
  code: string;
  currentCode: string | null;
  currentDiscount: string | null;
  total: number;
  groups: QuoteGroup[];
  /** False when part of the job still needs a price. */
  priceIsFinal: boolean;
}): PromoResult | null {
  const code = args.code.trim();
  if (!code) return null;
  const dollars = code === args.currentCode ? promoDollars(args.currentDiscount) : null;
  if (dollars === null || !args.priceIsFinal) return { code, amount: 0, status: "confirm", minimumTotal: null };
  const hasFireplace = args.groups.some((group) =>
    [group.title, group.subtitle, ...group.items.map((item) => item.name)].some((text) => /fireplace/i.test(text ?? "")),
  );
  const minimumTotal = (hasFireplace ? MIN_FIREPLACE_JOB : MIN_JOB) + dollars;
  return args.total >= minimumTotal
    ? { code, amount: dollars, status: "applied", minimumTotal }
    : { code, amount: 0, status: "too_small", minimumTotal };
}

/** The discount as its own line, so the booking, emails and calendar all add up. */
export function withPromoLine(groups: QuoteGroup[], promo: PromoResult | null): QuoteGroup[] {
  if (promo?.status !== "applied") return groups;
  return [...groups, { title: "Promo code", items: [{ name: promo.code, price: -promo.amount, qty: 1, lineTotal: -promo.amount, isDiscount: true }], subtotal: -promo.amount }];
}
