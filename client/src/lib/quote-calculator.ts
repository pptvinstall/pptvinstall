import { pricingData } from "@/data/pricing-data";
import { tvTierForInches, tvTierForRange, type TvPriceTier, type TvSizeRange } from "@/data/tv-prices";
import { FAR_ZIP_NOTE, getTravelContext, type TravelTier } from "@/lib/travel-pricing";

export type MountType = "fixed" | "tilting" | "fullMotion";
export type WallType = "drywall" | "brick" | "highrise";
export type CameraType = "wireless_smart" | "wired_smart" | "wired_dvr";
export type RackTeardownLevel = "none" | "small" | "medium" | "large";

export type MoveProjectConfig = {
  enabled: boolean;
  previousZipCode: string;
  oldHomeTvUnmountCount: number;
  oldHomeMountRemovalCount: number;
  rackTeardownLevel: RackTeardownLevel;
};

/** Explicit size answer for a 56"+ TV (Issue #35 review fix): the customer must say which range the TV is in, or that they are not sure. */
/** "86+" is the older, wider answer. It is still accepted so saved quotes and old links keep working. */
export type TvSizeChoice = TvSizeRange | "86+" | "unsure";

export type TVConfig = {
  id: string;
  size: "32-55" | "56+";
  wallType: WallType;
  location: "standard" | "fireplace";
  hasMount: boolean;
  mountType: MountType | null;
  wireConcealment: boolean;
  outletDistance: "near" | "far" | null;
  unmounting: boolean;
  /** Explicit 56"+ size-range answer. Sizes over 85" need a model check before booking; "unsure" needs the size confirmed. */
  sizeChoice?: TvSizeChoice | null;
  /** Exact diagonal in inches when the customer knows it. 86+ needs a model check before booking. */
  exactInches?: number | null;
  /** Exact TV model, collected for oversize / compatibility review. */
  model?: string | null;
  /** The customer tapped "I don't know my model number". We get it from a photo or ask them. */
  modelUnknown?: boolean;
  /** A plastic cover on the wall that hides the cords. Priced by hand. */
  cableCover?: boolean;
  /** TV weight in pounds when known (oversize review). */
  weightLbs?: number | null;
  /** VESA pattern (e.g. "600x400") when known (oversize review). */
  vesaPattern?: string | null;
};

/** TVs this size and up show a price, but need a model and mount check before booking. 85" does not. */
export const OVERSIZE_THRESHOLD_INCHES = 86;

export function isOversizeTv(tv: Pick<TVConfig, "exactInches" | "sizeChoice">): boolean {
  if (tv.sizeChoice && tv.sizeChoice !== "56-85" && tv.sizeChoice !== "unsure") return true;
  return typeof tv.exactInches === "number" && Number.isFinite(tv.exactInches) && tv.exactInches >= OVERSIZE_THRESHOLD_INCHES;
}

/** The price tier for a TV. An exact size wins. "86+" alone uses the lowest large-TV price as a starting price. */
export function tvPriceTier(tv: Pick<TVConfig, "exactInches" | "sizeChoice">): TvPriceTier {
  if (typeof tv.exactInches === "number" && Number.isFinite(tv.exactInches)) return tvTierForInches(tv.exactInches);
  if (tv.sizeChoice === "86+") return { ...tvTierForRange("86-90"), label: '86"+', startingAt: true };
  return tvTierForRange(tv.sizeChoice && tv.sizeChoice !== "unsure" ? tv.sizeChoice : "56-85");
}

export type TvSizeReview = { kind: "oversize" | "unknown" | "contradiction"; detail: string };

/**
 * Issue #35 review fix (size gate): decide whether a TV's size answer routes it
 * out of instant pricing. A stated exact size that contradicts the chosen band
 * or range is a contradiction — it is never silently dropped or priced. An
 * explicit "unsure" is unknown. An absent choice with absent inches keeps the
 * legacy behaviour for internal callers; the public form and the public API
 * both require the explicit choice before a firm price can be accepted.
 */
