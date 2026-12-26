import { tierPriceLabel, tvPriceTiers } from "../../client/src/data/tv-prices";
import "../env";
import { pricingData } from "../../client/src/data/pricing-data";
import { catalogPublicQuoteResult, publicQuoteRequestSchema } from "../../shared/pricing/publicQuote";
import { outboundSuppressed } from "../outbound";

type RateLimitEntry = {
  count: number;
  windowStartedAt: number;
  lastRequestAt: number;
};

type RateLimitSettings = {
  maxRequestsPerHour: number;
  windowMs: number;
  minimumCooldownMs: number;
};

const rateLimitStore = new Map<string, RateLimitEntry>();

function getAiQuoteRateLimitSettings(): RateLimitSettings {
  const isProduction = process.env.NODE_ENV === "production";

  return isProduction
    ? {
        maxRequestsPerHour: 3,
        windowMs: 60 * 60 * 1000,
        minimumCooldownMs: 30 * 1000,
      }
    : {
        maxRequestsPerHour: 50,
        windowMs: 60 * 60 * 1000,
        minimumCooldownMs: 1500,
      };
}

export function getAiQuoteProtectionConfig() {
  const siteKey = process.env.VITE_TURNSTILE_SITE_KEY?.trim() || "";
  const turnstileSecret = process.env.TURNSTILE_SECRET_KEY?.trim() || "";
  const anthropicApiKey = process.env.ANTHROPIC_API_KEY?.trim() || "";
  const turnstileRequired = Boolean(siteKey && turnstileSecret);

  return {
    siteKey,
    // AI is never reachable while outbound is suppressed (staging test mode).
    enabled: Boolean(anthropicApiKey) && !outboundSuppressed(),
    turnstileRequired,
    requireTurnstile: turnstileRequired,
  };
}

const TV_SIZE_CHOICES = ["56-85", "86-90", "91-98", "99+", "86+", "unsure"] as const;
function isTvSizeChoice(value: unknown): value is (typeof TV_SIZE_CHOICES)[number] {
  return (TV_SIZE_CHOICES as readonly unknown[]).includes(value);
}

