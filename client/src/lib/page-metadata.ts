import { cityPages } from "../data/city-pages";
import { getServiceBySlug, servicePages } from "../data/service-pages";

const BRAND = "Picture Perfect TV Install";
const ORIGIN = "https://pptvinstall.com";

const publicPages: Record<string, { title: string; description: string }> = {
  "/": {
    title: "TV Mounting Atlanta",
    description: "Professional TV mounting across Atlanta and Metro Atlanta. Drywall mounting starts at $100 with your mount. Evening and weekend appointments. Get an itemized quote.",
  },
  "/services": {
    title: "TV Mounting & Smart Home Services Atlanta",
    description: "Explore TV mounting, fireplace installs, outlet-behind-TV work, and selectively quoted smart home setup across Metro Atlanta.",
  },
  "/quote": {
    title: "Instant TV Installation Quote Atlanta",
    description: "Build your TV installation or describe the job for an itemized estimate. Review mounting, wall types, mounts, and add-ons before booking.",
  },
  "/booking": {
    title: "Book TV Installation in Atlanta",
    description: "Choose an available evening or weekend appointment for professional TV mounting across Metro Atlanta. Review your details before submitting.",
  },
  "/gallery": {
    title: "TV Installation Gallery Atlanta",
    description: "See real Picture Perfect TV Install projects, including drywall and fireplace TV mounting across Metro Atlanta.",
  },
  "/contact": {
    title: "Contact Your Atlanta TV Installer",
    description: "Call or text 404-702-4748 for TV mounting quotes and scheduling across Atlanta, Decatur, and Metro Atlanta.",
  },
  "/faq": {
    title: "TV Mounting Questions & Answers",
    description: "Find answers about TV installation pricing, mounts, wall types, cable management, scheduling, and service areas in Metro Atlanta.",
  },
  "/partners": {
    title: "Installation Partners & Referrals Atlanta",
    description: "Connect with Picture Perfect TV Install for TV mounting partnerships and referrals across Metro Atlanta.",
  },
  "/privacy": {
    title: "Privacy",
    description: "How Picture Perfect TV Install uses the details you share for quotes, bookings and texts, and how site analytics and ads measurement work.",
  },
};

// Real pages that load normally but stay out of search results for now.
// Move "/deals" into publicPages once owner-approved deals are published,
// so Google doesn't index an empty page.
const unlistedPages: Record<string, { title: string; description: string }> = {
  "/deals": {
    title: "Atlanta Electronics Deals",
    description: "Owner-verified TV, mount and home electronics deals around Atlanta, with installation available from Picture Perfect TV Install.",
  },
};

const privatePages: Record<string, string> = {
  "/review": "Leave a Review",
  "/confirmation": "Booking Confirmed",
  "/pay": "Pay for Your Installation",
  "/payment/success": "Payment Received",
  "/payment/cancelled": "Payment Cancelled",
  "/dashboard": "Owner Dashboard",
  "/admin": "Admin",
  "/admin/job-builder": "Job Builder",
  "/admin/today": "My Day",
  "/admin/jobs": "Jobs",
  "/admin/pricing-config": "Pricing Config",
};

const PRIVATE_DESCRIPTION = "Manage your installation with Picture Perfect TV Install. Call or text 404-702-4748 for help.";

export function normalizePagePath(path: string) {
  const raw = path.split(/[?#]/, 1)[0] || "/";
  return raw.length > 1 ? raw.replace(/\/+$/, "") : raw;
}

export function getPageMetadata(path: string, city?: { name: string; county: string; slug: string }) {
  const pathname = normalizePagePath(path);
  const serviceMatch = pathname.match(/^\/services\/([a-z0-9-]+)$/);
  const service = serviceMatch ? getServiceBySlug(serviceMatch[1]) : undefined;
  const page = publicPages[pathname] ?? (service ? {
    title: service.title,
    description: service.description,
  } : null) ?? (city ? {
    title: `TV Mounting in ${city.name}, GA`,
    description: `Professional TV mounting and selective smart-home installation in ${city.name}, ${city.county}. Evening and weekend appointments. Starting at $100 with your mount.`,
  } : null);

  if (page) {
    return {
      title: `${page.title} | ${BRAND}`,
      description: page.description,
      canonical: `${ORIGIN}${pathname}`,
      robots: "index, follow" as const,
      known: true,
      sensitive: false,
    };
  }

  const unlisted = unlistedPages[pathname];
  if (unlisted) {
    return {
      title: `${unlisted.title} | ${BRAND}`,
      description: unlisted.description,
      canonical: null,
      robots: "noindex, follow" as const,
      known: true,
      sensitive: false,
    };
  }

  const privateTitle = privatePages[pathname]
    ?? (pathname.startsWith("/q/") ? "Your Quote" : null);
  if (privateTitle) {
    return {
      title: `${privateTitle} | ${BRAND}`,
      description: PRIVATE_DESCRIPTION,
      canonical: pathname === "/review" ? `${ORIGIN}/review` : null,
      robots: "noindex, nofollow" as const,
      known: true,
      sensitive: pathname !== "/review",
    };
  }

  return {
    title: `Page Not Found | ${BRAND}`,
    description: PRIVATE_DESCRIPTION,
    canonical: null,
    robots: "noindex, nofollow" as const,
    known: false,
    sensitive: false,
  };
}

/** Every page Google should index. The sitemap test checks sitemap.xml against this list. */
export function listIndexablePaths() {
  return [
    ...Object.keys(publicPages),
    ...servicePages.map((service) => `/services/${service.slug}`),
    ...cityPages.map((city) => `/areas/${city.slug}`),
  ];
}
