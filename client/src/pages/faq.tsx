import { useState } from "react";
import { Link } from "wouter";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, HelpCircle, MessageCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import JsonLd from "@/components/json-ld";
import { faqJsonLd } from "@/lib/structured-data";
import { pricingData } from "@/data/pricing-data";
import { tierPriceLabel, tvPriceTiers } from "@/data/tv-prices";
import { GENERAL_INSTALL_TIME } from "@shared/install-time";

const sizeList = (location: "standard" | "fireplace") => tvPriceTiers.map((tier) => `${tier.label} is ${tierPriceLabel(tier, location)}`).join(", ");

const faqs = [
  {
    category: "Booking & Payments",
    items: [
      { q: "How much does it cost to mount a TV in Atlanta?", a: `With your own mount, on drywall: ${sizeList("standard")}. Above a drywall fireplace: ${sizeList("fireplace")}. Brick, stone, hidden wires or a mount from us add to the price. Our quote tool shows every line before you book.` },
      { q: "How far in advance do I need to book?", a: "Same-day appointments are sometimes available when the schedule allows, but they are never guaranteed. We recommend booking 1-2 days ahead for the best slot selection. Weekday appointments begin after 5:30 PM, and weekend availability is generally 11:00 AM to 7:00 PM." },
      { q: "Do I need to pay a deposit?", a: "No. There is no payment required until after the job is complete." },
      { q: "What payment methods do you accept?", a: "Cash, Zelle and Apple Pay. Need to pay another way? Ask us and we can work it out. You pay after the job is done." },
    ],
  },
  {
    category: "Service Area & Prep",
    items: [
      { q: "Do you serve my area?", a: "We serve greater Atlanta metro including Buckhead, Decatur, Marietta, Alpharetta, Roswell, Lawrenceville and more. There is no travel fee in our usual area. Farther out, we tell you about any travel cost before you book." },
      { q: "Do I need to provide anything?", a: "Just the TV and access to your space. We bring all tools. We can provide a mount if needed (see pricing)." },
      { q: "How long does a typical install take?", a: GENERAL_INSTALL_TIME },
    ],
  },
  {
    category: "Installation Details",
    items: [
      { q: "Do I need to buy my own mount?", a: `No. Use your own or add one of ours: fixed (sits flat) from $${pricingData.tvMounts.fixedSmall.price}, tilt (angles down) from $${pricingData.tvMounts.tiltingSmall.price}, full-motion (pulls out and turns) from $${pricingData.tvMounts.fullMotionSmall.price}. Heavy-duty mounts for TVs 86" and up start at $${pricingData.tvMounts.heavyDuty.price}. Pull-down mounts for fireplaces are a custom quote.` },
      { q: "Can you hide the wires?", a: "Yes. On most drywall walls it's $100 per TV, and you can add it in our quote tool. A nearby outlet helps. For fireplaces, we look at a photo first and then confirm the price." },
      { q: "Can you mount over a fireplace?", a: "Yes. Fireplace installs are one of our specialties, including drywall, brick, and stone surfaces." },
      { q: "Why do TVs 86 inches and up cost more?", a: "They're heavier. They often need a second person, more time and a stronger mount. We check the model, weight and mount before we confirm your booking." },
      { q: "Do you do furniture assembly or other work?", a: "Sometimes. Furniture assembly, networking, smart home setup and other specialty jobs are custom quotes. Tell us what you need." },
      { q: "Do you install on brick or concrete?", a: "Yes. We mount on brick, stone, and other masonry surfaces with the right hardware and tools." },
    ],
  },
  {
    category: "AV Help & Troubleshooting",
    items: [
      { q: "Do you help with TVs that are already mounted but having issues?", a: "Yes. A service visit starts at $100 for things like remotes, HDMI, sound or streaming. Bigger problems get a custom quote before we come out." },
      { q: "Can you just remove/unmount my TV without reinstalling it?", a: "Absolutely. TV unmounting is $50 per TV, with a $100 minimum per visit — so a standalone removal visit starts at $100. We'll safely remove it from the wall. We can also patch the mount holes — just mention it when you book." },
      { q: "Do you set up new smart TVs or streaming devices?", a: "Yes. Smart TV setup, streaming apps, Alexa or Google Home and Wi-Fi are custom quotes. Tell us what you have and we'll send you a price." },
      { q: "What if I just need someone to figure out why my sound isn't working?", a: "That's a service visit, starting at $100. Tell us what's happening first. If it sounds bigger than a simple fix, we'll quote it before we come out." },
    ],
  },
];

function AccordionItem({ question, answer }: { question: string; answer: string }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="border-b border-slate-100 last:border-0">
      <button type="button" onClick={() => setOpen((current) => !current)} className="flex w-full items-center justify-between py-4 text-left">
        <span className={`text-sm font-bold md:text-lg ${open ? "text-blue-600" : "text-slate-900"}`}>{question}</span>
        <ChevronDown className={`h-5 w-5 text-slate-400 transition-transform ${open ? "rotate-180 text-blue-600" : ""}`} />
      </button>
      <AnimatePresence>
        {open ? (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <p className="pb-4 text-sm leading-relaxed text-slate-600">{answer}</p>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

const faqStructuredData = faqJsonLd(
  faqs.flatMap((category) => category.items.map((item) => ({ question: item.q, answer: item.a }))),
);

export default function FAQ() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <JsonLd data={faqStructuredData} />
      <section className="relative overflow-hidden bg-slate-900 pb-24 pt-32 text-white">
        <div className="absolute inset-0 opacity-20">
          <div className="absolute bottom-[20%] left-[10%] h-[500px] w-[500px] rounded-full bg-indigo-600 blur-[100px]" />
        </div>
        <div className="container relative z-10 mx-auto px-4 text-center">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="mx-auto max-w-3xl space-y-6">
            <h1 className="text-4xl font-extrabold tracking-tight md:text-5xl">
              Frequently Asked <span className="text-blue-500">Questions</span>
            </h1>
            <p className="text-lg text-slate-300">Everything you need to know before you book.</p>
          </motion.div>
        </div>
      </section>

      <section className="relative z-20 -mt-10 py-20">
        <div className="container mx-auto max-w-4xl px-4">
          <div className="space-y-8">
            {faqs.map((category) => (
              <motion.div key={category.category} initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}>
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <div className="border-b border-slate-100 bg-slate-50 px-6 py-4">
                    <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-[0.2em] text-slate-500">
                      <HelpCircle className="h-4 w-4" />
                      {category.category}
                    </h2>
                  </div>
                  <div className="p-6 md:p-8">
                    {category.items.map((item) => (
                      <AccordionItem key={item.q} question={item.q} answer={item.a} />
                    ))}
                  </div>
                </div>
              </motion.div>
            ))}
          </div>

          <div className="mt-16 text-center">
            <h3 className="mb-4 text-2xl font-bold text-slate-900">Still have questions?</h3>
            <p className="mb-8 text-slate-500">Reach out and we&apos;ll help you figure out the best setup.</p>
            <Link href="/contact">
              <Button className="rounded-2xl bg-blue-600 px-8 text-white hover:bg-blue-500">
                <MessageCircle className="mr-2 h-5 w-5" />
                Contact Us
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
