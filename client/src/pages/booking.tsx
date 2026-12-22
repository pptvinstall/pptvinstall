import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { Check } from "lucide-react";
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

export default function Booking() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [pendingQuote, setPendingQuote] = useState<PendingQuote | null>(null);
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
  const [errors, setErrors] = useState<Partial<Record<keyof Details, string>>>({});
  const [details, setDetails] = useState<Details>(createInitialDetails);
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
    trackEvent("booking_page_visit", { path: "/booking" });
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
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
      ? JSON.stringify({ source: "quote_generated", quoteSummary: pendingQuote.summary, quoteGroups: pendingQuote.groups, quoteFlags: pendingQuote.flags ?? [], promoCode: pendingQuote.promoCode, requiresReview: pendingQuote.requiresReview ?? false, reviewReasons: pendingQuote.reviewReasons ?? [], ...(pendingQuote.quoteSnapshot ? { quoteSnapshot: pendingQuote.quoteSnapshot } : {}) })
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
          serviceType: pendingQuote ? "quote_generated" : `booking_${entryMode ?? "custom"}`,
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
      if (typeof window !== "undefined" && pendingQuote && receiptVerified) {
        try { window.localStorage.removeItem(QUOTE_KEY); } catch { /* best effort */ }
      }
      trackEvent(receiptVerified ? "booking_submitted" : "booking_status_unverified", {
        source: pendingQuote ? "quote" : "direct",
        // Booking number only (no customer details), so an ad platform counts a booking once.
        ...(receiptVerified ? { reference: String(saved?.id) } : {}),
      });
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
      setIsSubmitting(false);
    }
  }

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