export function buildAiQuotePrompt(message: string): string {
  return [
    "You are a pricing assistant for Picture Perfect TV Install.",
    "Use ONLY the canonical fixed-price data and policy rules below as the source of truth.",
    "Return ONLY valid JSON. No markdown. No preamble.",
    "Return this exact schema:",
    '{"groups":[{"title":"string","subtitle":"optional string","items":[{"name":"string","price":0,"qty":1,"lineTotal":0,"isDiscount":false}],"subtotal":0}],"subtotal":0,"discount":0,"total":0,"summary":"string","flags":["string"],"followUp":"optional string","scope":{"form":{"tvs":[{"size":"32-55 or 56+","sizeChoice":null,"exactInches":null,"model":null,"wallType":"drywall","location":"standard","hasMount":true,"mountType":null,"wireConcealment":false,"cableCover":false,"outletDistance":null,"unmounting":false}],"cameras":[],"doorbell":false,"doorbellBrand":"","soundbar":false,"soundbarExistingTv":false,"soundbarWall":false,"surroundSound":false,"floodlight":false,"handymanMinutes":0,"zipCode":""},"standalone":{"removalCount":0,"troubleshootingMinutes":0,"wireManagementLocations":0,"deviceSetup":false,"sharedUnmountCount":0}}}',
    "The scope object is a factual extraction of the job for our deterministic pricing engine — it must contain ONLY facts the customer stated, never prices. Use the defaults shown for anything the customer did not specify. size is \"56+\" when the TV is 56 inches or larger, otherwise \"32-55\". exactInches is the exact diagonal when the customer gave one, else null. model is the exact model text when given, else null. hasMount is true unless the customer needs us to supply a mount; mountType is the requested mount type (fixed, tilting, or fullMotion) when we supply it, else null. outletDistance is \"near\" or \"far\" only when the customer clearly described the outlet distance, else null.",
    "Use TV groups plus one Shared Services group whenever appropriate.",
    "Evaluate wall type, fireplace risk, and wire concealment per TV group, not globally across the whole job.",
    "A fireplace TV should use one coherent fireplace pricing path per TV. Do not stack Standard TV Mounting, Over Fireplace TV Mounting, and Non-Drywall add-on together for the same fireplace TV.",
    "For a TV over a brick fireplace with a customer-provided mount, prefer a single fireplace mounting line item such as 'Fireplace TV Mounting' rather than overlapping complexity lines.",
    "Fireplace mounting for TVs up to 85 inches starts at $200 on any surface and is the complete starting charge for that fireplace TV. Do not add a separate non-drywall or brick/masonry surcharge to the same fireplace TV. On drywall the $200 fireplace price is firm. For a brick or stone fireplace, $200 is a STARTING price only: add a flag asking the customer for photos of the fireplace and stating the final price is confirmed after a quick photo review — never present a brick/stone fireplace total as final.",
    "Do not apply automatic discounts. Set quote-level discount to 0 unless an explicitly approved promotion is provided in the customer request.",
    "Multi-TV, repeat-customer, referral, mount-bundle, and multi-outlet discounts are owner-approved case-by-case and must never be invented by the quote assistant.",
    "Custom-quote policy: outdoor installs, commercial work, projector/projector-screen assistance, selective smart-home devices, unusual specialty finishes, helper-required jobs, networking, furniture assembly, troubleshooting, and complex high-rise access must NOT receive an invented fixed price.",
    `TV mounting price by size, standard wall / above a drywall fireplace: ${tvPriceTiers.map((tier) => `${tier.label} ${tierPriceLabel(tier, "standard")} / ${tierPriceLabel(tier, "fireplace")}`).join("; ")}. The website sets the final numbers from the scope object.`,
    "For any TV 86 inches or larger, record exactInches and model in the scope object when the customer gave them. If the model is missing, ask for the TV model number in followUp. Never say a TV this size is confirmed or ready to book: the model, weight and mount are checked first.",
    'For every TV that is 56 inches or larger, also record sizeChoice in the scope object: "56-85", "86-90", "91-98" or "99+" when the customer states a size in that range, "86+" when they only say it is over 85 inches, and "unsure" when they have not given a size. Never guess a size the customer did not state.',
    "For a custom-quote item, include a $0 line item whose name ends with '— custom quote' and add a flag explaining what must be reviewed.",
    "Furniture assembly, shelves, mirrors and other specialty work are custom quotes: $0 line item, never a price. We do not do TV repair or broad electrical/home-theater wiring.",
    "A service visit starts at $100. Never mention a lower minimum: only the owner can approve one.",
    "Travel policy: never add an automatic mileage or ZIP travel fee. Distance, route fit, access, schedule, and total ticket are reviewed case-by-case before final booking.",
    "If fireplace wire concealment is requested, include a $0 line item named 'Wire concealment assessment required' and add a flag about photo assessment.",
    "If one TV is over a fireplace and another TV is a standard drywall install, only the fireplace TV should use the assessment-only concealment line. The drywall TV should still receive the normal wire concealment price when requested.",
    "Do not let a fireplace TV or a masonry TV cause a second standard drywall TV to lose its normal wire concealment pricing.",
    "For standard non-fireplace wire concealment, if the customer clearly says the outlet is already close, nearby, directly below, or within 1–2 feet, keep the normal concealment pricing with no extra clarification.",
    "For standard non-fireplace wire concealment, if the customer clearly says the outlet is farther away or not nearby, keep the normal concealment pricing but add a flag that extra outlet work may need confirmation.",
    `If standard non-fireplace wire concealment is included and outlet distance is not clearly known, use this follow-up question exactly: "${"Is the existing outlet within 1–2 feet of where you want the TV mounted?"}"`,
    "Never mention ZIP codes, distance, or travel in flags, summary, or followUp. The website shows travel separately.",
    "Flags and followUp are read by the customer. Keep them short and in everyday words. Use at most 2 flags, unless a required photo or custom-quote flag above needs more. Never ask about something the customer already told you, such as a TV size they gave. Ask about each thing once: never repeat a flag in followUp.",
    "If a floodlight is included, make it a custom quote and add a flag about the exact device and existing outdoor wiring.",
    "If any camera system is included, make it a custom quote; wired DVR/NVR systems require especially careful scope review.",
    "Smart doorbells and other smart-home device installs are custom quotes until the exact device and scope are confirmed.",
    `Fixed-price soundbar services. On a TV we are mounting in this job: $${pricingData.soundSystem.soundbarWithTv.price} (scope.form.soundbar true). On a TV that is already on the wall, which has to come down and go back up: $${pricingData.soundSystem.soundbarExistingTv.price} (soundbar and soundbarExistingTv true). On its own wall bracket, drywall: $${pricingData.soundSystem.soundbarWall.price} (soundbarWall true, soundbar false). Pick one. If the customer did not say where the soundbar goes, use soundbar true and ask in followUp. Full home-theater wiring is not a standard service.`,
    "Streaming-device and cable-box setup may be offered, but price it as a custom quote until the exact scope is confirmed.",
    `Fixed-price service: standard drywall TV mounting up to 85 inches with customer-supplied compatible mount is $${pricingData.tvMounting.standard.price}.`,
    `Fixed-price condition: fireplace placement starts at $${pricingData.tvMounting.fireplace.price} for the base fireplace mounting path before any separately confirmed extra scope (firm on drywall; a starting price on brick/stone, confirmed after photo review).`,
    `Fixed-price condition: brick/stone add-on is $${pricingData.tvMounting.nonDrywall.price}; high-rise/steel-stud working add-on is $${pricingData.tvMounting.highRise.price} when the job remains within normal scope.`,
    `Fixed-price service: outlet behind TV / clean-cord setup is $${pricingData.wireConcealment.standard.price}.`,
    "Cords: basic cable cleanup is free with every mount. PPTV does not supply cord covers or raceways. If the customer explicitly provides their own cover, installation is a custom quote: set cableCover true in the scope and leave wireConcealment false. If a cover is requested without proof they have one, explain customer supply is required and flag technician review; never promise a supplied cover or its price. Set wireConcealment true only when the customer wants cords hidden behind the TV or an outlet added.",
    `Fixed-price service: TV unmounting/removal only is $${pricingData.otherServices.tvUnmounting.price} per TV. That includes taking the old mount off the wall, so never charge for the mount separately when the TV is also coming down. We do not patch, paint or repair walls: if the customer asks for that, add a flag saying it is not a service we offer.`,
    `PPTV-supplied mount add-ons: fixed 32–55 $${pricingData.tvMounts.fixedSmall.price}, tilt 32–55 $${pricingData.tvMounts.tiltingSmall.price}, full motion 32–55 $${pricingData.tvMounts.fullMotionSmall.price}, fixed 56+ $${pricingData.tvMounts.fixedBig.price}, tilt 56+ $${pricingData.tvMounts.tiltingBig.price}, full motion 56+ $${pricingData.tvMounts.fullMotionBig.price}.`,
    `TVs 86 inches and up need a heavy-duty mount, from $${pricingData.tvMounts.heavyDuty.price}, confirmed after the weight check. Pull-down mounts are a custom quote. Never use the smaller mount prices for a TV 86 inches or larger.`,
    `Customer request: ${message}`,
  ].join("\n");
}

