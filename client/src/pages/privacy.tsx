import { Link } from "wouter";

import { BUSINESS_PHONE_DISPLAY, BUSINESS_PHONE_TEL } from "@/lib/business";

// Plain-language privacy notice. Ad platforms (Google Ads, Meta) require one
// before their tracking is turned on. Owner must review before launch.
const UPDATED = "December 21, 2026";

const sections = [
  {
    heading: "What you share with us",
    body: [
      "When you ask for a quote, book, or contact us, you give us details like your name, phone number, email, service address, notes about the job, and any photos you send.",
      "Your birthday is optional and only used for birthday offers if you opt in.",
    ],
  },
  {
    heading: "How we use it",
    body: [
      "To price the job, schedule and confirm your appointment, do the work, and follow up about it.",
      "To send texts or emails you agreed to. Appointment texts and offer texts are separate choices. Reply STOP to any text to opt out.",
      "We don't sell your personal information.",
    ],
  },
  {
    heading: "Remember your booking details",
    body: [
      "If you choose to remember your details, your name, contact details and service address are saved in this browser after a successful booking. You can reuse them for up to 30 days, remove them from the booking form, or clear this site’s browser data. Do not choose this on a shared device. Notes, gate codes, photos, birthdays and consent choices are not saved by this feature.",
    ],
  },
  {
    heading: "Site analytics and ads",
    body: [
      "We may use Google Analytics, Google Ads and the Meta (Facebook and Instagram) pixel to see how people find the site and whether an ad led to a booking, a call or a text. These tools use cookies or similar technology and receive basic visit details, like pages viewed and the device used.",
      "We set these tools up so they don't receive what you type into the booking or contact forms.",
      "You can limit ad tracking in your browser or phone settings, and through your Google and Meta ad settings.",
    ],
  },
  {
    heading: "Who else sees your details",
    body: [
      "Only the services we use to run the business, like our email, text, calendar, payment and website hosting providers, and only to do their part of the job.",
    ],
  },
  {
    heading: "Questions or changes",
    body: [
      "To see, fix or delete the details we have about you, call or text us or use the contact page.",
    ],
  },
];

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-white px-6 py-16 md:px-8">
      <div className="mx-auto max-w-3xl">
        <h1 className="text-3xl font-extrabold text-slate-900 md:text-4xl">Privacy</h1>
        <p className="mt-2 text-sm text-slate-500">Last updated {UPDATED}</p>
        <p className="mt-6 text-lg leading-8 text-slate-700">
          Picture Perfect TV Install only uses your details to quote, book and do your job, and to keep in touch the way you choose.
        </p>

        {sections.map((section) => (
          <section key={section.heading} className="mt-10">
            <h2 className="text-xl font-bold text-slate-900">{section.heading}</h2>
            {section.body.map((paragraph) => (
              <p key={paragraph} className="mt-3 leading-7 text-slate-700">{paragraph}</p>
            ))}
          </section>
        ))}

        <p className="mt-10 leading-7 text-slate-700">
          Call or text <a href={BUSINESS_PHONE_TEL} className="font-semibold text-blue-700 underline">{BUSINESS_PHONE_DISPLAY}</a>, or use the{" "}
          <Link href="/contact" className="font-semibold text-blue-700 underline">contact page</Link>.
        </p>
      </div>
    </div>
  );
}
