import { useState } from "react";
import { Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import PhotoPicker from "./PhotoPicker";
import { JOB_PHOTO_OPTIONS, attachQuotePhoto, quotePhotoAttachments } from "@shared/quote-photos";
import { validPhotoReviewRequest } from "@shared/photo-review-request";

export default function PhotoFirstQuote() {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [zip, setZip] = useState("");
  const [description, setDescription] = useState("");
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [message, setMessage] = useState("");
  const count = Object.keys(photos).length;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status !== "idle") return;
    const payload = { requestKind: "photo_review", name: name.trim(), phone: phone.trim(), zipCode: zip, quoteSummary: description.trim(), photos: quotePhotoAttachments(photos, []) };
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
      setMessage(result.photosFailed ? "We got your request, but a photo could not be opened. Please text that photo to 404-702-4748." : "We got your photos! We'll text you to confirm the details and price. Nothing is booked yet.");
      setPhotos({});
      setStatus("sent");
    } catch {
      setMessage("We couldn't verify your request. Please call or text 404-702-4748 to check before sending again.");
      setStatus("idle");
    }
  }

  return <details className="mx-5 mt-5 rounded-2xl border border-blue-200 bg-blue-50 p-4 md:mx-8">
    <summary className="cursor-pointer text-sm font-bold text-blue-900"><Camera className="mr-2 inline h-5 w-5" />Send photos for a custom quote instead</summary>
    <p className="mt-2 text-sm text-slate-700">Show us the setup and tell us what you need. We'll review it and contact you with a price. You can still use the detailed quote builder below.</p>
    {status === "sent" ? <p role="status" className="mt-4 rounded-xl bg-white p-4 text-sm font-semibold text-green-900">{message}</p> : <form onSubmit={submit} className="mt-4 space-y-3">
      <fieldset disabled={status === "sending"} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium">Your name<Input autoComplete="name" required maxLength={100} value={name} onChange={event => setName(event.target.value)} /></label>
          <label className="text-sm font-medium">Phone number<Input type="tel" autoComplete="tel" required maxLength={30} value={phone} onChange={event => setPhone(event.target.value)} /></label>
        </div>
        <label className="block text-sm font-medium">Installation ZIP code<Input autoComplete="postal-code" inputMode="numeric" required maxLength={5} value={zip} onChange={event => setZip(event.target.value.replace(/\D/g, "").slice(0, 5))} /></label>
        <label className="block text-sm font-medium">What do you need installed?<Textarea required maxLength={1500} placeholder="Example: 65-inch TV above the fireplace, hide the wires." value={description} onChange={event => setDescription(event.target.value)} /></label>
        <p className="text-xs text-slate-600">Add at least one photo. Avoid including people or private paperwork. {count} of 3 added.</p>
        {JOB_PHOTO_OPTIONS.map(({ key, label }) => <PhotoPicker key={key} id={`photo-first-${key}`} label={label} photo={photos[key]} onChange={photo => setPhotos(current => attachQuotePhoto(current, key, photo))} />)}
      </fieldset>
      {message ? <p role="alert" className="text-sm text-red-700">{message}</p> : null}
      <Button type="submit" disabled={status === "sending" || count === 0} className="w-full h-12">{status === "sending" ? "Sending photos..." : "Send photos for review"}</Button>
    </form>}
  </details>;
}
