import { useState } from "react";
import { Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import PhotoPicker from "./PhotoPicker";
import { JOB_PHOTO_OPTIONS, attachQuotePhoto, quotePhotoAttachments } from "@shared/quote-photos";
import { validPhotoReviewRequest } from "@shared/photo-review-request";
import { emptyEstimateTv, emailEstimateSchema, MAX_ESTIMATE_TVS, type EstimateTv } from "@shared/pricing/photoEstimate";
import { guidedScopeSummary, type GuidedQuoteInput } from "@shared/pricing/guidedQuote";

export default function PhotoFirstQuote({ guided, originalDescription, opened }: { guided?: GuidedQuoteInput; originalDescription?: string; opened?: boolean }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [wantsEmail, setWantsEmail] = useState(false);
  const [tvs, setTvs] = useState<EstimateTv[]>(guided?.tvs ?? [emptyEstimateTv()]);
  const [zip, setZip] = useState(guided?.zipCode ?? "");
  const [description, setDescription] = useState(guided ? (originalDescription ? originalDescription + "\n\nConfirmed choices:\n" + guidedScopeSummary(guided) : guidedScopeSummary(guided)).slice(0,1500) : "");
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [message, setMessage] = useState("");
  const count = Object.keys(photos).length;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status !== "idle") return;
    const emailEstimate = wantsEmail ? { email: email.trim(), consent: true, tvs } : undefined;
    if (emailEstimate && !emailEstimateSchema.safeParse(emailEstimate).success) {
      setMessage("Please provide your own valid email address and select the TV details.");
      return;
    }
    const payload = { requestKind: "photo_review", name: name.trim(), phone: phone.trim(), zipCode: zip, quoteSummary: description.trim(), photos: quotePhotoAttachments(photos, []), ...(emailEstimate ? { emailEstimate } : {}) };
    if (!validPhotoReviewRequest(payload)) {
      setMessage("Please add a name, valid phone number, ZIP, a short description and at least one photo.");
      return;
    }
    setStatus("sending");
    setMessage("");
    try {
      const response = await fetch("/api/quote-request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      if (!response.ok) throw new Error("Request not verified");
      const result = await response.json();
      if (result.success !== true) throw new Error("Request not verified");
      const emailStatus = result.customerEstimate === "sent" ? " We sent your preliminary itemized estimate to the email you entered." : wantsEmail ? " Estimate email delivery was not verified. Please call or text us if it does not arrive." : "";
      setMessage((result.photosFailed ? "We got your request, but a photo could not be opened. Please text that photo to 404-702-4748." : "We got your photos! We will confirm the details and price. Nothing is booked yet.") + emailStatus);
      setPhotos({});
      setStatus("sent");
    } catch {
      setMessage("We couldn't verify your request. Please call or text 404-702-4748 to check before sending again.");
      setStatus("idle");
    }
  }

  return <details id="photo-intake" open={Boolean(guided)||opened} className="mx-5 mt-5 rounded-2xl border border-blue-200 bg-blue-50 p-4 md:mx-8">
    <summary className="cursor-pointer text-sm font-bold text-blue-900"><Camera className="mr-2 inline h-5 w-5" />Send photos for a custom quote instead</summary>
    <p className="mt-2 text-sm text-slate-700">{guided?"Add your photos and contact details. We already have your TV setup.":"Show us the setup and tell us what you need. We review photos before confirming the final price."}</p>
    {status === "sent" ? <p role="status" className="mt-4 rounded-xl bg-white p-4 text-sm font-semibold text-green-900">{message}</p> : <form onSubmit={submit} className="mt-4 space-y-3">
      <fieldset disabled={status === "sending"} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium">Your name<Input autoComplete="name" required maxLength={100} value={name} onChange={event => setName(event.target.value)} /></label>
          <label className="text-sm font-medium">Phone number<Input type="tel" autoComplete="tel" required maxLength={30} value={phone} onChange={event => setPhone(event.target.value)} /></label>
        </div>
        {guided?<p className="text-xs text-slate-600">Installation ZIP: {zip}</p>:<label className="block text-sm font-medium">Installation ZIP code<Input autoComplete="postal-code" inputMode="numeric" required maxLength={5} value={zip} onChange={event => setZip(event.target.value.replace(/\D/g, "").slice(0, 5))} /></label>}
        <details open={!guided||undefined}><summary className="text-sm font-semibold cursor-pointer">{guided?"Your installation details · edit only if needed":"What do you need installed?"}</summary><label className="block text-sm font-medium"><Textarea required maxLength={1500} placeholder="Example: 65-inch TV above the fireplace, hide the wires." aria-label="Installation details" value={description} onChange={event => setDescription(event.target.value)} /></label></details>
        <label className="flex items-start gap-2 rounded-xl bg-white p-3 text-sm font-medium">
          <input type="checkbox" className="mt-1" checked={wantsEmail} onChange={event => setWantsEmail(event.target.checked)} />
          Email a preliminary itemized estimate to my own email address. I consent to this one requested email.
        </label>
        {wantsEmail ? <div className="space-y-3 rounded-xl border border-blue-200 bg-white p-3">
          <label className="block text-sm font-medium">Your email<Input type="email" autoComplete="email" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} /></label>
          <details open={!guided||undefined}><summary className="cursor-pointer text-sm font-semibold">{guided?"TV details already filled in · edit only if needed":"Add your TV details"}</summary><p className="text-xs text-slate-600">Select Not sure for unknown facts.</p>
          {tvs.map((tv, i) => <fieldset key={i} className="space-y-2 rounded-lg border border-slate-200 p-3">
            <legend className="px-1 font-semibold">TV {i+1}</legend>
            {([
              ["size", "TV size", [["unknown","Not sure"],["32-55","32–55 inches"],["56-85","56–85 inches"],["86-90","86–90 inches"],["91-98","91–98 inches"],["99+","99 inches or larger"]]],
              ["location", "Mounting location", [["unknown","Not sure"],["standard","Standard wall"],["fireplace","Above fireplace"]]],
              ["wall", "Wall material", [["unknown","Not sure"],["drywall","Drywall"],["brick","Brick or stone"],["highrise","Steel studs / high-rise"]]],
              ["mount", "Mount", [["unknown","Not sure"],["customer","I have a compatible mount"],["fixed","Need a fixed mount"],["tilting","Need a tilting mount"],["fullMotion","Need a full-motion mount"]]],
              ["wires", "Wire concealment", [["unknown","Not sure"],["visible","No wire hiding"],["outlet-near","New outlet; existing outlet within 1–2 feet"],["outlet-far","New outlet; existing outlet farther away"],["outlet-unknown","New outlet; distance not sure"],["cover","I already have a cord cover (review)"]]],
              ["removal", "Remove an old TV?", [["unknown","Not sure"],["yes","Yes"],["no","No"]]],
            ] as const).map(([key, label, options]) => <label key={key} className="block text-sm font-medium">{label}
              <select className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm" value={tv[key]} onChange={event => setTvs(current => current.map((row, j) => j === i ? { ...row, [key]: event.target.value, ...(key==="size"?{exactInches:undefined}:{}) } : row))}>
                {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
              </select>
            </label>)}
            {tvs.length > 1 ? <Button type="button" variant="outline" onClick={() => setTvs(current => current.filter((_, j) => j !== i))}>Remove TV {i+1}</Button> : null}
          </fieldset>)}
          {tvs.length < MAX_ESTIMATE_TVS ? <Button type="button" variant="outline" onClick={() => setTvs(current => [...current, emptyEstimateTv()])}>Add another TV</Button> : null}</details>
        </div> : null}
        <p className="text-xs text-slate-600">Add at least one photo. Avoid including people or private paperwork. {count} of 3 added.</p>
        {JOB_PHOTO_OPTIONS.map(({ key, label }) => <PhotoPicker key={key} id={`photo-first-${key}`} label={label} photo={photos[key]} onChange={photo => setPhotos(current => attachQuotePhoto(current, key, photo))} />)}
      </fieldset>
      {message ? <p role="alert" className="text-sm text-red-700">{message}</p> : null}
      <Button type="submit" disabled={status === "sending" || count === 0} className="w-full h-12">{status === "sending" ? "Sending photos..." : "Send photos for review"}</Button>
    </form>}
  </details>;
}