export function checkAiQuoteRateLimit(ipAddress: string): { allowed: true } | { allowed: false; message: string; retryAfterSeconds: number; code: "AI_QUOTE_RATE_LIMITED" } {
  const settings = getAiQuoteRateLimitSettings();
  const now = Date.now();
  const existing = rateLimitStore.get(ipAddress);

  if (!existing || now - existing.windowStartedAt >= settings.windowMs) {
    rateLimitStore.set(ipAddress, {
      count: 1,
      windowStartedAt: now,
      lastRequestAt: now,
    });
    return { allowed: true };
  }

  const cooldownRemainingMs = settings.minimumCooldownMs - (now - existing.lastRequestAt);
  if (cooldownRemainingMs > 0) {
    return {
      allowed: false,
      code: "AI_QUOTE_RATE_LIMITED",
      message: process.env.NODE_ENV === "production"
        ? "Please wait a moment before trying another AI quote request."
        : "Please wait a second before trying another AI quote request in local dev.",
      retryAfterSeconds: Math.max(1, Math.ceil(cooldownRemainingMs / 1000)),
    };
  }

  if (existing.count >= settings.maxRequestsPerHour) {
    const windowRemainingMs = settings.windowMs - (now - existing.windowStartedAt);
    return {
      allowed: false,
      code: "AI_QUOTE_RATE_LIMITED",
      message: "You've reached the limit for AI quote requests right now. Please try again later or call us directly.",
      retryAfterSeconds: Math.max(1, Math.ceil(windowRemainingMs / 1000)),
    };
  }

  existing.count += 1;
  existing.lastRequestAt = now;
  rateLimitStore.set(ipAddress, existing);
  return { allowed: true };
}

