import type { Details } from "../pages/booking/shared";

export const BOOKING_MEMORY_KEY = "pptvinstall_booking_memory_v1";
export const BOOKING_MEMORY_TTL = 30 * 24 * 60 * 60 * 1000;
const FIELDS = ["firstName", "lastName", "phone", "email", "streetAddress", "city", "state", "zipCode"] as const;
type RememberedDetails = Pick<Details, typeof FIELDS[number]>;
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function browserStore(): Store | null {
  try { return typeof window !== "undefined" ? window.localStorage : null; } catch { return null; }
}

function pickDetails(input: unknown): RememberedDetails | null {
  if (!input || typeof input !== "object") return null;
  const record = input as Record<string, unknown>;
  if (FIELDS.some(key => typeof record[key] !== "string" || !(record[key] as string).trim() || (record[key] as string).length > 250)) return null;
  if (!/^\d{5}$/.test(record.zipCode as string)) return null;
  return Object.fromEntries(FIELDS.map(key => [key, (record[key] as string).trim()])) as RememberedDetails;
}

export function forgetBookingDetails(store: Store | null = browserStore()): boolean {
  try { if (!store) return false; store.removeItem(BOOKING_MEMORY_KEY); return true; } catch { return false; }
}

export function loadBookingDetails(store: Store | null = browserStore(), now = Date.now()): RememberedDetails | null {
  try {
    const raw = store?.getItem(BOOKING_MEMORY_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    const details = pickDetails(saved.details);
    if (saved.version !== 1 || !Number.isFinite(saved.savedAt) || saved.savedAt > now || now - saved.savedAt >= BOOKING_MEMORY_TTL || !details) {
      forgetBookingDetails(store);
      return null;
    }
    return details;
  } catch { forgetBookingDetails(store); return null; }
}

export function rememberBookingDetails(details: Details, store: Store | null = browserStore(), now = Date.now()): boolean {
  try {
    const allowed = pickDetails(details);
    if (!store || !allowed) return false;
    store.setItem(BOOKING_MEMORY_KEY, JSON.stringify({ version: 1, savedAt: now, details: allowed }));
    return true;
  } catch { return false; }
}
