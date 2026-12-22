import type { QuoteFormState, TVConfig } from "../../client/src/lib/quote-calculator";
import { calculateQuote, soundbarService } from "../../client/src/lib/quote-calculator";
import { toCents, type Cents } from "./money";
import type { CustomerPackage } from "./packages";
import { buildAugmentedQuote, createDefaultStandaloneServices, type StandaloneServices } from "../../client/src/components/ui/quote-tool/shared";
import { parseJobScope, SOUNDBAR_EXISTING_TV, SOUNDBAR_WALL, type JobScope } from "./scope";

// Bridges the public QuoteTool's form state to the structured JobScope so packages and the
// Job OS use one definition of "the work". Customer-safe: contains only what the customer typed.

function mapTv(tv: TVConfig): JobScope["tvs"][number] {
  return {
    id: tv.id,
    site: 0,
    sizeBand: tv.size,
    inches: tv.size === "56+" && typeof tv.exactInches === "number" && tv.exactInches >= 56 && tv.exactInches <= 120 ? Math.floor(tv.exactInches) : undefined,
    sizeChoice: tv.size === "56+" && typeof tv.exactInches !== "number" ? (tv.sizeChoice ?? undefined) : undefined,
    wall: tv.wallType === "highrise" ? "steel" : tv.wallType,
    location: tv.location,
    mountSource: tv.hasMount ? "customer" : "pptv",
    mountType: tv.hasMount ? null : tv.mountType === "tilting" ? "tilt" : tv.mountType === "fullMotion" ? "full_motion" : "fixed",
    wire: "visible",
    power: tv.wireConcealment ? "outlet" : "existing",
    ...(tv.cableCover && !tv.wireConcealment ? { wire: "raceway" as const } : {}),
    removal: { tvRemoval: tv.unmounting, mountRemoval: false, remount: false },
  };
}

export function formStateToScope(state: QuoteFormState): JobScope {
  const extras: JobScope["extras"] = [];
  const soundbar = soundbarService(state);
  if (soundbar) {
    const label = soundbar === "soundbarWall" ? SOUNDBAR_WALL : soundbar === "soundbarExistingTv" ? SOUNDBAR_EXISTING_TV : undefined;
    extras.push({ kind: "soundbar", qty: 1, ...(label ? { label } : {}) });
  }
  if (state.doorbell) extras.push({ kind: "doorbell", qty: 1 });
  if (state.floodlight) extras.push({ kind: "floodlight", qty: 1 });
  if (state.cameras.length) extras.push({ kind: "camera", qty: Math.min(20, state.cameras.length) });
  if (state.handymanMinutes > 0) extras.push({ kind: "specialty", qty: 1 });
  return parseJobScope({ tvs: state.tvs.map(mapTv), extras });
}

function packageFor(state: QuoteFormState, id: CustomerPackage["id"], standalone: StandaloneServices): CustomerPackage {
  const next = applyPackageToFormState(state, id);
  const quote = buildAugmentedQuote(calculateQuote(next), standalone);
  const names = { essential: "Essential", clean: "Clean", complete: "Complete" } as const;
  const summaries = {
    essential: "Professional mounting. Cords stay visible.",
    clean: "Mounting plus an outlet behind the TV so cords can run clean.",
    complete: "Clean setup plus a full-motion mount supplied by us where you do not have one.",
  } as const;

  const components: CustomerPackage["components"] = [];
  for (const group of quote.groups) {
    for (const item of group.items) {
      components.push({
        label: group.title.startsWith("TV") ? `${group.title}: ${item.name}` : item.name,
        amountCents: item.lineTotal === 0 ? null : toCents(item.lineTotal),
      });
    }
  }
  if (quote.discount > 0) {
    components.push({ label: "Two-home project bundle", amountCents: -toCents(quote.discount) });
  }

  return {
    id,
    name: names[id],
    summary: summaries[id],
    components,
    totalCents: toCents(quote.total),
    requiresReview: quote.flags.length > 0 || components.some((component) => component.amountCents === null),
  };
}

/**
 * The choices shown on the quote page. Each total is the whole job, extras included,
 * worked out by the same calculator as the quote itself, so the two always match.
 * A choice that would need our review first is left out, because its price isn't final.
 */
export function packagesForFormState(state: QuoteFormState, standalone: StandaloneServices = createDefaultStandaloneServices()): CustomerPackage[] {
  if (state.tvs.length === 0) return [];
  const ids: CustomerPackage["id"][] = ["essential", "clean"];
  if (state.tvs.some((tv) => !tv.hasMount)) ids.push("complete");

  const packages = ids
    .map((id) => ({ pkg: packageFor(state, id, standalone), needsReview: calculateQuote(applyPackageToFormState(state, id)).requiresReview }))
    .filter((entry, index) => index === 0 || !entry.needsReview)
    .map((entry) => entry.pkg);
  return packages.filter((pkg, index) => index === 0 || pkg.totalCents !== packages[index - 1]!.totalCents);
}

/** Returns a new form state with the package's real components applied. */
export function applyPackageToFormState(state: QuoteFormState, id: CustomerPackage["id"]): QuoteFormState {
  const tvs = state.tvs.map((tv): TVConfig => {
    if (tv.location === "fireplace") return { ...tv, wireConcealment: false };
    const wireConcealment = id !== "essential";
    const next: TVConfig = { ...tv, wireConcealment };
    if (id === "complete" && !tv.hasMount) next.mountType = "fullMotion";
    return next;
  });
  return { ...state, tvs };
}

export function legacyTotalCentsForFormState(state: QuoteFormState): Cents {
  return toCents(calculateQuote(state).total);
}
