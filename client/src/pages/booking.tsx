import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLocation } from "wouter";

import { useToast } from "@/hooks/use-toast";
import { trackEvent } from "@/lib/analytics";
import { fetchNextAvailableSlot, fetchTakenSlots } from "@/lib/availability";
import { cn } from "@/lib/utils";
import { loadBookingDetails, rememberBookingDetails, forgetBookingDetails } from "@/lib/booking-memory";
import { blockMinutesFor } from "@shared/schedule";

import BookingLoadingState from "@/pages/booking/BookingLoadingState";
import {
  QUOTE_KEY,
  buildReviewItems,
  calculateRoughEstimate,
  directBookingNeedsQuote,
  createInitialDetails,
  createInitialQuickDetails,
  firstInvalidField,
  getAvailableSlots,
  nextAvailableDate,
  notesWithExtras,
  validateDetails,
  type BookingStep,
  type Details,
  type EntryMode,
  type PendingQuote,
  type QuickDetails,
} from "@/pages/booking/shared";

const QuoteSummaryCard = lazy(() => import("@/pages/booking/QuoteSummaryCard"));
const BookingEntryFlow = lazy(() => import("@/pages/booking/BookingEntryFlow"));
const BookingDateTimeStep = lazy(() => import("@/pages/booking/BookingDateTimeStep"));
const BookingDetailsStep = lazy(() => import("@/pages/booking/BookingDetailsStep"));
const BookingReviewStep = lazy(() => import("@/pages/booking/BookingReviewStep"));

