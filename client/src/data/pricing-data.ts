// pricing-data.ts - Centralized pricing data that's easily editable.
// TV mounting prices by size live in tv-prices.ts.
import { tvPriceTiers } from "./tv-prices";

export const pricingData = {
  // TV Mounting Services
  tvMounting: {
    standard: {
      name: "Standard TV Mounting",
      price: tvPriceTiers[0]!.standard,
      description: "Mounting a TV up to 85 inches on drywall with a customer-provided mount. Larger TVs cost more; see tv-prices.ts."
    },
    fireplace: {
      name: "Over Fireplace TV Mounting",
      price: tvPriceTiers[0]!.fireplace,
      description: "Mounting a TV up to 85 inches above a fireplace on drywall. Brick and stone fireplaces start at the same price, confirmed after a photo review."
    },
    nonDrywall: {
      name: "Non-Drywall (Brick, Masonry, etc.)",
      price: 50,
      description: "Additional fee for mounting on brick, stone, or other non-drywall surfaces."
    },
    highRise: {
      name: "High-Rise/Steel Stud Mounting",
      price: 25,
      description: "Additional fee for mounting in high-rise buildings or on steel studs."
    },
    remount: {
      name: "Remount on Existing Mount (Customer Provides Matching Arms)",
      price: 50,
      description: "Reattaching a TV to an existing mount with matching arms."
    },
    unmount: {
      name: "TV Unmounting",
      price: 50,
      description: "Taking a TV and its old mount off the wall. Patching the holes is not included."
    }
  },

  // TV Mounts for Sale
  tvMounts: {
    fixedSmall: {
      name: "Fixed Mount (32\"-55\")",
      price: 30,
      description: "Fixed position TV mount for TVs between 32\" and 55\"."
    },
    fixedBig: {
      name: "Fixed Mount (56\"+)",
      price: 40,
      description: "Fixed position TV mount for TVs 56\" and larger."
    },
    tiltingSmall: {
      name: "Tilting Mount (32\"-55\")",
      price: 50,
      description: "Tilting TV mount for TVs between 32\" and 55\"."
    },
    tiltingBig: {
      name: "Tilting Mount (56\"+)",
      price: 50,
      description: "Tilting TV mount for TVs 56\" and larger."
    },
    fullMotionSmall: {
      name: "Full Motion Mount (32\"-55\")",
      price: 75,
      description: "Full motion (articulating) TV mount for TVs between 32\" and 55\"."
    },
    fullMotionBig: {
      name: "Full Motion Mount (56\"+)",
      price: 80,
      description: "Full motion (articulating) TV mount for TVs 56\" and larger."
    },
    heavyDuty: {
      name: "Heavy-Duty Mount for a Large TV",
      price: 150,
      startingAt: true,
      description: "For TVs 86\" and up. Starting price. The exact mount and price are confirmed after we check your TV's weight."
    },
    pullDown: {
      name: "Pull-Down Mount",
      price: 0, // Custom quote
      restriction: true,
      description: "Lowers a TV from above a fireplace to eye level. Custom quote."
    }
  },

  // Wire Concealment & Outlet Installation
  wireConcealment: {
    standard: {
      name: "Outlet Behind TV / Clean-Cord Setup",
      price: 100,
      description: "Installing an outlet behind the TV as the primary clean-cord solution."
    },
    additional: {
      name: "Additional Outlet Behind TV (Same Visit)",
      price: 100,
      description: "Each additional outlet installation at the same location."
    },
    fireplaceWarning: {
      name: "Wire Concealment Above Fireplace",
      price: 0, // Price will be determined after assessment
      restriction: true,
      description: "Requires pictures of the nearest outlet for pricing."
    }
  },

  // Smart Home Installation
  smartHome: {
    securityCamera: {
      name: "Smart Security Camera Installation",
      price: 75,
      description: "Installing a smart security camera."
    },
    doorbell: {
      name: "Smart Doorbell Installation",
      price: 85,
      description: "Installing a smart video doorbell."
    },
    floodlight: {
      name: "Smart Floodlight Installation (Existing Wiring)",
      price: 125,
      description: "Installing a smart floodlight with existing wiring."
    },
    floodlightNoWiring: {
      name: "Smart Floodlight Installation (No Wiring)",
      price: 0, // Price will be determined after assessment
      restriction: true,
      description: "Requires assessment for proper pricing."
    }
  },

  // Sound System Installation
  soundSystem: {
    // Priced by the work involved (Dec 22, 2026, checked against published Atlanta prices: see docs/COMPETITOR_PRICES.md).
    soundbarWithTv: {
      name: "Soundbar mounted to the TV we're hanging",
      price: 50,
      description: "The soundbar bracket goes on your TV before we hang it."
    },
    soundbarExistingTv: {
      name: "Soundbar mounted to a TV that's already up",
      price: 150,
      description: "We take the TV off its mount, attach your soundbar bracket to the TV, and put it back up."
    },
    soundbarWall: {
      name: "Soundbar mounted on the wall",
      price: 50,
      description: "Your soundbar on its own wall bracket, on drywall."
    },
    surroundSound: {
      name: "5.1 Surround Sound Installation",
      price: 300,
      description: "Complete 5.1 surround sound system installation with speaker placement and calibration."
    },
    speakerMount: {
      name: "Individual Speaker Wall Mount",
      price: 50,
      description: "Professional wall mounting for individual speakers."
    }
  },

  // Custom Services (Hourly Rate)
  customServices: {
    handyman: {
      name: "Handyman / General Work",
      price: 100,
      hourly: true,
      minimum: 100,
      halfHourRate: 50,
      description: "Shelves, mirrors, furniture assembly and other specialty work. Custom quote."
    }
  },

  // Two-location move projects
  moveProject: {
    secondSiteCoordination: {
      name: "Two-location project coordination",
      price: 100,
      description: "Covers the extra setup, handoff, and coordination required when work happens at two homes."
    },
    mountRemovalOnly: {
      name: "Existing TV mount / wall-hardware removal",
      price: 50,
      description: "Removing an existing TV mount and ordinary wall hardware after the TV is already down."
    },
    rackTeardown: {
      small: { name: "Light wire-rack teardown", minutes: 60, price: 150, description: "A few racks / about 1 hour of teardown." },
      medium: { name: "Medium wire-rack teardown", minutes: 120, price: 250, description: "Most of a room / about 2 hours of teardown." },
      large: { name: "Large wire-rack teardown", minutes: 180, price: 350, description: "Whole-room / about 3 hours of teardown." }
    },
    bundleDiscount: {
      name: "Two-home project bundle",
      amount: 100,
      minimumNewTvInstalls: 4
    }
  },

  // Discounts
  discounts: {
    multipleTvs: {
      name: "Multi-TV Discount (Owner Approved)",
      amount: 0
    },
    multipleOutlets: {
      name: "Multi-Outlet Discount (Owner Approved)",
      amount: 0
    },
    mountBundle: {
      name: "Mount Bundle Discount (Owner Approved)",
      amount: 0
    }
  },

  // Zero-TV standalone services
  otherServices: {
    tvUnmounting: {
      name: "TV Unmounting / Removal",
      price: 50,
      description: "We take the TV and its old mount off the wall. We don't patch the holes.",
    },
    avTroubleshooting: {
      name: "AV Troubleshooting",
      price: 100,
      hourly: true,
      halfHourRate: 50,
      minimum: 100,
      description: "Remote, HDMI, sound or streaming problems. Visits start at $100. Bigger problems get a custom quote first.",
    },
    wireManagementOnly: {
      name: "Wire Management / Cable Tidy",
      price: 75,
      additionalLocationPrice: 50,
      description: "Already mounted but the wires are a mess? Tell us what you have and we'll quote it.",
    },
    deviceSetup: {
      name: "Device Setup & Configuration",
      price: 75,
      description: "Smart TV setup, streaming apps, Alexa or Google Home, and Wi-Fi. Custom quote.",
    },
  },

  // Travel fee
  travel: {
    fee: 0
  }
};

// Pricing-related utility functions
export function formatPrice(price: number | string): string {
  const numberPrice = typeof price === 'string' ? parseFloat(price) : price;
  return `$${numberPrice.toFixed(0)}`;
}

// Types for pricing items
export type PricingItem = {
  name: string;
  price: number;
  description: string;
  restriction?: boolean;
  hourly?: boolean;
  minimum?: number;
  halfHourRate?: number;
};

export type DiscountItem = {
  name: string;
  amount: number;
};

// Type for the full pricing structure
export type PricingData = typeof pricingData;