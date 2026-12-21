import { useState } from "react";
import { Link } from "wouter";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, HelpCircle, MessageCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import JsonLd from "@/components/json-ld";
import { faqJsonLd } from "@/lib/structured-data";
import { faqs } from "@/data/faq";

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
