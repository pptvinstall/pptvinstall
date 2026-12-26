import { useState } from "react";
import { Banknote, Copy, CreditCard, ShieldCheck, Smartphone } from "lucide-react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { BUSINESS_PHONE_DISPLAY, BUSINESS_PHONE_TEL, BUSINESS_SMS } from "@/lib/business";
import { paymentGuide } from "@shared/payment-guide";

const icons = {
  zelle: Smartphone,
  cash: Banknote,
  venmo: Smartphone,
  applePay: CreditCard,
};
const statusLabels = {
  "confirm-first": "Confirm first",
  "in-person": "In person",
  "ask-technician": "Ask your technician",
};

export default function PayPage() {
  const [copyStatus, setCopyStatus] = useState("");

  async function copyProfile(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopyStatus("Venmo profile link copied.");
    } catch {
      setCopyStatus("Copy unavailable. Use the link or select the address below.");
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white px-4 py-3">
        <div className="mx-auto max-w-xl"><Logo /></div>
      </header>
      <section className="mx-auto max-w-xl px-4 pb-8 pt-6 sm:px-6">
        <div className="rounded-3xl bg-slate-900 p-6 text-white">
          <p className="text-xs font-bold uppercase tracking-widest text-blue-300">Picture Perfect TV Install</p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight">Pay for your installation</h1>
          <p className="mt-2 text-sm leading-6 text-slate-200">Choose how you'd like to pay. Thank you for choosing us!</p>
        </div>

        <div className="mt-4 flex items-start gap-3 rounded-2xl border border-blue-200 bg-blue-50 p-4 text-blue-950">
          <ShieldCheck aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <h2 className="font-bold">Before you pay</h2>
            <p className="mt-1 text-sm leading-6">{paymentGuide.beforePayment}</p>
          </div>
        </div>

        <h2 className="mt-6 text-xl font-bold text-slate-900">Payment options</h2>
        <div className="mt-3 space-y-3">
          {[...paymentGuide.methods].sort((a, b) => Number(!!b.qrImagePath) - Number(!!a.qrImagePath)).map((method) => {
            const Icon = icons[method.id];
            return (
              <article key={method.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Icon aria-hidden="true" className="h-5 w-5 text-blue-700" />
                    <h3 className="font-bold text-slate-900">{method.name}</h3>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700">{statusLabels[method.status]}</span>
                </div>
                <p className="mt-2 text-sm leading-6 text-slate-600">{method.instructions}</p>
                {method.recipientName ? <p className="mt-2 text-sm font-semibold text-slate-800">Recipient: {method.recipientName}</p> : null}
                {method.recipientPhone ? <p className="mt-1 select-all text-sm font-semibold text-slate-800">Zelle lookup: {method.recipientPhone}</p> : null}
                {method.coordinationPhone ? <p className="mt-1 text-sm font-semibold text-slate-800">Call or text: <a className="underline" href={BUSINESS_PHONE_TEL}>{method.coordinationPhone}</a></p> : null}
                {method.qrImagePath ? (
                  <div className="mt-3 space-y-3">
                    <figure className="rounded-2xl bg-white text-center">
                      <img src={method.qrImagePath} alt={method.id === "zelle" ? "Scan the owner-supplied Zelle QR in your banking app" : "Scan to open the PPTVInstall Venmo profile"} width={240} height={240} className="mx-auto block h-auto w-full max-w-[240px]" />
                      <figcaption className="text-sm text-slate-700">{method.id === "zelle" ? "Scan in your banking app after confirming eligibility and recipient." : "Scan from another device, or tap below on this phone."}</figcaption>
                    </figure>
                    {method.profileUrl ? <>
                    <Button asChild className="w-full"><a href={method.profileUrl}>Open Venmo {method.profileHandle}</a></Button>
                    <Button type="button" variant="outline" className="w-full" onClick={() => copyProfile(method.profileUrl!)}><Copy aria-hidden="true" /> Copy Venmo link</Button>
                    <p className="break-all select-all text-center text-xs text-slate-700">{method.profileUrl}</p>
                    <p role="status" className="text-xs text-slate-700">{copyStatus}</p>
                    </> : null}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>

        <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="font-bold text-slate-900">After you pay</h2>
          <p className="mt-1 text-sm leading-6 text-slate-600">{paymentGuide.afterPayment}</p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <Button asChild variant="outline"><a href={BUSINESS_PHONE_TEL}>Call {BUSINESS_PHONE_DISPLAY}</a></Button>
            <Button asChild variant="outline"><a href={BUSINESS_SMS}>Text us</a></Button>
          </div>
        </div>
      </section>
    </div>
  );
}
