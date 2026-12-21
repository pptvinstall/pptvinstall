import { ArrowLeft } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

import { cn } from "@/lib/utils";
import { EXTRA_SERVICES, type Details } from "@/pages/booking/shared";

type Props = {
  details: Details;
  errors: Partial<Record<keyof Details, string>>;
  setDetails: React.Dispatch<React.SetStateAction<Details>>;
  hasSavedDetails: boolean;
  rememberOnDevice: boolean;
  setRememberOnDevice: (value: boolean) => void;
  onUseSavedDetails: () => void;
  onForgetSavedDetails: () => void;
  extras: string[];
  setExtras: React.Dispatch<React.SetStateAction<string[]>>;
  onBack: () => void;
  onContinue: () => void;
};

export default function BookingDetailsStep({ details, errors, setDetails, hasSavedDetails, rememberOnDevice, setRememberOnDevice, onUseSavedDetails, onForgetSavedDetails, extras, setExtras, onBack, onContinue }: Props) {
  return (
    <div className="space-y-6">
      <Button variant="ghost" className="pl-0" onClick={onBack}><ArrowLeft className="mr-2 h-4 w-4" />Back to date and time</Button>
      <Card className="rounded-[28px] p-6 shadow-sm">
        <div className="space-y-2">
          <h1 className="text-3xl font-extrabold text-slate-900">Your details</h1>
          <p className="text-slate-500">We use this to confirm your appointment and know where to go.</p>
        </div>
        {hasSavedDetails ? (
          <div className="mt-6 space-y-2 rounded-2xl border border-blue-200 bg-blue-50 p-4">
            <p className="text-sm font-semibold text-slate-900">Booked with us before?</p>
            <p className="text-sm text-slate-600">Use the details saved on this device, then check that everything is right for this visit.</p>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" onClick={onUseSavedDetails}>Use my saved details</Button>
              <Button type="button" variant="ghost" onClick={onForgetSavedDetails}>Forget saved details</Button>
            </div>
          </div>
        ) : null}
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {([
            { key: "firstName", label: "First name", type: "text", autoComplete: "given-name" },
            { key: "lastName", label: "Last name", type: "text", autoComplete: "family-name" },
            { key: "phone", label: "Phone number", type: "tel", autoComplete: "tel" },
            { key: "email", label: "Email", type: "email", autoComplete: "email" },
          ] as const).map((field) => (
            <div key={field.key} className="space-y-2">
              <Label htmlFor={`booking-${field.key}`}>{field.label}</Label>
              <Input id={`booking-${field.key}`} name={field.key} type={field.type} autoComplete={field.autoComplete} value={details[field.key]} onChange={(event) => setDetails((current) => ({ ...current, [field.key]: event.target.value }))} aria-invalid={Boolean(errors[field.key])} aria-describedby={errors[field.key] ? `booking-${field.key}-error` : undefined} className="h-12 rounded-xl" />
              {errors[field.key] ? <p id={`booking-${field.key}-error`} className="text-sm text-red-600">{errors[field.key]}</p> : null}
            </div>
          ))}
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="booking-streetAddress">Street address</Label>
            <Input id="booking-streetAddress" name="streetAddress" autoComplete="street-address" aria-invalid={Boolean(errors.streetAddress)} aria-describedby={errors.streetAddress ? "booking-streetAddress-error" : undefined} value={details.streetAddress} onChange={(event) => setDetails((current) => ({ ...current, streetAddress: event.target.value }))} className="h-12 rounded-xl" />
            {errors.streetAddress ? <p id="booking-streetAddress-error" className="text-sm text-red-600">{errors.streetAddress}</p> : null}
          </div>
          <div className="space-y-2">
            <Label htmlFor="booking-city">City</Label>
            <Input id="booking-city" name="city" autoComplete="address-level2" aria-invalid={Boolean(errors.city)} aria-describedby={errors.city ? "booking-city-error" : undefined} value={details.city} onChange={(event) => setDetails((current) => ({ ...current, city: event.target.value }))} className="h-12 rounded-xl" />
            {errors.city ? <p id="booking-city-error" className="text-sm text-red-600">{errors.city}</p> : null}
          </div>
          <div className="space-y-2">
            <Label htmlFor="booking-zipCode">ZIP code</Label>
            <Input id="booking-zipCode" name="zipCode" autoComplete="postal-code" aria-invalid={Boolean(errors.zipCode)} aria-describedby={errors.zipCode ? "booking-zipCode-error" : undefined} value={details.zipCode} maxLength={5} inputMode="numeric" onChange={(event) => setDetails((current) => ({ ...current, zipCode: event.target.value.replace(/\D/g, "").slice(0, 5) }))} className="h-12 rounded-xl" />
            {errors.zipCode ? <p id="booking-zipCode-error" className="text-sm text-red-600">{errors.zipCode}</p> : null}
          </div>
          <div className="space-y-2 md:col-span-2" data-testid="booking-extras">
            <p className="text-sm font-medium text-slate-900">Need anything else? (optional)</p>
            <div className="flex flex-wrap gap-2">
              {EXTRA_SERVICES.map((extra) => {
                const on = extras.includes(extra);
                return (
                  <button key={extra} type="button" aria-pressed={on} onClick={() => setExtras((current) => (on ? current.filter((item) => item !== extra) : [...current, extra]))} className={cn("min-h-11 rounded-full border px-4 text-sm font-semibold", on ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white text-slate-800")}>
                    {on ? "✓ " : "+ "}{extra}
                  </button>
                );
              })}
            </div>
            {extras.length ? <p className="text-sm text-slate-600">We&apos;ll text you a price for this first. It isn&apos;t in your total yet, and it may need more time.</p> : null}
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="booking-notes">Special instructions / notes</Label>
            <Textarea id="booking-notes" name="notes" value={details.notes} onChange={(event) => setDetails((current) => ({ ...current, notes: event.target.value }))} placeholder="Parking info, floor number, gate code, TV already unboxed, etc." className="min-h-[140px] rounded-2xl" />
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 md:col-span-2">
            <label className="flex items-start gap-3 text-sm text-slate-700">
              <input type="checkbox" checked={rememberOnDevice} onChange={event => setRememberOnDevice(event.target.checked)} className="mt-1" />
              <span>Remember my name, contact info and address for my next booking on this device (up to 30 days). Only choose this on a device you trust. <a href="/privacy" className="underline">Privacy</a></span>
            </label>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 md:col-span-2">
            <label className="flex items-start gap-3 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={details.transactionalSmsOptIn}
                onChange={(event) => setDetails((current) => ({ ...current, transactionalSmsOptIn: event.target.checked }))}
                className="mt-1"
              />
              <span>Text me appointment confirmations and reminders for this booking. Message/data rates may apply. Reply STOP to opt out.</span>
            </label>
          </div>
          <details className="rounded-2xl border border-slate-200 bg-slate-50 p-4 md:col-span-2">
            <summary className="cursor-pointer text-sm font-semibold text-slate-900">Want deals from us? (optional)</summary>
            <div className="mt-4 space-y-3">
            <label className="flex items-start gap-3 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={details.emailMarketingOptIn}
                onChange={(event) => setDetails((current) => ({ ...current, emailMarketingOptIn: event.target.checked }))}
                className="mt-1"
              />
              <span>Email me helpful reminders, seasonal offers, and Picture Perfect TV Install promotions.</span>
            </label>
            <label className="flex items-start gap-3 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={details.smsMarketingOptIn}
                onChange={(event) => setDetails((current) => ({ ...current, smsMarketingOptIn: event.target.checked }))}
                className="mt-1"
              />
              <span>Text me occasional offers from Picture Perfect TV Install. Message/data rates may apply. Reply STOP to opt out.</span>
            </label>
            <label className="flex items-start gap-3 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={details.birthdayPromoOptIn}
                onChange={(event) => setDetails((current) => ({ ...current, birthdayPromoOptIn: event.target.checked }))}
                className="mt-1"
              />
              <span>Send me birthday offers by email/text if I opted into those channels.</span>
            </label>
              <div className="space-y-2">
                <Label htmlFor="booking-birthday">Birthday</Label>
                <Input id="booking-birthday" name="birthday" type="date" value={details.birthday} onChange={(event) => setDetails((current) => ({ ...current, birthday: event.target.value }))} className="h-12 rounded-xl" />
                <p className="text-sm text-slate-500">Only used for birthday offers.</p>
              </div>
              <p className="text-xs text-slate-500">Deal texts are separate from texts about your appointment.</p>
            </div>
          </details>
        </div>
        <div className="mt-8 flex justify-end">
          <Button className="h-12 w-full rounded-2xl bg-blue-600 px-6 md:w-auto font-bold text-white hover:bg-blue-500" onClick={onContinue}>Continue</Button>
        </div>
      </Card>
    </div>
  );
}
