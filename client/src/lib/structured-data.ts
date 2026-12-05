// Google structured data (schema.org JSON-LD) shared by service, city and FAQ pages.
// The main business record lives in client/index.html with the same @id, so every
// page points back to one business instead of repeating it with different details.

export const SITE_ORIGIN = "https://pptvinstall.com";
export const BUSINESS_ID = `${SITE_ORIGIN}/#business`;

type Faq = Array<{ question: string; answer: string }>;

export function faqJsonLd(faq: Faq) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faq.map(({ question, answer }) => ({
      "@type": "Question",
      name: question,
      acceptedAnswer: { "@type": "Answer", text: answer },
    })),
  };
}

export function breadcrumbJsonLd(items: Array<{ name: string; path: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: `${SITE_ORIGIN}${item.path}`,
    })),
  };
}

export function serviceJsonLd(options: {
  name: string;
  description: string;
  path: string;
  startingPrice?: number | null;
  areaServed?: { name: string; county?: string };
}) {
  const area = options.areaServed
    ? {
        "@type": "City",
        name: options.areaServed.name,
        ...(options.areaServed.county
          ? { containedInPlace: { "@type": "AdministrativeArea", name: options.areaServed.county } }
          : {}),
      }
    : { "@type": "AdministrativeArea", name: "Metro Atlanta, GA" };

  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: options.name,
    description: options.description,
    url: `${SITE_ORIGIN}${options.path}`,
    provider: { "@id": BUSINESS_ID },
    areaServed: area,
    ...(options.startingPrice
      ? {
          offers: {
            "@type": "Offer",
            priceCurrency: "USD",
            priceSpecification: {
              "@type": "PriceSpecification",
              minPrice: options.startingPrice,
              priceCurrency: "USD",
            },
          },
        }
      : {}),
  };
}
