import { useState, useEffect, useCallback } from "react";
import { Phone, MapPin, XCircle, Navigation, Receipt, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Link } from "wouter";
import { setAdminToken as setOwnerToken } from "@/lib/adminApi";
import { OwnerMoneyPanel, type SummaryState } from "@/components/owner/OwnerMoneyPanel";
import { receiptActionFor, type BookingInvoiceRef, type OwnerMoneySummary } from "@shared/jobos/ownerSummary";
import { money } from "@/lib/adminApi";

const SESSION_KEY = "dashboard_auth";
const TOKEN_KEY = "dashboard_admin_token";

type Booking = {
  id: number;
  name: string;
  phone: string;
  streetAddress: string;
  addressLine2?: string | null;
  city: string;
  state: string;
  zipCode: string;
  serviceType: string;
  preferredDate: string;
  appointmentTime: string;
  pricingTotal?: string | null;
  status?: string | null;
};

export default function Dashboard() {
  const [authed, setAuthed] = useState(() => sessionStorage.getItem(SESSION_KEY) === "true");
  const [adminToken, setAdminToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) || "");
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState(false);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(false);
  const [cancelling, setCancelling] = useState<number | null>(null);
  const [summary, setSummary] = useState<SummaryState>({ kind: "loading" });

  const loadSummary = useCallback(() => {
    if (!authed) return;
    setSummary({ kind: "loading" });
    fetch("/api/admin/job-os/owner-summary", { headers: { "x-admin-token": adminToken } })
      .then(async r => {
        if (r.ok) return setSummary({ kind: "ok", data: (await r.json()) as OwnerMoneySummary });
        if (r.status === 404) return setSummary({ kind: "error", reason: "off" });
        setSummary({ kind: "error", reason: r.status === 401 ? "auth" : "server" });
      })
      .catch(() => setSummary({ kind: "error", reason: "network" }));
  }, [adminToken, authed]);
  useEffect(loadSummary, [loadSummary]);

  useEffect(() => {
    if (!authed) return;
    setLoading(true);
    fetch("/api/admin/bookings", {
      headers: { "x-admin-token": adminToken },
    })
      .then(r => {
        if (!r.ok) throw new Error("Admin authorization failed");
        return r.json();
      })
      .then(data => setBookings(Array.isArray(data) ? data : []))
      .catch(() => {
        setBookings([]);
        setPinError(true);
        sessionStorage.removeItem(SESSION_KEY);
        sessionStorage.removeItem(TOKEN_KEY);
        setAuthed(false);
      })
      .finally(() => setLoading(false));
  }, [adminToken, authed]);

  function handlePinSubmit(e: React.FormEvent) {
    e.preventDefault();
    const token = pin.trim();
    if (!token) return;
    sessionStorage.setItem(SESSION_KEY, "true");
    sessionStorage.setItem(TOKEN_KEY, token);
    setAdminToken(token);
    setAuthed(true);
  }

  async function cancelBooking(id: number) {
    if (!confirm("Cancel this booking?")) return;
    setCancelling(id);
    try {
      const response = await fetch(`/api/admin/bookings/${id}/cancel`, {
        method: "POST",
        headers: { "x-admin-token": adminToken },
      });
      if (!response.ok) throw new Error("Admin authorization failed");
      setBookings(prev => prev.map(b => b.id === id ? { ...b, status: "cancelled" } : b));
    } finally {
      setCancelling(null);
    }
  }

  if (!authed) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <form onSubmit={handlePinSubmit} className="bg-white rounded-2xl p-8 w-full max-w-xs shadow-2xl space-y-4 text-center">
          <div className="text-4xl mb-2">🔐</div>
          <h1 className="text-xl font-bold text-slate-900">Owner Dashboard</h1>
          <input
            type="password"
            inputMode="numeric"
            value={pin}
            onChange={e => { setPin(e.target.value); setPinError(false); }}
            placeholder="Enter PIN"
            className="w-full border border-slate-300 rounded-xl px-4 py-3 text-center text-2xl tracking-widest focus:outline-none focus:ring-2 focus:ring-blue-500"
            autoFocus
          />
          {pinError && <p className="text-red-500 text-sm">Incorrect PIN</p>}
          <Button type="submit" className="w-full bg-blue-600 hover:bg-blue-500 text-white">
            Unlock
          </Button>
        </form>
      </div>
    );
  }

  const active = bookings.filter(b => b.status !== "cancelled");
  const cancelled = bookings.filter(b => b.status === "cancelled");

  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      <div className="bg-slate-900 text-white px-4 py-6">
        <div className="max-w-2xl mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold">Owner Dashboard</h1>
            <p className="text-slate-400 text-sm">
              {active.length} active booking{active.length !== 1 ? "s" : ""}
            </p>
          </div>
          <button
            onClick={() => { sessionStorage.removeItem(SESSION_KEY); sessionStorage.removeItem(TOKEN_KEY); setAuthed(false); }}
            className="text-slate-400 text-sm hover:text-white transition-colors"
          >
            Lock
          </button>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 pt-6 space-y-4">
        <Link href="/admin/today" onClick={() => setOwnerToken(adminToken)} className="flex min-h-12 items-center justify-center rounded-xl bg-blue-600 px-4 text-base font-bold text-white hover:bg-blue-700">
          My Day: jobs, directions, get paid
        </Link>
        <OwnerMoneyPanel summary={summary} bookings={bookings} bookingsLoading={loading} onRetry={loadSummary} />

        <h2 className="text-lg font-bold text-slate-900 pt-2">Bookings</h2>

        {loading && (
          <p className="text-center text-slate-500 py-12">Loading bookings…</p>
        )}

        {!loading && active.length === 0 && (
          <p className="text-center text-slate-500 py-12">No active bookings.</p>
        )}

        {active.map(b => (
          <BookingCard key={b.id} booking={b} cancelling={cancelling} onCancel={cancelBooking} summary={summary} adminToken={adminToken} />
        ))}

        {cancelled.length > 0 && (
          <details className="mt-8">
            <summary className="text-sm text-slate-400 cursor-pointer select-none mb-3 list-none">
              {cancelled.length} cancelled booking{cancelled.length !== 1 ? "s" : ""} ▾
            </summary>
            <div className="space-y-4 mt-3">
              {cancelled.map(b => (
                <BookingCard key={b.id} booking={b} cancelling={cancelling} onCancel={cancelBooking} summary={summary} adminToken={adminToken} />
              ))}
            </div>
          </details>
        )}
      </div>
    </div>
  );
}

