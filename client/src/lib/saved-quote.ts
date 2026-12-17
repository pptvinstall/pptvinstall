import { publicQuoteFormSchema, publicStandaloneSchema } from "@shared/pricing/publicQuote";
import type { QuoteFormState } from "@/lib/quote-calculator";
import type { StandaloneServices } from "@/components/ui/quote-tool/shared";

// Saved quotes hold the customer's CHOICES, never a price. Opening one works out
// today's price, so an old link can't bring back an old price. Quotes the customer
// already booked keep their own sealed price and are not touched by any of this.
export const DRAFT_KEY = "pptvinstall_quote_draft";
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export type SavedQuote = { form: QuoteFormState; standalone: StandaloneServices };

function read(input: any, notes: string): SavedQuote | null {
  const form = publicQuoteFormSchema.safeParse(input?.form);
  const standalone = publicStandaloneSchema.safeParse(input?.standalone);
  if (!form.success || !standalone.success) return null;
  return { form: { ...form.data, notes } as QuoteFormState, standalone: standalone.data as StandaloneServices };
}

/** The link part after "#q=". It has no name, phone, address or notes in it. */
export function encodeQuote(saved: SavedQuote): string {
  const { notes: _notes, ...form } = saved.form;
  const bytes = new TextEncoder().encode(JSON.stringify({ form, standalone: saved.standalone }));
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeQuote(hash: string): SavedQuote | null {
  const match = /^#?q=([\w-]{1,12000})$/.exec(hash);
  if (!match) return null;
  try {
    const bytes = Uint8Array.from(atob(match[1]!.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0));
    return read(JSON.parse(new TextDecoder().decode(bytes)), "");
  } catch {
    return null;
  }
}

export function saveDraft(saved: SavedQuote, now = Date.now()): void {
  try { window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...saved, savedAt: now })); } catch { /* saving is a nice-to-have */ }
}

export function loadDraft(now = Date.now()): SavedQuote | null {
  try {
    const raw = JSON.parse(window.localStorage.getItem(DRAFT_KEY) ?? "null");
    if (!raw || !(now - Number(raw.savedAt) < MAX_AGE_MS)) return null;
    return read(raw, typeof raw.form?.notes === "string" ? raw.form.notes.slice(0, 2000) : "");
  } catch {
    return null;
  }
}

export function clearDraft(): void {
  try { window.localStorage.removeItem(DRAFT_KEY); } catch { /* nothing to clear */ }
}
