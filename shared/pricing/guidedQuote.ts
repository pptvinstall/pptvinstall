import { z } from "zod";
import { buildPhotoEstimate, estimateTvSchema, MAX_ESTIMATE_TVS, type EstimateTv } from "./photoEstimate";
import { createDefaultQuoteFormState, createDefaultTVConfig, type QuoteFormState } from "../../client/src/lib/quote-calculator";

export const guidedQuoteSchema = z.object({
  zipCode: z.string().regex(/^\d{5}$/),
  tvs: z.array(estimateTvSchema).min(1).max(MAX_ESTIMATE_TVS),
}).strict();
export type GuidedQuoteInput = z.infer<typeof guidedQuoteSchema>;
export type GuidedIntent = "new" | "status" | "payment" | "receipt" | "unknown";
export function recognizeGuidedIntent(text: string): GuidedIntent {
  const value = text.toLowerCase().slice(0, 180);
  // This is a menu shortcut, not a pricing or job-fact inference engine.
  if (/\b(receipt|invoice)\b/.test(value)) return "receipt";
  if (/\b(pay|payment|venmo|zelle|apple pay|cash)\b/.test(value)) return "payment";
  if (/\b(status|appointment|booked|confirmation|confirm|reschedule)\b/.test(value)) return "status";
  if (/\b(tv|television|mount|mounted|mounting|hang|install)\b/.test(value)) return "new";
  return "unknown";
}
export const guidedQuestions = [
  { key:"size", question:"What size is the TV?", options:[["32-55","32–55 inches"],["56-85","56–85 inches"],["86-90","86–90 inches"],["91-98","91–98 inches"],["99+","99 inches or larger"],["unknown","Not sure"]] },
  { key:"location", question:"Where will the TV go?", options:[["standard","Standard wall"],["fireplace","Above a fireplace"],["unknown","Not sure"]] },
  { key:"wall", question:"What is the wall made of?", options:[["drywall","Drywall"],["brick","Brick or stone"],["highrise","Steel studs / high-rise"],["unknown","Not sure"]] },
  { key:"mount", question:"Which mount do you need?", options:[["customer","I have a compatible mount"],["fixed","Fixed / stays flat"],["tilting","Tilt / angle down"],["fullMotion","Full-motion / swivel"],["unknown","Not sure"]] },
  { key:"wires", question:"Would you like wires hidden?", options:[["visible","No wire hiding"],["outlet-near","New outlet; existing outlet within 1–2 feet"],["outlet-far","New outlet; existing outlet farther away"],["outlet-unknown","New outlet; distance unknown"],["cover","I already have a cord cover (review)"],["unknown","Not sure"]] },
  { key:"removal", question:"Should we take an old TV down first?", options:[["yes","Yes"],["no","No"],["unknown","Not sure"]] },
] as const;

export function guidedScopeSummary(input: GuidedQuoteInput): string {
  return input.tvs.map((tv, i) => "TV " + (i+1) + ": " + guidedQuestions.map(q =>
    q.key==="size"&&tv.exactInches ? tv.exactInches+" inches" : q.options.find(([value]) => value === tv[q.key])?.[1] ?? "Not sure").join("; ")).join("\n").slice(0,1500);
}

// Strict public estimate projection. No private economics or payment records
// are sourced, calculated, or serialized by this endpoint.
export function buildGuidedEstimate(input: GuidedQuoteInput) {
  const result = buildPhotoEstimate(input.tvs, input.zipCode);
  const canReviewBooking = !result.partial && input.tvs.every(tv => Object.values(tv).every(value => value !== "unknown"));
  return {
    lines: result.lines.map(line => ({label:line.label, quantity:line.quantity, unitPrice:line.unitPrice, subtotal:line.subtotal})),
    pricedSubtotal: result.pricedSubtotal,
    partial: result.partial,
    caveats: result.caveats,
    canReviewBooking,
  };
}

/** Transfer only fully declared facts; never convert an unknown into a booking default. */
export function guidedBookingForm(input: GuidedQuoteInput): QuoteFormState | null {
  if (!buildGuidedEstimate(input).canReviewBooking) return null;
  const tvs = input.tvs.map((tv: EstimateTv, i) => ({
    ...createDefaultTVConfig(), id: "guided-tv-" + (i+1),
    size: (tv.size === "32-55" ? "32-55" : "56+") as "32-55" | "56+",
    sizeChoice: tv.size === "32-55" || tv.size === "unknown" ? null : tv.size,
    exactInches: tv.exactInches ?? null,
    location: tv.location === "fireplace" ? "fireplace" as const : "standard" as const,
    wallType: tv.wall === "brick" || tv.wall === "highrise" ? tv.wall : "drywall" as const,
    hasMount: tv.mount === "customer",
    mountType: tv.mount === "fixed" || tv.mount === "tilting" || tv.mount === "fullMotion" ? tv.mount : null,
    wireConcealment: tv.wires.startsWith("outlet"),
    outletDistance: tv.wires === "outlet-near" ? "near" as const : tv.wires === "outlet-far" ? "far" as const : null,
    cableCover: tv.wires === "cover",
    unmounting: tv.removal === "yes",
  }));
  return { ...createDefaultQuoteFormState(), zipCode: input.zipCode, tvs };
}