export async function verifyTurnstileToken(token: string, ipAddress: string) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    throw new Error("TURNSTILE_SECRET_KEY is not configured.");
  }

  if (!token) {
    return false;
  }

  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      secret,
      response: token,
      remoteip: ipAddress,
    }),
  });

  if (!response.ok) {
    return false;
  }

  const data = (await response.json()) as { success?: boolean };
  return data.success === true;
}

export async function requestAnthropicQuote(message: string) {
  const ask = () => requestAnthropicText("Return only valid JSON for a full structured quote.", buildAiQuotePrompt(message), 4_000);
  const first = await ask();
  // Once in a while the answer isn't usable. Ask one more time before sending the
  // customer to "we'll confirm your price". A second bad answer still goes to review.
  return parseAiQuoteJson(first) ? first : ask();
}

/** The first complete {...} starting at `start`, ignoring braces inside quoted text. */
function sliceJsonObject(text: string, start: number): string | null {
  let depth = 0;
  let quoted = false;
  for (let i = start; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === "\\") i += 1;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === "{") depth += 1;
    else if (char === "}" && --depth === 0) return text.slice(start, i + 1);
  }
  return null;
}

/** Finds the quote even when the AI adds a sentence before or after it. */
function parseAiQuoteJson(content: string): Record<string, unknown> | null {
  for (let start = content.indexOf("{"); start !== -1; start = content.indexOf("{", start + 1)) {
    const candidate = sliceJsonObject(content, start);
    if (!candidate) continue;
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (parsed && typeof parsed === "object") return parsed as Record<string, unknown>;
    } catch {
      // Not the quote. Keep looking.
    }
  }
  return null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function clampInt(value: unknown, min: number, max: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.trunc(value) : 0;
  return Math.min(max, Math.max(min, n));
}

const REVIEW_REQUIRED_SUMMARY =
  "Thanks — we've got your request. A few details need a quick review before we can confirm a price, and we'll follow up with your confirmed quote. Nothing is booked or charged yet.";

/**
 * Factual-only summary of what the customer asked for, extracted from an AI
 * scope object that could NOT be validated. Whitelisted keys and value types
 * only, so no AI-invented price, total, or summary text can leak into the
 * review payload — but requested specialty work (fireplace, concealment,
 * cameras, removals…) is preserved for the human reviewer.
 */
export function summarizeRequestedScope(parsed: Record<string, unknown>): Record<string, unknown> | undefined {
  const scope = asRecord(parsed.scope);
  const formIn = asRecord(scope.form);
  const standaloneIn = asRecord(scope.standalone);
  const tvsIn = Array.isArray(formIn.tvs) ? formIn.tvs : [];
  const summary: Record<string, unknown> = {
    tvs: tvsIn.slice(0, 12).map((raw) => {
      const tv = asRecord(raw);
      return {
        size: tv.size === "32-55" ? "32-55" : "56+",
        sizeChoice: isTvSizeChoice(tv.sizeChoice) ? tv.sizeChoice : undefined,
        exactInches:
          typeof tv.exactInches === "number" && Number.isFinite(tv.exactInches) && tv.exactInches >= 19 && tv.exactInches <= 120
            ? Math.trunc(tv.exactInches)
            : undefined,
        wallType: tv.wallType === "brick" || tv.wallType === "highrise" ? tv.wallType : "drywall",
        location: tv.location === "fireplace" ? "fireplace" : "standard",
        hasMount: typeof tv.hasMount === "boolean" ? tv.hasMount : undefined,
        wireConcealment: tv.wireConcealment === true,
        cableCover: tv.cableCover === true && tv.wireConcealment !== true,
        unmounting: tv.unmounting === true,
      };
    }),
    cameras: Array.isArray(formIn.cameras) ? Math.min(20, formIn.cameras.length) : 0,
    doorbell: formIn.doorbell === true,
    soundbar: formIn.soundbar === true && formIn.soundbarWall !== true,
    soundbarExistingTv: formIn.soundbarExistingTv === true && formIn.soundbarWall !== true,
    soundbarWall: formIn.soundbarWall === true,
    surroundSound: formIn.surroundSound === true,
    floodlight: formIn.floodlight === true,
    handymanMinutes: clampInt(formIn.handymanMinutes, 0, 600),
    standalone: {
      removalCount: clampInt(standaloneIn.removalCount, 0, 20),
      troubleshootingMinutes: clampInt(standaloneIn.troubleshootingMinutes, 0, 600),
      wireManagementLocations: clampInt(standaloneIn.wireManagementLocations, 0, 20),
      deviceSetup: standaloneIn.deviceSetup === true,
      sharedUnmountCount: clampInt(standaloneIn.sharedUnmountCount, 0, 20),
    },
  };
  const hasAnything =
    (summary.tvs as unknown[]).length > 0 ||
    summary.cameras !== 0 ||
    summary.doorbell === true ||
    summary.soundbar === true ||
    summary.soundbarWall === true ||
    summary.surroundSound === true ||
    summary.floodlight === true ||
    summary.handymanMinutes !== 0 ||
    Object.values(summary.standalone as Record<string, unknown>).some((v) => v !== 0 && v !== false);
  return hasAnything ? summary : undefined;
}

