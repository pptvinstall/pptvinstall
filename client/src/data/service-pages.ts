import { pricingData } from "./pricing-data";
import { tierPriceLabel, tvPriceTiers } from "./tv-prices";

// Service landing pages (/services/<slug>). Written for Google search and for ads.
// Every claim here must follow docs/MARKETING_RULES.md. Prices come from
// pricing-data.ts so a price change there updates these pages too.

export type ServicePageData = {
  slug: string;
  /** Short name used in menus, breadcrumbs and structured data. */
  name: string;
  /** Page title (before " | Picture Perfect TV Install"). */
  title: string;
  /** Meta description for Google (about 150 characters). */
  description: string;
  headline: string;
  subheadline: string;
  /** "Starts at" price shown on the page, or null when it is quoted per job. */
  startingPrice: number | null;
  priceNote: string;
  included: string[];
  goodToKnow: string[];
  faq: Array<{ question: string; answer: string }>;
  /** A real job photo from client/public/images/my-work. */
  photo?: { src: string; alt: string };
};

const standard = pricingData.tvMounting.standard.price;
const fireplace = pricingData.tvMounting.fireplace.price;
const smallestMount = pricingData.tvMounts.fixedSmall.price;
const masonry = pricingData.tvMounting.nonDrywall.price;
const steelStud = pricingData.tvMounting.highRise.price;
const outlet = pricingData.wireConcealment.standard.price;
const extraOutlet = pricingData.wireConcealment.additional.price;
const unmount = pricingData.tvMounting.unmount.price;
const remount = pricingData.tvMounting.remount.price;
// Owner rule (also on the FAQ page): every visit has a $100 minimum.
const VISIT_MINIMUM = 100;

/** "86–90\" is $175, 91–98\" is $225, ..." */
const largeTvPrices = (location: "standard" | "fireplace") =>
  tvPriceTiers.filter((tier) => tier.needsModelCheck).map((tier) => `${tier.label} is ${tierPriceLabel(tier, location)}`).join(", ");
const LARGE_TV_CHECK = "We check the model, weight and mount before we confirm a TV this size.";

const SCHEDULE =
  "Weekday appointments start at 5:30 PM, and weekend availability is generally 11:00 AM to 7:00 PM. The times shown during booking are the source of truth.";
const TRAVEL =
  "There's no travel fee in our usual Metro Atlanta area. For farther jobs, we tell you about any travel cost before you book.";

