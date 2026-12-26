type PaymentMethod = {
  id: "cash" | "zelle" | "venmo" | "applePay";
  name: string;
  status: "in-person" | "confirm-first" | "ask-technician";
  instructions: string;
  recipientPhone?: string;
  recipientName?: string;
  profileUrl?: string;
  profileHandle?: string;
};

// Keep payment instructions independent of checkout, invoices and client UI.
// The owner supplied Zelle and Venmo receiving details. Enrollment,
// business account support and Apple Pay/card checkout remain unverified.
export const paymentGuide: { beforePayment: string; afterPayment: string; methods: PaymentMethod[] } = {
  beforePayment: "Confirm the exact amount on your invoice and the recipient with your technician before sending money. Do not pay unsolicited fees or send to a different recipient.",
  afterPayment: "Ask your technician to confirm your payment and provide a receipt. This page does not collect money or confirm payment.",
  methods: [
    {
      id: "zelle",
      name: "Zelle",
      status: "confirm-first",
      instructions: "If your technician confirms Zelle is available through the business account, use your bank app to look up this number. Verify the recipient before sending.",
      recipientPhone: "404-702-4748",
      recipientName: "Justin Woodard",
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
      instructions: "Confirm Venmo with your technician. Open the owner-supplied profile, check the handle and recipient, and use the purchase or goods and services option where applicable.",
      recipientName: "Justin Woodard",
      profileUrl: "https://venmo.com/u/PPTVInstall",
      profileHandle: "@PPTVInstall",
    },
    {
      id: "applePay",
      name: "Apple Pay / card",
      status: "ask-technician",
      instructions: "Ask your technician whether a secure, supported invoice checkout link is available for your job.",
    },
  ],
};