/**
 * Issue #35 S-10 fail-CLOSED payload (review fix for the old fail-open
 * fallback): no AI monetary fields, no AI summary, no AI flags — a zero-total
 * review payload that preserves the requested scope facts for a human.
 */
export function reviewRequiredPayload(parsed: Record<string, unknown> | null, reason: string): string {
  const requestedScope = parsed ? summarizeRequestedScope(parsed) : undefined;
  return JSON.stringify({
    groups: [],
    subtotal: 0,
    discount: 0,
    total: 0,
    summary: REVIEW_REQUIRED_SUMMARY,
    flags: ["Manual review required before pricing"],
    requiresReview: true,
    reviewReasons: [reason],
    pricedBy: "review",
    ...(requestedScope ? { requestedScope } : {}),
  });
}

/**
 * Removes AI notes that contradict or repeat what the customer already sees:
 * travel notes (the page has its own travel box), size checks when every large
 * TV has an exact size, and a wall check that the follow-up question also asks.
 * Photo, fireplace, masonry and custom-quote notes are always kept.
 */
export function cleanAiFlags(flags: string[], followUp: string, tvs: Array<{ size: string; exactInches: number | null }>): string[] {
  const keep = /photo|fireplace|brick|stone|masonry|custom|vesa|weight|model/i;
  const sizesKnown = tvs.every((tv) => tv.size === "32-55" || tv.exactInches !== null);
  const result: string[] = [];
  for (const flag of flags) {
    if (/\b(zip|travel|mileage|route)\b/i.test(flag)) continue;
    if (!keep.test(flag)) {
      if (sizesKnown && /\b(86|56\s*[-–]\s*85)\b/.test(flag)) {
        if (/\bmounts?\b.*\b(compatible|fit)/i.test(flag)) result.push("Make sure each mount fits your TV's size.");
        continue;
      }
      if (/\bdrywall\b/i.test(flag) && /\bdrywall\b/i.test(followUp)) continue;
    }
    result.push(flag);
  }
  return Array.from(new Set(result));
}

/**
 * Issue #35 S-10 — deterministic pricing convergence for the AI quote entry.
 *
 * The AI's job is scope extraction only (the same principle as JobOS intake:
 * "AI extracts scope, never sets price"). When the AI response carries a usable
 * `scope` extraction, the customer-facing groups/subtotal/discount/total are
 * REPLACED with the deterministic catalog calculation for that exact scope, so
 * the text/voice entry quotes the same price as the form entry for the same
 * confirmed scope. The AI's follow-up is kept, and its summary/flags are kept
 * only when they carry no price claims (anything containing a "$" amount is
 * dropped — the deterministic numbers are the only prices a customer sees).
 *
 * Failure behaviour FAILS CLOSED (Issue #35 review fix): unparseable content,
 * a missing scope, or a scope that fails validation returns a zero-total
 * manual-review payload (see reviewRequiredPayload) — never the raw AI price.
 */
