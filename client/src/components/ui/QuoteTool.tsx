import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { AnimatePresence } from "framer-motion";
import { AlertCircle, Sparkles } from "lucide-react";

import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { QuoteToolContext, useQuoteState, telHref, businessPhone } from "@/components/ui/quote-tool/useQuoteState";
import QuoteStepForm from "@/components/ui/quote-tool/QuoteStepForm";
import QuoteResults from "@/components/ui/quote-tool/QuoteResults";
import PhotoFirstQuote from "@/components/ui/quote-tool/PhotoFirstQuote";
import VisualInstallBuilder from "@/components/ui/quote-tool/VisualInstallBuilder";
import GuidedQuoteChat from "@/components/ui/quote-tool/GuidedQuoteChat";
import { guidedBookingForm, type GuidedQuoteInput } from "@shared/pricing/guidedQuote";
import QuoteActions from "@/components/ui/quote-tool/QuoteActions";
import type { PendingQuote } from "@/pages/booking/shared";
const InlineBooking = lazy(() => import("@/pages/booking").then(module=>({default:module.InlineBooking})));

export default function QuoteTool() {
  const state = useQuoteState();
  const { step, stepFlow, error } = state;
  const [photoSeed, setPhotoSeed] = useState<{ input: GuidedQuoteInput; originalDescription?: string; version: number }>();
  const [guidedNotice, setGuidedNotice] = useState("");
  const [inlineQuote, setInlineQuote] = useState<PendingQuote | null>(null);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [showManual, setShowManual] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("product"));
  const [showPhoto, setShowPhoto] = useState(false);
  const [showVisual, setShowVisual] = useState(false);
  function showPhotoIntake(input: GuidedQuoteInput, originalDescription?: string) {
    setPhotoSeed(previous => ({ input, originalDescription, version: (previous?.version ?? 0)+1 }));
    setShowPhoto(true);
    requestAnimationFrame(() => document.getElementById("photo-intake")?.scrollIntoView({ block: "start" }));
  }
  async function showBookingReview(input: GuidedQuoteInput, originalDescription?:string) {
    if (bookingBusy) return;
    const form = guidedBookingForm(input);
    if (!form) return;
    setBookingBusy(true);setGuidedNotice("");
    try {
      const prepared = await state.prepareGuidedBooking(form);
      if (prepared) {
        setInlineQuote({...prepared,guidedScope:input});setShowManual(false);setShowPhoto(false);
        requestAnimationFrame(() => document.getElementById("inline-appointment")?.scrollIntoView({block:"start"}));
      } else {
        setGuidedNotice("This installation needs a quick review before we can offer a time. Send your photos and we will confirm the price.");
        showPhotoIntake(input,originalDescription);
      }
    } catch {setGuidedNotice("Could not prepare the appointment. Please try again or call us.");}
    finally{setBookingBusy(false);}
  }
  // Start each step at the top, so the price is the first thing people see.
  const cardRef = useRef<HTMLDivElement>(null);
  const lastStep = useRef(step);
  useEffect(() => {
    if (lastStep.current === step) return;
    lastStep.current = step;
    cardRef.current?.scrollIntoView({ block: "start" });
  }, [step]);

  return (
    <QuoteToolContext.Provider value={state}>
      <Card ref={cardRef} className="mx-auto w-full max-w-5xl scroll-mt-20 overflow-clip rounded-[32px] border-slate-200 bg-white shadow-2xl">
        <div className="hidden bg-slate-900 px-4 py-3 text-white md:block md:px-8 md:py-6">
          <div className="flex items-start gap-4">
            <div className="hidden rounded-2xl bg-blue-600/20 p-3 text-blue-300 sm:block">
              <Sparkles className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-300 md:text-sm">Installation Assistant</p>
              <h3 className="text-xl font-extrabold leading-tight md:text-3xl">Let's get your TV mounted</h3>
              <p className="max-w-2xl text-sm text-slate-300 md:text-base">
                Get an estimate in a few taps. Rather talk? <a href={telHref} className="font-semibold text-white underline-offset-2 hover:underline">Call or text {businessPhone}</a>.
              </p>
            </div>
          </div>
        </div>

        <CardContent className="relative p-0">
          {error ? (
            <div id="quote-error" className="scroll-mt-24 px-6 pt-6 md:px-8">
              <Alert variant="destructive" className="border-red-200 bg-red-50 text-red-800">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>We couldn't build that quote</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            </div>
          ) : null}

          {step !== "loading" && (showManual || step !== "build") ? (() => {
            const currentIndex = stepFlow.findIndex((item) => item.key === step);
            return (
              <div className="border-b border-slate-100 px-5 py-3 md:px-8 md:py-4">
                <ol className="flex items-center gap-2 md:gap-3" aria-label="Quote progress">
                  {stepFlow.map((stepItem, index) => {
                    const active = index === currentIndex;
                    const completed = currentIndex > index;
                    return (
                      <li
                        key={stepItem.key}
                        aria-current={active ? "step" : undefined}
                        className={cn(
                          "flex min-w-0 items-center gap-2 rounded-full border px-2.5 py-1.5 text-xs font-bold transition-all md:flex-1 md:justify-center md:rounded-2xl md:px-3 md:py-2.5 md:text-sm",
                          active ? "flex-1 border-blue-600 bg-blue-50 text-blue-700" : completed ? "border-green-200 bg-green-50 text-green-700" : "border-slate-200 bg-slate-50 text-slate-400",
                        )}
                      >
                        <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px]", active ? "bg-blue-600 text-white" : completed ? "bg-green-600 text-white" : "bg-slate-200 text-slate-500")}>
                          {completed ? "✓" : index + 1}
                        </span>
                        <span className={cn("truncate", active ? "inline" : "hidden md:inline")}>{stepItem.label}</span>
                      </li>
                    );
                  })}
                </ol>
              </div>
            );
          })() : null}

          {step === "build" ? <>
            <div hidden={Boolean(inlineQuote)||showVisual}><GuidedQuoteChat onPhotos={showPhotoIntake} onBookingReview={showBookingReview}/></div>
            <div hidden={Boolean(inlineQuote)||!showVisual}><VisualInstallBuilder active={showVisual&&!inlineQuote} onPhotos={showPhotoIntake} onBookingReview={showBookingReview} onBack={()=>{setShowVisual(false);setShowPhoto(false);}} onDirty={()=>setShowPhoto(false)}/></div>
            {bookingBusy?<p role="status" className="px-4 py-2 text-sm">Preparing your appointment…</p>:null}
            {guidedNotice?<p role="status" className="mx-3 rounded-lg bg-amber-50 p-3 text-sm">{guidedNotice}</p>:null}
            {inlineQuote?<Suspense fallback={<p className="p-4">Loading available appointments…</p>}><InlineBooking inlineQuote={inlineQuote} onInlineBack={()=>setInlineQuote(null)}/></Suspense>:null}
            <div hidden={Boolean(inlineQuote)}>
            <div className="mx-5 my-4 flex flex-wrap gap-3 text-xs font-semibold text-slate-700 md:mx-8" aria-label="Alternative quote options">
              <button type="button" className="underline" aria-expanded={showVisual} onClick={()=>{setShowVisual(current=>!current);setShowManual(false);setShowPhoto(false);}}>{showVisual?"Use quick chat instead":"Try visual setup builder"}</button>
              <button type="button" className="underline" aria-expanded={showManual} onClick={()=>setShowManual(current=>!current)}>{showManual?"Hide detailed quote form":"Use detailed quote form instead"}</button>
              <button type="button" className="underline" aria-expanded={showPhoto} onClick={()=>setShowPhoto(current=>!current)}>{showPhoto?"Hide photo form":"Send photos directly"}</button>
            </div>
            <div hidden={!showPhoto}><PhotoFirstQuote key={photoSeed?.version ?? 0} guided={photoSeed?.input} originalDescription={photoSeed?.originalDescription} opened={showPhoto}/></div></div>
          </> : null}
          <AnimatePresence mode="wait">
            {((step === "build" && showManual) || step === "loading") ? <div key="form-steps" id="guided-booking-review">
              {guidedNotice ? <p role="status" className="mx-5 mt-4 rounded-xl bg-blue-50 p-3 text-sm text-blue-900">{guidedNotice}</p> : null}
              <QuoteStepForm />
            </div> : null}
            {step === "review" ? <QuoteResults key="review" /> : null}
            {(step === "contact" || step === "booking") ? <QuoteActions key="action-steps" /> : null}
          </AnimatePresence>
        </CardContent>
      </Card>
    </QuoteToolContext.Provider>
  );
}
