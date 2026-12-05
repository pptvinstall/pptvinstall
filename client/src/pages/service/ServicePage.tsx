import { Link } from "wouter";
import { CalendarDays, CheckCircle2, Info, MapPin, MessageSquare, Phone, Receipt } from "lucide-react";

import { siteConfig } from "@/config/cms";
import { cityPages } from "@/data/city-pages";
import { servicePages, type ServicePageData } from "@/data/service-pages";
import { breadcrumbJsonLd, faqJsonLd, serviceJsonLd } from "@/lib/structured-data";
import JsonLd from "@/components/json-ld";
import { Button } from "@/components/ui/button";

const PHONE = siteConfig.businessInfo.phone;
const PHONE_DIGITS = PHONE.replace(/\D/g, "");

type Props = { service: ServicePageData };

// Landing page for one service. Built to work for Google search and as an ad
// landing page: the price, what's included, and three ways to act (quote, book,
// call or text) are all on the first screen of an iPhone.
export default function ServicePage({ service }: Props) {
  const path = `/services/${service.slug}`;
  const otherServices = servicePages.filter((other) => other.slug !== service.slug);

  return (
    <>
      <JsonLd
        data={serviceJsonLd({
          name: service.name,
          description: service.description,
          path,
          startingPrice: service.startingPrice,
        })}
      />
      <JsonLd data={faqJsonLd(service.faq)} />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "Services", path: "/services" },
          { name: service.name, path },
        ])}
      />

      <div className="min-h-screen bg-white">
        <section className="bg-slate-900 px-6 py-12 text-white md:px-8 md:py-20">
          <div className="mx-auto grid max-w-5xl items-center gap-10 md:grid-cols-[1.2fr_1fr]">
            <div>
              <nav aria-label="Breadcrumb" className="mb-4 text-sm text-slate-400">
                <Link href="/services" className="hover:text-white">Services</Link>
                <span className="mx-2">/</span>
                <span className="text-slate-200">{service.name}</span>
              </nav>
              <h1 className="text-3xl font-extrabold leading-tight md:text-5xl">{service.headline}</h1>
              <p className="mt-4 max-w-xl text-lg text-slate-300">{service.subheadline}</p>

              <div className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-4">
                <p className="flex items-start gap-2 text-sm text-slate-200">
                  <Receipt className="mt-0.5 h-4 w-4 shrink-0 text-blue-300" />
                  {service.priceNote}
                </p>
              </div>

              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                <Link href="/quote">
                  <Button className="h-14 w-full rounded-2xl bg-blue-600 text-base font-bold text-white hover:bg-blue-500">
                    <Receipt className="mr-2 h-5 w-5" />
                    Get my price
                  </Button>
                </Link>
                <Link href="/booking">
                  <Button variant="outline" className="h-14 w-full rounded-2xl border-slate-600 bg-transparent text-base font-bold text-white hover:bg-slate-800">
                    <CalendarDays className="mr-2 h-5 w-5" />
                    Book a time
                  </Button>
                </Link>
                <a href={`tel:${PHONE_DIGITS}`}>
                  <Button variant="outline" className="h-14 w-full rounded-2xl border-slate-600 bg-transparent text-base font-bold text-white hover:bg-slate-800">
                    <Phone className="mr-2 h-5 w-5" />
                    Call {PHONE}
                  </Button>
                </a>
                <a href={`sms:${PHONE_DIGITS}`}>
                  <Button variant="outline" className="h-14 w-full rounded-2xl border-slate-600 bg-transparent text-base font-bold text-white hover:bg-slate-800">
                    <MessageSquare className="mr-2 h-5 w-5" />
                    Text us
                  </Button>
                </a>
              </div>
            </div>

            {service.photo ? (
              <img
                src={service.photo.src}
                alt={service.photo.alt}
                width={900}
                height={1200}
                className="aspect-[4/5] w-full rounded-[28px] object-cover shadow-2xl"
                fetchPriority="high"
              />
            ) : null}
          </div>
        </section>

        <section className="px-6 py-12 md:px-8">
          <div className="mx-auto grid max-w-5xl gap-8 md:grid-cols-2">
            <div>
              <h2 className="text-2xl font-extrabold text-slate-900">What's included</h2>
              <ul className="mt-6 space-y-3">
                {service.included.map((item) => (
                  <li key={item} className="flex items-start gap-3 text-slate-700">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-green-600" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-[28px] border border-slate-200 bg-slate-50 p-6">
              <h2 className="text-2xl font-extrabold text-slate-900">Good to know</h2>
              <ul className="mt-6 space-y-3">
                {service.goodToKnow.map((item) => (
                  <li key={item} className="flex items-start gap-3 text-sm leading-6 text-slate-700">
                    <Info className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="bg-slate-50 px-6 py-12 md:px-8">
          <div className="mx-auto max-w-5xl">
            <h2 className="text-2xl font-extrabold text-slate-900">Questions</h2>
            <div className="mt-6 space-y-4">
              {service.faq.map(({ question, answer }) => (
                <div key={question} className="rounded-[20px] border border-slate-200 bg-white p-5">
                  <h3 className="font-bold text-slate-900">{question}</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-700">{answer}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="px-6 py-12 md:px-8">
          <div className="mx-auto max-w-5xl">
            <h2 className="text-xl font-extrabold text-slate-900">Other services</h2>
            <div className="mt-4 flex flex-wrap gap-2">
              {otherServices.map((other) => (
                <Link key={other.slug} href={`/services/${other.slug}`} className="rounded-full border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700">
                  {other.name}
                </Link>
              ))}
            </div>
            <h2 className="mt-8 flex items-center gap-2 text-xl font-extrabold text-slate-900">
              <MapPin className="h-5 w-5 text-blue-600" /> Areas we serve
            </h2>
            <div className="mt-4 flex flex-wrap gap-2">
              {cityPages.map((city) => (
                <Link key={city.slug} href={`/areas/${city.slug}`} className="rounded-full border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700">
                  {city.name}
                </Link>
              ))}
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
