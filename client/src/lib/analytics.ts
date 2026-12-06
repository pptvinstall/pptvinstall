import { adsConversion, adsPageView, startAds } from "./ads";
import { ensureGtag } from "./gtag";

type AnalyticsPayload = Record<string, unknown>;

declare global {
  interface Window {
    __pptvAnalyticsEvents__?: Array<{
      name: string;
      payload: AnalyticsPayload;
      timestamp: string;
    }>;
  }
}

// ── Google Analytics 4 (optional: set VITE_GA_MEASUREMENT_ID) ────────────────

const GA_ID = import.meta.env.VITE_GA_MEASUREMENT_ID as string | undefined;

function bootstrapGA4() {
  if (!GA_ID || typeof window === "undefined") return;
  ensureGtag(GA_ID);
  window.gtag!("config", GA_ID, { send_page_view: false });
}

if (typeof window !== "undefined") {
  bootstrapGA4();
  // Google Ads and Meta load only when their IDs are set (see lib/ads.ts).
  startAds((name, payload) => trackEvent(name, payload));
}

// ── Core event emitter ────────────────────────────────────────────────────────

export function trackEvent(name: string, payload: AnalyticsPayload = {}) {
  if (typeof window === "undefined") return;

  const event = { name, payload, timestamp: new Date().toISOString() };
  window.__pptvAnalyticsEvents__ = window.__pptvAnalyticsEvents__ ?? [];
  window.__pptvAnalyticsEvents__.push(event);
  window.dispatchEvent(new CustomEvent("pptv:track", { detail: event }));

  if (GA_ID && window.gtag) {
    window.gtag("event", name, { send_to: GA_ID, ...payload });
  }

  adsConversion(name, payload);

  if (import.meta.env.DEV) {
    console.info("[analytics]", name, payload);
  }
}

// ── Page view ─────────────────────────────────────────────────────────────────

export function trackPageView(path: string) {
  if (typeof window === "undefined") return;
  if (GA_ID && window.gtag) {
    window.gtag("event", "page_view", {
      send_to: GA_ID,
      page_path: path,
      page_title: document.title,
    });
  }
  adsPageView(path);
  if (import.meta.env.DEV) {
    console.info("[analytics] page_view", path);
  }
}
