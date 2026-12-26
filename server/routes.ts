import { canonicalGuidedBooking } from "./services/guidedBooking";
import { buildGuidedEstimate, guidedQuoteSchema } from "../shared/pricing/guidedQuote";
import { assertCustomerSafe } from "../shared/pricing/customerView";
import { buildPhotoEstimate, emailEstimateSchema } from "../shared/pricing/photoEstimate";
import { estimateSubject, renderPhotoEstimate, sendPhotoEstimateOnce } from "./services/photoEstimateMail";
import { createJobsCalendar } from "./services/jobsCalendar";
import { validPhotoReviewRequest } from "@shared/photo-review-request";
import { quotePhotos } from "./services/quotePhotos";
import { createCalendarBusy } from "./calendarBusy";
import { blockedStarts, LEGACY_BLOCK_MINUTES, needsSecondInstaller, savedBlockMinutes, stampSchedule, startFits, startsForDate } from "@shared/schedule";
import { bookingNeedsReview, promoAppliedTwice } from "@shared/booking-review";
import { quoteRequestItemsText, quoteRequestNeedsPrice, quoteRequestPrice } from "@shared/quote-request";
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
  ANTHROPIC_MODEL,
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
import { NEVER_HAPPENED_REASON } from "@shared/booking-status";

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