export function tvSizeReview(tv: Pick<TVConfig, "size" | "exactInches" | "sizeChoice">): TvSizeReview | null {
  const inches = typeof tv.exactInches === "number" && Number.isFinite(tv.exactInches) ? tv.exactInches : null;
  if (inches !== null) {
    if (tv.size === "32-55" && inches >= 56) {
      return { kind: "contradiction", detail: `the size range says 32–55" but the exact size is ${inches}"` };
    }
    if (tv.size === "56+" && inches < 56) {
      return { kind: "contradiction", detail: `the size range says 56"+ but the exact size is ${inches}"` };
    }
    const choice = tv.sizeChoice;
    const agrees =
      !choice || choice === "unsure" || (choice === "86+" ? inches >= OVERSIZE_THRESHOLD_INCHES : tvTierForInches(inches).range === choice);
    if (!agrees) {
      return { kind: "contradiction", detail: `the size range says ${choice.replace("-", "–")}" but the exact size is ${inches}"` };
    }
  }
  if (isOversizeTv(tv)) {
    return { kind: "oversize", detail: inches !== null ? `${inches}"` : "86 inches or larger" };
  }
  if (tv.sizeChoice === "unsure" && inches === null) {
    return { kind: "unknown", detail: "exact size not confirmed" };
  }
  return null;
}

export type CameraConfig = {
  id: string;
  brand: "ring" | "blink" | "google" | "arlo" | "wyze" | "other";
  type: CameraType;
  location: "indoor" | "outdoor";
};

export type QuoteFormState = {
  tvs: TVConfig[];
  cameras: CameraConfig[];
  doorbell: boolean;
  doorbellBrand: string;
  /** Soundbar attached to a TV. See soundbarService for which price applies. */
  soundbar: boolean;
  /** That TV is already on the wall, so it has to come down and go back up. */
  soundbarExistingTv?: boolean;
  /** Soundbar on its own wall bracket instead. */
  soundbarWall?: boolean;
  surroundSound: boolean;
  floodlight: boolean;
  handymanMinutes: number;
  moveProject: MoveProjectConfig;
  zipCode: string;
  notes: string;
};

export type QuoteLineItem = {
  name: string;
  price: number;
  qty?: number;
  lineTotal: number;
  isDiscount?: boolean;
};

export type QuoteGroup = {
  title: string;
  subtitle?: string;
  items: QuoteLineItem[];
  subtotal: number;
};

export type QuoteResult = {
  groups: QuoteGroup[];
  subtotal: number;
  discount: number;
  total: number;
  flags: string[];
  followUp?: string;
  /** True when part of the job must be reviewed before a firm final price (oversize TVs, masonry fireplaces). */
  requiresReview?: boolean;
  /** Customer-safe reasons the review is required. */
  reviewReasons?: string[];
  travelTier: TravelTier;
  travelFee: number | "out_of_range";
  travelContext: ReturnType<typeof getTravelContext>;
};

const cameraBrandLabels: Record<CameraConfig["brand"], string> = {
  ring: "Ring",
  blink: "Blink",
  google: "Google Nest",
  arlo: "Arlo",
  wyze: "Wyze",
  other: "Other",
};

function getMountPrice(size: TVConfig["size"], mountType: MountType): number {
  const isLarge = size === "56+";

  if (mountType === "fixed") {
    return isLarge ? pricingData.tvMounts.fixedBig.price : pricingData.tvMounts.fixedSmall.price;
  }

  if (mountType === "tilting") {
    return isLarge ? pricingData.tvMounts.tiltingBig.price : pricingData.tvMounts.tiltingSmall.price;
  }

  return isLarge ? pricingData.tvMounts.fullMotionBig.price : pricingData.tvMounts.fullMotionSmall.price;
}

function getMountLabel(size: TVConfig["size"], mountType: MountType): string {
  const isLarge = size === "56+";

  if (mountType === "fixed") {
    return isLarge ? pricingData.tvMounts.fixedBig.name : pricingData.tvMounts.fixedSmall.name;
  }

  if (mountType === "tilting") {
    return isLarge ? pricingData.tvMounts.tiltingBig.name : pricingData.tvMounts.tiltingSmall.name;
  }

  return isLarge ? pricingData.tvMounts.fullMotionBig.name : pricingData.tvMounts.fullMotionSmall.name;
}

function getTvSubtitle(tv: TVConfig): string {
  const sizeLabel = typeof tv.exactInches === "number" && tv.exactInches > 0 ? `${tv.exactInches}" · ` : "";
  const locationLabel = tv.location === "fireplace" ? "Above fireplace" : "Standard wall";
  const wallLabel =
    tv.wallType === "brick"
      ? "Brick"
      : tv.wallType === "highrise"
        ? "High-rise / Steel Stud"
        : "Drywall";
  const mountLabel = tv.hasMount
    ? "Customer mount"
    : isOversizeTv(tv)
      ? "Heavy-duty mount"
    : tv.mountType === "fullMotion"
      ? "Full Motion mount"
      : tv.mountType === "tilting"
        ? "Tilting mount"
        : "Fixed mount";

  return `${sizeLabel}${locationLabel}, ${wallLabel}, ${mountLabel}`;
}

