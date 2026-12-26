type PaymentMethod = {
  id: "cash" | "zelle" | "venmo" | "applePay";
  name: string;
  status: "in-person" | "confirm-first" | "ask-technician";
  instructions: string;
  recipientPhone?: string;
  recipientName?: string;
  coordinationPhone?: string;
  profileUrl?: string;
  profileHandle?: string;
  qrImagePath?: string;
};

// Keep payment instructions independent of checkout, invoices and client UI.
// Owner supplied receiving details and reported bank approval. Zelle business use remains conditional.
// QR is the original receiving code supplied by the owner, not a fabricated transfer link.
export const paymentGuide: { beforePayment: string; afterPayment: string; methods: PaymentMethod[] } = {
  beforePayment: "Confirm the exact amount on your invoice and the recipient with your technician before sending money. Do not pay unsolicited fees or send to a different recipient.",
  afterPayment: "Ask your technician to confirm your payment and provide a receipt. This page does not collect money or confirm payment.",
  methods: [
    {
      id: "zelle",
      name: "Zelle",
      status: "confirm-first",
      instructions: "Confirm with your technician and use Zelle only if your bank account supports business payments. Scan in your banking app and verify the recipient and exact amount before sending.",
      recipientName: "Justin Woodard",
      recipientPhone: "404-702-4748",
      qrImagePath: "/images/zelle-pptvinstall-owner-qr-v1.png",
    },
    {
      id: "cash",
      name: "Cash",
      status: "in-person",
      instructions: "Pay your technician in person after confirming your final invoice amount.",
    },
    {
      id: "venmo",
      name: "Venmo",
      status: "confirm-first",
      instructions: "Confirm Venmo with your technician. Open the profile, check the handle and recipient, and use the purchase or goods and services option where applicable.",
      recipientName: "Justin Woodard",
      profileUrl: "https://venmo.com/u/PPTVInstall",
      profileHandle: "@PPTVInstall",
      qrImagePath: "/images/venmo-pptvinstall-qr-v1.png",
    },
    {
      id: "applePay",
      name: "Apple Pay / card",
      status: "ask-technician",
      instructions: "Call or text your technician at this number to request a supported Apple Pay or card invoice checkout link. The number is for coordination, not an Apple Pay link. Personal Apple Cash accounts are not for commercial payments.",
      coordinationPhone: "404-702-4748",
    },
  ],
};
