import type { Express, NextFunction, Request, Response } from "express";
import { createServer, type Server } from "http";
import { timingSafeEqual } from "crypto";
import { createGuardedTransport, describeOutboundState } from "./outbound";
import { storage } from "./storage";
import { diagnoseBookingEmailConnection, sendBookingEmails, sendCancellationEmail, sendContactMessageEmail, sendRescheduleEmail } from "./email";
import { crmContacts, insertBookingSchema, insertContactMessageSchema, promotions, smsMessages, smsOptOuts } from "@shared/schema";
import { format } from "date-fns";
import { addDateKeyDays, atlantaDateKey, atlantaSlotInstant, isValidDateKey } from "@shared/atlantaTime";
import { verifyWebsiteQuoteSnapshot } from "@shared/pricing/websiteSnapshot";
import { generateICS } from "./services/calendarService";
import { monitoring } from "./monitoring";
import { db } from "./db";
import { isStopKeyword, normalizePhoneForSms, validateTwilioWebhookRequest } from "./services/smsService";
import {
  applyDeterministicPricing,
  checkAiQuoteRateLimit,
  getAiQuoteProtectionConfig,
  requestAnthropicQuote,
  requestAnthropicText,
  requestAnthropicVision,
  verifyTurnstileToken,
} from "./services/aiQuoteService";
import { and, desc, eq, gte, isNull, lte, or } from "drizzle-orm";
import { ZodError } from "zod";
import { registerJobOsRoutes } from "./jobos/routes";
import { JobOsService, type IntakeProvider } from "./jobos/service";
import { createMediaStorage } from "./jobos/media/storage";
import { LocalOcrProvider } from "./jobos/ocr";
import { createHostedCheckoutProvider } from "./jobos/payments";
import { createVisionProvider, type VisionProvider } from "./jobos/vision";
import { DbJobOsStore } from "./jobos/dbStore";
import { MemoryJobOsStore } from "./jobos/memoryStore";
import { BookingNotifications, DbNotificationStore, NotificationConflict } from "./services/bookingNotifications";
import { notificationChannels, type NotificationChannel } from "@shared/booking-notifications";

function getAdminTokens() {
  const configuredTokens = [
    process.env.ADMIN_API_TOKEN?.trim(),
    process.env.ADMIN_PASSWORD?.trim(),
  ].filter((token): token is string => Boolean(token));

  if (configuredTokens.length) return Array.from(new Set(configuredTokens));

  // Local development fallback only. Production must explicitly configure an admin credential.
  if (process.env.NODE_ENV !== "production") return ["dev-admin-token"];

  return [];
}

function tokensMatch(providedToken: string, configuredToken: string) {
  const provided = Buffer.from(providedToken);
  const configured = Buffer.from(configuredToken);
  if (provided.length !== configured.length) return false;
  return timingSafeEqual(provided, configured);
}

function requireAdminToken(req: Request, res: Response, next: NextFunction) {
  const configuredTokens = getAdminTokens();
  if (!configuredTokens.length) {
    return res.status(503).json({ message: "Admin API is not configured." });
  }

  const providedToken = req.header("x-admin-token")?.trim() || "";
  let authorized = false;
  if (providedToken) {
    for (const configuredToken of configuredTokens) {
      authorized = tokensMatch(providedToken, configuredToken) || authorized;
    }
  }
  if (!authorized) {
    return res.status(401).json({ message: "Admin authorization required." });
  }

  next();
}