export const servicePages: ServicePageData[] = [
  {
    slug: "tv-mounting",
    name: "TV Mounting",
    title: "TV Mounting in Atlanta",
    description: `TV wall mounting across Metro Atlanta from $${standard} with your mount. Level, secure installs, evening and weekend appointments. Get an itemized quote.`,
    headline: "TV Mounting in Atlanta & Metro Atlanta",
    subheadline: `Your TV on the wall, level and secure. Starts at $${standard} when you supply the mount.`,
    startingPrice: standard,
    photo: {
      src: "/images/my-work/01a47d71ff9be4d24847ffba6739e8968b87cd7b49.jpg",
      alt: "TV mounted on a high-rise condo column with Atlanta city skyline views",
    },
    priceNote: `$${standard} for TVs up to 85" with your mount. Need a mount? Ours start at $${smallestMount}.`,
    included: [
      "TV size, mount and wall checked before we drill",
      "Mounted level and secure into the right anchor points",
      "Basic cable cleanup when the install is done",
      "Itemized price before you book, no surprise add-ons",
    ],
    goodToKnow: [
      `Brick, stone and other non-drywall surfaces add $${masonry}.`,
      `High-rise buildings and steel studs add $${steelStud}.`,
      `Larger TVs cost more because they are heavier and often need a second person: ${largeTvPrices("standard")}. ${LARGE_TV_CHECK}`,
      SCHEDULE,
    ],
    faq: [
      {
        question: "How much does TV mounting cost in Atlanta?",
        answer: `Mounting a TV up to 85" on drywall is $${standard} when you supply the mount. Larger sizes: ${largeTvPrices("standard")}. Specialty walls, mounts we supply and add-ons change the total, and the quote tool shows each line before you book.`,
      },
      {
        question: "Do I need to buy a mount first?",
        answer: `No. Use your own or add one of ours: fixed from $${smallestMount}, tilt from $${pricingData.tvMounts.tiltingSmall.price}, full-motion from $${pricingData.tvMounts.fullMotionSmall.price}. Heavy-duty mounts for TVs 86" and up start at $${pricingData.tvMounts.heavyDuty.price}.`,
      },
      {
        question: "Do you serve my part of Metro Atlanta?",
        answer: TRAVEL,
      },
    ],
  },
  {
    slug: "fireplace-tv-mounting",
    name: "Fireplace TV Mounting",
    title: "Fireplace TV Mounting Atlanta",
    description: `Above-fireplace TV mounting in Metro Atlanta from $${fireplace}. Drywall, brick and stone reviewed before install. Evening and weekend appointments.`,
    headline: "Fireplace TV Mounting in Metro Atlanta",
    subheadline: `Above-fireplace installs on drywall, brick or stone. Starts at $${fireplace}.`,
    startingPrice: fireplace,
    photo: {
      src: "/images/my-work/0105b206d2cd697b03872faa63e6cbddb5a0501d96.jpg",
      alt: "TV mounted above a recessed electric fireplace with hidden wiring",
    },
    priceNote: `$${fireplace} for TVs up to 85" on drywall. Brick and stone fireplaces also start at $${fireplace}; the final price is confirmed after a quick photo review of the surface.`,
    included: [
      "Mantel height and viewing angle reviewed with you",
      "Wall surface checked before we drill",
      "Mounted level and secure above the fireplace",
      "Clear price before work begins",
    ],
    goodToKnow: [
      `Larger TVs above a drywall fireplace: ${largeTvPrices("fireplace")}. ${LARGE_TV_CHECK}`,
      "If the TV would sit too high, ask about a pull-down mount that lowers it to eye level.",
      "Hiding wires above a fireplace is priced after we see photos of the wall and the nearest outlet.",
      "Send photos of the fireplace wall when you book so the price can be confirmed faster.",
      SCHEDULE,
    ],
    faq: [
      {
        question: "Can you mount a TV on a brick or stone fireplace?",
        answer: `Yes. Brick and stone fireplaces start at $${fireplace}. We confirm the final price after a quick photo review of the surface.`,
      },
      {
        question: "Can you hide the wires above my fireplace?",
        answer: "Often, yes. Wire concealment above a fireplace depends on the wall and the nearest outlet, so we price it after reviewing photos.",
      },
      {
        question: "How soon can I book?",
        answer: SCHEDULE,
      },
    ],
  },
  {
    slug: "outlet-behind-tv",
    name: "Outlet Behind TV & Hidden Wires",
    title: "Outlet Behind TV & Hidden Wires Atlanta",
    description: `Clean-cord TV setup in Metro Atlanta: outlet behind the TV for $${outlet}, so cords disappear into the wall. Add it to any TV mount.`,
    headline: "Outlet Behind TV & Hidden Wires",
    subheadline: `No cords hanging under your TV. An outlet behind the TV is $${outlet}.`,
    startingPrice: outlet,
    photo: {
      src: "/images/my-work/0179e968420aeac4c69f7852a45ef9c781ecf59524.jpg",
      alt: "TV mounted on a white wall with no cords showing below it",
    },
    priceNote: `$${outlet} for an outlet behind the TV. Each extra outlet at the same visit is $${extraOutlet}.`,
    included: [
      "Outlet placed behind the TV so the power cord stays hidden",
      "Clean path for HDMI and other low-voltage cables",
      "Wall checked first so the work fits your space",
      "Pairs with any TV mounting job",
    ],
    goodToKnow: [
      "This is outlet work for the TV wall. We don't install new electrical circuits or panels.",
      "Above-fireplace wire hiding is priced separately after a photo review.",
      SCHEDULE,
    ],
    faq: [
      {
        question: "How much is an outlet behind the TV?",
        answer: `It's $${outlet} for the first outlet and $${extraOutlet} for each extra outlet at the same visit.`,
      },
      {
        question: "Can you hide wires without an outlet?",
        answer: "Yes. Basic cleanup ties the cords neatly and comes with every mount, but you can still see them. We do not supply cord covers. If you already have one, we can review installation and provide a custom quote. An outlet behind the TV is the cleanest look, with no cords hanging down.",
      },
      {
        question: "Do you run new circuits?",
        answer: "No. We don't install new circuits or panels. The outlet-behind-TV work uses your existing power.",
      },
    ],
  },
  {
    slug: "tv-dismount-remount",
    name: "TV Dismount & Remount",
    title: "TV Removal & Remount for Moves Atlanta",
    description: `Moving in Metro Atlanta? TV removal is $${unmount} per TV ($${VISIT_MINIMUM} visit minimum), and we can remount at your new place. Book both stops in one request.`,
    headline: "TV Removal & Remount for Moves",
    subheadline: `Moving? We take the TV down safely for $${unmount} per TV and mount it at your new place. Visits start at $${VISIT_MINIMUM}.`,
    startingPrice: VISIT_MINIMUM,
    priceNote: `TV removal is $${unmount} per TV, with a $${VISIT_MINIMUM} minimum per visit. Remounting on an existing mount with matching arms is $${remount}; a new mount install starts at $${standard}.`,
    included: [
      "TV taken down safely",
      "Old mount taken off the wall, included in the price",
      "Area cleaned up when we're done",
      "Remount at the new home on the same request when you need it",
      "Clear price for both stops before you book",
    ],
    goodToKnow: [
      "We don't patch or paint the holes the old mount leaves.",
      "Two-location jobs are quoted together so you see one total.",
      TRAVEL,
      SCHEDULE,
    ],
    faq: [
      {
        question: "How much does it cost to take a TV off the wall?",
        answer: `TV removal is $${unmount} per TV, with a $${VISIT_MINIMUM} minimum per visit, so a removal-only visit starts at $${VISIT_MINIMUM}. That includes taking the old mount off the wall.`,
      },
      {
        question: "Can you mount it again at my new place?",
        answer: `Yes. A standard remount starts at $${standard} with your mount, or $${remount} on an existing mount with matching arms.`,
      },
      {
        question: "Do you help people moving to Atlanta?",
        answer: TRAVEL,
      },
    ],
  },
  {
    slug: "smart-home-installation",
    name: "Smart Home Installation",
    title: "Smart Doorbell & Camera Installation Atlanta",
    description: "Smart doorbell, security camera and floodlight installation in Metro Atlanta. Each device is reviewed first, then quoted. Evening and weekend appointments.",
    headline: "Smart Doorbell, Camera & Floodlight Installation",
    subheadline: "Device installs and app setup, quoted after we review your exact model and wiring.",
    startingPrice: null,
    priceNote: "Custom quote. Send the device model and a photo of the spot, and we confirm the price before booking.",
    included: [
      "Your device model and wiring reviewed first",
      "Installed and connected to its app when applicable",
      "Can be added to a TV mounting visit",
      "Clear scope and price before work begins",
    ],
    goodToKnow: [
      "Floodlights need existing wiring for a standard install.",
      "Not every device or location is a fit. We confirm before booking.",
      SCHEDULE,
    ],
    faq: [
      {
        question: "Which smart devices do you install?",
        answer: "Video doorbells, security cameras and smart floodlights on existing wiring. We review each device and location before confirming.",
      },
      {
        question: "How is smart home work priced?",
        answer: "Each device is quoted after we see the model and the install spot, so the price fits the real work.",
      },
      {
        question: "Can you do it on the same visit as my TV mount?",
        answer: "Often, yes. Mention it when you book and we'll confirm the scope and price together.",
      },
    ],
  },
];

export function getServiceBySlug(slug: string): ServicePageData | undefined {
  return servicePages.find((service) => service.slug === slug);
}
