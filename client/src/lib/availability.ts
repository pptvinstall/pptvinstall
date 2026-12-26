import { addDateKeyDays, atlantaDateKey, atlantaSlotInstant, isValidDateKey } from "@shared/atlantaTime";
import { startsForDate, startFits } from "@shared/schedule";

// A failed availability request must never become an empty list of taken slots.
function createTimedSignal(signal: AbortSignal | undefined, timeoutMs: number) {
  const controller = new AbortController();
  const abortFromCaller = () => controller.abort(signal?.reason);
  if (signal?.aborted) abortFromCaller();
  else signal?.addEventListener("abort", abortFromCaller, { once: true });
  const timeout = setTimeout(() => {
    controller.abort(new DOMException("Availability request timed out.", "TimeoutError"));
  }, timeoutMs);

  return {
    signal: controller.signal,
    cleanup() {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abortFromCaller);
    },
  };
}

export async function fetchTakenSlots(
  date: string,
  signal?: AbortSignal,
  request: typeof fetch = fetch,
  timeoutMs = 8_000,
  minutes?: number,
): Promise<string[]> {
  const timed = createTimedSignal(signal, timeoutMs);
  try {
    const response = await request(`/api/availability?date=${encodeURIComponent(date)}${minutes ? `&minutes=${minutes}` : ""}`, {
      signal: timed.signal,
      cache: "no-store",
    });
    if (!response.ok) throw new Error("Availability is temporarily unavailable.");
    const data: unknown = await response.json();
    if (!Array.isArray(data) || !data.every((slot) => typeof slot === "string")) {
      throw new Error("Invalid availability response.");
    }
    return data;
  } finally {
    timed.cleanup();
  }
}

export async function fetchNextAvailableSlot(
  signal?: AbortSignal,
  request: typeof fetch = fetch,
  timeoutMs = 8_000,
  minutes?: number,
): Promise<{ date: string; time: string }> {
  const timed = createTimedSignal(signal, timeoutMs);
  try {
    const response = await request(`/api/next-slot${minutes ? `?minutes=${minutes}` : ""}`, { signal: timed.signal, cache: "no-store" });
    if (response.status === 404) throw new Error("NO_OPEN_SLOTS");
    if (!response.ok) throw new Error("EARLIEST_AVAILABILITY_FAILED");
    const data: unknown = await response.json();
    if (!data || typeof data !== "object" || !("date" in data) || !("time" in data)) {
      throw new Error("Invalid earliest availability response.");
    }
    const candidate = data as { date?: unknown; time?: unknown };
    if (typeof candidate.date !== "string" || !isValidDateKey(candidate.date)
      || typeof candidate.time !== "string" || !/^(1[0-2]|[1-9]):[0-5]\d (AM|PM)$/.test(candidate.time)) {
      throw new Error("Invalid earliest availability response.");
    }
    return { date: candidate.date, time: candidate.time };
  } finally {
    timed.cleanup();
  }
}

/** Server-authoritative candidate plus a fresh blocked-slot check, using the same Atlanta rules. */
export async function fetchVerifiedEarliestSlot(
  signal: AbortSignal | undefined,
  request: typeof fetch = fetch,
  timeoutMs = 8_000,
  minutes = 120,
  now: () => Date = () => new Date(),
): Promise<{ date: string; time: string; blocked: string[] }> {
  const candidate = await fetchNextAvailableSlot(signal, request, timeoutMs, minutes);
  signal?.throwIfAborted();
  // The next-slot endpoint only searches the next 14 business calendar days.
  const today = atlantaDateKey(now());
  if (candidate.date < today || candidate.date > addDateKeyDays(today, 14)) throw new Error("EARLIEST_AVAILABILITY_FAILED");
  const blocked = await fetchTakenSlots(candidate.date, signal, request, timeoutMs, minutes);
  signal?.throwIfAborted();
  if (!availableAtlantaSlots(candidate.date, blocked, minutes, now()).includes(candidate.time)) throw new Error("SLOT_CHANGED");
  return { ...candidate, blocked };
}

/** Use the business timezone, not the customer's phone timezone. */
export function availableAtlantaSlots(date: string, blocked: string[], minutes: number, now = new Date()): string[] {
  if (!isValidDateKey(date) || date < atlantaDateKey(now)) return [];
  return startsForDate(date).filter(slot => !blocked.includes(slot) && startFits(slot, minutes, []) && (date !== atlantaDateKey(now) || atlantaSlotInstant(date,slot).getTime() >= now.getTime()+2*60*60*1000));
}
