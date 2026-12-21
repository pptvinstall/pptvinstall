import { atlantaSlotInstant } from "@shared/atlantaTime";

function parseBookingDateTime(date: string, time: string): Date {
  return atlantaSlotInstant(date, time);
}

function addHours(date: Date, hours: number): Date {
  return new Date(date.getTime() + hours * 60 * 60 * 1000);
}

function formatICSDate(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
}

export function generateICS(booking: {
  id: number;
  customerName: string;
  customerEmail: string;
  date: string;
  time: string;
  address: string;
  city: string;
  state?: string | null;
  zip: string;
  summary: string;
  total: number;
  /** How long the job is booked for. */
  minutes?: number;
}) {
  const start = parseBookingDateTime(booking.date, booking.time);
  const end = addHours(start, (booking.minutes ?? 120) / 60);

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Picture Perfect TV Install//Booking//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:REQUEST",
    "BEGIN:VEVENT",
    `UID:pptvinstall-booking-${booking.id}@pptvinstall.com`,
    `DTSTAMP:${formatICSDate(new Date())}`,
    `DTSTART:${formatICSDate(start)}`,
    `DTEND:${formatICSDate(end)}`,
    "SUMMARY:TV Install - Picture Perfect TV Install",
    `DESCRIPTION:Services: ${booking.summary.replace(/\n/g, "\\n")}\\nEstimated Total: $${booking.total}\\nQuestions? Call 404-702-4748`,
    `LOCATION:${booking.address}, ${booking.city}, ${booking.state || "GA"} ${booking.zip}`,
    "ORGANIZER;CN=Picture Perfect TV Install:mailto:pptvinstall@gmail.com",
    `ATTENDEE;CN=${booking.customerName}:mailto:${booking.customerEmail}`,
    "STATUS:CONFIRMED",
    "SEQUENCE:0",
    "BEGIN:VALARM",
    "TRIGGER:-PT2H",
    "ACTION:DISPLAY",
    "DESCRIPTION:TV Install appointment in 2 hours",
    "END:VALARM",
    "BEGIN:VALARM",
    "TRIGGER:-P1D",
    "ACTION:DISPLAY",
    "DESCRIPTION:TV Install appointment tomorrow",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

export { addHours, formatICSDate, parseBookingDateTime };
