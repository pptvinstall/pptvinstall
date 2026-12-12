import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { AlertCircle, ArrowRight, ShieldCheck } from "lucide-react";

import { formatPrice } from "@/data/pricing-data";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  OUTLET_DISTANCE_QUESTION,
  quoteDisplayState,
  type OutletDistanceAnswer,
} from "@/components/ui/quote-tool/shared";
import { SelectorButton } from "@/components/ui/quote-tool/QuoteComponents";
import { useQuoteContext } from "@/components/ui/quote-tool/useQuoteState";
import QuotePackages from "@/components/ui/quote-tool/QuotePackages";

type PaymentOptions = { labels: string[]; hostedCheckout: boolean; provider: string | null };
const providerLabel = (provider: string | null) => provider === "stripe" ? "Stripe" : provider === "square" ? "Square" : "secure checkout";

function ShareEstimate({ summary }: { summary: string }) {
  const [notice, setNotice] = useState("");
  async function share(native: boolean) {
    setNotice("");
    try {
      if (native && navigator.share) {
        await navigator.share({ text: summary });
      } else {
        await navigator.clipboard.writeText(summary);
        setNotice("Estimate copied.");
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      setNotice("Select the estimate above to copy it manually.");
    }
  }
  return (
    <details className="rounded-2xl border border-blue-200 bg-blue-50 p-4 text-sm text-slate-900">
      <summary className="cursor-pointer py-2 text-base font-bold">Save or share this estimate</summary>
      <p className="my-3 select-text whitespace-pre-line">{summary}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => void share(false)}>Copy estimate</Button>
        {typeof navigator !== "undefined" && typeof navigator.share === "function" &&
          <Button type="button" variant="outline" onClick={() => void share(true)}>Share estimate</Button>}
      </div>
      <p role="status">{notice}</p>
    </details>
  );
}