export function createDefaultTVConfig(): TVConfig {
  return {
    id: globalThis.crypto?.randomUUID?.() ?? `tv-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    size: "56+",
    wallType: "drywall",
    location: "standard",
    hasMount: true,
    mountType: null,
    wireConcealment: false,
    outletDistance: null,
    unmounting: false,
    sizeChoice: null,
    exactInches: null,
    model: "",
    weightLbs: null,
    vesaPattern: "",
  };
}

export function createDefaultCameraConfig(): CameraConfig {
  return {
    id: globalThis.crypto?.randomUUID?.() ?? `camera-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    brand: "ring",
    type: "wireless_smart",
    location: "outdoor",
  };
}

export function createDefaultMoveProjectConfig(): MoveProjectConfig {
  return {
    enabled: false,
    previousZipCode: "",
    oldHomeTvUnmountCount: 0,
    oldHomeMountRemovalCount: 0,
    rackTeardownLevel: "none",
  };
}

export function createDefaultQuoteFormState(): QuoteFormState {
  return {
    tvs: [createDefaultTVConfig()],
    cameras: [],
    doorbell: false,
    doorbellBrand: "Ring",
    soundbar: false,
    surroundSound: false,
    floodlight: false,
    handymanMinutes: 0,
    moveProject: createDefaultMoveProjectConfig(),
    zipCode: "",
    notes: "",
  };
}

export function getCameraSummary(cameras: CameraConfig[]): string {
  if (!cameras.length) {
    return "No cameras included";
  }

  return cameras
    .map((camera, index) => `${cameraBrandLabels[camera.brand]} ${index + 1} (${camera.type.replace(/_/g, " ")}, ${camera.location})`)
    .join("; ");
}

export function calculateTroubleshootingTotal(minutes: number): number {
  if (minutes <= 0) {
    return 0;
  }

  const basePrice = pricingData.otherServices.avTroubleshooting.minimum ?? pricingData.otherServices.avTroubleshooting.price;
  if (minutes <= 60) {
    return basePrice;
  }

  const additionalHalfHours = Math.ceil((minutes - 60) / 30);
  return basePrice + additionalHalfHours * (pricingData.otherServices.avTroubleshooting.halfHourRate ?? 0);
}

/** Which soundbar job this is. With no TV to hang, a soundbar on a TV can only mean one that is already up. */
export function soundbarService(state: Pick<QuoteFormState, "tvs" | "soundbar" | "soundbarExistingTv" | "soundbarWall">): "soundbarWithTv" | "soundbarExistingTv" | "soundbarWall" | null {
  if (state.soundbarWall) return "soundbarWall";
  if (!state.soundbar) return null;
  return state.soundbarExistingTv || state.tvs.length === 0 ? "soundbarExistingTv" : "soundbarWithTv";
}

/** True when nothing was picked, so there is no job to quote. */
export function quoteIsEmpty(quote: Pick<QuoteResult, "groups">): boolean {
  return quote.groups.every((group) => group.items.length === 0);
}

