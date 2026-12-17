import { isValidDateKey } from "@shared/atlantaTime";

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
