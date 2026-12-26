import { z } from "zod";
import { calculateQuote, createDefaultQuoteFormState, createDefaultTVConfig } from "../../client/src/lib/quote-calculator";
import type { TVConfig } from "../../client/src/lib/quote-calculator";

export const MAX_ESTIMATE_TVS = 8;
export const estimateTvSchema = z.object({
  size: z.enum(["32-55", "56-85", "86-90", "91-98", "99+", "unknown"]),
  exactInches: z.number().int().min(32).max(120).optional(),
  location: z.enum(["standard", "fireplace", "unknown"]),
  wall: z.enum(["drywall", "brick", "highrise", "unknown"]),
  mount: z.enum(["customer", "fixed", "tilting", "fullMotion", "unknown"]),
  wires: z.enum(["visible", "outlet-near", "outlet-far", "outlet-unknown", "cover", "unknown"]),
  removal: z.enum(["yes", "no", "unknown"]),
}).strict().superRefine((tv,ctx)=>{
  if(tv.exactInches===undefined)return;
  const n=tv.exactInches;
  const band=n<=55?"32-55":n<=85?"56-85":n<=90?"86-90":n<=98?"91-98":"99+";
  if(tv.size!==band)ctx.addIssue({code:z.ZodIssueCode.custom,path:["exactInches"],message:"Exact size and size band must agree."});
});
export type EstimateTv = z.infer<typeof estimateTvSchema>;
export const emptyEstimateTv = (): EstimateTv => ({ size: "unknown", location: "unknown", wall: "unknown", mount: "unknown", wires: "unknown", removal: "unknown" });

function validEmail(email: string) {
  // One plain address only: no display names, lists, header control characters.
  return email.length <= 254 && /^[A-Za-z0-9.!#$%&'*+/=?^_\x60{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*\.)+[A-Za-z]{2,63}$/.test(email);
}
export const emailEstimateSchema = z.object({
  email: z.string().trim().refine(validEmail),
  consent: z.literal(true),
  tvs: z.array(estimateTvSchema).min(1).max(MAX_ESTIMATE_TVS),
}).strict();
export type EmailEstimateRequest = z.infer<typeof emailEstimateSchema>;

export interface EstimateLine { label: string; quantity: number; unitPrice: number | null; subtotal: number | null }
export interface PhotoEstimate { lines: EstimateLine[]; pricedSubtotal: number; caveats: string[]; partial: boolean }

export function buildPhotoEstimate(tvs: EstimateTv[], zipCode: string): PhotoEstimate {
  const lines: EstimateLine[] = [];
  const caveats: string[] = [];
  let partial = false;
  const pending = (label: string) => { partial = true; lines.push({ label, quantity: 1, unitPrice: null, subtotal: null }); };

  tvs.forEach((tv, index) => {
    const prefix = "TV " + (index + 1) + " - ";
    // No mounting price can be inferred if size or placement is unknown.
    // A known removal can still be priced by the existing calculator.
    if (tv.size === "unknown" || tv.location === "unknown") {
      pending(prefix + "Mounting size and placement to confirm");
      if (tv.mount !== "customer") pending(prefix + "Mount supply/fit to confirm");
      if (tv.wires !== "visible") pending(prefix + "Wire routing to confirm");
      if (tv.removal === "yes") {
        const defaultTv = createDefaultTVConfig();
        const quote = calculateQuote({ ...createDefaultQuoteFormState(), tvs: [{ ...defaultTv, size: "56+", sizeChoice: "unsure", unmounting: true }], zipCode });
        for (const item of quote.groups[0]?.items ?? []) if (item.lineTotal > 0) lines.push({ label: prefix + item.name, quantity: item.qty ?? 1, unitPrice: item.price, subtotal: item.lineTotal });
      } else if (tv.removal === "unknown") pending(prefix + "Existing TV removal to confirm");
      return;
    }

    const mountKnown = tv.mount !== "unknown";
    const location = tv.location;
    const config: TVConfig = {
      ...createDefaultTVConfig(),
      size: tv.size === "32-55" ? "32-55" : "56+",
      sizeChoice: tv.size === "32-55" ? null : tv.size,
      exactInches: tv.exactInches ?? null,
      location,
      wallType: tv.wall === "unknown" ? "drywall" : tv.wall,
      hasMount: !mountKnown || tv.mount === "customer",
      mountType: tv.mount === "fixed" || tv.mount === "tilting" || tv.mount === "fullMotion" ? tv.mount : null,
      wireConcealment: tv.wires.startsWith("outlet"),
      outletDistance: tv.wires === "outlet-near" ? "near" : tv.wires === "outlet-far" ? "far" : null,
      cableCover: tv.wires === "cover",
      unmounting: tv.removal === "yes",
    };
    const quote = calculateQuote({ ...createDefaultQuoteFormState(), tvs: [config], zipCode });
    for (const item of quote.groups[0]?.items ?? []) {
      const label = prefix + item.name + (tv.wall === "unknown" && /mounting/i.test(item.name) ? " (drywall starting assumption)" : "");
      if (item.lineTotal === 0) pending(label);
      else lines.push({ label, quantity: item.qty ?? 1, unitPrice: item.price, subtotal: item.lineTotal });
    }
    if (tv.wall === "unknown") { pending(prefix + "Wall material / mounting conditions to confirm"); caveats.push(prefix + "Mounting estimate assumes drywall; brick, stone or steel may change the price."); }
    if (!mountKnown) pending(prefix + "Mount type / supplied mount to confirm");
    if (tv.wires === "unknown") pending(prefix + "Wire concealment to confirm");
    if (tv.removal === "unknown") pending(prefix + "Existing TV removal to confirm");
    if (quote.requiresReview || quote.flags.length) partial = true;
    if (quote.requiresReview) caveats.push(...(quote.reviewReasons ?? []).map(reason => reason.replace(/^TV 1:/, "TV " + (index + 1) + ":")));
    caveats.push(...quote.flags.map(reason => reason.replace(/TV 1\b/g, "TV " + (index + 1))));
  });
  return { lines, pricedSubtotal: lines.reduce((sum, line) => sum + (line.subtotal ?? 0), 0), partial, caveats: Array.from(new Set(caveats)) };
}
