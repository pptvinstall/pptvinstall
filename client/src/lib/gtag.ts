// Loads Google's tag (gtag.js) once, shared by Google Analytics and Google Ads.

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    dataLayer?: unknown[];
  }
}

let scriptAdded = false;

/** Sets up gtag and loads Google's script once. Each id is configured separately by its caller. */
export function ensureGtag(firstId: string) {
  if (typeof window === "undefined") return;
  if (!window.gtag) {
    window.dataLayer = window.dataLayer ?? [];
    window.gtag = function gtag() {
      // Google's tag expects the real `arguments` object, not an array.
      // eslint-disable-next-line prefer-rest-params
      (window.dataLayer as unknown[]).push(arguments);
    };
    window.gtag("js", new Date());
  }
  if (!scriptAdded) {
    scriptAdded = true;
    const script = document.createElement("script");
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(firstId)}`;
    document.head.appendChild(script);
  }
}
