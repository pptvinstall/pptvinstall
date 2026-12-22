import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { AlertCircle, ArrowRight, ShieldCheck } from "lucide-react";

import { formatPrice } from "@/data/pricing-data";
import { priceReasons } from "@/data/tv-prices";
import { cn } from "@/lib/utils";
import { estimateInstallTime, installTimeLabel } from "@shared/install-time";
import { FAR_ZIP_NOTE } from "@/lib/travel-pricing";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import ReviewCard from "@/components/ReviewCard";
import { Button } from "@/components/ui/button";
import {
  OUTLET_DISTANCE_QUESTION,
  lineReason,
  quoteDisplayState,
  quoteHasUnpricedLines,
  quoteTotalLabel,
  type OutletDistanceAnswer,
} from "@/components/ui/quote-tool/shared";
import { SelectorButton } from "@/components/ui/quote-tool/QuoteComponents";
import { businessPhone, useQuoteContext } from "@/components/ui/quote-tool/useQuoteState";
import QuotePackages from "@/components/ui/quote-tool/QuotePackages";

type PaymentOptions = { labels: string[]; hostedCheckout: boolean; provider: string | null };
const providerLabel = (provider: string | null) => provider === "stripe" ? "Stripe" : provider === "square" ? "Square" : "secure checkout";