export function registerRoutes(app: Express, options: { notificationStore?: DbNotificationStore } = {}): Server {
  const notificationStore = options.notificationStore ?? new DbNotificationStore(db);
  const bookingNotifications = new BookingNotifications(notificationStore, async (booking, channel) => {
    const result = await sendBookingEmails(booking, channel);
    return channel === "customer_email" ? result.customer : result.owner;
  });
  app.get("/api/promotions", async (_req, res) => {
    try {
      const today = format(new Date(), "yyyy-MM-dd");
      const rows = await db
        .select()
        .from(promotions)
        .where(
          and(
            eq(promotions.isActive, true),
            or(isNull(promotions.startDate), lte(promotions.startDate, today)),
            or(isNull(promotions.endDate), gte(promotions.endDate, today)),
          ),
        )
        .orderBy(desc(promotions.priority), desc(promotions.updatedAt));

      res.json({
        promotions: rows.map((row) => ({
          id: row.id,
          name: row.title,
          description: row.description ?? "",
          linkText: row.linkText ?? undefined,
          linkUrl: row.linkUrl ?? undefined,
          backgroundColor: row.backgroundColor ?? undefined,
          textColor: row.textColor ?? undefined,
        })),
      });
    } catch (error) {
      console.error("Promotions route error:", error);
      res.json({ promotions: [] });
    }
  });

  app.post("/api/contact", async (req, res) => {
    try {
      const message = insertContactMessageSchema.parse(req.body);
      await sendContactMessageEmail(message);
      res.json({ success: true });
    } catch (error) {
      if (error instanceof ZodError) {
        console.warn("Contact route validation failed");
      } else {
        console.error("Contact route error:", error);
      }
      res.status(400).json({ message: "We couldn't send that message right now. Please call or text us instead." });
    }
  });

  function getClientIpAddress(req: Express["request"]) {
    const forwardedFor = req.headers["x-forwarded-for"];
    if (typeof forwardedFor === "string") {
      return forwardedFor.split(",")[0]?.trim() || req.ip || "unknown";
    }
    return req.ip || "unknown";
  }

  function getBriefServices(pricingBreakdown: string | undefined, fallback: string) {
    try {
      const data = JSON.parse(pricingBreakdown || "{}");
      if (Array.isArray(data.items)) {
        return data.items.slice(0, 3).map((item: { name?: string }) => item.name || "Service").join(", ");
      }
      if (Array.isArray(data.quoteGroups)) {
        return data.quoteGroups
          .flatMap((group: { title?: string; items?: Array<{ name?: string }> }) =>
            (group.items || []).map((item) => (group.title === "Shared Services" ? item.name || "Service" : `${group.title} - ${item.name || "Service"}`)),
          )
          .slice(0, 3)
          .join(", ");
      }
    } catch (error) {
      console.error("Could not parse service list:", error);
    }
    return fallback;
  }

  async function upsertCustomerCrmRecord(booking: any, consentSource = "booking_form", ipAddress?: string) {
    const normalizedEmail = String(booking.email || "").trim().toLowerCase();
    const normalizedPhone = normalizePhoneForSms(booking.phone);
    if (!normalizedEmail && !normalizedPhone) return;

    const emailOptIn = booking.emailMarketingOptIn === true;
    const transactionalSmsOptIn = booking.transactionalSmsOptIn === true;
    const smsOptIn = booking.smsMarketingOptIn === true;
    const birthdayOptIn = booking.birthdayPromoOptIn === true;
    const hasMarketingConsent = emailOptIn || smsOptIn || birthdayOptIn;
    const now = new Date();
    const latestBookingDate = booking.preferredDate ? new Date(`${booking.preferredDate}T12:00:00`) : null;
    const latestServiceSummary = getBriefServices(booking.pricingBreakdown, booking.serviceType);

    const updateSet: Record<string, unknown> = {
      fullName: booking.name,
      email: booking.email || null,
      normalizedEmail: normalizedEmail || null,
      phone: normalizedPhone || booking.phone,
      normalizedPhone: normalizedPhone || null,
      cityArea: booking.city,
      lastBookingId: Number(booking.id),
      latestServiceSummary,
      latestBookingDate,
      updatedAt: now,
    };

    if (booking.birthday) updateSet.birthday = booking.birthday;
    if (emailOptIn) updateSet.emailMarketingOptIn = true;
    if (transactionalSmsOptIn) updateSet.transactionalSmsOptIn = true;
    if (smsOptIn) updateSet.smsMarketingOptIn = true;
    if (birthdayOptIn) updateSet.birthdayPromoOptIn = true;
    if (hasMarketingConsent) {
      updateSet.marketingConsentAt = now;
      updateSet.marketingConsentSource = consentSource;
      if (ipAddress) updateSet.consentIpAddress = ipAddress;
    }

    const matchConditions = [
      normalizedEmail ? eq(crmContacts.normalizedEmail, normalizedEmail) : null,
      normalizedPhone ? eq(crmContacts.normalizedPhone, normalizedPhone) : null,
    ].filter((condition): condition is NonNullable<typeof condition> => Boolean(condition));

    const [existingContact] = await db
      .select()
      .from(crmContacts)
      .where(matchConditions.length === 1 ? matchConditions[0] : or(...matchConditions))
      .limit(1);

    if (existingContact) {
      await db
        .update(crmContacts)
        .set(updateSet)
        .where(eq(crmContacts.id, existingContact.id));
      return;
    }

    await db
      .insert(crmContacts)
      .values({
        fullName: booking.name,
        email: booking.email || null,
        normalizedEmail: normalizedEmail || null,
        phone: normalizedPhone || booking.phone || null,
        normalizedPhone: normalizedPhone || null,
        birthday: booking.birthday || null,
        cityArea: booking.city,
        emailMarketingOptIn: emailOptIn,
        transactionalSmsOptIn,
        smsMarketingOptIn: smsOptIn,
        smsReachableStatus: "unknown",
        birthdayPromoOptIn: birthdayOptIn,
        marketingConsentAt: hasMarketingConsent ? now : null,
        marketingConsentSource: hasMarketingConsent ? consentSource : null,
        consentIpAddress: hasMarketingConsent ? ipAddress || null : null,
        lastBookingId: Number(booking.id),
        latestServiceSummary,
        latestBookingDate,
        updatedAt: now,
      });
  }
  
  // --- HELPER: GET SLOTS FOR A SPECIFIC DATE ---
  function getSlots(date: Date) {
    const isWeekend = date.getDay() === 0 || date.getDay() === 6;
    if (!isWeekend) {
      return ["5:30 PM", "6:00 PM", "6:30 PM", "7:00 PM"];
    }

    const slots: string[] = [];
    for (let hour = 11; hour <= 19; hour += 1) {
      slots.push(format(new Date(2026, 0, 1, hour, 0), "h:mm a"));
      if (hour < 19) {
        slots.push(format(new Date(2026, 0, 1, hour, 30), "h:mm a"));
      }
    }
    return slots;
  }


  function getAvailableSlots(date: Date, bookedSlots: string[]) {
    const now = new Date();
    const dateKey = format(date, "yyyy-MM-dd");
    const isToday = dateKey === atlantaDateKey(now);
    let allSlots = getSlots(date);
    if (isToday) {
      const twoHoursFromNow = new Date(now.getTime() + 2 * 60 * 60 * 1000);
      allSlots = allSlots.filter((slot) => atlantaSlotInstant(dateKey, slot) >= twoHoursFromNow);
    }
    return allSlots.filter((slot) => !bookedSlots.includes(slot));
  }

  // --- 1. FIND NEXT AVAILABLE SLOT (SERVER SIDE LOGIC) ---
  app.get("/api/next-slot", async (req, res) => {
    try {
      const todayKey = atlantaDateKey();
      const horizonEnd = addDateKeyDays(todayKey, 14);
      const takenSlotsByDate = await storage.getTakenSlotsByDateRange(todayKey, horizonEnd);
      let foundSlot = null;
      let foundDate = null;

      for (let i = 0; i <= 14; i++) {
        const dateStr = addDateKeyDays(todayKey, i);
        const targetDate = new Date(`${dateStr}T12:00:00`);

        const takenOnDay = takenSlotsByDate[dateStr] ?? [];

        const firstFree = getAvailableSlots(targetDate, takenOnDay)[0];

        if (firstFree) {
          foundSlot = firstFree;
          foundDate = dateStr;
          break;
        }
      }

      if (foundDate && foundSlot) {
        res.json({ date: foundDate, time: foundSlot });
      } else {
        res.status(404).json({ message: "No slots found soon" });
      }
    } catch (error) {
      console.error("ASAP Error:", error);
      res.status(500).json({ message: "Error calculating slots" });
    }
  });

  // --- 2. CHECK AVAILABILITY (For Calendar Grid) ---
  app.get("/api/availability", async (req, res) => {
    try {
      const date = req.query.date as string;
      if (!date) return res.json([]);
      if (!isValidDateKey(date)) return res.status(400).json({ message: "Invalid date." });

      const takenSlotsByDate = await storage.getTakenSlotsByDateRange(date, date);
      res.json(takenSlotsByDate[date] ?? []);
    } catch (error) {
      res.status(500).json([]);
    }
  });

  app.get("/api/ai-quote/config", (_req, res) => {
    const config = getAiQuoteProtectionConfig();
    res.json(config);
  });

  app.post("/api/ai-quote", async (req, res) => {
    const {
      message,
      mode,
      description,
      zipCode,
      turnstileToken,
      honeypot,
    } = req.body as {
      message?: string;
      mode?: string;
      description?: string;
      zipCode?: string;
      turnstileToken?: string;
      honeypot?: string;
    };

    const structuredDescription = typeof description === "string" ? description.trim() : "";
    const structuredZipCode = typeof zipCode === "string" ? zipCode.trim() : "";
    const aiMessage = structuredDescription
      ? [
          mode ? `Mode: ${mode}` : null,
          structuredZipCode ? `ZIP: ${structuredZipCode}` : null,
          `Request: ${structuredDescription}`,
        ]
          .filter(Boolean)
          .join("\n")
      : message?.trim() || "";

    if (typeof honeypot === "string" && honeypot.trim()) {
      return res.status(400).json({ message: "We couldn't process that quote request. Please try again." });
    }

    if (!aiMessage) {
      return res.status(400).json({ message: "Please describe the job before requesting an AI quote." });
    }

    const config = getAiQuoteProtectionConfig();
    if (!config.enabled) {
      return res.status(503).json({ message: "AI quote requests are temporarily unavailable. Please call or text us instead." });
    }

    const ipAddress = getClientIpAddress(req);

    try {
      // Only verify Turnstile when it is configured (production). Skip in local dev.
      if (config.turnstileRequired) {
        const turnstilePassed = await verifyTurnstileToken(turnstileToken || "", ipAddress);
        if (!turnstilePassed) {
          return res.status(400).json({ message: "Please complete the quick verification before requesting an AI quote." });
        }
      }

      const rateLimitResult = checkAiQuoteRateLimit(ipAddress);
      if (!rateLimitResult.allowed) {
        return res.status(429).json({
          error: {
            code: rateLimitResult.code,
            message: rateLimitResult.message,
            retryAfterSeconds: rateLimitResult.retryAfterSeconds,
          },
        });
      }

      const content = await requestAnthropicQuote(aiMessage);
      // Issue #35 S-10: when the AI returned a usable scope extraction, its totals
      // are replaced with the deterministic catalog price for that scope before
      // the customer sees them. Falls back to the raw AI content when it cannot.
      return res.json({ content: applyDeterministicPricing(content) });
    } catch (error) {
      console.error("AI quote route error:", error);
      return res.status(500).json({ message: "We couldn't generate that AI quote right now. Please try again or call us directly." });
    }
  });

  // --- 3. CREATE BOOKING (With Bouncer) ---
  app.post("/api/bookings", async (req, res) => {
    try {
      // Issue #35 S-11: when a booking carries a website quote snapshot, its
      // seal must verify — a tampered or corrupted snapshot is rejected, and
      // a valid one is stored verbatim (immutable) with the booking.
      const rawBreakdown = (req.body as { pricingBreakdown?: unknown })?.pricingBreakdown;
      if (typeof rawBreakdown === "string" && rawBreakdown.includes("quoteSnapshot")) {
        try {
          const parsedBreakdown = JSON.parse(rawBreakdown) as { quoteSnapshot?: unknown };
          if (parsedBreakdown.quoteSnapshot !== undefined && !verifyWebsiteQuoteSnapshot(parsedBreakdown.quoteSnapshot)) {
            return res.status(400).json({ message: "The quote attached to this booking failed verification. Please rebuild your quote and try again." });
          }
        } catch {
          return res.status(400).json({ message: "The quote attached to this booking could not be verified. Please rebuild your quote and try again." });
        }
      }
      const data = insertBookingSchema.parse(req.body);
      if (!isValidDateKey(data.preferredDate)) {
        return res.status(400).json({ message: "Please select a valid appointment date." });
      }
      const requestedDate = new Date(`${data.preferredDate}T12:00:00`);
      const todayKey = atlantaDateKey();

      if (data.preferredDate < todayKey) {
        return res.status(400).json({ message: "Please select a future appointment date." });
      }

      if (!getSlots(requestedDate).includes(data.appointmentTime)) {
        return res.status(400).json({ message: "That appointment time is outside our available hours." });
      }

      if (
        data.preferredDate === todayKey &&
        atlantaSlotInstant(data.preferredDate, data.appointmentTime).getTime() < Date.now() + 2 * 60 * 60 * 1000
      ) {
        return res.status(409).json({ message: "Same-day appointments require at least two hours notice." });
      }

      const booking = await storage.createBookingIfAvailable(data);
      if (!booking) {
        console.log(`Blocked duplicate booking for ${data.preferredDate} @ ${data.appointmentTime}`);
        return res.status(409).json({ message: "That time slot was just booked. Please select another time." });
      }

      // CRM capture only: transactional booking emails/texts remain separate from marketing consent.
      upsertCustomerCrmRecord(
        {
          ...booking,
          birthday: data.birthday,
          emailMarketingOptIn: data.emailMarketingOptIn,
          transactionalSmsOptIn: data.transactionalSmsOptIn,
          smsMarketingOptIn: data.smsMarketingOptIn,
          birthdayPromoOptIn: data.birthdayPromoOptIn,
        },
        data.consentSource || "booking_form",
        getClientIpAddress(req),
      ).catch((err) => console.error("CRM capture error:", {
        bookingId: booking.id,
        hasEmail: Boolean(booking.email),
        phoneLast4: String(booking.phone || "").replace(/\D/g, "").slice(-4),
        category: "crm_capture_failed",
      }));

      // A saved booking is successful even when SMTP is unavailable. Report the
      // confirmation status honestly instead of claiming an email was sent.
      let confirmationEmailSent = false;
      let notificationTrackingAvailable = true;
      try {
        const deliveries = await bookingNotifications.initial(booking);
        confirmationEmailSent = deliveries.some(delivery => delivery.channel === "customer_email" && delivery.status === "accepted");
      } catch {
        notificationTrackingAvailable = false;
        console.error("[booking-email] tracking unavailable or attempt incomplete; booking saved", {
          bookingId: booking.id,
        });
      }
      // Phase 2A SMS foundation only: automatic transactional SMS is disabled.
      res.json({ ...booking, confirmationEmailSent, notificationTrackingAvailable });
    } catch (error) {
      if (error instanceof ZodError) {
        console.warn("Booking validation failed");
        return res.status(400).json({ message: "Invalid booking data" });
      }

      console.error("Booking Error:", error);
      return res.status(500).json({
        message: "We couldn't complete that booking right now. Please try again or call us directly.",
      });
    }
  });

  app.get("/api/bookings/:id/calendar", async (req, res) => {
    try {
      const id = Number(req.params.id);
      const token = typeof req.query.token === "string" ? req.query.token.trim() : "";

      if (!Number.isInteger(id) || id <= 0 || !token) {
        return res.status(404).json({ message: "Booking not found" });
      }

      const booking = await storage.getBookingById(id);

      // Treat an invalid token exactly like a missing booking so this endpoint
      // cannot be used to enumerate appointment/customer data by sequential ID.
      if (!booking?.managementToken || !tokensMatch(token, booking.managementToken)) {
        return res.status(404).json({ message: "Booking not found" });
      }

      let summary = booking.serviceType;
      try {
        const parsed = JSON.parse(booking.pricingBreakdown || "{}");
        if (Array.isArray(parsed.items)) {
          summary = parsed.items.map((item: { name?: string }) => item.name || "Service").join(", ");
        } else if (Array.isArray(parsed.quoteGroups)) {
          summary = parsed.quoteGroups
            .flatMap((group: { title?: string; items?: Array<{ name?: string }> }) =>
              (group.items || []).map((item) => (group.title === "Shared Services" ? item.name || "Service" : `${group.title} - ${item.name || "Service"}`)),
            )
            .join(", ");
        }
      } catch (error) {
        console.error("Calendar summary parse error:", error);
      }

      const ics = generateICS({
        id,
        state: booking.state,
        confirmed: Boolean(booking.confirmedAt),
        customerName: booking.name,
        customerEmail: booking.email,
        date: booking.preferredDate,
        time: booking.appointmentTime,
        address: booking.streetAddress,
        city: booking.city,
        zip: booking.zipCode,
        summary,
        total: Number(booking.pricingTotal || 0),
      });

      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("Content-Type", "text/calendar; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="pptvinstall-appointment.ics"');
      return res.send(ics);
    } catch (error) {
      console.error("Calendar endpoint error:", error);
      return res.status(500).json({ message: "Could not generate calendar file" });
    }
  });

  app.post("/api/quote-request", async (req, res) => {
    const {
      name,
      phone,
      quoteTotal,
      quoteItems,
      quoteSummary,
      zipCode,
      requiresReview,
      reviewReasons,
      flags,
    } = req.body as {
      name?: string;
      phone?: string;
      quoteTotal?: number;
      quoteItems?: Array<{ name?: string; price?: number; qty?: number }>;
      quoteSummary?: string;
      zipCode?: string;
      requiresReview?: boolean;
      reviewReasons?: string[];
      flags?: string[];
    };

    if (!name || !phone || quoteTotal === undefined || !Array.isArray(quoteItems)) {
      return res.status(400).json({ success: false, error: "Missing quote request fields" });
    }

    const itemsList = quoteItems
      .map((item) => `  • ${item.name ?? "Service"}: $${Number(item.price ?? 0) * Number(item.qty ?? 1)}`)
      .join("\n");

    // Issue #35 flag propagation: review state is explicit in the owner
    // inquiry — a partial or review-only total is never presented as final.
    const reviewBlock = requiresReview
      ? `\nREVIEW REQUIRED before a final price:\n${(reviewReasons ?? []).map((r) => `  • ${r}`).join("\n")}\nTotal below is the PRICED PORTION ONLY.\n`
      : "";
    const flagsBlock = Array.isArray(flags) && flags.length ? `\nFlags:\n${flags.map((f) => `  • ${f}`).join("\n")}\n` : "";

    const ownerMessage =
      `NEW QUOTE REQUEST\n` +
      `Customer: ${name}\n` +
      `Phone: ${phone}\n` +
      `Zip: ${zipCode ?? "N/A"}\n` +
      `Total: $${quoteTotal}\n` +
      reviewBlock +
      flagsBlock +
      `\nServices:\n${itemsList}\n\n` +
      `Summary: ${quoteSummary ?? "No summary provided."}`;

    const customerMessage =
      `Hey ${name}! We got your quote request for $${quoteTotal}. ` +
      `We'll reach out within 2 hours to schedule your install. ` +
      `Questions? Call 404-702-4748. - Picture Perfect TV Install`;

    try {
      // Phase 2A SMS foundation only: quote request SMS is intentionally disabled
      // until outbound SMS sends are added with consent checks and message logging.
      try {
        const transporter = createGuardedTransport({
          service: "gmail",
          auth: {
            user: process.env.GMAIL_USER,
            pass: process.env.GMAIL_APP_PASSWORD,
          },
        });

        await transporter.sendMail({
          from: process.env.EMAIL_FROM || "Picture Perfect TV Install <pptvinstall@gmail.com>",
          to: process.env.ADMIN_EMAIL || "pptvinstall@gmail.com",
          subject: `${requiresReview ? "[REVIEW] " : ""}New Quote Request - ${name} - $${quoteTotal}`,
          text: ownerMessage,
        });

        return res.json({ success: true, method: "email" });
      } catch (emailError) {
        console.error("Quote request email failed:", emailError);
        return res.status(500).json({ success: false, error: "Could not send notification" });
      }
    } catch (error) {
      console.error("Quote request notification failed:", error);
      return res.status(500).json({ success: false, error: "Could not send notification" });
    }
  });

  app.post("/api/sms/twilio/inbound", async (req, res) => {
    const twilioResponse = (message?: string) => {
      const body = message ? `<Message>${message}</Message>` : "";
      return `<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`;
    };

    try {
      const validation = validateTwilioWebhookRequest(req);
      if (!validation.valid) {
        console.warn("Twilio inbound webhook rejected:", validation.reason);
        return res.status(validation.status).type("text/xml").send(twilioResponse());
      }

      const fromPhone = typeof req.body?.From === "string" ? req.body.From : "";
      const inboundBody = typeof req.body?.Body === "string" ? req.body.Body : "";
      const normalizedPhone = normalizePhoneForSms(fromPhone);
      const tenDigitPhone = normalizedPhone.length === 11 && normalizedPhone.startsWith("1") ? normalizedPhone.slice(1) : normalizedPhone;

      if (!normalizedPhone) {
        return res.status(400).type("text/xml").send(twilioResponse());
      }

      if (!isStopKeyword(inboundBody)) {
        return res.type("text/xml").send(twilioResponse());
      }

      const now = new Date();
      await db
        .insert(smsOptOuts)
        .values({
          normalizedPhone,
          optedOutAt: now,
          source: "twilio_inbound",
          provider: "twilio",
          rawMessage: inboundBody.trim().slice(0, 80),
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: smsOptOuts.normalizedPhone,
          set: {
            optedOutAt: now,
            source: "twilio_inbound",
            provider: "twilio",
            rawMessage: inboundBody.trim().slice(0, 80),
            updatedAt: now,
          },
        });

      await db
        .update(crmContacts)
        .set({
          smsReachableStatus: "opted_out",
          transactionalSmsOptOutAt: now,
          updatedAt: now,
        })
        .where(or(eq(crmContacts.normalizedPhone, normalizedPhone), eq(crmContacts.normalizedPhone, tenDigitPhone)));

      return res
        .type("text/xml")
        .send(twilioResponse("You have been opted out of Picture Perfect TV Install text messages. Reply START to resubscribe."));
    } catch (error) {
      console.error("Twilio inbound webhook error:", error);
      return res.status(500).type("text/xml").send(twilioResponse());
    }
  });

  // --- ADMIN ROUTES ---
  app.use("/api/admin", requireAdminToken);

  app.get("/api/admin/booking-notifications", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try { res.json({ deliveries: await notificationStore.list() }); }
    catch { res.status(503).json({ message: "Email history is unavailable. Check the booking before contacting the customer." }); }
  });

  // Pure readiness check: no booking insert, SMTP connection, email, SMS or calendar call.
  app.post("/api/admin/booking-notifications/test", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ ...describeOutboundState(), smtpConfigured: Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD),
      authenticationVerified: false, sent: false, bookingCreated: false,
      message: "Configuration check only. Use the SMTP login diagnostic separately; neither proves inbox delivery." });
  });

  app.post("/api/admin/bookings/:id/notifications/retry", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const id = Number(req.params.id);
    const { channel, expectedAttempt, confirmSend } = req.body ?? {};
    if (!Number.isInteger(id) || id <= 0 || !notificationChannels.includes(channel) || !Number.isInteger(expectedAttempt) || expectedAttempt < 0 || confirmSend !== true) {
      return res.status(400).json({ message: "Refresh the page, then try again." });
    }
    try {
      const booking = await storage.getBookingById(id);
      if (!booking) return res.status(404).json({ message: "Booking not found." });
      const delivery = await bookingNotifications.retry(booking, channel as NotificationChannel, expectedAttempt);
      return res.json({ delivery });
    } catch (error) {
      if (error instanceof NotificationConflict) return res.status(409).json({ message: error.message });
      return res.status(503).json({ message: "We couldn't confirm whether that email went out. Check your Sent folder before trying again." });
    }
  });

  app.get("/api/admin/email-diagnostic", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    // Only available after x-admin-token authorization. Never include credentials.
    const result = await diagnoseBookingEmailConnection();
    res.json(result);
  });

  app.get("/api/admin/bookings", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const bookings = await storage.getAllBookings();
      res.json(bookings);
    } catch (e) { res.status(500).json([]); }
  });

  app.get("/api/admin/customers", async (_req, res) => {
    try {
      const contactRows = await db
        .select()
        .from(crmContacts)
        .orderBy(desc(crmContacts.updatedAt));
      const smsRows = await db
        .select()
        .from(smsMessages)
        .orderBy(desc(smsMessages.createdAt));
      const latestSmsByPhone = new Map<string, typeof smsRows[number]>();
      for (const message of smsRows) {
        if (!latestSmsByPhone.has(message.normalizedPhone)) {
          latestSmsByPhone.set(message.normalizedPhone, message);
        }
      }

      res.json({
        customers: contactRows.map((contact) => {
          const latestSms = contact.normalizedPhone ? latestSmsByPhone.get(contact.normalizedPhone) : null;
          return {
            id: contact.id,
            name: contact.fullName,
            phone: contact.phone,
            email: contact.email,
            birthday: contact.birthday,
            cityArea: contact.cityArea,
            emailMarketingOptIn: contact.emailMarketingOptIn === true,
            transactionalSmsOptIn: contact.transactionalSmsOptIn === true,
            smsMarketingOptIn: contact.smsMarketingOptIn === true,
            smsReachableStatus: contact.smsReachableStatus || "unknown",
            transactionalSmsOptOutAt: contact.transactionalSmsOptOutAt?.toISOString(),
            birthdayPromoOptIn: contact.birthdayPromoOptIn === true,
            marketingConsentAt: contact.marketingConsentAt?.toISOString(),
            marketingConsentSource: contact.marketingConsentSource,
            latestSmsStatus: latestSms?.status,
            latestSmsMessageType: latestSms?.messageType,
            latestSmsAt: latestSms?.sentAt?.toISOString() || latestSms?.createdAt?.toISOString(),
            latestBookingDate: contact.latestBookingDate?.toISOString(),
            latestBookingService: contact.latestServiceSummary,
            lastBookingId: contact.lastBookingId,
            createdAt: contact.createdAt?.toISOString(),
            updatedAt: contact.updatedAt?.toISOString(),
          };
        }),
      });
    } catch (error) {
      console.error("Admin customers route error:", error);
      res.status(500).json({ customers: [] });
    }
  });

  app.post("/api/admin/bookings/:id/reschedule", async (req, res) => {
    try {
      const id = Number(req.params.id);
      const preferredDate = String(req.body?.preferredDate ?? req.body?.date ?? "").trim();
      const appointmentTime = String(req.body?.appointmentTime ?? req.body?.time ?? "").trim();

      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ message: "Invalid booking ID." });
      }

      if (!isValidDateKey(preferredDate)) {
        return res.status(400).json({ message: "Please choose a valid appointment date." });
      }
      const requestedDate = new Date(`${preferredDate}T12:00:00`);
      const todayKey = atlantaDateKey();

      if (preferredDate < todayKey) {
        return res.status(400).json({ message: "Appointments cannot be moved to a past date." });
      }

      if (!getSlots(requestedDate).includes(appointmentTime)) {
        return res.status(400).json({ message: "That time is outside the current booking hours." });
      }

      if (
        preferredDate === todayKey &&
        atlantaSlotInstant(preferredDate, appointmentTime).getTime() <= Date.now()
      ) {
        return res.status(400).json({ message: "Appointments cannot be moved to a time that has already passed." });
      }

      const updated = await storage.rescheduleBookingIfAvailable(id, preferredDate, appointmentTime);
      if (!updated) {
        return res.status(409).json({ message: "That time is already booked. Choose another slot." });
      }

      sendRescheduleEmail(updated).catch((error) => console.error("Reschedule email error:", error));
      return res.json(updated);
    } catch (error) {
      console.error("Admin reschedule error:", error);
      return res.status(500).json({ message: "Could not reschedule this appointment right now." });
    }
  });

  // The owner records contact made outside this screen. No outbound message.
  app.post("/api/admin/bookings/:id/confirm", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const id = Number(req.params.id);
    const { date, time } = req.body ?? {};
    if (!Number.isInteger(id) || id <= 0 || typeof date !== "string" || typeof time !== "string") {
      return res.status(400).json({ message: "Choose a valid booking and appointment." });
    }
    try {
      atlantaSlotInstant(date, time);
    } catch {
      return res.status(400).json({ message: "Check the appointment date and time." });
    }
    try {
      const booking = await storage.confirmBooking(id, date, time);
      if (!booking) return res.status(409).json({ message: "This appointment changed or is closed. Refresh the list." });
      return res.json({ id, confirmedAt: booking.confirmedAt });
    } catch {
      return res.status(503).json({ message: "Couldn't record confirmation. Refresh before trying again." });
    }
  });

  // Owner-only lifecycle update. Completion tracks work performed, NOT payment.
  // Never notify a customer just because the owner marks a job completed.
  app.post("/api/admin/bookings/:id/status", async (req, res) => {
    try {
      const id = Number(req.params.id);
      const newStatus = req.body?.status;
      if (!Number.isInteger(id) || id <= 0 || (newStatus !== "completed" && newStatus !== "active")) {
        return res.status(400).json({ message: "Choose a valid booking and status." });
      }

      const booking = await storage.getBookingById(id);
      if (!booking) return res.status(404).json({ message: "Booking not found." });
      if (booking.status === "cancelled") {
        return res.status(409).json({ message: "Cancelled bookings cannot be reopened here." });
      }
      if (booking.status === newStatus) return res.json({ id, status: newStatus });

      if (newStatus === "completed") {
        if (booking.status !== "active" && booking.status !== "scheduled") {
          return res.status(409).json({ message: "Only active appointments may be completed." });
        }
        try {
          if (atlantaSlotInstant(booking.preferredDate, booking.appointmentTime).getTime() > Date.now()) {
            return res.status(409).json({ message: "This appointment has not started yet." });
          }
        } catch {
          return res.status(422).json({ message: "Appointment date/time must be reviewed before completion." });
        }
      } else if (booking.status !== "completed") {
        return res.status(409).json({ message: "Only completed bookings may be reopened here." });
      }

      await storage.updateBooking(id, { status: newStatus });
      console.info("[booking-status] owner updated job", { bookingId: id, status: newStatus });
      return res.json({ id, status: newStatus });
    } catch (error) {
      console.error("[booking-status] update failed", error instanceof Error ? error.name : "unknown_error");
      return res.status(500).json({ message: "Could not update this appointment." });
    }
  });

  app.post("/api/admin/bookings/:id/cancel", async (req, res) => {
    const id = parseInt(req.params.id);
    const updated = await storage.updateBooking(id, {
      status: "cancelled",
      cancellationReason: req.body?.reason,
    });
    sendCancellationEmail(updated).catch(e => console.error(e));
    res.json(updated);
  });

  // --- JOB OS (owner pricing/job/invoice tools; admin-token protected, see docs/JOB_OS.md) ---
  const intakeProvider: IntakeProvider = {
    name: "anthropic",
    model: "claude-sonnet-4-20250514",
    enabled: () => getAiQuoteProtectionConfig().enabled,
    complete: (prompt) => requestAnthropicText("Return only valid JSON matching the requested schema.", prompt, 1800),
  };
  const jobOsStore = process.env.JOBOS_STORE === "memory" ? new MemoryJobOsStore() : new DbJobOsStore(db);
  const anthropicVision: VisionProvider = {
    name: "anthropic",
    model: process.env.ANTHROPIC_VISION_MODEL || "claude-sonnet-4-20250514",
    enabled: () => getAiQuoteProtectionConfig().enabled,
    analyze: (images, prompt) => requestAnthropicVision("Return only valid JSON matching the requested schema.", prompt, images, 3_000),
  };
  registerJobOsRoutes(app, {
    service: new JobOsService(jobOsStore, {
      intakeProvider,
      configCacheMs: 5_000,
      media: createMediaStorage(),
      vision: createVisionProvider({ anthropic: anthropicVision }),
      ocr: new LocalOcrProvider(process.env.OCR_ENABLED !== "false"),
      checkout: createHostedCheckoutProvider(),
      // Documents read the booking (canonical customer record); nothing is copied into Job OS.
      lookupBookingContact: async (id) => {
        const b = await storage.getBookingById(id);
        return b ? { name: b.name, phone: b.phone, email: b.email, street: [b.streetAddress, b.addressLine2].filter(Boolean).join(", "), city: b.city, state: b.state, zip: b.zipCode } : undefined;
      },
    }),
    getClientIp: (req) => getClientIpAddress(req),
    lookupBooking: async (id) => {
      const booking = await storage.getBookingById(id);
      return booking ? { id: Number(booking.id ?? id), name: booking.name, zipCode: booking.zipCode, serviceType: booking.serviceType } : undefined;
    },
    aiEnabled: () => getAiQuoteProtectionConfig().enabled,
  });

  app.get("/api/health", async (_req, res) => {
    try {
      const health = await monitoring.getSystemHealth();
      const statusCode = health.status === "unhealthy" ? 503 : 200;
      const commit = process.env.RENDER_GIT_COMMIT;
      res.status(statusCode).json({ ...health, ...describeOutboundState(), deploymentSha: commit && /^[a-f0-9]{40}$/.test(commit) ? commit : null });
    } catch (error) {
      console.error("Health route error:", error);
      res.status(503).json({
        status: "unhealthy",
        timestamp: new Date().toISOString(),
        message: "Health check failed",
      });
    }
  });

  app.get("/api/ready", async (_req, res) => {
    try {
      const health = await monitoring.getSystemHealth();
      if (!health.database) {
        return res.status(503).json({
          status: "not_ready",
          timestamp: health.timestamp,
          database: health.database,
        });
      }

      res.json({
        status: "ready",
        timestamp: health.timestamp,
        database: health.database,
      });
    } catch (error) {
      console.error("Readiness route error:", error);
      res.status(503).json({
        status: "not_ready",
        timestamp: new Date().toISOString(),
      });
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}