export default function Booking(){return <BookingFlow/>;}
export function InlineBooking({inlineQuote,onInlineBack}:{inlineQuote:PendingQuote;onInlineBack:()=>void}){return <BookingFlow inlineQuote={inlineQuote} onInlineBack={onInlineBack}/>;}
function BookingFlow({inlineQuote,onInlineBack}: {inlineQuote?: PendingQuote;onInlineBack?:()=>void} = {}) {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [pendingQuote, setPendingQuote] = useState<PendingQuote | null>(inlineQuote??null);
  const [quoteExpanded, setQuoteExpanded] = useState(false);
  const [entryMode, setEntryMode] = useState<EntryMode>(null);
  const [directConfigured, setDirectConfigured] = useState(false);
  const [step, setStep] = useState<BookingStep>(1);
  const [date, setDate] = useState<Date>();
  const [time, setTime] = useState("");
  const [heldSlot, setHeldSlot] = useState("");
  const [takenSlots, setTakenSlots] = useState<string[]>([]);
  const [availabilityDate, setAvailabilityDate] = useState("");
  const [availabilityError, setAvailabilityError] = useState("");
  const [availabilityAttempt, setAvailabilityAttempt] = useState(0);
  const [slotConflict, setSlotConflict] = useState("");
  const [sameDayMessage, setSameDayMessage] = useState("");
  const [sameDayJump, setSameDayJump] = useState<Date | null>(null);
  const [sameDayJumpSlot, setSameDayJumpSlot] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [inlineReceipt,setInlineReceipt] = useState<{reference:string;date:string;time:string;verified:boolean;email:boolean}|null>(null);
  const [inlineUncertain,setInlineUncertain] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<keyof Details, string>>>({});
  const [details, setDetails] = useState<Details>(()=>({...createInitialDetails(),zipCode:inlineQuote?.zipCode??""}));
  const [hasSavedDetails, setHasSavedDetails] = useState(() => Boolean(loadBookingDetails()));
  const [rememberOnDevice, setRememberOnDevice] = useState(false);

  function useSavedDetails() {
    const saved = loadBookingDetails();
    if (!saved) { setHasSavedDetails(false); return; }
    if (pendingQuote?.zipCode && pendingQuote.zipCode !== saved.zipCode) {
      // The saved address is for another ZIP; do not silently change a priced quote.\n      setDetails(current => ({ ...current, firstName: saved.firstName, lastName: saved.lastName, phone: saved.phone, email: saved.email }));
      toast({ title: "Contact details added", description: "Your saved address is in a different ZIP. Enter the address for this quote." });
    } else {
      setDetails(current => ({ ...current, ...saved }));
    }
    setErrors({});
  }

  function forgetSavedDetails() {
    if (forgetBookingDetails()) { setHasSavedDetails(false); setRememberOnDevice(false); }
    else toast({ title: "Could not clear saved details", description: "Clear this site’s data in your browser settings.", variant: "destructive" });
  }
  const [extras, setExtras] = useState<string[]>([]);
  const [quickDetails, setQuickDetails] = useState<QuickDetails>(createInitialQuickDetails);

  // Each step is a different height, so without this a phone is left looking at the footer.
  const progressRef = useRef<HTMLDivElement>(null);
  const screen = !pendingQuote && !directConfigured ? "entry" : `step-${step}`;
  const lastScreen = useRef<string | null>(null);
  useEffect(() => {
    const previous = lastScreen.current;
    lastScreen.current = screen;
    // The first screen and a saved quote loading in are not steps the customer took.
    if (previous === null || (previous === "entry" && pendingQuote)) return;
    if(inlineQuote)return;
    if (screen === "entry") window.scrollTo(0, 0);
    else progressRef.current?.scrollIntoView({ block: "start" });
  }, [screen, pendingQuote]);

  // Take the customer to the first box that needs fixing.
  const showFirstProblem = (problems: Partial<Record<keyof Details, string>>) => {
    const field = firstInvalidField(problems);
    if (!field) return;
    window.requestAnimationFrame(() => {
      const input = document.getElementById(`booking-${field}`);
      input?.focus({ preventScroll: true });
      input?.scrollIntoView({ block: "center" });
    });
  };

  useEffect(() => {
    if(!inlineQuote)trackEvent("booking_page_visit", { path: "/booking" });
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || inlineQuote) return;
    try {
      const raw = window.localStorage.getItem(QUOTE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as PendingQuote;
      setPendingQuote(parsed);
      if (parsed.zipCode) {
        setDetails((current) => ({ ...current, zipCode: parsed.zipCode || "" }));
      }
    } catch (error) {
      console.error("Could not parse pending quote:", error);
    }
  }, []);

  // How long this job takes decides which times can be offered. The server works it out again on its own.
  const jobMinutes = useMemo(
    () => blockMinutesFor(pendingQuote ? { quoteGroups: pendingQuote.groups } : { source: "direct_booking", quickDetails }),
    [pendingQuote, quickDetails],
  );

  useEffect(() => {
    if (!date) {
      setTakenSlots([]);
      setSameDayMessage("");
      return;
    }

    const controller = new AbortController();
    const requestedDate = format(date, "yyyy-MM-dd");
    setAvailabilityDate("");
    setAvailabilityError("");
    setSameDayMessage("");
    setSameDayJump(null);
    setSameDayJumpSlot("");
    fetchTakenSlots(requestedDate, controller.signal, fetch, 8_000, jobMinutes)
      .then((data) => {
        if (controller.signal.aborted) return;
        setTakenSlots(data);
        setAvailabilityDate(requestedDate);
        setTime((current) => getAvailableSlots(date, data).includes(current) ? current : "");
        setHeldSlot((current) => getAvailableSlots(date, data).includes(current) ? current : "");
        const isToday = date.toDateString() === new Date().toDateString();
        const availableToday = getAvailableSlots(date, data);
        if (isToday && availableToday.length === 0) {
          const jump = nextAvailableDate(new Date(), {
            [format(date, "yyyy-MM-dd")]: data,
          });
          if (jump) {
            setSameDayJump(jump.date);
            setSameDayJumpSlot(jump.slot);
            setSameDayMessage(`No more slots available today. Try ${format(jump.date, "EEE, MMM d")} at ${jump.slot}; we'll check availability when you select it.`);
          } else {
            setSameDayJump(null);
            setSameDayJumpSlot("");
            setSameDayMessage("No more same-day slots are available right now.");
          }
        } else {
          setSameDayMessage("");
          setSameDayJump(null);
          setSameDayJumpSlot("");
        }
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setAvailabilityError("We couldn't check availability. Please retry or call 404-702-4748.");
      });
    return () => controller.abort();
  }, [date, availabilityAttempt, jobMinutes]);

  const isQuoteFlow = Boolean(pendingQuote);
  const roughEstimate = useMemo(() => calculateRoughEstimate(isQuoteFlow, entryMode, quickDetails), [entryMode, isQuoteFlow, quickDetails]);
  const estimatedTotal = pendingQuote?.total ?? roughEstimate?.high ?? 0;
  const availabilityReady = Boolean(date && availabilityDate === format(date, "yyyy-MM-dd"));
  const availableSlots = useMemo(() => (date && availabilityReady ? getAvailableSlots(date, takenSlots) : []), [date, takenSlots, availabilityReady]);
  const earliestAvailable = availableSlots[0] ?? "";
  const suggestedSlots = slotConflict ? availableSlots.slice(0, 3) : [];
  const reviewItems = useMemo(() => buildReviewItems(pendingQuote, entryMode, quickDetails), [entryMode, pendingQuote, quickDetails]);

  const pricingBreakdown = useMemo(() => {
    return pendingQuote
      ? JSON.stringify({ source: pendingQuote.guidedScope ? "guided_quote" : "quote_generated", ...(pendingQuote.guidedScope ? {guidedScope:pendingQuote.guidedScope}:{}), quoteSummary: pendingQuote.summary, quoteGroups: pendingQuote.groups, quoteFlags: pendingQuote.flags ?? [], promoCode: pendingQuote.promoCode, requiresReview: pendingQuote.requiresReview ?? false, reviewReasons: pendingQuote.reviewReasons ?? [], ...(pendingQuote.quoteSnapshot ? { quoteSnapshot: pendingQuote.quoteSnapshot } : {}) })
      : JSON.stringify({
          source: "direct_booking",
          entryMode,
          quickDetails,
          estimateRange: roughEstimate,
          items: reviewItems.map((item) => ({ name: item.name, price: Math.abs(item.lineTotal), qty: 1, lineTotal: Math.abs(item.lineTotal) })),
        });
  }, [entryMode, pendingQuote, quickDetails, reviewItems, roughEstimate]);

  async function findNextASAP() {
    setIsSearching(true);
    try {
      const next = await fetchNextAvailableSlot(undefined, fetch, 8_000, jobMinutes);
      const nextDate = new Date(`${next.date}T12:00:00`);
      setDate(nextDate);
      setTime(next.time);
      setHeldSlot(next.time);
      setSlotConflict("");
      trackEvent("booking_earliest_slot_selected", { date: next.date, time: next.time });
      toast({ title: "Earliest available selected", description: `${format(nextDate, "MMM d")} at ${next.time}` });
    } catch (error) {
      if (error instanceof Error && error.message === "NO_OPEN_SLOTS") {
        toast({ title: "No openings in the next 14 days", description: "Call or text 404-702-4748 and we’ll help find a time.", variant: "destructive" });
      } else {
        toast({ title: "Couldn't check for an opening", description: "Please try again or call 404-702-4748.", variant: "destructive" });
      }
    } finally {
      setIsSearching(false);
    }
  }

  function continueFromDetails() {
    const nextErrors = validateDetails(details);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length === 0) {
      setStep(3);
    } else {
      showFirstProblem(nextErrors);
    }
  }

  async function submitBooking() {
    // Issue #35: a quote still awaiting review can never become a confirmed
    // booking at the quoted total (defense in depth — the quote tool already
    // blocks Schedule Now for these, but a stale saved quote must not slip by).
    if (pendingQuote?.requiresReview || (!pendingQuote && directBookingNeedsQuote(quickDetails))) {
      toast({
        title: "This quote needs a review first",
        description: "Part of the quote is custom-priced. We'll confirm the final price with you before booking — please use the quote follow-up options or call 404-702-4748.",
        variant: "destructive",
      });
      return;
    }
    if (!date || !time || !availabilityReady || !availableSlots.includes(time)) {
      toast({ title: "Choose a time slot", description: "Please pick a date and time first.", variant: "destructive" });
      setStep(1);
      return;
    }

    const nextErrors = validateDetails(details);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setStep(2);
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `${details.firstName.trim()} ${details.lastName.trim()}`,
          email: details.email.trim(),
          phone: details.phone.trim(),
          streetAddress: details.streetAddress.trim(),
          city: details.city.trim(),
          state: details.state,
          zipCode: details.zipCode.trim(),
          notes: notesWithExtras(details.notes, extras),
          specialInstructions: notesWithExtras(details.notes, extras),
          serviceType: pendingQuote ? (pendingQuote.guidedScope ? "guided_quote" : "quote_generated") : `booking_${entryMode ?? "custom"}`,
          preferredDate: format(date, "yyyy-MM-dd"),
          appointmentTime: time,
          pricingTotal: String(estimatedTotal),
          pricingBreakdown,
          birthday: details.birthday || undefined,
          emailMarketingOptIn: details.emailMarketingOptIn,
          transactionalSmsOptIn: details.transactionalSmsOptIn,
          transactionalSmsConsentSource: "booking_form",
          smsMarketingOptIn: details.smsMarketingOptIn,
          birthdayPromoOptIn: details.birthdayPromoOptIn,
          consentSource: "booking_form",
          status: "active",
        }),
      });

      if (response.status === 409) {
        // The slot was rejected. Return to the calendar even if the refresh fails.
        setTime("");
        setHeldSlot("");
        setTakenSlots([]);
        setAvailabilityDate("");
        setSlotConflict("That time no longer works for this job. Pick another time. Your details are still here.");
        setStep(1);
        setAvailabilityAttempt((current) => current + 1);
        setIsSubmitting(false);
        return;
      }

      if (!response.ok) throw new Error("Booking status uncertain");
      // An HTTP success can outlive a malformed/empty response body. Do not
      // encourage a second submission when the server may already have saved it.
      let saved: { id?: number | string; confirmationEmailSent?: boolean } | null = null;
      try {
        const parsed: unknown = await response.json();
        if (parsed && typeof parsed === "object" && "id" in parsed) {
          const candidate = parsed as { id?: unknown; confirmationEmailSent?: unknown };
          if (typeof candidate.id === "string" || typeof candidate.id === "number") {
            saved = {
              id: candidate.id,
              confirmationEmailSent: candidate.confirmationEmailSent === true,
            };
          }
        }
      } catch {
        console.warn("Booking response could not be parsed; asking customer to verify instead of retrying.");
      }
      const receiptVerified = saved?.id !== undefined;
      if (receiptVerified && rememberOnDevice && !rememberBookingDetails(details)) {
        toast({ title: "Booking saved", description: "Your browser did not save details for next time." });
      }

      if (typeof window !== "undefined") {
        try {
          window.sessionStorage.setItem("pptvinstall_last_booking", JSON.stringify({
            reference: receiptVerified ? String(saved?.id) : "",
            date: format(date, "yyyy-MM-dd"),
            time,
            confirmationEmailSent: receiptVerified && saved?.confirmationEmailSent === true,
            status: receiptVerified ? "saved" : "unverified",
            savedAt: Date.now(),
          }));
        } catch { /* Storage failures must not encourage a duplicate booking. */ }
      }
      if (typeof window !== "undefined" && pendingQuote && receiptVerified && !inlineQuote) {
        try { window.localStorage.removeItem(QUOTE_KEY); } catch { /* best effort */ }
      }
      trackEvent(receiptVerified ? "booking_submitted" : "booking_status_unverified", {
        source: pendingQuote ? "quote" : "direct",
        // Booking number only (no customer details), so an ad platform counts a booking once.
        ...(receiptVerified ? { reference: String(saved?.id) } : {}),
      });
      if(inlineQuote){setInlineReceipt({reference:receiptVerified?String(saved?.id):"",date:format(date,"yyyy-MM-dd"),time,verified:receiptVerified,email:receiptVerified&&saved?.confirmationEmailSent===true});return;}
      setLocation("/confirmation");
    } catch (error) {
      console.error(error);
      toast({
        title: "We couldn't verify your booking status",
        description: (
          <span>
            Call or text{" "}
            <a href="tel:4047024748" className="font-bold underline">404-702-4748</a>
            {" "}to check whether your request was saved before trying again.{" "}
            <a href="sms:4047024748" className="font-bold underline">Text us</a>
          </span>
        ),
        variant: "destructive",
      });
      if(inlineQuote)setInlineUncertain(true);
      setIsSubmitting(false);
    }
  }

  // Same availability and submission logic as the existing booking page, but only the
  // missing scheduling/contact fields are asked. Quote is passed in memory, not a stale draft.
  if(inlineQuote) return <section id="inline-appointment" className="scroll-mt-20 space-y-3 px-4 py-4" aria-label="Appointment request">
    {inlineReceipt?<div role="status" className="rounded-xl border border-slate-200 p-4"><h2 className="text-lg font-bold">{inlineReceipt.verified?"Appointment request received":"Please verify your request"}</h2><p>{inlineReceipt.verified?"Your request was saved. We'll contact you to confirm the time.":"We couldn't verify whether this request was saved. Call us before trying again."}</p><p className="mt-2 font-semibold">{inlineReceipt.date} at {inlineReceipt.time}</p>{inlineReceipt.reference?<p>Reference #{inlineReceipt.reference}</p>:null}<p className="text-xs">{inlineReceipt.email?"Confirmation email submitted":"Email confirmation not verified"}</p><a className="text-blue-700 underline" href="tel:4047024748">Call 404-702-4748</a></div>:inlineUncertain?<div role="alert" className="rounded-xl bg-amber-50 p-4">We couldn't verify your request. Please <a className="font-bold underline" href="tel:4047024748">call us</a> before trying again.</div>:<form className="space-y-3" onSubmit={e=>{e.preventDefault();if(!isSubmitting)void submitBooking();}}>
      <div className="flex items-center justify-between gap-2"><h2 className="text-lg font-bold">Request your appointment</h2><Button type="button" variant="ghost" size="sm" disabled={isSubmitting} onClick={onInlineBack}>Edit estimate</Button></div>
      <div className="rounded-xl bg-slate-50 p-3"><p className="font-semibold">Current estimate: ${estimatedTotal.toFixed(2)}</p><p className="text-xs text-slate-600">{pendingQuote?.summary}</p></div>
      <fieldset disabled={isSubmitting} className="space-y-3">
        <div className="grid grid-cols-2 gap-2"><label className="text-sm font-medium">Requested date<Input type="date" min={format(new Date(),"yyyy-MM-dd")} value={date?format(date,"yyyy-MM-dd"):""} required onChange={e=>setDate(e.target.value?new Date(e.target.value+"T12:00:00"):undefined)}/></label><label className="text-sm font-medium">Requested time<select aria-label="Requested time" className="mt-1 h-10 w-full rounded-md border bg-white px-2 text-sm" value={time} required disabled={!availabilityReady} onChange={e=>setTime(e.target.value)}><option value="">{date&&!availabilityReady?"Checking…":"Choose time"}</option>{availableSlots.map(slot=><option key={slot}>{slot}</option>)}</select></label></div>
        {availabilityError?<p role="alert" className="text-xs text-red-700">{availabilityError} <button type="button" className="underline" onClick={()=>setAvailabilityAttempt(x=>x+1)}>Retry</button></p>:null}
        {slotConflict||sameDayMessage?<p role="status" className="text-xs text-amber-900">{slotConflict||sameDayMessage}</p>:null}
        <div className="grid grid-cols-2 gap-2">{([['firstName','First name','text','given-name'],['lastName','Last name','text','family-name'],['phone','Phone','tel','tel'],['email','Email','email','email'],['streetAddress','Street address','text','street-address'],['city','City','text','address-level2']] as const).map(([key,label,type,autocomplete])=><label key={key} className={`text-sm font-medium ${key==='streetAddress'?'col-span-2':''}`}>{label}<Input id={`booking-${key}`} type={type} autoComplete={autocomplete} value={details[key]} onChange={e=>setDetails(d=>({...d,[key]:e.target.value}))} required aria-invalid={Boolean(errors[key])}/>{errors[key]?<span className="text-xs text-red-700">{errors[key]}</span>:null}</label>)}<label className="text-sm font-medium">State<select className="h-10 w-full rounded-md border bg-white px-2" value={details.state} onChange={e=>setDetails(d=>({...d,state:e.target.value}))}><option value="GA">GA</option><option value="SC">SC</option></select></label><p className="self-end text-xs text-slate-600">ZIP: {details.zipCode} · edit estimate to change</p></div>
        <label className="block text-sm font-medium">Notes (optional)<Input value={details.notes} onChange={e=>setDetails(d=>({...d,notes:e.target.value}))} placeholder="Parking or access instructions"/></label>
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={details.transactionalSmsOptIn} onChange={e=>setDetails(d=>({...d,transactionalSmsOptIn:e.target.checked}))}/> Text me appointment confirmations and reminders (optional). Message/data rates may apply. Reply STOP to opt out.</label>
      </fieldset>
      <p className="text-xs text-slate-600">We will confirm your request, price and time before work. No payment today.</p><Button type="submit" className="w-full" disabled={isSubmitting||!availabilityReady||!time}>{isSubmitting?"Submitting…":"Send appointment request"}</Button>
    </form>}
  </section>;
  const stepFlow: Array<{ id: BookingStep; label: string }> = [
    { id: 1, label: "Date and Time" },
    { id: 2, label: "Your Details" },
    { id: 3, label: "Confirm" },
  ];

  if (!isQuoteFlow && !directConfigured) {
    return (
      <div className="min-h-screen bg-slate-50 pb-24 pt-24">
        <div className="container mx-auto max-w-5xl px-4">
          <Suspense fallback={<BookingLoadingState />}>
            <BookingEntryFlow
              isQuoteFlow={isQuoteFlow}
              entryMode={entryMode}
              quickDetails={quickDetails}
              roughEstimate={roughEstimate}
              setEntryMode={setEntryMode}
              setDirectConfigured={setDirectConfigured}
              setStep={setStep}
              setQuickDetails={setQuickDetails}
            />
          </Suspense>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-24 pt-24">
      <div className="container mx-auto max-w-5xl px-4">
        <Suspense fallback={null}>
          <QuoteSummaryCard pendingQuote={pendingQuote} quoteExpanded={quoteExpanded} onToggleExpanded={() => setQuoteExpanded((current) => !current)} />
        </Suspense>

        <div ref={progressRef} data-testid="booking-progress" className="mb-8 scroll-mt-24 rounded-[28px] border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            {stepFlow.map((entry, index) => {
              const complete = step > entry.id;
              const active = step === entry.id;
              return (
                <div key={entry.id} className="flex flex-1 items-center gap-2">
                  <div className={cn("flex h-9 w-9 items-center justify-center rounded-full border text-sm font-bold", complete ? "border-blue-600 bg-blue-600 text-white" : active ? "border-blue-600 text-blue-600" : "border-slate-200 text-slate-400")}>{complete ? <Check className="h-4 w-4" /> : entry.id}</div>
                  <p className={cn("text-sm font-semibold", active || complete ? "text-blue-600" : "text-slate-400")}>{entry.label}</p>
                  {index < 2 ? <div className="hidden h-px flex-1 bg-slate-200 md:block" /> : null}
                </div>
              );
            })}
          </div>
        </div>

        <Suspense fallback={<BookingLoadingState />}>
          {step === 1 ? (
            <BookingDateTimeStep
              isQuoteFlow={isQuoteFlow}
              roughEstimate={roughEstimate}
              date={date}
              time={time}
              heldSlot={heldSlot}
              sameDayMessage={sameDayMessage}
              sameDayJump={sameDayJump}
              sameDayJumpSlot={sameDayJumpSlot}
              slotConflict={slotConflict}
              suggestedSlots={suggestedSlots}
              availableSlots={availableSlots}
              estimatedTotal={estimatedTotal}
              jobMinutes={jobMinutes}
              earliestAvailable={earliestAvailable}
              isSearching={isSearching}
              availabilityReady={availabilityReady}
              availabilityError={availabilityError}
              onRetryAvailability={() => setAvailabilityAttempt((current) => current + 1)}
              setTime={setTime}
              setDate={setDate}
              setHeldSlot={setHeldSlot}
              setSlotConflict={setSlotConflict}
              onBackToEntry={() => { setStep(1); setEntryMode(null); setDirectConfigured(false); }}
              onFindNextASAP={findNextASAP}
              onContinue={() => setStep(2)}
            />
          ) : null}

          {step === 2 ? (
            <BookingDetailsStep
              details={details}
              errors={errors}
              setDetails={setDetails}
              hasSavedDetails={hasSavedDetails}
              rememberOnDevice={rememberOnDevice}
              setRememberOnDevice={setRememberOnDevice}
              onUseSavedDetails={useSavedDetails}
              onForgetSavedDetails={forgetSavedDetails}
              extras={extras}
              setExtras={setExtras}
              onBack={() => setStep(1)}
              onContinue={continueFromDetails}
            />
          ) : null}

          {step === 3 ? (
            <BookingReviewStep
              date={date}
              time={time}
              details={{ ...details, notes: notesWithExtras(details.notes, extras) }}
              jobMinutes={jobMinutes}
              pendingQuote={pendingQuote}
              reviewItems={reviewItems}
              estimatedTotal={estimatedTotal}
              roughEstimate={roughEstimate}
              isSubmitting={isSubmitting}
              onBack={() => setStep(2)}
              onSubmit={submitBooking}
            />
          ) : null}
        </Suspense>
      </div>
    </div>
  );
}