function PaymentPanel({ paymentOptions }: { paymentOptions: PaymentOptions }) {
  return (
    <div className="rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start gap-3">
        <div className="rounded-xl bg-green-50 p-2 text-green-700">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-500">Payment options</p>
          <h5 className="mt-1 text-lg font-extrabold text-slate-900">How you can pay</h5>
          <p className="mt-2 text-sm font-semibold text-slate-800">{paymentOptions.labels.join(" · ")}</p>
          {paymentOptions.hostedCheckout ? (
            <div className="mt-3 rounded-xl border border-green-200 bg-green-50 p-3">
              <p className="text-xs font-bold uppercase tracking-wide text-green-800">Secure online checkout: {providerLabel(paymentOptions.provider)}</p>
              <p className="mt-1 text-xs leading-5 text-green-900">Card and eligible wallet payments open on the provider&apos;s hosted page. PPTVInstall never collects or stores your raw card number.</p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default function QuoteResults() {
  const [paymentOptions, setPaymentOptions] = useState<PaymentOptions>({ labels: ["Cash", "Zelle", "Apple Pay"], hostedCheckout: false, provider: null });
  useEffect(() => {
    let cancelled = false;
    fetch("/api/payment-options")
      .then((res) => res.ok ? res.json() : null)
      .then((data) => {
        if (!cancelled && data?.labels) setPaymentOptions({ labels: data.labels, hostedCheckout: Boolean(data.hostedCheckout), provider: typeof data.provider === "string" ? data.provider : null });
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  const {
    quote,
    reviewGroups,
    reviewFlags,
    reviewDiscountLabel,
    reviewNeedsPhotoHelper,
    formState,
    describeOutletFollowUpNeeded,
    describeOutletAnswer,
    setDescribeOutletAnswer,
    promo,
    totalToPay,
    setError,
    handleReviewApproval,
    handleScheduleNow,
    handleEditQuote,
    step,
    priceSource,
    quoteLink,
    textUsHref,
    emailUsHref,
    textMyselfHref,
    copyQuoteLink,
    linkCopied,
  } = useQuoteContext();

  if (step !== "review" || !quote) return null;

  // Issue #35: never render a $0 review-only quote as a price, and never
  // present a partial total as the whole price.
  const displayState = quoteDisplayState(quote);
  const unpriced = quoteHasUnpricedLines(quote);
  const installTime = estimateInstallTime(quote.groups);
  const travelToConfirm = quote.travelFee === "out_of_range";
  // One list of things to check. The far-ZIP note already has its own travel box.
  const notesToCheck = [
    ...reviewFlags,
    ...(quote.followUp && quote.followUp !== OUTLET_DISTANCE_QUESTION ? [quote.followUp] : []),
  ].filter((note) => note !== FAR_ZIP_NOTE
    // The review box at the top already says this one.
    && !(quote.requiresReview && /brick\/stone fireplace mounting starts at/.test(note)));

  return (
    <motion.div
      key="review"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      className="space-y-6 p-6 md:p-8"
    >
      <div className="space-y-2">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-blue-600">Review Your Quote</p>
        <h4 className="text-3xl font-extrabold text-slate-900">Make sure everything looks right</h4>
        <p className="text-base leading-7 text-slate-700">{quote.summary}</p>
      </div>

      {quote.requiresReview ? (
        <Alert className="border-amber-200 bg-amber-50 text-amber-900">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Needs our review. This is an estimate, not a booking.</AlertTitle>
          <AlertDescription>
            <ul className="list-disc space-y-1 pl-5">
              {(quote.reviewReasons ?? []).map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
            <p className="mt-2">{unpriced ? "The total below covers the priced items only. We'll send you the rest before you book." : "We'll confirm this with you before you book."} You don&apos;t pay anything now.</p>
          </AlertDescription>
        </Alert>
      ) : null}

      {describeOutletFollowUpNeeded ? (
        <div className="rounded-[28px] border border-blue-200 bg-blue-50 p-5 shadow-sm">
          <div className="space-y-2">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-blue-700">Quick Clarification</p>
            <h5 className="text-lg font-bold text-slate-900">{OUTLET_DISTANCE_QUESTION}</h5>
            <p className="text-sm text-slate-600">This only applies to the standard wire-concealment part of your quote, not the fireplace portion.</p>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {[
              { value: "yes", label: "Yes" },
              { value: "no", label: "No" },
              { value: "not_sure", label: "Not sure" },
            ].map((option) => (
              <SelectorButton
                key={option.value}
                selected={describeOutletAnswer === option.value}
                onClick={() => {
                  setDescribeOutletAnswer(option.value as OutletDistanceAnswer);
                  setError("");
                }}
              >
                {option.label}
              </SelectorButton>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-500">
            {describeOutletAnswer === "yes"
              ? "Great — we'll keep the standard concealment path."
              : describeOutletAnswer === "no"
                ? "Thanks — we'll keep the current estimate and clearly note that extra work may be needed."
                : describeOutletAnswer === "not_sure"
                  ? "No problem — we'll keep the estimate and note that a quick confirmation may be needed."
                  : "A quick answer helps us present the cleanest review and set expectations clearly."}
          </p>
        </div>
      ) : null}

      <div className={cn("grid gap-4", promo ? "md:grid-cols-3" : "md:grid-cols-2")}>
        <div className="rounded-[28px] bg-slate-900 p-5 text-white shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-300">
            {displayState === "partial" && unpriced ? "Priced so far" : displayState === "partial" ? "Estimate, not final" : "Estimated Total"}
          </p>
          {displayState === "review-only" ? (
            <p className="mt-3 text-3xl font-extrabold">Custom quote required</p>
          ) : (
            <p className="mt-3 text-4xl font-extrabold">{quoteTotalLabel(quote, totalToPay)}</p>
          )}
          <p className="mt-2 text-sm text-slate-300">
            {displayState === "review-only"
              ? "Part of this job is custom-quoted, so there's no instant total. Send it for review and we'll confirm your price — nothing is booked or charged yet."
              : displayState === "partial"
                ? unpriced
                  ? "Some items still need a price, so the final total will be higher."
                  : "This covers everything listed below. We check the details, then confirm your booking."
                : "This covers everything listed below."}
          </p>
        </div>
        <div className="rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">Travel</p>
          <p className="mt-3 text-2xl font-extrabold text-slate-900">{travelToConfirm ? "We'll confirm" : "Included"}</p>
          <p className="mt-2 text-sm text-slate-500">{travelToConfirm ? "If there's a travel cost, we'll tell you before you book." : "No travel fee for your ZIP."}</p>
        </div>
        {promo ? (
          <div className="rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">Promo code</p>
            <p className="mt-3 text-2xl font-extrabold text-slate-900">{promo.status === "applied" ? `${formatPrice(promo.amount)} off` : promo.code}</p>
            <p className="mt-2 text-sm text-slate-500">
              {promo.status === "applied"
                ? `${promo.code} is already taken off your total.`
                : promo.status === "too_small"
                  ? `This code works on ${promo.minimumTotal && promo.minimumTotal > 200 ? "fireplace jobs" : "jobs"} of ${formatPrice(promo.minimumTotal ?? 0)} or more.`
                  : "Not taken off yet. If your job qualifies, we take it off once when we confirm your price."}
            </p>
          </div>
        ) : null}
      </div>

      {notesToCheck.length > 0 ? (
        <Alert className="border-amber-200 bg-amber-50 text-amber-900">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Please double-check</AlertTitle>
          <AlertDescription>
            <ul className="list-disc space-y-1 pl-5">
              {notesToCheck.map((note) => <li key={note}>{note}</li>)}
            </ul>
            <p className="mt-2">Something different? Tap Edit Quote, or text {businessPhone}.</p>
          </AlertDescription>
        </Alert>
      ) : null}

      {reviewNeedsPhotoHelper ? (
        <p className="text-sm text-slate-500">
          Photos help us confirm pricing faster for fireplace, brick, or custom concealment jobs.
        </p>
      ) : null}

      {formState.notes.trim() ? (
        <div className="rounded-3xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
          <p className="font-semibold text-slate-900">Your notes</p>
          <p className="mt-2 leading-6">{formState.notes}</p>
        </div>
      ) : null}

      {/* Packages present firm whole-project totals, so they render ONLY for
          firm quotes. On a partial/review quote they would contradict the
          review state above (e.g. a 98" custom-quote TV shown as a $100
          "whole-project total") — found in browser testing, 2026-11-27. */}
      {priceSource === "catalog" && displayState === "firm" ? <QuotePackages /> : null}

      <section aria-labelledby="itemized-estimate-heading" className="space-y-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-600">Itemized estimate</p>
          <h5 id="itemized-estimate-heading" className="mt-1 text-xl font-extrabold text-slate-900">What you&apos;re paying for</h5>
        </div>

        <div className="space-y-4">
          {reviewGroups.map((group) => (
            <div key={group.title} className="rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4">
                <h4 className="text-lg font-bold text-slate-900">{group.title}</h4>
                {group.subtitle ? <p className="text-sm text-slate-500">{group.subtitle}</p> : null}
              </div>
              <div className="space-y-3">
                {group.items.map((item) => (
                  <div key={`${group.title}-${item.name}-${item.lineTotal}`} className="flex items-start justify-between gap-4 text-sm">
                    <div className="text-slate-700">
                      {item.qty && item.qty > 1 ? `${item.qty}x ${item.name}` : item.name}
                      {lineReason(item.name) ? <p className="mt-0.5 text-xs leading-5 text-slate-500">{lineReason(item.name)}</p> : null}
                    </div>
                    <div className={cn("shrink-0 font-semibold", item.lineTotal < 0 ? "text-green-700" : "text-slate-900")}>
                      {item.lineTotal === 0 && /custom quote|scope review|assessment required/i.test(item.name)
                        ? "Custom"
                        : <>{item.lineTotal < 0 ? "-" : ""}{formatPrice(Math.abs(item.lineTotal))}</>}
                    </div>
                  </div>
                ))}
              </div>
              {group.items.length > 1 ? (
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4 text-sm font-bold">
                  <span className="text-slate-500">Subtotal</span>
                  <span className="text-slate-900">{formatPrice(group.subtotal)}</span>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </section>

      <div className="rounded-[28px] bg-slate-900 p-5 text-white">
        {quote.discount > 0 || promo?.status === "applied" ? (
          <div className="mb-4 space-y-2 border-b border-white/10 pb-4 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-300">Subtotal</span>
              <span>{formatPrice(quote.subtotal)}</span>
            </div>
            {quote.discount > 0 ? (
              <div className="flex items-center justify-between text-green-300">
                <span>{reviewDiscountLabel}</span>
                <span>-{formatPrice(quote.discount)}</span>
              </div>
            ) : null}
            {promo?.status === "applied" ? (
              <div className="flex items-center justify-between text-green-300">
                <span>Promo {promo.code}</span>
                <span>-{formatPrice(promo.amount)}</span>
              </div>
            ) : null}
          </div>
        ) : null}
        <div className="flex items-center justify-between text-xl font-extrabold">
          <span>{displayState === "partial" && unpriced ? "PRICED SO FAR" : displayState === "partial" ? "ESTIMATE" : "TOTAL"}</span>
          <span>{displayState === "review-only" ? "Custom quote required" : quoteTotalLabel(quote, totalToPay)}</span>
        </div>
      </div>

      <div className="rounded-[28px] border border-slate-200 bg-white p-5 text-sm leading-6 text-slate-600 shadow-sm">
        {quote.groups.some((group) => group.title.startsWith("TV ")) ? (
          <>
            <p className="font-bold text-slate-900">Included with every TV mount</p>
            <ul className="mt-1 list-disc pl-5">{priceReasons.included.map((line) => <li key={line}>{line}</li>)}</ul>
          </>
        ) : null}
        <p className="mt-3"><span className="font-bold text-slate-900">Time on site:</span> {installTime ? `about ${installTimeLabel(installTime)}` : "we'll tell you when we confirm the price"}</p>
      </div>

      <PaymentPanel paymentOptions={paymentOptions} />

      <p className="text-xs font-medium text-slate-500">
        If anything on site changes the price, we&apos;ll tell you before we start.
      </p>

      <div className="grid gap-3 md:grid-cols-2">
        <Button
          className="h-14 rounded-2xl bg-blue-600 text-base font-bold text-white hover:bg-blue-500 disabled:opacity-60"
          disabled={describeOutletFollowUpNeeded && !describeOutletAnswer}
          onClick={displayState === "firm" ? handleScheduleNow : handleReviewApproval}
        >
          {displayState === "review-only" ? "Send for review" : displayState === "partial" ? "Send for review" : "Choose a time"} <ArrowRight className="h-4 w-4" />
        </Button>
        <Button type="button" variant="outline" className="h-14 rounded-2xl" onClick={handleEditQuote}>
          Edit Quote
        </Button>
      </div>

      <div className="space-y-3 rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm" data-testid="quote-share">
        <p className="font-bold text-slate-900">Rather text or email this quote?</p>
        <div className="grid grid-cols-2 gap-3">
          <a href={textUsHref} className="flex h-12 items-center justify-center rounded-2xl border border-slate-300 text-sm font-bold text-slate-900">Text us</a>
          <a href={emailUsHref} className="flex h-12 items-center justify-center rounded-2xl border border-slate-300 text-sm font-bold text-slate-900">Email us</a>
        </div>
        {quoteLink ? (
          <>
            <p className="pt-2 font-bold text-slate-900">Not ready? Save it for later</p>
            <div className="grid grid-cols-2 gap-3">
              <a href={textMyselfHref} className="flex h-12 items-center justify-center rounded-2xl border border-slate-300 text-sm font-bold text-slate-900">Text it to myself</a>
              <button type="button" onClick={copyQuoteLink} className="h-12 rounded-2xl border border-slate-300 text-sm font-bold text-slate-900">{linkCopied ? "Link copied" : "Copy my link"}</button>
            </div>
            <p className="text-sm text-slate-500">It&apos;s also saved on this phone for 30 days. Prices can change until you book.</p>
          </>
        ) : null}
        {displayState === "firm" ? (
          <button type="button" className="min-h-11 text-sm font-semibold text-blue-600" disabled={describeOutletFollowUpNeeded && !describeOutletAnswer} onClick={handleReviewApproval}>Or leave your number and we&apos;ll contact you</button>
        ) : null}
      </div>

      <ReviewCard />
    </motion.div>
  );
}
