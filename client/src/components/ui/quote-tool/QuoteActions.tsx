import { motion } from "framer-motion";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Copy,
  Loader2,
  Mail,
  Phone,
} from "lucide-react";

import { formatPrice } from "@/data/pricing-data";
import { estimateInstallTime, installTimeLabel } from "@shared/install-time";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { quoteDisplayState, quoteHasUnpricedLines, quoteTotalLabel } from "@/components/ui/quote-tool/shared";
import { JOB_PHOTO_OPTIONS, MAX_QUOTE_PHOTOS } from "@shared/quote-photos";
import PhotoPicker from "@/components/ui/quote-tool/PhotoPicker";
import { useQuoteContext, businessPhone, telHref, mailtoHref } from "@/components/ui/quote-tool/useQuoteState";

export default function QuoteActions() {
  const {
    quote,
    totalToPay,
    step,
    setStep,
    setLocation,
    quoteRequest,
    setQuoteRequest,
    quoteRequestError,
    quoteRequestStatus,
    nextStepIntent,
    copyStatus,
    handleScheduleNow,
    handleFollowUpRequest,
    handleEditQuote,
    copyPhoneNumber,
    resetTool,
    photos,
    setPhoto,
    photosFailed,
  } = useQuoteContext();
  const photoCount = Object.keys(photos).length;
  const installTime = quote ? estimateInstallTime(quote.groups) : null;

  return (
    <>
      {/* ── Contact Step ──────────────────────────────────────────────────── */}
      {step === "contact" && quote ? (
        <motion.div
          key="contact"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          className="space-y-6 p-6 md:p-8"
        >
          <div className="space-y-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-blue-600">Contact Info</p>
              <h4 className="text-3xl font-extrabold text-slate-900">How should we follow up?</h4>
              <p className="text-sm text-slate-500">Add your contact details, then choose whether to schedule now or get a follow-up first.</p>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-[1.1fr,0.9fr]">
            <div className="space-y-4 rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm">
              <div>
                <p className="text-sm font-semibold text-slate-900">Contact details</p>
                <p className="text-xs text-slate-500">We only use this to hold your quote and follow up.</p>
              </div>
              <Input
                value={quoteRequest.name}
                onChange={(event) => setQuoteRequest((current) => ({ ...current, name: event.target.value }))}
                name="name" autoComplete="name" aria-label="Your name"
                placeholder="Your name"
                className="h-12 rounded-xl"
              />
              <Input
                value={quoteRequest.phone}
                onChange={(event) => setQuoteRequest((current) => ({ ...current, phone: event.target.value }))}
                placeholder="Phone number"
                type="tel" name="phone" autoComplete="tel" aria-label="Phone number"
                inputMode="tel"
                className="h-12 rounded-xl"
              />
              <Input
                value={quoteRequest.email}
                onChange={(event) => setQuoteRequest((current) => ({ ...current, email: event.target.value }))}
                placeholder="Email (optional)"
                type="email" name="email" autoComplete="email" aria-label="Email (optional)"
                inputMode="email"
                className="h-12 rounded-xl"
              />
              <div className="space-y-3 rounded-2xl border border-slate-200 p-4">
                <p className="text-sm font-semibold text-slate-900">Add photos (optional)</p>
                <p className="text-xs text-slate-600">Show us where the TV will go. We'll review the photos before confirming your price. Don't include private paperwork or people.</p>
                <p className="text-xs text-slate-500" aria-live="polite">{photoCount} of {MAX_QUOTE_PHOTOS} photos added</p>
                {JOB_PHOTO_OPTIONS.map(({ key, label }) => (
                  <PhotoPicker key={key} id={key} label={label} photo={photos[key]} onChange={(photo) => setPhoto(key, photo)} limitReached={photoCount >= MAX_QUOTE_PHOTOS} />
                ))}
              </div>
              {quoteRequestError ? <p className="text-sm text-red-600">{quoteRequestError}</p> : null}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
                <p>Time on site: {installTime ? `about ${installTimeLabel(installTime)}` : "we'll tell you when we confirm the price"}.</p>
                <p className="mt-2">If anything on site changes the price, we&apos;ll tell you before we start.</p>
              </div>
            </div>

            <div className="space-y-4">
              <div className="rounded-[28px] bg-slate-900 p-5 text-white shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-300">
                  {quoteHasUnpricedLines(quote) ? "Priced so far" : "Estimated Total"}
                </p>
                {quoteDisplayState(quote) === "review-only" ? (
                  <p className="mt-3 text-3xl font-extrabold">Custom quote required</p>
                ) : (
                  <p className="mt-3 text-4xl font-extrabold">{quoteTotalLabel(quote, totalToPay)}</p>
                )}
                <p className="mt-2 text-sm text-slate-300">{quote.travelFee === "out_of_range" ? "Travel: we'll confirm before you book" : "Travel included"}</p>
              </div>

              <div className="space-y-3">
                <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">Choose your next step</p>
                {quoteDisplayState(quote) === "firm" && photoCount === 0 ? (
                  <button
                    type="button"
                    onClick={handleScheduleNow}
                    className="w-full rounded-[28px] border border-slate-200 bg-white p-5 text-left shadow-sm transition-all hover:border-blue-200 hover:shadow-md"
                  >
                    <div className="flex items-center gap-3">
                      <CalendarDays className="h-5 w-5 text-blue-600" />
                      <div>
                        <p className="font-bold text-slate-900">Schedule Now</p>
                        <p className="text-sm text-slate-500">Save this quote and move to the booking calendar.</p>
                      </div>
                    </div>
                  </button>
                ) : (
                  <div className="w-full rounded-[28px] border border-amber-200 bg-amber-50 p-5 text-left">
                    <p className="font-bold text-amber-900">Booking opens after a quick review</p>
                    <p className="mt-1 text-sm text-amber-800">
                      {photoCount > 0 ? "Send your photos below so we can check the setup and confirm your price." : "Part of this quote is custom-priced, so we confirm the final price with you first. Send it below and we’ll reply with your final price."}
                    </p>
                  </div>
                )}

                <Button
                  type="button"
                  disabled={quoteRequestStatus === "submitting"}
                  onClick={() => handleFollowUpRequest("text_confirm")}
                  className="h-14 w-full rounded-2xl bg-blue-600 text-base font-bold text-white hover:bg-blue-500"
                >
                  {photoCount > 0 ? "Send photos for review" : quoteDisplayState(quote) === "firm" ? "Send it. Contact me first" : "Send for review"}
                </Button>

                {quoteRequestStatus === "submitting" ? (
                  <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
                    <span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Saving your next step...</span>
                  </div>
                ) : null}

                <div className="grid gap-3 md:grid-cols-2">
                  <Button type="button" variant="outline" className="h-12 rounded-2xl" onClick={() => setStep("review")}>
                    Back to Review
                  </Button>
                  <Button type="button" variant="ghost" className="h-12 rounded-2xl" onClick={handleEditQuote}>
                    Edit Quote
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      ) : null}

      {/* ── Booking Step ──────────────────────────────────────────────────── */}
      {step === "booking" && quote ? (
        <motion.div
          key="booking"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          className="space-y-6 p-6 md:p-8"
        >
          <div className="space-y-4">
            <motion.div
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 260, damping: 18 }}
              className="flex h-16 w-16 items-center justify-center rounded-full bg-green-100 text-green-600"
            >
              <CheckCircle2 className="h-8 w-8" />
            </motion.div>
            <div className="space-y-1">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-blue-600">Next Step</p>
              <h4 className="text-3xl font-extrabold text-slate-900">
                {nextStepIntent === "schedule" ? "Ready to schedule" : quoteDisplayState(quote) === "firm" ? "We got your quote" : "Waiting for our review"}
              </h4>
              <p className="text-base text-slate-600">
                {nextStepIntent === "schedule"
                  ? "Your quote is saved. Continue to booking whenever you're ready."
                  : quoteDisplayState(quote) === "firm"
                    ? "We'll contact you to set a time. Nothing is booked yet."
                    : "We'll check the details and send your final price. Nothing is booked yet, and you don't pay now."}
              </p>
            </div>
          </div>

          <div className="rounded-[28px] border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-slate-900">{quoteHasUnpricedLines(quote) ? "Priced so far" : "Quote total"}</p>
                <p className="text-xs text-slate-500">Held under {quoteRequest.name || "your"} quote request</p>
              </div>
              <p className="text-3xl font-extrabold text-slate-900">
                {quoteDisplayState(quote) === "review-only" ? "Custom quote required" : quoteTotalLabel(quote, totalToPay)}
              </p>
            </div>
            <div className="mt-4 text-sm text-slate-600">
              <p>Phone: {quoteRequest.phone || businessPhone}</p>
              {quoteRequest.email ? <p className="mt-1">Email: {quoteRequest.email}</p> : null}
            </div>
          </div>

          <div className="space-y-3">
            {nextStepIntent === "schedule" ? (
              <Button className="h-14 w-full rounded-2xl bg-blue-600 text-base font-bold text-white hover:bg-blue-500" onClick={() => setLocation("/booking")}>
                Continue to Scheduling <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <div className="rounded-2xl border border-green-200 bg-green-50 p-4 text-sm text-green-900">
                {photosFailed ? "We got your quote, but a photo didn't come through. Please text it to 404-702-4748." : "We got your quote. We'll use the phone or email you gave us."}
              </div>
            )}

            <div className="rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm">
              <a href={telHref} className="flex items-center gap-3">
                <Phone className="h-5 w-5 text-blue-600" />
                <div>
                  <p className="font-bold text-slate-900">Call to book</p>
                  <p className="text-sm text-slate-500">{businessPhone}</p>
                </div>
              </a>
              <div className="mt-4 flex items-center gap-3">
                <Button type="button" variant="outline" className="h-11 rounded-2xl" onClick={copyPhoneNumber}>
                  <Copy className="mr-2 h-4 w-4" />
                  {copyStatus === "copied" ? "Copied" : "Copy number"}
                </Button>
                <a href={mailtoHref} className="text-sm font-semibold text-slate-600 transition-colors hover:text-slate-900">
                  <span className="inline-flex items-center gap-2">
                    <Mail className="h-4 w-4" />
                    Email quote
                  </span>
                </a>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <Button type="button" variant="outline" className="h-12 rounded-2xl" onClick={() => setStep("contact")}>
                Back
              </Button>
              <Button type="button" variant="ghost" className="h-12 rounded-2xl" onClick={resetTool}>
                Start over
              </Button>
            </div>
          </div>
        </motion.div>
      ) : null}
    </>
  );
}