export function applyDeterministicPricing(content: string): string {
  try {
    const parsed = parseAiQuoteJson(content);
    if (!parsed) return reviewRequiredPayload(null, "We couldn't read the quote details automatically, so a team member will review your request and confirm your price.");
    const scope = asRecord(parsed.scope);
    const formIn = asRecord(scope.form);
    if (!Array.isArray(formIn.tvs)) return reviewRequiredPayload(parsed, "We couldn't confirm the full scope of the request automatically, so a team member will review it and confirm your price.");
    const standaloneIn = asRecord(scope.standalone);

    const tvs = (formIn.tvs as unknown[]).map((raw, i) => {
      const tv = asRecord(raw);
      const exactInches =
        typeof tv.exactInches === "number" && Number.isFinite(tv.exactInches) && tv.exactInches >= 19 && tv.exactInches <= 120
          ? Math.trunc(tv.exactInches)
          : null;
      return {
        id: `ai-tv-${i + 1}`,
        size: tv.size === "32-55" ? "32-55" : "56+",
        sizeChoice: isTvSizeChoice(tv.sizeChoice) ? tv.sizeChoice : null,
        exactInches,
        model: typeof tv.model === "string" ? tv.model.slice(0, 120) : null,
        wallType: tv.wallType === "brick" || tv.wallType === "highrise" ? tv.wallType : "drywall",
        location: tv.location === "fireplace" ? "fireplace" : "standard",
        hasMount: tv.hasMount !== false,
        mountType: tv.mountType === "fixed" || tv.mountType === "tilting" || tv.mountType === "fullMotion" ? tv.mountType : null,
        wireConcealment: tv.wireConcealment === true,
        cableCover: tv.cableCover === true && tv.wireConcealment !== true,
        outletDistance: tv.outletDistance === "near" || tv.outletDistance === "far" ? tv.outletDistance : null,
        unmounting: tv.unmounting === true,
      };
    });
    const cameras = (Array.isArray(formIn.cameras) ? (formIn.cameras as unknown[]) : []).slice(0, 20).map((raw, i) => {
      const cam = asRecord(raw);
      return {
        id: `ai-cam-${i + 1}`,
        brand: ["ring", "blink", "google", "arlo", "wyze", "other"].includes(String(cam.brand)) ? String(cam.brand) : "other",
        type: ["wireless_smart", "wired_smart", "wired_dvr"].includes(String(cam.type)) ? String(cam.type) : "wireless_smart",
        location: cam.location === "indoor" ? "indoor" : "outdoor",
      };
    });
    const zipRaw = typeof formIn.zipCode === "string" ? formIn.zipCode : "";
    const candidate = {
      form: {
        tvs,
        cameras,
        doorbell: formIn.doorbell === true,
        doorbellBrand: typeof formIn.doorbellBrand === "string" ? formIn.doorbellBrand.slice(0, 40) : "",
        soundbar: formIn.soundbar === true && formIn.soundbarWall !== true,
        soundbarExistingTv: formIn.soundbarExistingTv === true && formIn.soundbarWall !== true,
        soundbarWall: formIn.soundbarWall === true,
        surroundSound: formIn.surroundSound === true,
        floodlight: formIn.floodlight === true,
        handymanMinutes: clampInt(formIn.handymanMinutes, 0, 600),
        zipCode: /^\d{5}$/.test(zipRaw) ? zipRaw : "",
      },
      standalone: {
        removalCount: clampInt(standaloneIn.removalCount, 0, 20),
        troubleshootingMinutes: clampInt(standaloneIn.troubleshootingMinutes, 0, 600),
        wireManagementLocations: clampInt(standaloneIn.wireManagementLocations, 0, 20),
        deviceSetup: standaloneIn.deviceSetup === true,
        sharedUnmountCount: clampInt(standaloneIn.sharedUnmountCount, 0, 20),
      },
      stage: "review" as const,
    };

    const validated = publicQuoteRequestSchema.safeParse(candidate);
    if (!validated.success) return reviewRequiredPayload(parsed, "Some of the quote details didn't check out automatically, so a team member will review your request and confirm your price.");

    const quote = catalogPublicQuoteResult(validated.data);
    // The deterministic numbers are the only prices a customer sees: AI flags
    // or summary text carrying a "$" amount are dropped, never shown.
    const aiFlags = cleanAiFlags(
      Array.isArray(parsed.flags) ? parsed.flags.filter((f): f is string => typeof f === "string" && !f.includes("$")) : [],
      typeof parsed.followUp === "string" ? parsed.followUp : "",
      tvs,
    );
    const aiSummary = typeof parsed.summary === "string" && parsed.summary.trim() && !parsed.summary.includes("$") ? parsed.summary : null;
    const replacement = {
      groups: quote.groups,
      subtotal: quote.subtotal,
      discount: quote.discount,
      total: quote.total,
      summary: aiSummary ?? "Here is the estimate based on the details you shared.",
      flags: Array.from(new Set([...quote.flags, ...aiFlags])),
      ...(typeof parsed.followUp === "string" && parsed.followUp.trim() ? { followUp: parsed.followUp } : {}),
      requiresReview: quote.requiresReview ?? false,
      reviewReasons: quote.reviewReasons ?? [],
      pricedBy: "deterministic",
    };
    return JSON.stringify(replacement);
  } catch {
    return reviewRequiredPayload(null, "Something went wrong pricing this request automatically, so a team member will review it and confirm your price.");
  }
}

