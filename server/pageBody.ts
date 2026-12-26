import { paymentGuide } from "../shared/payment-guide";
import { cityPages, getCityBySlug } from "../client/src/data/city-pages";
import { faqs } from "../client/src/data/faq";
import { getServiceBySlug, servicePages } from "../client/src/data/service-pages";
import { getPageMetadata, normalizePagePath } from "../client/src/lib/page-metadata";

// The words in each page before JavaScript runs. Google and slow phones read this
// first, then the full page replaces it. Everything comes from the same data the
// full page uses, so the two always say the same thing.

function esc(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const p = (text: string) => `<p>${esc(text)}</p>`;
const h2 = (text: string) => `<h2>${esc(text)}</h2>`;
const list = (items: string[]) => `<ul>${items.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>`;
const link = (href: string, text: string) => `<a href="${esc(href)}">${esc(text)}</a>`;
const linkList = (items: Array<{ href: string; text: string }>) =>
  `<ul>${items.map((item) => `<li>${link(item.href, item.text)}</li>`).join("")}</ul>`;
const questions = (items: Array<{ question: string; answer: string }>) =>
  items.map((item) => `<h3>${esc(item.question)}</h3>${p(item.answer)}`).join("");

const ACTIONS = `<p style="margin:24px 0">${[
  link("/quote", "Get an instant quote"),
  link("/booking", "Book installation"),
  link("tel:4047024748", "Call 404-702-4748"),
  link("sms:4047024748", "Text us"),
].join(" · ")}</p>`;

const FOOTER_LINKS = `<p>${[
  link("/", "Home"),
  link("/services", "View services"),
  link("/gallery", "See real installations"),
  link("/faq", "Read FAQs"),
  link("/contact", "Contact Picture Perfect TV Install"),
].join(" · ")}</p>`;

const serviceLinks = () => linkList(servicePages.map((service) => ({ href: `/services/${service.slug}`, text: service.name })));
const cityLinks = () => linkList(cityPages.map((city) => ({ href: `/areas/${city.slug}`, text: `TV mounting in ${city.name}` })));

type PageWords = { heading: string; content: string };

function pageWords(pathname: string): PageWords | null {
  const cityMatch = pathname.match(/^\/areas\/([a-z0-9-]+)$/i);
  const city = cityMatch ? getCityBySlug(cityMatch[1].toLowerCase()) : undefined;
  if (city) {
    return {
      heading: city.headline,
      content: [
        p(city.subheadline),
        p(city.areaBlurb),
        h2(`Neighborhoods we serve near ${city.name}`),
        list(city.neighborhoods),
        p(`ZIP codes: ${city.zipCodes.join(", ")}`),
        h2("Services"),
        serviceLinks(),
        h2(`${city.name} questions`),
        questions(city.faq),
      ].join(""),
    };
  }

  const serviceMatch = pathname.match(/^\/services\/([a-z0-9-]+)$/);
  const service = serviceMatch ? getServiceBySlug(serviceMatch[1]) : undefined;
  if (service) {
    return {
      heading: service.headline,
      content: [
        p(service.subheadline),
        p(service.priceNote),
        h2("What's included"),
        list(service.included),
        h2("Good to know"),
        list(service.goodToKnow),
        h2("Questions"),
        questions(service.faq),
      ].join(""),
    };
  }

  const { description } = getPageMetadata(pathname);
  switch (pathname) {
    case "/services":
      return {
        heading: "TV Mounting & Smart Home Services in Atlanta",
        content: [
          p(description),
          ...servicePages.map((item) => `<h2>${link(`/services/${item.slug}`, item.name)}</h2>${p(item.subheadline)}`),
          h2("Areas we serve"),
          cityLinks(),
        ].join(""),
      };
    case "/faq":
      return {
        heading: "TV Mounting Questions & Answers",
        content: faqs
          .map((group) => h2(group.category) + questions(group.items.map((item) => ({ question: item.q, answer: item.a }))))
          .join(""),
      };
    case "/quote":
      return { heading: "Get an Instant TV Installation Quote", content: p(description) + h2("Popular services") + serviceLinks() };
    case "/booking":
      return { heading: "Book Your TV Installation", content: p(description) + p("You pay after the job is done. Cash, Zelle and Apple Pay.") };
    case "/gallery":
      return { heading: "Real TV Installations in Metro Atlanta", content: p(description) + h2("Services in these photos") + serviceLinks() };
    case "/contact":
      return { heading: "Contact Picture Perfect TV Install", content: p(description) + h2("Areas we serve") + cityLinks() };
    case "/partners":
      return { heading: "Partners & Referrals", content: p(description) };
    case "/privacy":
      return { heading: "Privacy", content: p(description) };
    default:
      return null;
  }
}

/** Swaps the homepage's starter words for this page's own. The homepage keeps its own. */
export function applyPageBody(html: string, requestPath: string) {
  const pathname = normalizePagePath(requestPath);
  if (pathname === "/" || pathname === "/index.html") return html;

  if (pathname === "/pay") {
    const venmo = paymentGuide.methods.find((method) => method.id === "venmo");
    const content = [
      '<h1>Pay for your installation</h1>',
      p(paymentGuide.beforePayment),
      venmo?.profileUrl && venmo.qrImagePath ? '<h2>Venmo</h2>' + p(venmo.instructions) + p("Recipient: " + venmo.recipientName) + '<img src="' + esc(venmo.qrImagePath) + '" alt="Scan to open PPTVInstall Venmo" width="240" height="240" style="max-width:100%;height:auto;background:white">' + p("Scan from another device, or use the link on this phone:") + link(venmo.profileUrl, "Open Venmo " + venmo.profileHandle) : "",
      ...paymentGuide.methods.filter((method) => method.id !== "venmo").map((method) => h2(method.name) + p(method.instructions) +
        (method.recipientName ? p("Recipient: " + method.recipientName) : "") +
        (method.recipientPhone ? p("Zelle lookup: " + method.recipientPhone) : "") +
        (method.coordinationPhone ? p("Call or text: " + method.coordinationPhone) : "") +
        (method.qrImagePath ? '<img src="' + esc(method.qrImagePath) + '" alt="Scan Zelle in your banking app" width="240" height="240" style="max-width:100%;height:auto;background:white">' : "")),
      p(paymentGuide.afterPayment),
      link("tel:4047024748", "Call 404-702-4748"),
    ].join("");
    return html.replace(/(<div id="root">\s*<main[^>]*>\s*<p[^>]*>[\s\S]*?<\/p>)[\s\S]*?(<\/main>)/i,
      (_match, start: string, end: string) => start + content + end);
  }
  const words = pageWords(pathname);
  const main = words
    ? `<h1 style="font-size:2.4rem;line-height:1.1;margin:12px 0">${esc(words.heading)}</h1>${words.content}${ACTIONS}${FOOTER_LINKS}`
    // Owner pages, customer links and missing pages: nothing for Google to read here.
    : p("Loading… If this page doesn't open, call or text 404-702-4748.");

  // A function replacement keeps "$100" from being read as a pattern.
  return html.replace(
    /(<div id="root">\s*<main[^>]*>\s*<p[^>]*>[\s\S]*?<\/p>)[\s\S]*?(<\/main>)/i,
    (_match, start: string, end: string) => `${start}\n        ${main}\n      ${end}`,
  );
}
