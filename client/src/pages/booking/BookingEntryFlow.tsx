import { Link } from "wouter";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

import { directBookingNeedsQuote, estimateLabel, ENTRY_CARDS, type EntryMode, type QuickDetails } from "@/pages/booking/shared";

type Props = {
  isQuoteFlow: boolean;
  entryMode: EntryMode;
  quickDetails: QuickDetails;
  roughEstimate: { low: number; high: number } | null;
  setEntryMode: (mode: EntryMode) => void;
  setDirectConfigured: (configured: boolean) => void;
  setStep: (step: 1 | 2 | 3) => void;
  setQuickDetails: React.Dispatch<React.SetStateAction<QuickDetails>>;
};

export default function BookingEntryFlow({
  isQuoteFlow,
  entryMode,
  quickDetails,
  roughEstimate,
  setEntryMode,
  setDirectConfigured,
  setStep,
  setQuickDetails,
}: Props) {
  if (isQuoteFlow) return null;

  if (!entryMode) {
    return (
      <div className="space-y-6">
        <div className="space-y-2 text-center">
          <h1 className="text-3xl font-extrabold text-slate-900">What do you need?</h1>
          <p className="text-slate-500">Start with a few questions or tell us everything at once.</p>
        </div>
        <Link href="/quote#guided-quote" className="block rounded-[28px] bg-blue-600 p-6 text-white shadow-sm hover:bg-blue-700">
          <h2 className="text-xl font-bold">Chat with the installation assistant</h2>
          <p className="mt-2 text-sm text-blue-50">Get an itemized estimate before requesting a time.</p>
        </Link>
        <p className="text-sm font-semibold text-slate-700">Already know what you need? Choose a quick booking option instead.</p>
        <div className="grid gap-4 md:grid-cols-2">
          {ENTRY_CARDS.map((card) => (
            <button key={card.id} type="button" onClick={() => setEntryMode(card.id)} className="rounded-[28px] border border-slate-200 bg-white p-6 text-left shadow-sm transition-all hover:border-blue-200 hover:shadow-md">
              <div className="text-4xl">{card.icon}</div>
              <h2 className="mt-4 text-xl font-bold text-slate-900">{card.title}</h2>
              <p className="mt-2 text-sm text-slate-500">{card.subtitle}</p>
            </button>
          ))}
          <Link href="/quote" className="block rounded-[28px] border border-slate-200 bg-white p-6 text-left shadow-sm transition-all hover:border-blue-200 hover:shadow-md">
            <div className="text-4xl">🔒</div>
            <h2 className="mt-4 text-xl font-bold text-slate-900">Smart home only</h2>
            <p className="mt-2 text-sm text-slate-500">Cameras, doorbell, floodlight. Custom quote.</p>
          </Link>
          <Link href="/quote">
            <button type="button" className="rounded-[28px] border border-blue-200 bg-blue-50 p-6 text-left shadow-sm transition-all hover:border-blue-300 hover:shadow-md">
              <div className="text-4xl">✨</div>
              <h2 className="mt-4 text-xl font-bold text-slate-900">Not sure? Get a price first</h2>
              <p className="mt-2 text-sm text-slate-600">Most customers use our quote tool for an exact price before booking.</p>
            </button>
          </Link>
        </div>
      </div>
    );
  }

  const needsQuote = directBookingNeedsQuote(quickDetails);

  return (
    <div className="space-y-6">
      <Button variant="ghost" className="pl-0" onClick={() => { setEntryMode(null); setDirectConfigured(false); }}>
        Back
      </Button>
      <div className="space-y-2">
        <h1 className="text-3xl font-extrabold text-slate-900">Quick details</h1>
        <p className="text-slate-500">This gives you a rough estimate before you pick a time.</p>
      </div>
      <Card className="rounded-[28px] p-6 shadow-sm">
          <div className="space-y-6">
            <div className="space-y-2">
              <Label>How many TVs?</Label>
              <div className="grid grid-cols-4 gap-3">
                {[1, 2, 3, 4].map((count) => (
                  <Button key={count} type="button" variant={quickDetails.tvCount === count ? "default" : "outline"} className="h-12 rounded-2xl" onClick={() => setQuickDetails((current) => ({ ...current, tvCount: count }))}>{count}</Button>
                ))}
              </div>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {[
                { key: "largeTv", label: "A TV is 86\" or larger" },
                { key: "fireplace", label: "Above a fireplace" },
                { key: "brick", label: "On brick or stone wall" },
                { key: "concealment", label: "Need wires hidden" },
                { key: "mountProvided", label: "Need a mount provided" },
              ].map((option) => (
                <button key={option.key} type="button" onClick={() => setQuickDetails((current) => ({ ...current, [option.key]: !current[option.key as keyof QuickDetails] }))} className={cn("rounded-2xl border px-4 py-4 text-left text-sm font-semibold transition-all", quickDetails[option.key as keyof QuickDetails] ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-700")}>
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        {needsQuote ? (
          <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-900">
            <p className="font-bold">Let&apos;s check this one first</p>
            <p className="mt-1 text-sm leading-6">{needsQuote} Get your price in the quote tool and send it to us.</p>
          </div>
        ) : roughEstimate ? (
          <div className="mt-6 rounded-2xl border border-blue-200 bg-blue-50 p-5">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-blue-600">Rough estimate</p>
            <p className="mt-2 text-2xl font-extrabold text-slate-900">{estimateLabel(roughEstimate)}</p>
            <p className="mt-2 text-sm text-slate-600">{roughEstimate.low === roughEstimate.high ? "Based on what you picked. We confirm it before work starts." : "The final price depends on your exact setup. We confirm it before work starts."}</p>
          </div>
        ) : null}
        <div className="mt-8 flex justify-end">
          {needsQuote ? (
            <Link href="/quote" className="inline-flex h-12 items-center rounded-2xl bg-blue-600 px-6 font-bold text-white hover:bg-blue-500">Get my price</Link>
          ) : (
            <Button className="h-12 rounded-2xl bg-blue-600 px-6 font-bold text-white hover:bg-blue-500" onClick={() => { setDirectConfigured(true); setStep(1); }}>
              Continue to schedule
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}
