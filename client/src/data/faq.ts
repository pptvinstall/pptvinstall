import { GENERAL_INSTALL_TIME } from "../../../shared/install-time";
import { pricingData } from "./pricing-data";
import { tierPriceLabel, tvPriceTiers } from "./tv-prices";

// The FAQ page and the plain page Google reads first both use this list.

const sizeList = (location: "standard" | "fireplace") => tvPriceTiers.map((tier) => `${tier.label} is ${tierPriceLabel(tier, location)}`).join(", ");

export const faqs = [
  {
    category: "Booking & Payments",
    items: [
      { q: "How much does it cost to mount a TV in Atlanta?", a: `With your own mount, on drywall: ${sizeList("standard")}. Above a drywall fireplace: ${sizeList("fireplace")}. Brick, stone, hidden wires or a mount from us add to the price. Our quote tool shows every line before you book.` },
      { q: "How far in advance do I need to book?", a: "Same-day appointments are sometimes available when the schedule allows, but they are never guaranteed. We recommend booking 1-2 days ahead for the best slot selection. Weekday appointments start at 5:30 PM, and weekend availability is generally 11:00 AM to 7:00 PM." },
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
      { q: "Can you hide the wires?", a: "Yes. On most drywall walls it's $100 per TV, and you can add it in our quote tool. A nearby outlet helps. For fireplaces, brick and stone, we look at a photo first and then confirm the price." },
      { q: "Do you mount soundbars?", a: `Yes. On a TV we're hanging, it's $${pricingData.soundSystem.soundbarWithTv.price}. On a TV that's already up, it's $${pricingData.soundSystem.soundbarExistingTv.price}, because we take the TV down and hang it back up. On a drywall wall, it's $${pricingData.soundSystem.soundbarWall.price} with another job, or $100 on its own.` },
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