function BookingCard({
  booking: b,
  cancelling,
  onCancel,
  summary,
  adminToken,
}: {
  booking: Booking;
  cancelling: number | null;
  onCancel: (id: number) => void;
  summary: SummaryState;
  adminToken: string;
}) {
  const address = [b.streetAddress, b.addressLine2, b.city, b.state, b.zipCode]
    .filter(Boolean)
    .join(", ");
  const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;
  const isCancelled = b.status === "cancelled";

  return (
    <div className={`bg-white rounded-2xl shadow-sm border border-slate-100 p-5 space-y-4${isCancelled ? " opacity-50" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-bold text-slate-900 text-lg leading-tight">{b.name}</p>
          <a href={`tel:${b.phone}`} className="text-blue-600 text-sm font-medium flex items-center gap-1 mt-0.5">
            <Phone className="h-3.5 w-3.5" /> {b.phone}
          </a>
        </div>
        {isCancelled ? (
          <span className="text-xs font-bold bg-red-100 text-red-600 px-2 py-1 rounded-full shrink-0">Cancelled</span>
        ) : (
          <span className="text-xs font-bold bg-green-100 text-green-700 px-2 py-1 rounded-full shrink-0">Active</span>
        )}
      </div>

      <div className="space-y-1.5 text-sm text-slate-600">
        <div className="flex items-start gap-2">
          <MapPin className="h-4 w-4 text-slate-400 mt-0.5 shrink-0" />
          <span>{address}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-slate-400 shrink-0">📅</span>
          <span>{b.preferredDate} at {b.appointmentTime}</span>
        </div>
        <div className="flex items-start gap-2">
          <span className="text-slate-400 shrink-0">🔧</span>
          <span>{b.serviceType}</span>
        </div>
        {b.pricingTotal && (
          <div className="flex items-center gap-2">
            <span className="text-slate-400 shrink-0">💰</span>
            <span className="font-semibold text-slate-800">{b.pricingTotal}</span>
          </div>
        )}
      </div>

      {!isCancelled && (
        <div className="flex gap-2 pt-1">
          <a href={`tel:${b.phone}`} className="flex-1">
            <Button size="sm" className="w-full bg-blue-600 hover:bg-blue-500 text-white gap-1">
              <Phone className="h-4 w-4" /> Call
            </Button>
          </a>
          <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="flex-1">
            <Button size="sm" variant="outline" className="w-full gap-1 border-slate-300">
              <Navigation className="h-4 w-4" /> Directions
            </Button>
          </a>
          <Button
            size="sm"
            variant="outline"
            className="flex-1 gap-1 border-red-200 text-red-600 hover:bg-red-50"
            onClick={() => onCancel(b.id)}
            disabled={cancelling === b.id}
          >
            <XCircle className="h-4 w-4" />
            {cancelling === b.id ? "…" : "Cancel"}
          </Button>
        </div>
      )}

      {!isCancelled && <MakeReceipt bookingId={b.id} summary={summary} adminToken={adminToken} />}
    </div>
  );
}

/**
 * Opens the existing Job OS paid receipt for this booking. The server fills it from the booking's
 * name and address. Read-only: it never records a payment and never sends anything.
 */
function MakeReceipt({ bookingId, summary, adminToken }: { bookingId: number; summary: SummaryState; adminToken: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  async function download(invoice: BookingInvoiceRef) {
    setBusy(invoice.invoiceId);
    setResult(null);
    try {
      const res = await fetch(`/api/admin/job-os/invoices/${invoice.invoiceId}/receipt.pdf`, { headers: { "x-admin-token": adminToken } });
      if (!res.ok) {
        let message = "We couldn't make the receipt. Try again.";
        try { message = (await res.json())?.message || message; } catch { /* not JSON */ }
        throw new Error(message);
      }
      const filename = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? `PPTVInstall-Receipt-${invoice.invoiceNumber}.pdf`;
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setResult({ tone: "ok", text: `Receipt for ${invoice.invoiceNumber} is ready. Nothing was sent to the customer.` });
    } catch (e) {
      setResult({ tone: "error", text: e instanceof Error ? e.message : "We couldn't make the receipt. Try again." });
    } finally {
      setBusy(null);
    }
  }

  if (summary.kind === "loading") {
    return (
      <Button size="sm" variant="outline" className="w-full h-11 gap-1 border-slate-300" disabled>
        <Loader2 className="h-4 w-4 animate-spin" /> Make receipt
      </Button>
    );
  }
  if (summary.kind === "error") {
    return (
      <div className="space-y-1">
        <Button size="sm" variant="outline" className="w-full h-11 gap-1 border-slate-300" disabled>
          <Receipt className="h-4 w-4" /> Make receipt
        </Button>
        <p className="text-xs text-slate-500">Receipts need invoice records, which didn't load. See Money above.</p>
      </div>
    );
  }

  const action = receiptActionFor(summary.data.bookings[String(bookingId)]);
  const onTap = () => {
    if (action.kind === "ready") void download(action.invoice);
    else setOpen(o => !o);
  };

  return (
    <div className="space-y-2" data-testid={`make-receipt-${bookingId}`}>
      <Button size="sm" variant="outline" className="w-full h-11 gap-1 border-slate-300" onClick={onTap} disabled={busy !== null}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Receipt className="h-4 w-4" />} Make receipt
      </Button>

      {open && action.kind === "choose" && (
        <div className="rounded-xl bg-slate-50 p-3 space-y-2 text-sm text-slate-700">
          <p>This booking has more than one paid invoice. Pick one.</p>
          {action.invoices.map(inv => (
            <Button key={inv.invoiceId} size="sm" variant="outline" className="w-full h-11" disabled={busy !== null} onClick={() => void download(inv)}>
              {inv.invoiceNumber} · {money(inv.totalCents)}
            </Button>
          ))}
        </div>
      )}
      {open && (action.kind === "not_paid" || action.kind === "no_invoice" || action.kind === "no_job") && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900 space-y-2">
          {action.kind === "not_paid" && (
            <p>
              <strong>Not paid in full yet.</strong> {action.invoice.invoiceNumber}: {money(action.invoice.paidCents)} of {money(action.invoice.totalCents)} recorded.
              A receipt only shows money you actually received. Record the payment in Jobs, then tap Make receipt again.
            </p>
          )}
          {action.kind === "no_invoice" && (
            <p><strong>No invoice yet.</strong> This booking is in Jobs but has no invoice. Make the invoice and record the payment in Jobs first.</p>
          )}
          {action.kind === "no_job" && (
            <p><strong>Not in Jobs yet.</strong> This booking has no invoice or recorded payment, so there is nothing to put on a receipt. Start a job for it in Jobs, invoice it and record the payment.</p>
          )}
          <a href="/admin/jobs" className="inline-flex h-11 items-center rounded-lg bg-amber-600 px-4 font-semibold text-white">Open Jobs</a>
        </div>
      )}
      {result && (
        <p className={`text-sm ${result.tone === "ok" ? "text-green-700" : "text-red-600"}`} role="status">{result.text}</p>
      )}
    </div>
  );
}