function PaymentPanel({ paymentOptions }: { paymentOptions: PaymentOptions }) {
  return (
    <div className="rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start gap-3">
        <div className="rounded-xl bg-green-50 p-2 text-green-700">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-500">Payment options</p>
          <h5 className="mt-1 text-lg font-extrabold text-slate-900">Pick what works best after your quote is approved</h5>
          <p className="mt-2 text-sm font-semibold text-slate-800">{paymentOptions.labels.join(" · ")}</p>
          {paymentOptions.hostedCheckout ? (
            <div className="mt-3 rounded-xl border border-green-200 bg-green-50 p-3">
              <p className="text-xs font-bold uppercase tracking-wide text-green-800">Secure online checkout: {providerLabel(paymentOptions.provider)}</p>
              <p className="mt-1 text-xs leading-5 text-green-900">Card and eligible wallet payments open on the provider&apos;s hosted page. PPTVInstall never collects or stores your raw card number.</p>
            </div>
          ) : (
            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs leading-5 text-slate-600">Cash, Zelle and Apple Pay are available now. Secure card checkout will appear here automatically once the hosted payment provider is connected.</p>
            </div>
          )}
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
    promoCodeInput,
    seasonalTheme,
    setError,
    handleReviewApproval,
    handleScheduleNow,
    handleEditQuote,
    step,
    priceSource,
  } = useQuoteContext();

  if (step !== "review" || !quote) return null;

  // Issue #35: never render a $0 review-only quote as a price, and never
  // present a partial total as the whole price.
  const displayState = quoteDisplayState(quote);
  const summary = [
    "Picture Perfect TV Installation",
    displayState === "review-only" ? "Custom quote required. No total yet."
      : displayState === "partial" ? "Priced items only: " + formatPrice(quote.total) + ". Additional work needs review."
      : "Estimated total: " + formatPrice(quote.total),
    ...reviewGroups.flatMap(group => [
      group.title,
      ...group.items.map(item => " - " + (item.qty && item.qty > 1 ? item.qty + "x " : "") + item.name + (item.lineTotal && displayState !== "review-only"
        ? " (" + (item.lineTotal < 0 ? "-" : "") + formatPrice(Math.abs(item.lineTotal)) + ")" : "")),
    ]),
    quote.discount > 0 && displayState !== "review-only" && "Discount: -" + formatPrice(quote.discount),
    quote.travelFee !== "out_of_range" && quote.travelFee > 0 && displayState !== "review-only" && "Travel: " + formatPrice(quote.travelFee),
    "No appointment booked or payment taken.",
    "pptvinstall.com | 404-702-4748",
  ].filter(Boolean).join("\n");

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
          <AlertTitle>Part of this quote needs a quick review before it&apos;s final</AlertTitle>
          <AlertDescription>
            <ul className="list-disc space-y-1 pl-5">
              {(quote.reviewReasons ?? []).map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
            <p className="mt-2">The total below covers the priced items only. We&apos;ll confirm the reviewed items with you before any work is booked — nothing about them is charged until you approve it.</p>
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

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-[28px] bg-slate-900 p-5 text-white shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-300">
            {displayState === "partial" ? "Priced Portion (Partial)" : "Estimated Total"}
          </p>
          {displayState === "review-only" ? (
            <p className="mt-3 text-3xl font-extrabold">Custom quote required</p>
          ) : (
            <p className="mt-3 text-4xl font-extrabold">{formatPrice(quote.total)}</p>
          )}
          <p className="mt-2 text-sm text-slate-300">
            {displayState === "review-only"
              ? "Part of this job is custom-quoted, so there's no instant total. Send it for review and we'll confirm your price — nothing is booked or charged yet."
              : displayState === "partial"
                ? "This total covers the priced items below only. The reviewed items are confirmed separately before booking — the final price may be higher."
                : "This is the whole-project estimate based on the work selected below."}
          </p>
        </div>
        <div className="rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">Travel / Route</p>
          <p className="mt-3 text-2xl font-extrabold text-slate-900">Reviewed</p>
          <p className="mt-2 text-sm text-slate-500">Distance, access, and route fit are confirmed before final booking.</p>
        </div>
        <div className="rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">Promo</p>
          <p className="mt-3 text-2xl font-extrabold text-slate-900">{promoCodeInput ? promoCodeInput : "None"}</p>
          <p className="mt-2 text-sm text-slate-500">{promoCodeInput ? "Promo will be verified before final payment." : "No promo applied right now."}</p>
        </div>
      </div>

      <PaymentPanel paymentOptions={paymentOptions} />

      {reviewFlags.length > 0 ? reviewFlags.map((flag) => (
        <Alert key={flag} className="border-amber-200 bg-amber-50 text-amber-900">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Heads up</AlertTitle>
          <AlertDescription>{flag}</AlertDescription>
        </Alert>
      )) : null}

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
          <p className="mt-1 text-sm text-slate-500">Every priced line below rolls into the whole-project total above.</p>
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
                    <div className="text-slate-700">{item.qty && item.qty > 1 ? `${item.qty}x ${item.name}` : item.name}</div>
                    <div className={cn("shrink-0 font-semibold", item.lineTotal < 0 ? "text-green-700" : "text-slate-900")}>
                      {item.lineTotal === 0 && /custom quote|scope review|assessment required/i.test(item.name)
                        ? "Custom"
                        : <>{item.lineTotal < 0 ? "-" : ""}{formatPrice(Math.abs(item.lineTotal))}</>}
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4 text-sm font-bold">
                <span className="text-slate-500">Subtotal</span>
                <span className="text-slate-900">{formatPrice(group.subtotal)}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="rounded-[28px] bg-slate-900 p-5 text-white">
        <div className="flex items-center justify-between text-sm">
          <span className="text-slate-300">Subtotal</span>
          <span>{formatPrice(quote.subtotal)}</span>
        </div>
        {quote.discount > 0 ? (
          <div className="mt-2 flex items-center justify-between text-sm text-green-300">
            <span>{reviewDiscountLabel}</span>
            <span>-{formatPrice(quote.discount)}</span>
          </div>
        ) : null}
        {quote.travelFee !== "out_of_range" && quote.travelFee > 0 ? (
          <div className="mt-2 flex items-center justify-between text-sm text-slate-200">
            <span>Travel fee</span>
            <span>+{formatPrice(quote.travelFee)}</span>
          </div>
        ) : null}
        <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-4 text-xl font-extrabold">
          <span>{displayState === "partial" ? "PRICED PORTION (PARTIAL)" : "TOTAL"}</span>
          <span>{displayState === "review-only" ? "Custom quote required" : formatPrice(quote.total)}</span>
        </div>
      </div>

      {quote.followUp && quote.followUp !== OUTLET_DISTANCE_QUESTION ? (
        <Alert className="border-amber-200 bg-amber-50 text-amber-900">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>One thing to confirm</AlertTitle>
          <AlertDescription>{quote.followUp}</AlertDescription>
        </Alert>
      ) : null}

      {seasonalTheme.promoCode ? (
        <div className="rounded-3xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
          Promo available this season: <strong>{seasonalTheme.promoCode}</strong>. We&apos;ll verify it during booking rather than auto-applying it here.
        </div>
      ) : null}

      <p className="text-xs font-medium text-slate-500">
        Final pricing may vary for complex installs. We confirm anything unusual before work begins.
      </p>

      <div className="grid gap-3 md:grid-cols-2">
        <Button
          className="h-14 rounded-2xl bg-blue-600 text-base font-bold text-white hover:bg-blue-500 disabled:opacity-60"
          disabled={describeOutletFollowUpNeeded && !describeOutletAnswer}
          onClick={displayState === "firm" ? handleScheduleNow : handleReviewApproval}
        >
          {displayState === "review-only" ? "Send for Review" : displayState === "partial" ? "Continue — Review Pending" : "Choose a time"} <ArrowRight className="h-4 w-4" />
        </Button>
        <Button type="button" variant="outline" className="h-14 rounded-2xl" onClick={handleEditQuote}>
          Edit Quote
        </Button>
        {displayState === "firm" ? (
          <Button
            type="button"
            variant="ghost"
            className="h-12 rounded-2xl md:col-span-2"
            disabled={describeOutletFollowUpNeeded && !describeOutletAnswer}
            onClick={handleReviewApproval}
          >
            Send me this quote or request a follow-up
          </Button>
        ) : null}
      </div>
      <ShareEstimate key={summary} summary={summary} />
    </motion.div>
  );
}
