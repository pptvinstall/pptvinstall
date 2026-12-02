import { Loader2, RefreshCw } from "lucide-react";
import { money } from "@/lib/adminApi";
import { summarizeBookingDashboard, type DashboardBooking } from "@/lib/booking-dashboard";
import { countCompletedBookings, type OwnerMoneySummary, type PeriodRange } from "@shared/jobos/ownerSummary";

export type SummaryState =
  | { kind: "loading" }
  | { kind: "ok"; data: OwnerMoneySummary }
  | { kind: "error"; reason: "off" | "auth" | "server" | "network" };

const METHOD_LABEL: Record<string, string> = { cash: "Cash", zelle: "Zelle", venmo: "Venmo", apple_pay: "Apple Pay", card: "Card", other: "Other" };

const ERROR_TEXT: Record<Extract<SummaryState, { kind: "error" }>["reason"], { what: string; next: string }> = {
  off: { what: "Invoices and payments (Job OS) are turned off on this server.", next: "Money numbers need Job OS. Turn it on in hosting settings, or ask for help." },
  auth: { what: "Your access code wasn't accepted for invoice records.", next: "Tap Lock, then unlock again with your code." },
  server: { what: "The server couldn't read invoice records.", next: "Tap Try again. If it keeps failing, check that the database is up." },
  network: { what: "Couldn't reach the server.", next: "Check your connection, then tap Try again." },
};

function dayLabel(ymd: string) {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
}
function rangeLabel(r: PeriodRange) {
  return r.start === r.end ? dayLabel(r.start) : `${dayLabel(r.start)} – ${dayLabel(r.end)}`;
}
function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function Tile({ label, value, note, tone = "default", testId }: { label: string; value: string; note: string; tone?: "default" | "good" | "warn"; testId?: string }) {
  const color = tone === "good" ? "text-green-700" : tone === "warn" ? "text-amber-700" : "text-slate-900";
  return (
    <div className="rounded-2xl bg-white border border-slate-100 shadow-sm p-4 min-w-0" data-testid={testId}>
      <p className="text-sm font-medium text-slate-500">{label}</p>
      <p className={`mt-1 text-3xl font-bold tracking-tight tabular-nums break-words ${color}`}>{value}</p>
      <p className="mt-1 text-xs text-slate-500 leading-snug">{note}</p>
    </div>
  );
}

export function OwnerMoneyPanel({
  summary,
  bookings,
  bookingsLoading,
  onRetry,
}: {
  summary: SummaryState;
  bookings: DashboardBooking[];
  bookingsLoading: boolean;
  onRetry: () => void;
}) {
  const upcoming = summarizeBookingDashboard(bookings);

  return (
    <section aria-labelledby="money-heading" className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="money-heading" className="text-lg font-bold text-slate-900">Money</h2>
        {summary.kind === "ok" && <p className="text-xs text-slate-500">Today: {dayLabel(summary.data.today)}</p>}
      </div>

      {summary.kind === "loading" && (
        <div className="flex items-center gap-2 rounded-2xl bg-white border border-slate-100 p-5 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading payments…
        </div>
      )}

      {summary.kind === "error" && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 space-y-2 text-sm text-amber-900" role="alert">
          <p className="font-semibold">Money numbers aren't available right now.</p>
          <p>{ERROR_TEXT[summary.reason].what} We're not showing $0 because we don't know the real number.</p>
          <p>{ERROR_TEXT[summary.reason].next}</p>
          <button type="button" onClick={onRetry} className="inline-flex h-11 items-center gap-2 rounded-lg bg-amber-600 px-4 font-semibold text-white">
            <RefreshCw className="h-4 w-4" /> Try again
          </button>
        </div>
      )}

      {summary.kind === "ok" && <MoneyTiles data={summary.data} />}

      {/* Booking numbers come from the booking list, so they show even when invoice records don't load. */}
      <div className="grid grid-cols-2 gap-3">
        {bookingsLoading ? (
          <div className="col-span-2 text-sm text-slate-500">Loading bookings…</div>
        ) : (
          <>
            <Tile
              testId="tile-done"
              label="Jobs done"
              value={summary.kind === "ok" ? String(countCompletedBookings(bookings, summary.data.week.range)) : "—"}
              note={summary.kind === "ok" ? `This week. ${countCompletedBookings(bookings, summary.data.month.range)} this month.` : "Needs today's date from the server."}
            />
            <Tile
              testId="tile-upcoming"
              label="Coming up"
              value={String(upcoming.upcomingJobs)}
              note={upcoming.upcomingEstimate > 0 ? `Booked jobs. About ${money(Math.round(upcoming.upcomingEstimate * 100))} quoted — not paid yet.` : "Booked jobs not started yet."}
            />
          </>
        )}
      </div>

      <AdvancedDetails summary={summary} bookings={bookings} />
    </section>
  );
}