export function registerRoutes(app: Express, options: { notificationStore?: DbNotificationStore; photoEstimateTransport?: Pick<ReturnType<typeof createGuardedTransport>, "sendMail"> } = {}): Server {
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
  // Job length asked for by the booking page. Unknown or silly values use the old two hours.
  function requestedMinutes(value: unknown): number {
    const minutes = Number(value);
    return Number.isInteger(minutes) && minutes >= 30 && minutes <= 720 ? minutes : LEGACY_BLOCK_MINUTES;
  }

  // Jobs booked by text or DM are only on the Google Calendar. They block website times too.
  const readJobsCalendar = createJobsCalendar({ url: () => process.env.JOBS_CALENDAR_URL });
  const calendarBusy = createCalendarBusy(readJobsCalendar);

  // --- 1. FIND NEXT AVAILABLE SLOT (SERVER SIDE LOGIC) ---
  app.get("/api/next-slot", async (req, res) => {
    try {
      const todayKey = atlantaDateKey();
      const horizonEnd = addDateKeyDays(todayKey, 14);
      const minutes = requestedMinutes(req.query.minutes);
      const [bookingsByDate, busy] = await Promise.all([storage.getBookingsByDateRange(todayKey, horizonEnd), calendarBusy()]);
      let foundSlot = null;
      let foundDate = null;

      for (let i = 0; i <= 14; i++) {
        const dateStr = addDateKeyDays(todayKey, i);
        const blocked = blockedStarts(dateStr, minutes, [...(bookingsByDate[dateStr] ?? []), ...(busy[dateStr] ?? [])]);
        const firstFree = startsForDate(dateStr).find(
          (slot) => !blocked.includes(slot) && (i > 0 || atlantaSlotInstant(dateStr, slot).getTime() >= Date.now() + 2 * 60 * 60 * 1000),
        );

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

      const [bookingsByDate, busy] = await Promise.all([storage.getBookingsByDateRange(date, date), calendarBusy()]);
      res.json(blockedStarts(date, requestedMinutes(req.query.minutes), [...(bookingsByDate[date] ?? []), ...(busy[date] ?? [])]));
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
      if (bookingNeedsReview(rawBreakdown)) {
        return res.status(400).json({ message: "We need to check a few details before this job can be booked. Send us your quote, or call 404-702-4748." });
      }
      if (promoAppliedTwice(rawBreakdown)) {
        return res.status(400).json({ message: "The promo code can only be used once. Please build your quote again." });
      }
      const data = insertBookingSchema.parse(req.body);
      // New guided intake has explicit, independently re-priced structured facts. Keep legacy requests unchanged.
      if (data.serviceType === "guided_quote") {
        const config = await jobOsStore.getActiveConfig();
        if (config?.config.pricingMode === "dynamic") return res.status(422).json({message:"Pricing needs technician review before booking."});
        let scope:unknown;
        try {scope=JSON.parse(rawBreakdown as string).guidedScope;} catch {return res.status(400).json({message:"Missing installation scope."});}
        const canonical=canonicalGuidedBooking(scope,data.zipCode,data.pricingTotal,new Date());
        if(!canonical)return res.status(400).json({message:"Please review your installation estimate before requesting an appointment."});
        data.pricingTotal=canonical.total;
        data.pricingBreakdown=canonical.breakdown;
      }
      if (!isValidDateKey(data.preferredDate)) {
        return res.status(400).json({ message: "Please select a valid appointment date." });
      }
      const todayKey = atlantaDateKey();

      if (data.preferredDate < todayKey) {
        return res.status(400).json({ message: "Please select a future appointment date." });
      }

      if (!startsForDate(data.preferredDate).includes(data.appointmentTime)) {
        return res.status(400).json({ message: "That appointment time is outside our available hours." });
      }

      if (
        data.preferredDate === todayKey &&
        atlantaSlotInstant(data.preferredDate, data.appointmentTime).getTime() < Date.now() + 2 * 60 * 60 * 1000
      ) {
        return res.status(409).json({ message: "Same-day appointments require at least two hours notice." });
      }

      // The server sets the job length and crew flag. It never trusts the browser for them.
      data.pricingBreakdown = stampSchedule(data.pricingBreakdown);
      if (!startFits(data.appointmentTime, savedBlockMinutes(data.pricingBreakdown), [])) {
        return res.status(409).json({ message: "This job would run past 9:00 PM. Pick an earlier time or a weekend." });
      }

      const calendarDay = (await calendarBusy())[data.preferredDate] ?? [];
      const booking = startFits(data.appointmentTime, savedBlockMinutes(data.pricingBreakdown), calendarDay)
        ? await storage.createBookingIfAvailable(data)
        : null;
      if (!booking) {
        console.log(`Blocked duplicate booking for ${data.preferredDate} @ ${data.appointmentTime}`);
        return res.status(409).json({ message: "That time no longer works for this job. Please pick another time." });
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
      try {
        const deliveries = await bookingNotifications.initial(booking);
        confirmationEmailSent = deliveries.some(delivery => delivery.channel === "customer_email" && delivery.status === "accepted");
      } catch {
        console.error("[booking-email] tracking unavailable or attempt incomplete; booking saved", {
          bookingId: booking.id,
        });
      }
      // Phase 2A SMS foundation only: automatic transactional SMS is disabled.
      res.json({ ...booking, confirmationEmailSent });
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
        customerName: booking.name,
        customerEmail: booking.email,
        date: booking.preferredDate,
        time: booking.appointmentTime,
        address: booking.streetAddress,
        city: booking.city,
        zip: booking.zipCode,
        summary,
        total: Number(booking.pricingTotal || 0),
        minutes: savedBlockMinutes(booking.pricingBreakdown),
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

  // Deterministic, read-only guided estimate. No email, booking or AI.
  app.post("/api/quote/preliminary-chat", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const parsed = guidedQuoteSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Choose your TV details and a five-digit ZIP." });
    return res.json(assertCustomerSafe(buildGuidedEstimate(parsed.data)));
  });

  app.post("/api/quote-request", async (req, res) => {
    const {
      name, phone, quoteTotal, quoteItems, quoteSummary, zipCode,
      requiresReview, reviewReasons, flags, photos, requestKind,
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
      photos?: unknown;
      requestKind?: string;
    };

    const photoFirst = requestKind === "photo_review";
    const hasPhotos = Array.isArray(photos) && photos.length > 0;
    if (!name || !phone || (!photoFirst && (quoteTotal === undefined || !Array.isArray(quoteItems)))) {
      return res.status(400).json({ success: false, error: "Missing quote request fields" });
    }
    if (photoFirst && !validPhotoReviewRequest(req.body)) {
      return res.status(400).json({ success: false, error: "Add your name, phone, ZIP, installation details and at least one photo." });
    }

    // Explicitly opted-in photo intake only. Structured facts and catalog
    // pricing are revalidated and recomputed on the server, not taken from
    // the browser. Photos go only to the existing owner review inbox.
    if (photoFirst && req.body.emailEstimate !== undefined) {
      const input = emailEstimateSchema.safeParse(req.body.emailEstimate);
      if (!input.success) return res.status(400).json({ success: false, error: "Enter your own email, consent to an estimate, and select TV details." });
      const estimate = buildPhotoEstimate(input.data.tvs, zipCode!);
      const content = renderPhotoEstimate(estimate);
      const delivery = await sendPhotoEstimateOnce({
        email: input.data.email.toLowerCase(),
        phone: phone!.replace(/\D/g, ""),
        zipCode,
        tvs: input.data.tvs,
        quoteSummary,
        photos,
      }, input.data.email, async () => {
        const { attachments, failed: photosFailed } = await quotePhotos(photos);
        const transporter = options.photoEstimateTransport ?? createGuardedTransport({
          service: "gmail",
          auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
          connectionTimeout: 7000, greetingTimeout: 7000, socketTimeout: 10000,
        });
        const from = process.env.EMAIL_FROM || "Picture Perfect TV Install <pptvinstall@gmail.com>";
        const ownerResult = await transporter.sendMail({
          from, to: process.env.ADMIN_EMAIL || "pptvinstall@gmail.com",
          subject: "[PHOTO REVIEW] New preliminary estimate request",
          text: [
            "Customer: " + name, "Phone: " + phone, "Email: " + input.data.email, "ZIP: " + zipCode,
            "Description (not auto-priced): " + quoteSummary, "Photos attached: " + attachments.length + "; failed: " + photosFailed,
            "OWNER REVIEW IS REQUIRED. No appointment, final price or charge has been confirmed.",
            content.text,
          ].join("\n"),
          attachments,
        });
        if (ownerResult?.messageId === "suppressed") return { success: true, method: "email", photosFailed, customerEstimate: "suppressed" as const };
        if (!ownerResult || ownerResult.accepted.length === 0 || ownerResult.rejected.length > 0) return { success: false, error: "Could not send notification" };
        try {
          // Never echo the uploaded photos, phone, free-text description,
          // name or address into the customer email sent to an unverified inbox.
          const customerResult = await transporter.sendMail({
            from, to: input.data.email, subject: estimateSubject,
            text: content.text, html: content.html,
          });
          const customerEstimate = customerResult?.messageId === "suppressed" ? "suppressed" : customerResult && customerResult.accepted.length > 0 && customerResult.rejected.length === 0 ? "sent" : "failed";
          return { success: true, method: "email", photosFailed, customerEstimate };
        } catch {
          // Owner received the request; do not encourage a duplicate submission.
          console.warn("[photo-estimate] Customer mail delivery not verified");
          return { success: true, method: "email", photosFailed, customerEstimate: "failed" as const };
        }
      });
      return res.status(delivery.success ? 200 : delivery.error?.startsWith("Too many") ? 429 : 500).json(delivery);
    }
    const items = photoFirst ? [] : quoteItems ?? [];
    const itemsList = quoteRequestItemsText(items);
    const unpriced = quoteRequestNeedsPrice(items);
    const price = quoteRequestPrice(quoteTotal ?? 0, items);

    // Attachments always require owner review, even when a catalog estimate is available.
    const needsReview = photoFirst || hasPhotos || requiresReview || unpriced;
    const reviewBlock = needsReview
      ? `\nREVIEW REQUIRED before a final price:\n${[...(Array.isArray(reviewReasons) ? reviewReasons : []), ...(unpriced ? ["Some items have no price yet. Look for NEEDS A PRICE below."] : [])].map((r) => `  • ${r}`).join("\n")}\n${photoFirst ? "No price has been calculated." : "Total above is an estimate for review only."}\n`
      : "";
    const flagsBlock = Array.isArray(flags) && flags.length ? `\nFlags:\n${flags.map((f) => `  • ${f}`).join("\n")}\n` : "";
    const ownerMessage =
      `NEW ${photoFirst ? "PHOTO QUOTE" : "QUOTE"} REQUEST\n` +
      `Customer: ${name}\nPhone: ${phone}\nZip: ${zipCode ?? "N/A"}\n` +
      (photoFirst ? "Price: Awaiting review\n" : `Total: ${price}\n`) +
      reviewBlock + flagsBlock +
      (itemsList ? `\nServices:\n${itemsList}\n\n` : "\n") +
      `Summary: ${quoteSummary ?? "No summary provided."}`;

    // Re-save photos as JPEGs without location metadata before attaching them.
    const { attachments, failed: photosFailed } = await quotePhotos(photos);
    const photoBlock = attachments.length || photosFailed
      ? `\nPhotos attached: ${attachments.length}${photosFailed ? ` (${photosFailed} could not be opened; ask for it by text)` : ""}\n`
      : "";
    try {
      const transporter = createGuardedTransport({
        service: "gmail",
        auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
      });
      await transporter.sendMail({
        from: process.env.EMAIL_FROM || "Picture Perfect TV Install <pptvinstall@gmail.com>",
        to: process.env.ADMIN_EMAIL || "pptvinstall@gmail.com",
        subject: `${hasPhotos ? "[PHOTO REVIEW] " : needsReview ? "[REVIEW] " : ""}New Quote Request - ${name}${photoFirst ? "" : ` - ${price}`}`,
        text: ownerMessage + photoBlock,
        attachments,
      });
      return res.json({ success: true, method: "email", photosFailed });
    } catch (emailError) {
      console.error("Quote request email failed:", emailError);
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
    catch { res.status(503).json({ message: "Email tracking isn't turned on yet. Booking emails still go out as usual." }); }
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
    if (!Number.isInteger(id) || id <= 0 || !notificationChannels.includes(channel) || !Number.isInteger(expectedAttempt) || expectedAttempt < 1 || confirmSend !== true) {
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
      const todayKey = atlantaDateKey();

      if (preferredDate < todayKey) {
        return res.status(400).json({ message: "Appointments cannot be moved to a past date." });
      }

      if (!startsForDate(preferredDate).includes(appointmentTime)) {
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
        return res.status(409).json({ message: "That time is too close to another job, or the job would run past 9:00 PM. Choose another time." });
      }

      sendRescheduleEmail(updated).catch((error) => console.error("Reschedule email error:", error));
      return res.json(updated);
    } catch (error) {
      console.error("Admin reschedule error:", error);
      return res.status(500).json({ message: "Could not reschedule this appointment right now." });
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
        // Only a "Never happened" tap can be undone: that customer was never told anything.
        if (newStatus !== "active" || booking.cancellationReason !== NEVER_HAPPENED_REASON) {
          return res.status(409).json({ message: "Cancelled bookings cannot be reopened here." });
        }
        await storage.updateBooking(id, { status: "active", cancellationReason: "" });
        console.info("[booking-status] owner undid never-happened", { bookingId: id });
        return res.json({ id, status: "active" });
      }
      if (booking.status === newStatus) return res.json({ id, status: newStatus });

      if (newStatus === "completed") {
        if (booking.status !== "active" && booking.status !== "scheduled") {
          return res.status(409).json({ message: "Only active appointments may be completed." });
        }
        try {
          // Same-day jobs may be finished early; only later days are refused.
          if (atlantaSlotInstant(booking.preferredDate, booking.appointmentTime).getTime() > Date.now() && booking.preferredDate > atlantaDateKey()) {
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

  // Closes a past job that never took place. Unlike Cancel, this must never
  // contact the customer: no email, no text, no calendar change.
  app.post("/api/admin/bookings/:id/never-happened", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: "Choose a valid booking." });
      const booking = await storage.getBookingById(id);
      if (!booking) return res.status(404).json({ message: "Booking not found." });
      if (booking.status === "cancelled" && booking.cancellationReason === NEVER_HAPPENED_REASON) {
        return res.json({ id, status: "cancelled" });
      }
      if (booking.status !== "active" && booking.status !== "scheduled") {
        return res.status(409).json({ message: "This booking is already closed. Refresh to see it." });
      }
      try {
        if (atlantaSlotInstant(booking.preferredDate, booking.appointmentTime).getTime() > Date.now()) {
          return res.status(409).json({ message: "This job is still coming up. Use Cancel so the customer finds out." });
        }
      } catch {
        return res.status(422).json({ message: "Fix the date or time on this booking first." });
      }
      await storage.updateBooking(id, { status: "cancelled", cancellationReason: NEVER_HAPPENED_REASON });
      console.info("[booking-status] owner closed job that never happened", { bookingId: id });
      return res.json({ id, status: "cancelled" });
    } catch (error) {
      console.error("[booking-status] never-happened failed", error instanceof Error ? error.name : "unknown_error");
      return res.status(500).json({ message: "Couldn't close this booking. Nothing was changed." });
    }
  });

  app.post("/api/admin/bookings/:id/cancel", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: "Choose a valid booking." });
      const booking = await storage.getBookingById(id);
      if (!booking) return res.status(404).json({ message: "Booking not found." });
      // A second tap must not email the customer a second time.
      if (booking.status === "cancelled") return res.json(booking);
      const updated = await storage.updateBooking(id, {
        status: "cancelled",
        cancellationReason: req.body?.reason,
      });
      sendCancellationEmail(updated).catch(e => console.error(e));
      return res.json(updated);
    } catch (error) {
      console.error("[booking-status] cancel failed", error instanceof Error ? error.name : "unknown_error");
      return res.status(500).json({ message: "Couldn't cancel this booking. Please try again." });
    }
  });

  // --- JOB OS (owner pricing/job/invoice tools; admin-token protected, see docs/JOB_OS.md) ---
  const intakeProvider: IntakeProvider = {
    name: "anthropic",
    model: ANTHROPIC_MODEL,
    enabled: () => getAiQuoteProtectionConfig().enabled,
    complete: (prompt) => requestAnthropicText("Return only valid JSON matching the requested schema.", prompt, 4_000),
  };
  const jobOsStore = process.env.JOBOS_STORE === "memory" ? new MemoryJobOsStore() : new DbJobOsStore(db);
  const anthropicVision: VisionProvider = {
    name: "anthropic",
    model: process.env.ANTHROPIC_VISION_MODEL || ANTHROPIC_MODEL,
    enabled: () => getAiQuoteProtectionConfig().enabled,
    analyze: (images, prompt) => requestAnthropicVision("Return only valid JSON matching the requested schema.", prompt, images, 6_000),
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
      return booking ? { id: Number(booking.id ?? id), name: booking.name, zipCode: booking.zipCode, serviceType: booking.serviceType, status: booking.status ?? undefined } : undefined;
    },
    readCalendar: readJobsCalendar,
    listBookings: async () => (await storage.getAllBookings()) as any[],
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