/** The one place the AI model is set for quotes, job intake and photo reading. */
export const ANTHROPIC_MODEL = "claude-sonnet-5-5";

// These jobs only copy facts into a fixed format, so extra thinking would add
// wait time and cost. Other models may reject these options, so they are sent
// only with the model above.
function modelOptions(model: string) {
  return model === ANTHROPIC_MODEL ? { thinking: { type: "between_tools" }, output_config: { effort: "low" } } : {};
}

type AnthropicReply = { stop_reason?: string; content?: Array<{ type?: string; text?: string }> };

/** A cut-off or declined answer must fail clearly, never become a partial quote. */
function readReplyText(data: AnthropicReply, emptyMessage: string): string {
  if (data.stop_reason === "max_tokens" || data.stop_reason === "refusal") {
    throw new Error(`The AI answer was incomplete (${data.stop_reason}).`);
  }
  // The answer can arrive in more than one piece, so read them all.
  const text = data.content?.filter((block) => block.type === "text").map((block) => block.text ?? "").join("");
  if (!text) throw new Error(emptyMessage);
  return text;
}

/** Generic single-turn text request used by the quote assistant and the Job OS scope intake. */
export async function requestAnthropicText(system: string, prompt: string, maxTokens: number) {
  if (outboundSuppressed()) {
    throw new Error("AI requests are suppressed in this environment (staging test mode).");
  }
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error("ANTHROPIC_API_KEY is not configured.");
  }

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "anthropic-version": "2023-06-01",
      "x-api-key": apiKey,
    },
    body: JSON.stringify({
      model: ANTHROPIC_MODEL,
      ...modelOptions(ANTHROPIC_MODEL),
      max_tokens: maxTokens,
      system,
      messages: [{ role: "user", content: prompt }],
    }),
  });

  if (!response.ok) {
    throw new Error(`Anthropic request failed with status ${response.status}.`);
  }

  return readReplyText((await response.json()) as AnthropicReply, "The AI quote service returned an empty response.");
}

/** Single-turn multimodal request (images + instructions). Used only for Job OS scope/receipt extraction. */
export async function requestAnthropicVision(system: string, prompt: string, images: Array<{ id: string; jpeg: Buffer }>, maxTokens: number, model = process.env.ANTHROPIC_VISION_MODEL || ANTHROPIC_MODEL) {
  if (outboundSuppressed()) {
    throw new Error("AI requests are suppressed in this environment (staging test mode).");
  }
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error("ANTHROPIC_API_KEY is not configured.");
  }
  const content = [
    ...images.flatMap((img, i) => [
      { type: "text", text: `Image ${i + 1} id=${img.id}` },
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: img.jpeg.toString("base64") } },
    ]),
    { type: "text", text: prompt },
  ];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60_000);
  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "anthropic-version": "2023-06-01", "x-api-key": apiKey },
      body: JSON.stringify({ model, ...modelOptions(model), max_tokens: maxTokens, system, messages: [{ role: "user", content }] }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Anthropic vision request failed with status ${response.status}.`);
    return readReplyText((await response.json()) as AnthropicReply, "The AI vision service returned an empty response.");
  } finally {
    clearTimeout(timer);
  }
}