export function calculateQuote(state: QuoteFormState): QuoteResult {
  // Historical/test callers may supply a pre-move QuoteFormState at runtime.
  // Treat a missing moveProject as the disabled default instead of crashing.
  const moveProject = state.moveProject ?? createDefaultMoveProjectConfig();
  const groups: QuoteGroup[] = [];
  const flags = new Set<string>();
  const travelContext =
    state.zipCode.length === 5
      ? getTravelContext(state.zipCode)
      : {
          fee: 0,
          tier: 0 as TravelTier,
          dayType: "weekday" as const,
          origin: "Midtown Atlanta (Georgia Tech)",
          availabilityNote: null,
          feeLabel: "Travel included",
          oneWayMiles: null,
          roundTripMiles: null,
        };
  const travelFee = travelContext.fee;
  const travelTier = travelContext.tier;

  let positiveSubtotal = 0;
  let pricedWireJobs = 0;
  let additionalTvDiscountUnits = 0;
  const reviewReasons: string[] = [];

  state.tvs.forEach((tv, index) => {
    const items: QuoteLineItem[] = [];
    const isAdditionalTv = index > 0;
    const sizeReview = tvSizeReview(tv);
    const masonryFireplace = tv.location === "fireplace" && tv.wallType === "brick";

    const tier = tvPriceTier(tv);
    if (sizeReview && sizeReview.kind !== "oversize") {
      // An unconfirmed or self-contradictory size is never priced. Mount and wire
      // work for this TV wait for the size too; removing an old TV below does not.
      if (sizeReview.kind === "unknown") {
        items.push({
          name: "TV size to confirm — custom quote",
          price: 0,
          qty: 1,
          lineTotal: 0,
        });
        reviewReasons.push(
          `TV ${index + 1}: the size is not confirmed yet. The price depends on the size, so we'll confirm it with you first.`,
        );
        flags.add(
          `TV ${index + 1}: size not confirmed. Measure corner to corner, or check the box or the sticker on the back.`,
        );
      } else {
        items.push({
          name: "TV size details conflict — custom quote after we confirm the exact size",
          price: 0,
          qty: 1,
          lineTotal: 0,
        });
        reviewReasons.push(
          `TV ${index + 1}: the size details conflict (${sizeReview.detail}). We'll confirm the exact size before pricing this TV.`,
        );
        flags.add(
          `TV ${index + 1}: size details conflict (${sizeReview.detail}) — we'll confirm the exact size before pricing.`,
        );
      }
    } else {
      const isLarge = tier.needsModelCheck;
      const baseMountPrice = tier[tv.location];

      items.push({
        name: isLarge
          ? `${tv.location === "fireplace" ? "Large TV Over Fireplace" : "Large TV Mounting"} (${tier.label})${tier.startingAt ? " — starting price" : ""}`
          : tv.location === "fireplace"
            ? pricingData.tvMounting.fireplace.name
            : pricingData.tvMounting.standard.name,
        price: baseMountPrice,
        qty: 1,
        lineTotal: baseMountPrice,
      });
      positiveSubtotal += baseMountPrice;

      if (tv.wallType === "brick" && tv.location !== "fireplace") {
        items.push({
          name: pricingData.tvMounting.nonDrywall.name,
          price: pricingData.tvMounting.nonDrywall.price,
          qty: 1,
          lineTotal: pricingData.tvMounting.nonDrywall.price,
        });
        positiveSubtotal += pricingData.tvMounting.nonDrywall.price;
      }

      if (tv.wallType === "highrise") {
        items.push({
          name: pricingData.tvMounting.highRise.name,
          price: pricingData.tvMounting.highRise.price,
          qty: 1,
          lineTotal: pricingData.tvMounting.highRise.price,
        });
        positiveSubtotal += pricingData.tvMounting.highRise.price;
      }

      if (isLarge) {
        const label = typeof tv.exactInches === "number" ? `${tv.exactInches}"` : tier.label;
        const model = tv.model?.trim();
        reviewReasons.push(
          `TV ${index + 1} (${label}): we check the TV model, weight and mount fit before we confirm your booking.${model ? "" : " We still need the model number. A photo of the sticker on the back works."}`,
        );
      }

      if (isLarge && !tv.hasMount) {
        // Our regular mounts are not assumed to hold a TV this size.
        const heavyDuty = pricingData.tvMounts.heavyDuty;
        items.push({ name: `${heavyDuty.name} — starting price`, price: heavyDuty.price, qty: 1, lineTotal: heavyDuty.price });
        positiveSubtotal += heavyDuty.price;
        reviewReasons.push(`TV ${index + 1}: we pick a mount rated for your TV's weight, then confirm its price.`);
      } else if (!tv.hasMount && tv.mountType) {
        const mountPrice = getMountPrice(tv.size, tv.mountType);
        items.push({
          name: getMountLabel(tv.size, tv.mountType),
          price: mountPrice,
          qty: 1,
          lineTotal: mountPrice,
        });
        positiveSubtotal += mountPrice;
      }

      if (tv.wireConcealment) {
        if (tv.location === "fireplace") {
          items.push({
            name: "Wire concealment assessment required",
            price: 0,
            qty: 1,
            lineTotal: 0,
          });
          flags.add("Wire concealment above fireplaces requires photos before we can confirm pricing.");
          // Issue #35 flag propagation: an unpriced assessment line means the
          // total is knowingly partial, so the quote must carry review state
          // end-to-end (results, booking block, inquiry payload), not just a flag.
          reviewReasons.push(
            `TV ${index + 1}: wire concealment above a fireplace is priced after a photo assessment, so that part of the job is confirmed during review.`,
          );
        } else {
          pricedWireJobs += 1;
          items.push({
            name: pricingData.wireConcealment.standard.name,
            price: pricingData.wireConcealment.standard.price,
            qty: 1,
            lineTotal: pricingData.wireConcealment.standard.price,
          });
          positiveSubtotal += pricingData.wireConcealment.standard.price;
          if (tv.wallType === "brick") {
            reviewReasons.push(`TV ${index + 1}: an outlet in a brick or stone wall starts at $${pricingData.wireConcealment.standard.price}. We look at a photo, then confirm the final price.`);
          }
          if (tv.outletDistance === "far") {
            flags.add(`TV ${index + 1} wire concealment may need extra outlet work because the nearest outlet is more than 1–2 feet from the TV location. We'll confirm final pricing before work begins.`);
          } else if (tv.outletDistance === null) {
            flags.add(`TV ${index + 1} wire concealment pricing assumes the nearest outlet is within 1–2 feet of the TV location. If not, we may need to confirm extra work.`);
          }
        }
      }

      if (tv.cableCover && !tv.wireConcealment) {
        items.push({ name: "Cable cover on the wall — custom quote", price: 0, qty: 1, lineTotal: 0 });
        reviewReasons.push(`TV ${index + 1}: the cable cover price depends on the length and path. We'll send you that price.`);
      }

      if (masonryFireplace) {
        // Owner rule S-2: brick/stone fireplaces START at the $200 fireplace price —
        // no universal surcharge — but the total is a starting price, not a firm
        // quote, until a photo review confirms the surface difficulty.
        reviewReasons.push(
          `TV ${index + 1}: brick/stone fireplace mounting starts at $${baseMountPrice}. The final price is confirmed after a quick photo review of the fireplace surface.`,
        );
        flags.add(
          `TV ${index + 1}: brick/stone fireplace mounting starts at $${baseMountPrice}. Please have photos of the fireplace and wall ready — we'll confirm the final price after a quick photo review before booking.`,
        );
      }
    }

    if (tv.unmounting) {
      items.push({
        name: pricingData.tvMounting.unmount.name,
        price: pricingData.tvMounting.unmount.price,
        qty: 1,
        lineTotal: pricingData.tvMounting.unmount.price,
      });
      positiveSubtotal += pricingData.tvMounting.unmount.price;
    }

    if (isAdditionalTv) {
      additionalTvDiscountUnits += 1;
    }

    const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
    groups.push({
      title: `TV ${index + 1}`,
      subtitle: getTvSubtitle(tv),
      items,
      subtotal,
    });
  });

  const sharedItems: QuoteLineItem[] = [];

  if (state.cameras.length > 0) {
    const brandSummary = Array.from(new Set(state.cameras.map((camera) => cameraBrandLabels[camera.brand]))).join(", ");
    sharedItems.push({
      name: `${brandSummary || "Security camera"} installation — custom quote`,
      price: 0,
      qty: state.cameras.length,
      lineTotal: 0,
    });
    flags.add("Security-camera work is reviewed by device, wiring, location, and scope before a final price is confirmed.");
  }

  if (state.doorbell) {
    const label = state.doorbellBrand ? `${state.doorbellBrand} doorbell installation` : "Smart doorbell installation";
    sharedItems.push({
      name: `${label} — custom quote`,
      price: 0,
      qty: 1,
      lineTotal: 0,
    });
    flags.add("Smart-home device work is custom-priced after the exact device and installation conditions are reviewed.");
  }

  const soundbar = soundbarService(state);
  if (soundbar) {
    const service = pricingData.soundSystem[soundbar];
    sharedItems.push({ name: service.name, price: service.price, qty: 1, lineTotal: service.price });
    positiveSubtotal += service.price;
    if (soundbar === "soundbarWall") {
      flags.add("The wall soundbar price is for drywall. For brick or stone, send us a photo first.");
      if (state.tvs.some((tv) => tv.wallType === "brick")) {
        reviewReasons.push("Soundbar on the wall: this quote has a brick or stone wall. We'll confirm the soundbar price after a photo.");
      }
    }
  }

  if (state.surroundSound) {
    sharedItems.push({
      name: "Surround-sound request — scope review required",
      price: 0,
      qty: 1,
      lineTotal: 0,
    });
    flags.add("Full home-theater wiring is not a standard PPTVInstall service. We can review the exact scope and confirm whether we can help.");
  }

  if (state.floodlight) {
    sharedItems.push({
      name: "Smart floodlight installation — custom quote",
      price: 0,
      qty: 1,
      lineTotal: 0,
    });
    flags.add("Smart floodlight work requires review of the exact device and existing outdoor wiring before price is confirmed.");
  }

  if (state.handymanMinutes > 0) {
    sharedItems.push({
      name: "Specialty AV / mounting add-on — custom quote",
      price: 0,
      qty: 1,
      lineTotal: 0,
    });
    flags.add("PPTVInstall is not a general handyman service. Specialty AV, projector, outdoor-TV, or unusual mounting requests are reviewed individually.");
  }

  if (travelTier === "out_of_range") {
    flags.add(FAR_ZIP_NOTE);
  }

  if (state.tvs.length >= 5) {
    flags.add("Large multi-room projects may qualify for a custom bundle rate. We'll discuss that at booking.");
  }

  if (sharedItems.length > 0) {
    groups.push({
      title: "Shared Services",
      items: sharedItems,
      subtotal: sharedItems.reduce((sum, item) => sum + item.lineTotal, 0),
    });
  }

  let moveSubtotal = 0;
  if (moveProject.enabled) {
    const moveItems: QuoteLineItem[] = [];
    const move = moveProject;

    if (move.oldHomeTvUnmountCount > 0) {
      const lineTotal = pricingData.tvMounting.unmount.price * move.oldHomeTvUnmountCount;
      moveItems.push({ name: "Previous-home TV unmounting", price: pricingData.tvMounting.unmount.price, qty: move.oldHomeTvUnmountCount, lineTotal });
      moveSubtotal += lineTotal;
    }

    if (move.oldHomeMountRemovalCount > 0) {
      const lineTotal = pricingData.moveProject.mountRemovalOnly.price * move.oldHomeMountRemovalCount;
      moveItems.push({ name: pricingData.moveProject.mountRemovalOnly.name, price: pricingData.moveProject.mountRemovalOnly.price, qty: move.oldHomeMountRemovalCount, lineTotal });
      moveSubtotal += lineTotal;
    }

    if (move.rackTeardownLevel !== "none") {
      const rack = pricingData.moveProject.rackTeardown[move.rackTeardownLevel];
      moveItems.push({ name: `${rack.name} (~${rack.minutes / 60} hr)`, price: rack.price, qty: 1, lineTotal: rack.price });
      moveSubtotal += rack.price;
    }

    const hasPreviousHomeWork = move.oldHomeTvUnmountCount > 0 || move.oldHomeMountRemovalCount > 0 || move.rackTeardownLevel !== "none";
    if (hasPreviousHomeWork) {
      moveItems.push({ name: pricingData.moveProject.secondSiteCoordination.name, price: pricingData.moveProject.secondSiteCoordination.price, qty: 1, lineTotal: pricingData.moveProject.secondSiteCoordination.price });
      moveSubtotal += pricingData.moveProject.secondSiteCoordination.price;
      positiveSubtotal += moveSubtotal;
      groups.push({
        title: "Previous Home / Move",
        subtitle: move.previousZipCode ? `Previous home ZIP ${move.previousZipCode} · new home ZIP ${state.zipCode || "to confirm"}` : "Two-location project",
        items: moveItems,
        subtotal: moveSubtotal,
      });
      flags.add("Two-location pricing assumes ordinary access, no major wall repair, and no haul-away unless listed.");
      if (!/^\d{5}$/.test(move.previousZipCode)) flags.add("Previous-home ZIP is not entered yet; route between homes will be confirmed before booking.");
    }
  }

  const qualifiesMoveBundle =
    moveProject.enabled &&
    state.tvs.length >= pricingData.moveProject.bundleDiscount.minimumNewTvInstalls &&
    moveSubtotal > 0;
  const bundleDiscount = qualifiesMoveBundle ? pricingData.moveProject.bundleDiscount.amount : 0;
  if (bundleDiscount > 0) flags.add("Two-home project bundle savings are already included in this estimate.");

  return {
    groups,
    subtotal: positiveSubtotal,
    discount: bundleDiscount,
    total: Math.max(0, positiveSubtotal - bundleDiscount),
    flags: Array.from(flags),
    requiresReview: reviewReasons.length > 0,
    reviewReasons,
    travelTier,
    travelFee,
    travelContext,
  };
}
