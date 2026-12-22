// TV mounting prices by screen size. This is the ONLY place these prices are set.
// The estimator, AI quotes, service pages, FAQ and booking all read this list.
// Prices are for labor with the customer's own mount. Owner-approved Dec 17, 2026.

export type TvSizeRange = "56-85" | "86-90" | "91-98" | "99+";

export type TvPriceTier = {
  /** Largest whole-inch size in this tier. null = no upper limit. */
  maxInches: number | null;
  /** The size-picker answer for this tier. */
  range: TvSizeRange;
  label: string;
  standard: number;
  fireplace: number;
  /** True when this is a "from" price that can go up after the technical check. */
  startingAt: boolean;
  /** True when the model, weight and mount must be checked before booking. */
  needsModelCheck: boolean;
};

export const tvPriceTiers: readonly TvPriceTier[] = [
  { maxInches: 85, range: "56-85", label: 'Up to 85"', standard: 100, fireplace: 200, startingAt: false, needsModelCheck: false },
  { maxInches: 90, range: "86-90", label: '86–90"', standard: 175, fireplace: 275, startingAt: false, needsModelCheck: true },
  { maxInches: 98, range: "91-98", label: '91–98"', standard: 225, fireplace: 325, startingAt: false, needsModelCheck: true },
  { maxInches: null, range: "99+", label: '99" and up', standard: 250, fireplace: 350, startingAt: true, needsModelCheck: true },
];

/** 85.6" counts as 85", the way TVs are sold. */
export function tvTierForInches(inches: number): TvPriceTier {
  const whole = Math.floor(inches);
  return tvPriceTiers.find((tier) => tier.maxInches === null || whole <= tier.maxInches)!;
}

export function tvTierForRange(range: TvSizeRange): TvPriceTier {
  return tvPriceTiers.find((tier) => tier.range === range)!;
}

/** "$250+" for starting prices, "$175" otherwise. */
export function tierPriceLabel(tier: TvPriceTier, location: "standard" | "fireplace"): string {
  return `$${tier[location]}${tier.startingAt ? "+" : ""}`;
}

/** Why a line costs what it costs, in one plain sentence. */
export const priceReasons = {
  included: ["Checking your wall and mount first", "Mounting the TV level and secure", "Basic cable cleanup"],
  largeTv: "Bigger TVs are heavier. They often need a second person, more time and a stronger mount.",
  fireplace: "Above a fireplace is higher and takes more planning for the wall, heat and viewing angle.",
  masonry: "Brick and stone need special drilling, hardware and more time.",
  steelStud: "Steel studs need special anchors to hold the weight.",
  outlet: "We add power behind the TV so the cord doesn't hang down the wall.",
  takeDown: "We take the TV down and the old mount off the wall. We don't patch the holes.",
  mount: "This is the mount itself. Mounts that move cost more because they have more parts.",
} as const;
