import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { Car, Check, Loader2, MapPin, MessageSquare, Phone, Plus, Receipt, Star } from "lucide-react";

import AdminGate from "@/components/jobos/AdminGate";
import { Field, Notice, Segmented, inputClass } from "@/components/jobos/controls";
import { Button } from "@/components/ui/button";
import { adminDownload, adminFetch, adminFile, describeError, getAdminToken, money } from "@/lib/adminApi";
import { dollarsToCents, onMyWayText, receiptText, reviewHref, smsHref, textHref } from "@/lib/review-text";
import { atlantaDateKey } from "@shared/atlantaTime";
import { directionsUrl, groupDay, moneyAhead, routeUrl, type DayItem, type DayReceipt } from "@shared/jobos/ownerDay";
import type { OwnerMoneySummary } from "@shared/jobos/ownerSummary";

type Method = "cash" | "zelle" | "apple_pay" | "venmo" | "other";
const METHODS: Array<{ value: Method | "not_yet"; label: string }> = [
  { value: "cash", label: "Cash" }, { value: "zelle", label: "Zelle" }, { value: "apple_pay", label: "Apple Pay" },
  { value: "venmo", label: "Venmo" }, { value: "other", label: "Other" }, { value: "not_yet", label: "Not yet" },
];
const linkButton = "inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500";
const dollars = (cents: number | null | undefined) => (cents ? (cents / 100).toFixed(cents % 100 ? 2 : 0) : "");
const dayLabel = (key: string) => new Date(`${key}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });

async function setBookingStatus(id: number, status: "completed" | "active") {
  const res = await fetch(`/api/admin/bookings/${id}/status`, { method: "POST", headers: { "Content-Type": "application/json", "x-admin-token": getAdminToken() }, body: JSON.stringify({ status }) });
  if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { message?: string } | null)?.message ?? "Could not update this booking. Try again.");
}

export default function MyDayPage() {
  return (
    <AdminGate title="My Day">
      <MyDay />
    </AdminGate>
  );
}

function MyDay() {
  const [items, setItems] = useState<DayItem[] | null>(null);
  const [summary, setSummary] = useState<OwnerMoneySummary | null | "error">(null);
  const [calendar, setCalendar] = useState<"off" | "ok" | "error">("ok");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [form, setForm] = useState<DayItem | "new" | null>(null);
  const load = useCallback(async () => {
    adminFetch<OwnerMoneySummary>("/owner-summary").then(setSummary, () => setSummary("error"));
    try {
      const day = await adminFetch<{ items: DayItem[]; calendar: "off" | "ok" | "error" }>("/day");
      setItems(day.items);
      setCalendar(day.calendar);
      setError("");
    } catch (e) {
      setError(describeError(e));
    }
  }, []);
  useEffect(() => {
    void load();
    const onShow = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [load]);

  const done = async (message: string) => { setForm(null); setSaved(message); await load(); };
  const groups = items ? groupDay(items, new Date()) : null;
  const route = groups ? routeUrl(groups.today) : null;
  const card = (item: DayItem, showDate = false) => <JobCard key={item.key} item={item} showDate={showDate} onEdit={() => { setSaved(""); setForm(item); }} onSaved={done} />;

  return (
    <div className="mx-auto max-w-2xl space-y-5 px-4 pb-24 pt-5">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">My Day</h1>
          <p className="text-sm text-slate-600">{dayLabel(atlantaDateKey())}</p>
        </div>
        <Link href="/admin" className={linkButton}>All bookings</Link>
      </header>

      {error ? <Notice tone="error">{error} <button type="button" className="min-h-[44px] font-bold underline" onClick={() => void load()}>Try again</button></Notice> : null}
      {saved ? <Notice tone="success">{saved}</Notice> : null}

      {calendar === "error" ? <Notice tone="warn">Couldn't read your Google Calendar just now, so jobs may be missing. Check your calendar too.</Notice> : null}

      {form ? (
        <JobForm key={form === "new" ? "new" : form.key} item={form === "new" ? null : form} onClose={() => setForm(null)} onSaved={done} />
      ) : (
        <Button className="h-12 w-full text-base" onClick={() => { setSaved(""); setForm("new"); }}><Plus className="h-5 w-5" /> Add a job</Button>
      )}

      {!groups ? (error ? null : <p className="flex items-center gap-2 text-sm text-slate-600"><Loader2 className="h-4 w-4 animate-spin" /> Loading your jobs…</p>) : (
        <>
          <Section title="Today" count={groups.today.length}>
            {route ? <a className={`${linkButton} w-full`} href={route} target="_blank" rel="noreferrer"><MapPin className="h-4 w-4" /> Directions for all stops</a> : null}
            {groups.today.length ? groups.today.map((i) => card(i)) : <Empty>No jobs today. Got one by text? Tap Add a job.</Empty>}
          </Section>
          <Section title="Tomorrow" count={groups.tomorrow.length}>
            {groups.tomorrow.length ? groups.tomorrow.map((i) => card(i)) : <Empty>Nothing yet.</Empty>}
          </Section>
          <WeekMoney summary={summary} items={items ?? []} />
          {groups.followUp.length ? <Section title="Did these get done?" count={groups.followUp.length}>{groups.followUp.map((i) => card(i, true))}</Section> : null}
          {groups.unpaid.length ? <Section title="Did you get paid?" count={groups.unpaid.length}>{groups.unpaid.map((i) => card(i, true))}</Section> : null}
          {groups.later.length ? <Section title="Coming up" count={groups.later.length}>{groups.later.map((i) => card(i, true))}</Section> : null}
          {groups.finished.length ? (
            <details>
              <summary className="min-h-[44px] cursor-pointer py-3 text-lg font-bold text-slate-900">Finished and paid ({groups.finished.length})</summary>
              <div className="space-y-3">{groups.finished.map((i) => card(i, true))}</div>
            </details>
          ) : null}
          <details className="text-xs text-slate-500">
            <summary className="min-h-[44px] cursor-pointer py-3">Advanced Details</summary>
            <p>Shows website bookings plus jobs you add here. {calendar === "off" ? "Your Google Calendar is not connected yet." : "It also reads one-time Google Calendar events with PPTVInstall in the title, and ignores everything else. It never changes your calendar. New events can take a few minutes to show."} Payments are what you type in; nothing is checked with Zelle or your bank. This page never messages a customer by itself.</p>
          </details>
        </>
      )}
    </div>
  );
}

function WeekMoney({ summary, items }: { summary: OwnerMoneySummary | null | "error"; items: DayItem[] }) {
  const { owes, booked } = moneyAhead(items, new Date());
  const week = summary && summary !== "error" ? summary.week : null;
  const owedCents = owes.reduce((s, o) => s + (o.cents ?? 0), 0);
  const tile = "rounded-xl bg-slate-50 p-3";
  return (
    <section aria-label="This week's money" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="text-lg font-bold text-slate-900">This week's money</h2>
      {summary === "error" ? <Notice tone="warn">Couldn't load your payments just now. Refresh the page to try again.</Notice> : null}
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className={tile}><p className="text-xl font-extrabold text-green-700">{week ? money(week.collectedCents) : "—"}</p><p className="text-xs text-slate-600">Came in</p></div>
        <div className={tile}><p className={`text-xl font-extrabold ${owedCents ? "text-amber-800" : "text-slate-900"}`}>{money(owedCents)}</p><p className="text-xs text-slate-600">Owed to you</p></div>
        <div className={tile}><p className="text-xl font-extrabold text-slate-900">{money(booked.cents)}</p><p className="text-xs text-slate-600">Still booked</p></div>
      </div>
      <p className="text-sm text-slate-700">
        {week?.tipsCents ? `Plus ${money(week.tipsCents)} in tips. ` : ""}
        {booked.count ? `${booked.count} ${booked.count === 1 ? "job" : "jobs"} left through Sunday${booked.unpriced ? `, ${booked.unpriced} with no price yet` : ""}.` : "No jobs left through Sunday."}
      </p>
      {owes.length ? (
        <div>
          <h3 className="text-sm font-bold text-slate-900">Who owes you</h3>
          <ul className="divide-y divide-slate-100">{owes.map((o) => <li key={o.key} className="flex justify-between gap-3 py-2 text-sm"><span className="min-w-0 break-words">{o.name} <span className="text-slate-500">{dayLabel(o.dateKey)}</span></span><strong className="shrink-0">{o.cents === null ? "No price" : money(o.cents)}</strong></li>)}</ul>
        </div>
      ) : null}
      {summary && summary !== "error" ? (
        <details className="text-sm text-slate-700">
          <summary className="min-h-[44px] cursor-pointer py-3 font-semibold">Last 4 weeks</summary>
          <ul className="divide-y divide-slate-100">{summary.recentWeeks.map((w, n) => <li key={w.range.start} className="flex justify-between gap-3 py-2"><span>{n ? `Week of ${dayLabel(w.range.start)}` : "This week"}</span><strong>{money(w.collectedCents)}</strong></li>)}</ul>
          <p className="py-2 text-xs text-slate-500">Weeks start Monday. Only counts payments you saved here or in Jobs. Tips are separate.</p>
        </details>
      ) : null}
    </section>
  );
}

function Section({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return <section className="space-y-3"><h2 className="text-lg font-bold text-slate-900">{title}{count ? ` (${count})` : ""}</h2>{children}</section>;
}
function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-slate-300 px-3 py-4 text-sm text-slate-600">{children}</p>;
}

function JobCard({ item, showDate, onEdit, onSaved }: { item: DayItem; showDate: boolean; onEdit: () => void; onSaved: (message: string) => Promise<void> }) {
  const [paying, setPaying] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [reviewOpened, setReviewOpened] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(question: string, action: () => Promise<unknown>, message: string) {
    if (busy || !window.confirm(question)) return;
    setBusy(true);
    setError("");
    try { await action(); await onSaved(message); } catch (e) { setError(describeError(e)); }
    setBusy(false);
  }
  const canUndo = item.done || item.money.state !== "none";
  function undo() {
    const paid = item.money.paidCents;
    void run(paid ? "Undo the last payment on this job? It comes back out of your totals. The customer won't be told." : "Put this job back to not done? The customer won't be told.", async () => {
      const result = await adminFetch<{ reopened: boolean }>("/day/undo", { method: "POST", body: { target: item.target, paidCents: paid } });
      if (result.reopened && "bookingId" in item.target) await setBookingStatus(item.target.bookingId, "active");
    }, paid ? `Payment undone for ${item.name}.` : `${item.name} is back to not done.`);
  }
  const future = item.dateKey > atlantaDateKey();
  const text = smsHref(item.phone);
  const review = reviewHref(item.phone, item.name);
  const directions = directionsUrl(item.address);
  const owed = item.money.totalCents - item.money.paidCents;
  const asked = reviewOpened || Boolean(item.reviewAskedAt);
  return (
    <article aria-label={`${item.timeLabel} ${item.name}`} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-bold text-blue-700">{showDate ? `${dayLabel(item.dateKey)}, ` : ""}{item.timeLabel}</p>
          <h3 className="break-words text-lg font-bold text-slate-900">{item.name}</h3>
          <p className="break-words text-sm text-slate-700">{item.what}</p>
          {item.tentative ? <Tag tone="warn">Not confirmed</Tag> : null}
        </div>
        <div className="shrink-0 text-right">
          {item.priceCents || item.money.totalCents ? <p className="text-lg font-extrabold text-slate-900">{money(item.money.totalCents || item.priceCents)}</p> : null}
          {item.money.state === "paid" ? <Tag tone="good">Paid</Tag> : item.money.state === "partial" || item.money.state === "owed" ? <Tag tone="warn">{money(owed)} owed</Tag> : item.done ? <Tag tone="warn">Paid?</Tag> : null}
        </div>
      </div>
      {item.address ? <p className="break-words text-sm text-slate-700">{item.address}</p> : <p className="text-sm text-amber-800">No address yet.</p>}
      {item.notes ? <Notes text={item.notes} /> : null}
      <div className="grid grid-cols-3 gap-2">
        {directions ? <a className={linkButton} href={directions} target="_blank" rel="noreferrer"><MapPin className="h-4 w-4" /> Go</a> : null}
        {text ? <a className={linkButton} href={text.replace(/^sms:/, "tel:")}><Phone className="h-4 w-4" /> Call</a> : null}
        {text ? <a className={linkButton} href={text}><MessageSquare className="h-4 w-4" /> Text</a> : null}
      </div>
      {paying ? (
        <PaidForm item={item} onClose={() => setPaying(false)} onSaved={async (m) => { setPaying(false); await onSaved(m); }} />
      ) : (
        <div className="grid gap-2">
          {!item.done && item.dateKey === atlantaDateKey() ? (leaving ? (
            <div className="space-y-2 rounded-xl bg-slate-50 p-3">
              <p className="text-sm font-semibold text-slate-800">How far away are you?</p>
              <div className="grid grid-cols-3 gap-2">
                {[10, 15, 20, 30, 45, 60].map((minutes) => (
                  <a key={minutes} className={linkButton} href={textHref(item.phone, onMyWayText(item.name, minutes, new Date()))} onClick={(e) => {
                    // Work the arrival time out at the tap, not when the buttons were drawn.
                    e.currentTarget.href = textHref(item.phone, onMyWayText(item.name, minutes, new Date()));
                    setLeaving(false);
                  }}>{minutes} min</a>
                ))}
              </div>
              <p className="text-xs text-slate-600">{text ? "Opens a text with your arrival time. You hit send." : "Opens a text with your arrival time. Pick the customer, then hit send."}</p>
              <button type="button" className="min-h-[44px] text-sm font-semibold text-slate-600 underline" onClick={() => setLeaving(false)}>Never mind</button>
            </div>
          ) : <button type="button" className={`${linkButton} w-full`} onClick={() => setLeaving(true)}><Car className="h-4 w-4" /> On my way</button>) : null}
          {item.money.state !== "paid" && !future ? <Button className="h-12 w-full" onClick={() => setPaying(true)}><Check className="h-4 w-4" /> {item.done || item.money.state !== "none" ? "Got paid" : "Job done"}</Button> : null}
          {item.money.receiptInvoiceId ? <ReceiptButton key={item.money.receiptInvoiceId} item={item} invoiceId={item.money.receiptInvoiceId} /> : null}
          {item.done ? (
            <>
              <a className={`${linkButton} w-full`} href={review} onClick={() => { setReviewOpened(true); void adminFetch("/day/review-asked", { method: "POST", body: item.target }).catch(() => undefined); }}>
                <Star className="h-4 w-4" /> {asked ? "Open review text again" : "Ask for a review"}
              </a>
              <p className="text-xs text-slate-600">{asked ? "You already opened this text once." : text ? "Opens a text you can check first. You hit send." : "Opens a text. Pick the customer, then hit send."}</p>
            </>
          ) : null}
          {canUndo ? <button type="button" disabled={busy} className="min-h-[44px] text-sm font-semibold text-slate-600 underline" onClick={undo}>{item.money.paidCents ? "Undo payment" : "Undo job done"}</button> : null}
          {"calendarUid" in item.target ? <button type="button" disabled={busy} className="min-h-[44px] text-sm font-semibold text-slate-600 underline" onClick={() => {
            const target = item.target;
            void run("Take this off My Day? It stays on your Google Calendar, and the customer won't be told.", () => adminFetch("/day/hide-calendar", { method: "POST", body: target }), `${item.name} is off your list.`);
          }}>{future ? "Hide this job" : "Didn't happen"}</button> : null}
          {error ? <Notice tone="error">{error}</Notice> : null}
          {item.edit ? <button type="button" className="min-h-[44px] text-sm font-semibold text-slate-600 underline" onClick={onEdit}>Edit job</button> : null}
        </div>
      )}
    </article>
  );
}
function ReceiptButton({ item, invoiceId }: { item: DayItem; invoiceId: string }) {
  const [ready, setReady] = useState<{ facts: DayReceipt; file: File } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  // Load first, share on the next tap: iPhone only opens its share sheet straight from a tap.
  async function prepare() {
    setBusy(true);
    setError("");
    try {
      const [facts, pdf] = await Promise.all([adminFetch<DayReceipt>(`/day/receipt/${invoiceId}`), adminFile(`/invoices/${invoiceId}/receipt.pdf`)]);
      setReady({ facts, file: new File([pdf.blob], pdf.filename ?? `PPTVInstall-Receipt-${facts.number}.pdf`, { type: "application/pdf" }) });
    } catch (e) { setError(describeError(e)); }
    setBusy(false);
  }
  async function sharePdf(file: File) {
    setNote("");
    try {
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; }
      await adminDownload(`/invoices/${invoiceId}/receipt.pdf`, file.name);
      setNote("Saved to your downloads. Attach it to a text or email.");
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) setNote("Couldn't open sharing. Use Text receipt instead.");
    }
  }
  if (!ready) return (
    <>
      <button type="button" disabled={busy} className={`${linkButton} w-full`} onClick={() => void prepare()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Making receipt" /> : <Receipt className="h-4 w-4" />} Send receipt</button>
      {error ? <Notice tone="error">{error}</Notice> : null}
    </>
  );
  const message = receiptText(item.name, ready.facts);
  return (
    <div className="space-y-2 rounded-xl bg-slate-50 p-3">
      <p className="break-words text-sm text-slate-700">{message}</p>
      <div className="grid grid-cols-2 gap-2">
        <a className={linkButton} href={textHref(item.phone, message)}><MessageSquare className="h-4 w-4" /> Text receipt</a>
        <button type="button" className={linkButton} onClick={() => void sharePdf(ready.file)}><Receipt className="h-4 w-4" /> Send PDF</button>
      </div>
      <p className="text-xs text-slate-600">{smsHref(item.phone) ? "Check it, then hit send." : "Pick the customer, then hit send."} Nothing goes out by itself.</p>
      {note ? <p role="status" className="text-sm text-slate-700">{note}</p> : null}
    </div>
  );
}
function Tag({ tone, children }: { tone: "good" | "warn"; children: ReactNode }) {
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-bold ${tone === "good" ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-900"}`}>{children}</span>;
}

