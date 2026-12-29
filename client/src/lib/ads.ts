// Ad conversion tracking for Google Ads and Meta (Facebook/Instagram).
//
// Nothing loads until the owner adds account IDs in Render (Environment tab) and
// the site rebuilds. With no IDs, every function here does nothing.
//
//   VITE_GOOGLE_ADS_ID              Google Ads tag ID, like AW-123456789
//   VITE_GOOGLE_ADS_BOOKING_LABEL   conversion label for "Booking completed"
//   VITE_GOOGLE_ADS_CALL_LABEL      conversion label for "Call or text tapped"
//   VITE_GOOGLE_ADS_LEAD_LABEL      conversion label for "Contact form sent"
//   VITE_META_PIXEL_ID              Meta pixel ID (numbers only)
//
// What counts as a conversion:
//   booking_submitted (saved and verified) -> Google "booking" + Meta "Schedule"
//   phone_clicked / text_clicked           -> Google "call"    + Meta "Contact"
//   contact_form_submitted                 -> Google "lead"    + Meta "Lead"
//
// Form contents (names, phones, emails, addresses) are never sent to either platform.

import { ensureGtag } from "./gtag";

type Payload = Record<string, unknown>;
type Fbq = ((...args: unknown[]) => void) & { queue?: unknown[]; loaded?: boolean; version?: string; push?: unknown; callMethod?: (...args: unknown[]) => void };

declare global {
  interface Window {
    fbq?: Fbq;
    _fbq?: Fbq;
  }
}

function clean(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

// Vite statically replaces only these explicitly public identifiers. Never read the
// whole env map: doing so can bundle unrelated VITE_* values. In Node tests, Vite
// has not supplied these properties, so the guarded read safely returns empty IDs.
function readPublicAdsEnv():Record<string,unknown> {
  try {
    return {
      VITE_GOOGLE_ADS_ID: import.meta.env.VITE_GOOGLE_ADS_ID,
      VITE_GOOGLE_ADS_BOOKING_LABEL: import.meta.env.VITE_GOOGLE_ADS_BOOKING_LABEL,
      VITE_GOOGLE_ADS_CALL_LABEL: import.meta.env.VITE_GOOGLE_ADS_CALL_LABEL,
      VITE_GOOGLE_ADS_LEAD_LABEL: import.meta.env.VITE_GOOGLE_ADS_LEAD_LABEL,
      VITE_META_PIXEL_ID: import.meta.env.VITE_META_PIXEL_ID,
    };
  } catch { return {}; }
}
const env=readPublicAdsEnv();
export const adsConfig = {
  googleAdsId: /^AW-\d+$/.test(clean(env.VITE_GOOGLE_ADS_ID)) ? clean(env.VITE_GOOGLE_ADS_ID) : "",
  bookingLabel: clean(env.VITE_GOOGLE_ADS_BOOKING_LABEL),
  callLabel: clean(env.VITE_GOOGLE_ADS_CALL_LABEL),
  leadLabel: clean(env.VITE_GOOGLE_ADS_LEAD_LABEL),
  metaPixelId: /^\d+$/.test(clean(env.VITE_META_PIXEL_ID)) ? clean(env.VITE_META_PIXEL_ID) : "",
};

/** Which ad platform event each site event becomes. Exported for tests. */
export const CONVERSION_MAP: Record<string, { google: "booking" | "call" | "lead"; meta: string }> = {
  booking_submitted: { google: "booking", meta: "Schedule" },
  phone_clicked: { google: "call", meta: "Contact" },
  text_clicked: { google: "call", meta: "Contact" },
  contact_form_submitted: { google: "lead", meta: "Lead" },
};

let started = false;

function loadMetaPixel(id: string) {
  if (window.fbq) return;
  const fbq: Fbq = function (...args: unknown[]) {
    if (fbq.callMethod) fbq.callMethod(...args);
    else fbq.queue!.push(args);
  } as Fbq;
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = "2.0";
  fbq.queue = [];
  window.fbq = fbq;
  window._fbq = fbq;
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.appendChild(script);
  // Don't let Meta read buttons or page text on its own; we send the events we choose.
  fbq("set", "autoConfig", false, id);
  fbq("init", id);
}

/** Tap tracking for every call and text link on the site, wherever it is. */
function trackContactTaps(onTap: (name: string, payload: Payload) => void) {
  document.addEventListener("click", (event) => {
    const target = event.target as Element | null;
    const link = target?.closest?.('a[href^="tel:"], a[href^="sms:"]') as HTMLAnchorElement | null;
    if (!link) return;
    const isCall = link.getAttribute("href")!.startsWith("tel:");
    onTap(isCall ? "phone_clicked" : "text_clicked", { page: window.location.pathname });
  }, { capture: true });
}

/** Starts ad tracking once. `onTap` is the site's own event tracker. */
export function startAds(onTap: (name: string, payload: Payload) => void) {
  if (started || typeof window === "undefined") return;
  started = true;
  trackContactTaps(onTap);
  if (adsConfig.googleAdsId) {
    ensureGtag(adsConfig.googleAdsId);
    window.gtag!("config", adsConfig.googleAdsId, { send_page_view: false });
  }
  if (adsConfig.metaPixelId) loadMetaPixel(adsConfig.metaPixelId);
}

export function adsPageView(path: string) {
  if (typeof window === "undefined") return;
  if (adsConfig.googleAdsId && window.gtag) {
    window.gtag("event", "page_view", { send_to: adsConfig.googleAdsId, page_path: path });
  }
  if (adsConfig.metaPixelId && window.fbq) window.fbq("track", "PageView");
}

/** Sends the matching ad conversion for a site event, if there is one. */
export function adsConversion(name: string, payload: Payload = {}) {
  const match = CONVERSION_MAP[name];
  if (!match || typeof window === "undefined") return;

  const label = match.google === "booking" ? adsConfig.bookingLabel
    : match.google === "call" ? adsConfig.callLabel
    : adsConfig.leadLabel;
  if (adsConfig.googleAdsId && label && window.gtag) {
    const reference = clean(payload.reference);
    window.gtag("event", "conversion", {
      send_to: `${adsConfig.googleAdsId}/${label}`,
      ...(reference ? { transaction_id: reference } : {}),
    });
  }
  if (adsConfig.metaPixelId && window.fbq) {
    const reference = clean(payload.reference);
    window.fbq("track", match.meta, {}, reference ? { eventID: `${name}-${reference}` } : undefined);
  }
}
