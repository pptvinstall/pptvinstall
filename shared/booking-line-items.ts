export type BookingLineItem = { name: string; total: number };

type StoredLine = { name?: string; lineTotal?: number; price?: number };

function readLine(item: StoredLine, prefix = ""): BookingLineItem {
  const total = Number(item.lineTotal ?? item.price ?? 0);
  return { name: prefix + (item.name || "Service"), total: Number.isFinite(total) ? total : 0 };
}

/** Use the saved estimate. A legacy total alone cannot establish a travel fee. */
export function getBookingLineItems(booking: {
  pricingBreakdown?: unknown;
  pricingTotal?: unknown;
  serviceType?: string | null;
}): BookingLineItem[] {
  try {
    const raw = booking.pricingBreakdown;
    const data = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (Array.isArray(data?.items)) return data.items.map((item: StoredLine) => readLine(item));
    if (Array.isArray(data?.quoteGroups)) {
      return data.quoteGroups.flatMap((group: { title?: string; items?: StoredLine[] }) => {
        const prefix = group.title && group.title !== "Shared Services" ? group.title + " - " : "";
        return (group.items ?? []).map(item => readLine(item, prefix));
      });
    }
  } catch {
    // Preserve historical bookings with older or invalid pricing details.
  }
  return [readLine({ name: booking.serviceType ?? undefined, price: Number(booking.pricingTotal ?? 0) })];
}