function PaidForm({ item, onClose, onSaved }: { item: DayItem; onClose: () => void; onSaved: (message: string) => Promise<void> }) {
  const alreadyPaid = item.money.paidCents;
  const [price, setPrice] = useState(dollars(item.money.totalCents || item.priceCents));
  const [method, setMethod] = useState<Method | "not_yet" | null>(null);
  const [part, setPart] = useState<string | null>(null);
  const [tip, setTip] = useState("");
  const past = item.dateKey < atlantaDateKey();
  const [paidOn, setPaidOn] = useState(past ? item.dateKey : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = `pay-${item.key}`;
  const total = dollarsToCents(price);
  const balance = total === null ? null : total - alreadyPaid;
  const amount = part === null ? balance : dollarsToCents(part);
  const paid = method !== null && method !== "not_yet";

  async function save() {
    if (!total) return setError("Enter the job price first.");
    if (!method) return setError("Pick how they paid, or Not yet.");
    const tipCents = tip.trim() ? dollarsToCents(tip) : 0;
    if (tipCents === null) return setError("Check the tip amount.");
    if (paid && (!amount || amount <= 0)) return setError("Check the amount they paid.");
    setBusy(true);
    setError("");
    try {
      // Website bookings keep their own done/not done status.
      if ("bookingId" in item.target && !item.done) {
        await setBookingStatus(item.target.bookingId, "completed");
      }
      await adminFetch("/day/settle", { method: "POST", body: { target: item.target, totalCents: total, payment: paid ? { amountCents: amount, method, tipCents, ...(past && paidOn ? { receivedOn: paidOn } : {}) } : null } });
      await onSaved(paid ? `Saved. ${money(amount)} from ${item.name}${tipCents ? ` plus a ${money(tipCents)} tip` : ""}.` : `Saved. ${item.name} still owes you ${money(balance)}.`);
    } catch (e) {
      setError(describeError(e));
      setBusy(false);
    }
  }

  return (
    <form className="space-y-4 rounded-xl bg-slate-50 p-3" onSubmit={(e) => { e.preventDefault(); if (!busy) void save(); }}>
      <Field label="Job price" htmlFor={`${id}-price`} hint={alreadyPaid ? `${money(alreadyPaid)} already paid, so the price is locked.` : "Leave the tip out."}>
        <input id={`${id}-price`} className={inputClass} inputMode="decimal" placeholder="$" value={price} disabled={alreadyPaid > 0} onChange={(e) => setPrice(e.target.value)} />
      </Field>
      <div className="space-y-1.5">
        <p className="text-sm font-semibold text-slate-800">Did you get paid?</p>
        <Segmented label="Did you get paid?" columns={3} value={method} options={METHODS} onChange={setMethod} />
      </div>
      {paid ? (
        <>
          {part === null ? <button type="button" className="min-h-[44px] text-sm font-semibold text-blue-700 underline" onClick={() => setPart(dollars(balance))}>They only paid part</button> : (
            <Field label="How much did they pay?" htmlFor={`${id}-part`}><input id={`${id}-part`} className={inputClass} inputMode="decimal" placeholder="$" value={part} onChange={(e) => setPart(e.target.value)} /></Field>
          )}
          <Field label="Tip (if any)" htmlFor={`${id}-tip`}><input id={`${id}-tip`} className={inputClass} inputMode="decimal" placeholder="$0" value={tip} onChange={(e) => setTip(e.target.value)} /></Field>
          {past ? <Field label="What day did they pay?" htmlFor={`${id}-day`}><input id={`${id}-day`} type="date" required className={inputClass} max={atlantaDateKey()} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} /></Field> : null}
        </>
      ) : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" className="h-12" disabled={busy} onClick={onClose}>Back</Button>
        <Button type="submit" className="h-12" disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Saving" /> : paid && amount ? `Save ${money(amount)}` : "Save"}</Button>
      </div>
    </form>
  );
}

function JobForm({ item, onClose, onSaved }: { item: DayItem | null; onClose: () => void; onSaved: (message: string) => Promise<void> }) {
  const start = item?.edit;
  const [f, setF] = useState({ name: start?.name ?? "", phone: start?.phone ?? "", street: start?.street ?? "", city: start?.city ?? "", zip: start?.zip ?? "", what: start?.what ?? "", date: start?.date ?? atlantaDateKey(), time: start?.time ?? "", price: dollars(start?.priceCents), notes: start?.notes ?? "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = (key: keyof typeof f, label: string, props: Record<string, unknown> = {}) => (
    <Field label={label} htmlFor={`job-${key}`}><input id={`job-${key}`} className={inputClass} value={f[key]} onChange={(e) => setF((v) => ({ ...v, [key]: e.target.value }))} {...props} /></Field>
  );
  async function run(action: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError("");
    try { await action(); await onSaved(message); } catch (e) { setError(describeError(e)); setBusy(false); }
  }
  function save() {
    const priceCents = f.price.trim() ? dollarsToCents(f.price) : null;
    if (f.price.trim() && priceCents === null) return setError("Check the price.");
    const { price: _price, ...rest } = f;
    void run(() => adminFetch(item && "jobId" in item.target ? `/day/jobs/${item.target.jobId}` : "/day/jobs", { method: item ? "PATCH" : "POST", body: { ...rest, priceCents } }), item ? "Job updated." : "Job added.");
  }
  return (
    <form aria-label={item ? "Edit job" : "Add a job"} className="space-y-4 rounded-2xl border border-blue-200 bg-white p-4 shadow-sm" onSubmit={(e) => { e.preventDefault(); if (!busy) save(); }}>
      <h2 className="text-lg font-bold text-slate-900">{item ? "Edit job" : "Add a job"}</h2>
      {input("name", "Customer name", { required: true, autoComplete: "off" })}
      {input("what", "What's the job?", { required: true, placeholder: "2 TVs, hide the wires", maxLength: 120 })}
      <div className="grid grid-cols-2 gap-3">{input("date", "Day", { type: "date", required: true })}{input("time", "Time", { type: "time", required: true })}</div>
      {input("phone", "Phone", { type: "tel", autoComplete: "off" })}
      {input("street", "Address", { autoComplete: "off", placeholder: "Street and unit" })}
      <div className="grid grid-cols-2 gap-3">{input("city", "City", { autoComplete: "off" })}{input("zip", "ZIP", { inputMode: "numeric", maxLength: 5, autoComplete: "off" })}</div>
      {input("price", "Price", { inputMode: "decimal", placeholder: "$" })}
      {input("notes", "Notes (only you see these)", { maxLength: 1000, placeholder: "Gate code, ladder, mount…" })}
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" className="h-12" disabled={busy} onClick={onClose}>Back</Button>
        <Button type="submit" className="h-12" disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Saving" /> : "Save job"}</Button>
      </div>
      {item && "jobId" in item.target && item.money.state === "none" ? (
        <button type="button" disabled={busy} className="min-h-[44px] w-full text-sm font-semibold text-red-700 underline" onClick={() => {
          const jobId = "jobId" in item.target ? item.target.jobId : "";
          if (window.confirm("Take this job off your list? The customer won't be told.")) void run(() => adminFetch(`/day/jobs/${jobId}/remove`, { method: "POST" }), "Job removed.");
        }}>Remove job</button>
      ) : null}
    </form>
  );
}

/** Calendar notes can be long; keep the card short until tapped. */
function Notes({ text }: { text: string }) {
  const box = "whitespace-pre-wrap break-words rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700";
  if (text.length <= 140) return <p className={box}>{text}</p>;
  return <details className={box}><summary className="min-h-[28px] cursor-pointer font-semibold">Notes</summary>{text}</details>;
}