function MoneyTiles({ data }: { data: OwnerMoneySummary }) {
  const { week, month, open } = data;
  return (
    <div className="grid grid-cols-2 gap-3">
      <Tile
        testId="tile-week"
        label="Collected this week"
        value={money(week.collectedCents)}
        tone="good"
        note={week.paymentCount ? `${plural(week.paymentCount, "payment")} recorded. Tips not included.` : "No payments recorded yet this week."}
      />
      <Tile
        testId="tile-month"
        label="Collected this month"
        value={money(month.collectedCents)}
        tone="good"
        note={month.paymentCount ? `${plural(month.paymentCount, "payment")} recorded. Tips not included.` : "No payments recorded yet this month."}
      />
      <Tile
        testId="tile-owed"
        label="Still owed"
        value={money(open.balanceCents)}
        tone={open.balanceCents > 0 ? "warn" : "default"}
        note={open.count ? `${plural(open.count, "unpaid invoice")}${open.overdueCount ? `, ${open.overdueCount} past due` : ""}.` : "No unpaid invoices sent."}
      />
      <Tile
        testId="tile-average"
        label="Average per paid job"
        value={month.averagePerPaidJobCents === null ? "—" : money(month.averagePerPaidJobCents)}
        note={month.paidJobCount ? `This month: ${money(month.collectedCents)} ÷ ${plural(month.paidJobCount, "job")} paid.` : "No jobs paid yet this month."}
      />
    </div>
  );
}

function AdvancedDetails({ summary, bookings }: { summary: SummaryState; bookings: DashboardBooking[] }) {
  const upcoming = summarizeBookingDashboard(bookings);
  return (
    <details className="rounded-2xl bg-white border border-slate-100 p-4 text-sm text-slate-600">
      <summary className="cursor-pointer select-none font-semibold text-slate-700 min-h-[44px] flex items-center">Advanced Details</summary>
      <div className="mt-2 space-y-3">
        {summary.kind === "ok" && (
          <>
            <dl className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-1">
              <dt className="text-slate-400">Time zone</dt><dd>America/New_York (Atlanta)</dd>
              <dt className="text-slate-400">This week</dt><dd>{rangeLabel(summary.data.week.range)} (weeks start Monday)</dd>
              <dt className="text-slate-400">This month</dt><dd>{rangeLabel(summary.data.month.range)}</dd>
              <dt className="text-slate-400">Tips</dt><dd>{money(summary.data.week.tipsCents)} this week, {money(summary.data.month.tipsCents)} this month</dd>
              <dt className="text-slate-400">By method</dt>
              <dd>{Object.keys(summary.data.month.byMethod).length ? Object.entries(summary.data.month.byMethod).map(([m, c]) => `${METHOD_LABEL[m] ?? m} ${money(c)}`).join(", ") + " (this month)" : "No payments this month"}</dd>
              <dt className="text-slate-400">Past due</dt><dd>{money(summary.data.open.overdueBalanceCents)} on {plural(summary.data.open.overdueCount, "invoice")}</dd>
              <dt className="text-slate-400">Drafts</dt><dd>{plural(summary.data.open.draftCount, "draft invoice")} ({money(summary.data.open.draftTotalCents)}) not sent, so not counted as owed</dd>
              <dt className="text-slate-400">Left out</dt><dd>{plural(summary.data.excluded.syntheticJobs, "test job")}, {plural(summary.data.excluded.voidInvoices, "void invoice")}{summary.data.excluded.orphanPayments ? `, ${plural(summary.data.excluded.orphanPayments, "payment")} with no invoice` : ""}</dd>
              <dt className="text-slate-400">Updated</dt><dd>{new Date(summary.data.generatedAt).toLocaleString("en-US", { timeZone: "America/New_York" })}</dd>
            </dl>
          </>
        )}
        <ul className="list-disc pl-5 space-y-1 text-xs text-slate-500">
          <li><strong>Collected</strong> = payments recorded in Jobs (by you, or confirmed by Stripe), counted on the day received. Each payment counts once. Money you took but didn't record in Jobs is not here. Refunds are not tracked.</li>
          <li><strong>Still owed</strong> = sent invoices minus payments recorded on them. Draft and void invoices are left out.</li>
          <li><strong>Average per paid job</strong> = money collected this month ÷ number of different jobs that got a payment this month. A deposit counts as a paid job.</li>
          <li><strong>Jobs done</strong> = bookings you marked completed whose appointment date is in the week or month. Bookings don't store when they were marked done.</li>
          <li><strong>Coming up</strong> = active bookings not started yet ({upcoming.upcomingJobs}). The dollar amount is the booking's quoted price, an estimate, and is never added to Collected.</li>
          <li>Sources: Job OS invoices and payments (<code>/api/admin/job-os/owner-summary</code>) and bookings (<code>/api/admin/bookings</code>). Read-only.</li>
        </ul>
      </div>
    </details>
  );
}
