import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";

import { siteConfig } from "@/config/cms";
import { formatPrice, pricingData } from "@/data/pricing-data";
import {
  buildAugmentedQuote,
  buildDisplayFlags,
  buildDisplayGroup,
  buildLocalQuoteSummary,
  cleanDescribeText,
  createDefaultStandaloneServices,
  extractJson,
  extractZipFromDescription,
  flattenQuoteItems,
  isValidFiveDigitZip,
  isValidOptionalEmail,
  isValidPhoneNumber,
  normalizeAiQuote,
  normalizeQuoteForDisplayTotals,
  quoteDisplayState,
  quoteHasUnpricedLines,
  quoteNeedsOutletDistanceFollowUp,
  groupContextText,
  pendingQuoteStorageKey,
  type AiQuoteConfig,
  type DisplayQuote,
  type FullAiQuoteResponse,
  type NextStepIntent,
  type OutletDistanceAnswer,
  type PendingQuoteStorage,
  type QuoteMode,
  type QuoteRequestPayload,
  type QuoteSourceMode,
  type StandaloneServices,
} from "@/components/ui/quote-tool/shared";
import { activeQuotePhotos, attachQuotePhoto, quotePhotoAttachments } from "@shared/quote-photos";
import { applyPackageToFormState } from "@shared/pricing/formState";
import { createWebsiteQuoteSnapshot } from "@shared/pricing/websiteSnapshot";
import { engineDisplayQuote, fetchPriceSource, requestEnginePrice, type PriceSource } from "@/lib/engine-quote";
import {
  calculateQuote,
  createDefaultQuoteFormState,
  isOversizeTv,
  quoteIsEmpty,
  type QuoteFormState,
} from "@/lib/quote-calculator";
import { getSeasonalTheme } from "@/lib/seasonal-theme";
import { trackEvent } from "@/lib/analytics";
import { clearDraft, decodeQuote, encodeQuote, loadDraft, saveDraft, type SavedQuote } from "@/lib/saved-quote";
import { apiRequest } from "@/lib/queryClient";
import { checkPromo, withPromoLine } from "@/lib/promo";
import { getTravelContext, getTravelDayLabel } from "@/lib/travel-pricing";
import type {
  MicrophonePermissionState,
  SpeechRecognitionLike,
} from "@/components/ui/quote-tool/QuoteComponents";

export type QuoteStep = "build" | "loading" | "review" | "contact" | "booking";

export const businessPhone = siteConfig.businessInfo.phone;
export const businessEmail = siteConfig.businessInfo.email;
export const telHref = `tel:${businessPhone.replace(/\D/g, "")}`;
export const mailtoHref = `mailto:${businessEmail}?subject=${encodeURIComponent("Picture Perfect TV Install quote")}`;

export function useQuoteState() {
  const [, setLocation] = useLocation();
  const seasonalTheme = useMemo(() => getSeasonalTheme(), []);

  // ── Core step / mode ──────────────────────────────────────────────────────
  const [step, setStep] = useState<QuoteStep>("build");
  const [mode, setMode] = useState<QuoteMode>("form");

  // ── Form data ─────────────────────────────────────────────────────────────
  const [formState, setFormState] = useState<QuoteFormState>(() => {
    const base = createDefaultQuoteFormState();
    // Deal handoff (Issue #35 S-13): /deals links here carrying ONLY product,
    // model and source. Prefill the first TV's model and annotate the notes so
    // the product context rides along with the quote request. No price is
    // ever carried from a deal into the quote.
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const product = params.get("product")?.trim();
      const model = params.get("model")?.trim();
      const source = params.get("source")?.trim();
      if (product && model && source) {
        return {
          ...base,
          notes: `Deal product: ${product} (model ${model}) via ${source}. Please confirm mount compatibility.`,
          tvs: base.tvs.map((tv, i) => (i === 0 ? { ...tv, model } : tv)),
        };
      }
    }
    return base;
  });
  const [standaloneServices, setStandaloneServices] = useState<StandaloneServices>(
    createDefaultStandaloneServices,
  );
  const [tvCountLabel, setTvCountLabel] = useState("1");
  const [activeTvId, setActiveTvId] = useState(
    () => createDefaultQuoteFormState().tvs[0]?.id ?? "",
  );

  // ── Save and resume ───────────────────────────────────────────────────────
  const [savedQuote, setSavedQuote] = useState<SavedQuote | null>(null);
  const [resumeMessage, setResumeMessage] = useState("");
  const firstForm = useRef(formState);
  const firstStandalone = useRef(standaloneServices);

  function openSavedQuote(saved: SavedQuote, message: string) {
    setFormState(saved.form);
    setStandaloneServices(saved.standalone);
    setTvCountLabel(saved.form.tvs.length >= 5 ? "5+" : String(saved.form.tvs.length));
    setActiveTvId(saved.form.tvs[0]?.id ?? "");
    setMode("form");
    setSavedQuote(null);
    setResumeMessage(message);
  }

  useEffect(() => {
    const openLink = () => {
      const linked = decodeQuote(window.location.hash);
      if (!linked) return false;
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      openSavedQuote(linked, "Your saved quote is open. The price shown is today's price.");
      setStep("build");
      return true;
    };
    if (!openLink() && !new URLSearchParams(window.location.search).get("product")) setSavedQuote(loadDraft());
    window.addEventListener("hashchange", openLink);
    return () => window.removeEventListener("hashchange", openLink);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Save on this phone as they go. Nothing is saved until they change something.
  useEffect(() => {
    if (mode !== "form" || (formState === firstForm.current && standaloneServices === firstStandalone.current)) return;
    setSavedQuote(null);
    saveDraft({ form: formState, standalone: standaloneServices });
  }, [formState, standaloneServices]);

  // ── Photos (kept in memory only) ──────────────────────────────────────────
  const [photosFailed, setPhotosFailed] = useState(false);
  const [storedPhotos, setPhotos] = useState<Record<string, string>>({});
  const photoTvIds = mode === "form" ? formState.tvs.map((tv) => tv.id) : [];
  const photos = activeQuotePhotos(storedPhotos, photoTvIds);
  function setPhoto(key: string, photo: string | null) {
    setPhotos((current) => attachQuotePhoto(activeQuotePhotos(current, photoTvIds), key, photo));
  }

  // ── Quote ─────────────────────────────────────────────────────────────────
  const [quote, setQuote] = useState<DisplayQuote | null>(null);
  const [error, setErrorText] = useState("");
  // The message sits above the form, so on a phone it is off screen when the button is tapped. Bring it into view every time.
  const setError = useCallback((message: string) => {
    setErrorText(message);
    if (message) window.setTimeout(() => document.getElementById("quote-error")?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
  }, []);
  // Who decides the customer price: the browser catalog (legacy/shadow) or the server engine (dynamic, owner-enabled).
  const [priceSource, setPriceSource] = useState<PriceSource>("catalog");
  const [engineLive, setEngineLive] = useState<{ key: string; totalCents: number } | null>(null);

  // ── Text / describe-it mode ───────────────────────────────────────────────
  const [textInput, setTextInput] = useState("");
  const [textZipCode, setTextZipCode] = useState("");
  const [textZipError, setTextZipError] = useState("");
  const [textZipAutoDetected, setTextZipAutoDetected] = useState(false);
  const [textZipTouched, setTextZipTouched] = useState(false);

  // ── Voice ─────────────────────────────────────────────────────────────────
  const [voiceTranscript, setVoiceTranscript] = useState("");
  const [voiceError, setVoiceError] = useState("");
  const [microphonePermission, setMicrophonePermission] =
    useState<MicrophonePermissionState>("unknown");
  const [isRecording, setIsRecording] = useState(false);

  // ── ZIP / travel ──────────────────────────────────────────────────────────
  const [zipError, setZipError] = useState("");

  // ── Promo ─────────────────────────────────────────────────────────────────
  const [promoCodeInput, setPromoCodeInput] = useState(seasonalTheme.promoCode ?? "");

  // ── Contact / quote request ───────────────────────────────────────────────
  const [quoteRequest, setQuoteRequest] = useState<QuoteRequestPayload>({
    name: "",
    phone: "",
    email: "",
  });
  const [quoteRequestError, setQuoteRequestError] = useState("");
  const [quoteRequestStatus, setQuoteRequestStatus] = useState<
    "idle" | "submitting" | "success"
  >("idle");

  // ── Next step intent ──────────────────────────────────────────────────────
  const [nextStepIntent, setNextStepIntent] = useState<NextStepIntent>(null);

  // ── Copy ──────────────────────────────────────────────────────────────────
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied">("idle");

  // ── Quote source ──────────────────────────────────────────────────────────
  const [quoteSourceMode, setQuoteSourceMode] = useState<QuoteSourceMode>(null);

  // ── Outlet distance ───────────────────────────────────────────────────────
  const [describeOutletAnswer, setDescribeOutletAnswer] =
    useState<OutletDistanceAnswer>(null);

  // ── AI / Turnstile ────────────────────────────────────────────────────────
  const [aiQuoteConfig, setAiQuoteConfig] = useState<AiQuoteConfig | null>(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileError, setTurnstileError] = useState("");
  const [honeypotValue, setHoneypotValue] = useState("");

  // ── Refs ──────────────────────────────────────────────────────────────────
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const turnstileContainerRef = useRef<HTMLDivElement | null>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);

  // ── Computed constants ────────────────────────────────────────────────────
  const stepFlow: Array<{ key: Exclude<QuoteStep, "loading">; label: string }> = [
    { key: "build", label: "Build Quote" },
    { key: "review", label: "Review Quote" },
    { key: "contact", label: "Contact Info" },
    { key: "booking", label: "Next Step" },
  ];

  const browserSupportsSpeechRecognition = useMemo(() => {
    if (typeof window === "undefined") return false;
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  }, []);

  const catalogLiveQuote = useMemo(
    () => buildAugmentedQuote(calculateQuote(formState), standaloneServices),
    [formState, standaloneServices],
  );
  const pricingKey = useMemo(() => JSON.stringify({ ...formState, notes: "", standaloneServices }), [formState, standaloneServices]);
  // Catalog mode: exactly today's local price. Engine mode: the server's price once it arrives for these choices.
  const liveQuote = useMemo(
    () => (priceSource === "engine" && engineLive?.key === pricingKey ? { ...catalogLiveQuote, total: engineLive.totalCents / 100 } : catalogLiveQuote),
    [catalogLiveQuote, engineLive, priceSource, pricingKey],
  );
  const cleanedTextInput = useMemo(() => cleanDescribeText(textInput), [textInput]);
  const describeCharacterCount = textInput.length;
  const describeUsageRatio = describeCharacterCount / 1500; // DESCRIBE_IT_MAX_CHARS

  const aiQuoteEnabled = aiQuoteConfig?.enabled ?? false;
  const turnstileRequired =
    aiQuoteConfig?.turnstileRequired ?? aiQuoteConfig?.requireTurnstile ?? false;
  const aiQuoteConfigLoaded = aiQuoteConfig !== null;

  const isZipValid = /^\d{5}$/.test(formState.zipCode);
  const isTextZipValid = isValidFiveDigitZip(textZipCode);

  const travelContext = useMemo(
    () => (isZipValid ? getTravelContext(formState.zipCode) : null),
    [formState.zipCode, isZipValid],
  );
  const textTravelContext = useMemo(
    () => (isTextZipValid ? getTravelContext(textZipCode) : null),
    [isTextZipValid, textZipCode],
  );

  const reviewGroups = useMemo(
    () =>
      quote
        ? quote.groups
            .map(buildDisplayGroup)
            .filter(
              (group) =>
                group.items.length > 0 &&
                group.items.some(
                  (item) => item.lineTotal !== 0 || item.name.trim().length > 0,
                ),
            )
        : [],
    [quote],
  );

  const reviewFlags = useMemo(() => {
    if (!quote) return [];
    const flags = buildDisplayFlags(quote.flags);
    if (quoteNeedsOutletDistanceFollowUp(quote, quoteSourceMode, cleanedTextInput)) {
      if (describeOutletAnswer === "no") {
        flags.push(
          "Because the nearest outlet is farther than 1–2 feet from the TV location, additional concealment work may be needed. We'll confirm that before the install.",
        );
      } else if (describeOutletAnswer === "not_sure") {
        flags.push(
          "Outlet distance is still unconfirmed for the standard wire concealment part of this quote. We may ask for a quick photo before finalizing pricing.",
        );
      }
    }
    return Array.from(new Set(flags));
  }, [cleanedTextInput, describeOutletAnswer, quote, quoteSourceMode]);

  const reviewDiscountLabel = useMemo(() => {
    if (!quote || quote.discount <= 0) return "Total discounts";
    if (formState.moveProject.enabled) return "Two-home project bundle";
    const tvGroupCount = quote.groups.filter((group) =>
      group.title.startsWith("TV "),
    ).length;
    return tvGroupCount > 1
      ? `Bundle Discount (${tvGroupCount} TVs)`
      : "Bundle Discount";
  }, [formState.moveProject.enabled, quote]);

  // The promo is worked out from the base quote and never saved into it, so it can't be taken off twice.
  const promo = useMemo(
    () =>
      quote
        ? checkPromo({
            code: promoCodeInput,
            currentCode: seasonalTheme.promoCode,
            currentDiscount: seasonalTheme.promoDiscount,
            total: quote.total,
            groups: quote.groups,
            priceIsFinal: quoteDisplayState(quote) === "firm",
          })
        : null,
    [promoCodeInput, quote, seasonalTheme],
  );
  const totalToPay = quote ? quote.total - (promo?.amount ?? 0) : 0;

  const describeOutletFollowUpNeeded = useMemo(
    () =>
      quote
        ? quoteNeedsOutletDistanceFollowUp(quote, quoteSourceMode, cleanedTextInput)
        : false,
    [cleanedTextInput, quote, quoteSourceMode],
  );

  const reviewNeedsPhotoHelper = useMemo(() => {
    if (!quote) return false;
    const hasTrickyFlag = reviewFlags.some((flag) =>
      /\b(fireplace|brick|masonry|photo|concealment)\b/i.test(flag),
    );
    const hasTrickyGroup = reviewGroups.some((group) =>
      /\b(fireplace|brick|stone|masonry)\b/i.test(groupContextText(group)),
    );
    return hasTrickyFlag || hasTrickyGroup || describeOutletAnswer === "not_sure";
  }, [describeOutletAnswer, quote, reviewFlags, reviewGroups]);

  // ── Effects ───────────────────────────────────────────────────────────────

  useEffect(() => {
    if (!formState.tvs.some((tv) => tv.id === activeTvId) && formState.tvs[0]) {
      setActiveTvId(formState.tvs[0].id);
    }
  }, [activeTvId, formState.tvs]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (mode !== "voice") return;
    void refreshMicrophonePermission();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  useEffect(() => {
    apiRequest("GET", "/api/ai-quote/config")
      .then((response) => response.json() as Promise<AiQuoteConfig>)
      .then((config) => setAiQuoteConfig(config))
      .catch((configError) => {
        console.error("AI quote config error:", configError);
        setAiQuoteConfig({ siteKey: "", enabled: false, turnstileRequired: false });
      });
  }, []);

  useEffect(() => {
    if (
      !aiQuoteEnabled ||
      !turnstileRequired ||
      !aiQuoteConfig?.siteKey ||
      typeof window === "undefined" ||
      mode === "form"
    )
      return;
    if (document.querySelector('script[data-turnstile-script="true"]')) return;
    const script = document.createElement("script");
    script.src =
      "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.defer = true;
    script.dataset.turnstileScript = "true";
    document.head.appendChild(script);
  }, [aiQuoteConfig?.siteKey, aiQuoteEnabled, mode, turnstileRequired]);

  useEffect(() => {
    if (
      !aiQuoteEnabled ||
      !turnstileRequired ||
      !aiQuoteConfig?.siteKey ||
      !turnstileContainerRef.current ||
      mode === "form" ||
      step !== "build"
    )
      return;

    let cancelled = false;
    let intervalId: number | null = null;

    const renderTurnstile = () => {
      if (
        cancelled ||
        !window.turnstile ||
        !turnstileContainerRef.current ||
        turnstileWidgetIdRef.current
      )
        return;
      turnstileWidgetIdRef.current = window.turnstile.render(
        turnstileContainerRef.current,
        {
          sitekey: aiQuoteConfig.siteKey,
          theme: "light",
          callback: (token: string) => {
            setTurnstileToken(token);
            setTurnstileError("");
          },
          "expired-callback": () => {
            setTurnstileToken("");
            setTurnstileError("Please complete the quick verification again.");
          },
          "error-callback": () => {
            setTurnstileToken("");
            setTurnstileError(
              "We couldn't verify the request. Please try again.",
            );
          },
        },
      );
    };

    if (window.turnstile) {
      renderTurnstile();
    } else {
      intervalId = window.setInterval(() => {
        if (window.turnstile) {
          if (intervalId !== null) window.clearInterval(intervalId);
          renderTurnstile();
        }
      }, 250);
    }

    return () => {
      cancelled = true;
      if (intervalId !== null) window.clearInterval(intervalId);
    };
  }, [aiQuoteConfig?.siteKey, aiQuoteEnabled, mode, step, turnstileRequired]);

  // ── Turnstile helpers ─────────────────────────────────────────────────────

  function resetTurnstileWidget() {
    setTurnstileToken("");
    setTurnstileError("");
    if (window.turnstile && turnstileWidgetIdRef.current) {
      window.turnstile.reset(turnstileWidgetIdRef.current);
    }
  }

  // ── AI quote request ──────────────────────────────────────────────────────

  async function requestProtectedAiQuote(payload: {
    message?: string;
    mode?: "text" | "voice";
    description?: string;
    zipCode?: string;
  }) {
    if (!aiQuoteConfigLoaded) {
      throw new Error(
        "AI quote availability is still loading. Please try again in a moment.",
      );
    }
    if (!aiQuoteEnabled) {
      throw new Error(
        "AI quote requests are temporarily unavailable. Please use the local builder or call us directly.",
      );
    }
    if (turnstileRequired && !turnstileToken) {
      setTurnstileError(
        "Please complete the quick verification before requesting an AI quote.",
      );
      throw new Error("Missing Turnstile verification.");
    }
    const response = await apiRequest("POST", "/api/ai-quote", {
      ...payload,
      turnstileToken,
      honeypot: honeypotValue,
    });
    const data = (await response.json()) as { content?: string };
    if (!data.content) {
      throw new Error("The AI quote service returned an empty response.");
    }
    resetTurnstileWidget();
    return data.content;
  }

  // ── Server pricing (fails safe to the catalog price) ─────────────────────
  useEffect(() => {
    let cancelled = false;
    void fetchPriceSource().then((source) => {
      if (!cancelled) setPriceSource(source);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (priceSource !== "engine" || !/^\d{5}$/.test(formState.zipCode)) return;
    let cancelled = false;
    const key = pricingKey;
    const timer = window.setTimeout(() => {
      void requestEnginePrice(formState, standaloneServices, "live").then((res) => {
        if (!cancelled && res?.source === "engine" && res.totalCents !== null) setEngineLive({ key, totalCents: res.totalCents });
      });
    }, 450);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pricingKey, priceSource]);

  /** Review-stage pricing. Catalog mode: the shown price never waits on the network (the call only feeds the owner's shadow comparison). */
  async function priceForReview(state: QuoteFormState, local: DisplayQuote, services = standaloneServices): Promise<DisplayQuote> {
    if (priceSource !== "engine") {
      void requestEnginePrice(state, services, "review");
      return local;
    }
    const res = await requestEnginePrice(state, services, "review");
    return engineDisplayQuote(local, res);
  }

  // ── Quote handlers ────────────────────────────────────────────────────────

  /** Prepare the normal booking snapshot without repeating the guided questionnaire. */
  async function prepareGuidedBooking(form: QuoteFormState): Promise<PendingQuoteStorage | null> {
    const services = createDefaultStandaloneServices();
    if (!isValidFiveDigitZip(form.zipCode) || form.tvs.some(tv => isOversizeTv(tv))) return null;
    const raw = buildAugmentedQuote(calculateQuote(form), services);
    if (quoteIsEmpty(raw)) return null;
    const local = normalizeQuoteForDisplayTotals({ ...raw, summary: buildLocalQuoteSummary(raw, form, services) });
    if(await fetchPriceSource()==="engine")return null;
    const priced = local;
    if (quoteDisplayState(priced) !== "firm" || priced.requiresReview) return null;
    const quoteSnapshot = createWebsiteQuoteSnapshot({form, groups:priced.groups, subtotal:priced.subtotal, discount:priced.discount, total:priced.total, flags:priced.flags, requiresReview:false, reviewReasons:priced.reviewReasons??[], promoCode:null, pricingSource:`form:${priceSource}`, createdAt:new Date().toISOString()});
    return { zipCode:form.zipCode,total:priced.total,summary:priced.summary,groups:priced.groups,flags:priced.flags,followUp:priced.followUp,requiresReview:false,reviewReasons:priced.reviewReasons??[],quoteSnapshot };
  }
  async function handleFormQuote() {
    trackEvent("quote_interaction", { mode: "form" });
    if (!isZipValid) {
      setZipError("Please enter a valid 5-digit ZIP code.");
      return;
    }
    if (quoteIsEmpty(catalogLiveQuote)) {
      setError("Pick at least one TV or service, then we can price it.");
      return;
    }
    // Issue #35 size gate: a 56"+ TV needs an explicit size-range answer
    // (a size range / not sure) or an exact size before a quote is built —
    // otherwise a 98" TV could sail through at the standard price.
    const unansweredSize = formState.tvs.some(
      (tv) => tv.size === "56+" && tv.sizeChoice == null && typeof tv.exactInches !== "number",
    );
    if (unansweredSize) {      setError("Pick a size for each TV, or tap Not sure. The price depends on the size.");
      return;
    }
    const needsModel = formState.tvs.findIndex((tv) => tv.size === "56+" && isOversizeTv(tv) && !tv.model?.trim() && !tv.modelUnknown && !photos[tv.id]);
    if (needsModel !== -1) {
      setActiveTvId(formState.tvs[needsModel]!.id);
      setError(`TV ${needsModel + 1}: add the model number, add a photo of the sticker, or tap "I don't know my model number".`);
      return;
    }
    setError("");
    setQuoteRequestError("");
    setQuoteRequestStatus("idle");
    setNextStepIntent(null);
    setStep("loading");
    try {
      const local = normalizeQuoteForDisplayTotals({
        ...catalogLiveQuote,
        summary: buildLocalQuoteSummary(catalogLiveQuote, formState, standaloneServices),
      });
      setQuote(await priceForReview(formState, local));
      setQuoteSourceMode("form");
      setDescribeOutletAnswer(null);
      setPromoCodeInput(seasonalTheme.promoCode ?? "");
      setStep("review");
    } catch (submitError) {
      console.error(submitError);
      setError(
        submitError instanceof Error
          ? `${submitError.message} You can try again, call ${businessPhone}, or email ${businessEmail}.`
          : `Something went wrong building the quote. You can try again, call ${businessPhone}, or email ${businessEmail}.`,
      );
      setStep("build");
    }
  }

  async function handleNarrativeQuote(prompt: string) {
    trackEvent("quote_interaction", { mode: "voice" });
    setError("");
    setQuoteRequestError("");
    setQuoteRequestStatus("idle");
    setNextStepIntent(null);
    setStep("loading");
    try {
      const raw = await requestProtectedAiQuote({
        mode: "voice",
        message: prompt,
      });
      // No ZIP heard means travel is confirmed with the customer, not promised as included.
      const spokenTravel = getTravelContext(extractZipFromDescription(prompt));
      setQuote(
        normalizeQuoteForDisplayTotals({
          ...normalizeAiQuote(extractJson<FullAiQuoteResponse>(raw)),
          travelTier: spokenTravel.tier,
          travelFee: spokenTravel.fee,
          travelContext: spokenTravel,
        }),
      );
      setQuoteSourceMode("voice");
      setDescribeOutletAnswer(null);
      setPromoCodeInput(seasonalTheme.promoCode ?? "");
      setStep("review");
    } catch (submitError) {
      console.error(submitError);
      setError(
        submitError instanceof Error
          ? `${submitError.message.replace(/^\d+:\s*/, "")} You can try again, call ${businessPhone}, or email ${businessEmail}.`
          : `Something went wrong building the quote. You can try again, call ${businessPhone}, or email ${businessEmail}.`,
      );
      setStep("build");
    }
  }

  async function handleDescribeItQuote() {
    trackEvent("quote_interaction", { mode: "text" });
    setError("");
    const fallbackZip = !textZipCode ? extractZipFromDescription(textInput) : "";
    const finalZipCode = textZipCode || fallbackZip;
    const cleanedDescription = cleanDescribeText(textInput).slice(0, 1500);
    if (!cleanedDescription) {
      setError(
        "Please add a short description of the job before requesting an AI quote.",
      );
      return;
    }
    if (!isValidFiveDigitZip(finalZipCode)) {
      setTextZipError("Please enter a valid 5-digit ZIP code.");
      if (fallbackZip) {
        setTextZipCode(fallbackZip);
        setTextZipAutoDetected(true);
      }
      return;
    }
    setTextZipError("");
    setQuoteRequestError("");
    setQuoteRequestStatus("idle");
    setNextStepIntent(null);
    setFormState((current) => ({ ...current, zipCode: finalZipCode }));
    setStep("loading");
    try {
      const raw = await requestProtectedAiQuote({
        mode: "text",
        message: `ZIP: ${finalZipCode}\nRequest: ${cleanedDescription}`,
        description: cleanedDescription,
        zipCode: finalZipCode,
      });
      const nextQuote = normalizeAiQuote(extractJson<FullAiQuoteResponse>(raw));
      const nextTravelContext = getTravelContext(finalZipCode);
      setQuote(
        normalizeQuoteForDisplayTotals({
          ...nextQuote,
          travelTier: nextTravelContext.tier,
          travelFee: nextTravelContext.fee,
          travelContext: nextTravelContext,
        }),
      );
      setQuoteSourceMode("text");
      setDescribeOutletAnswer(null);
      setPromoCodeInput(seasonalTheme.promoCode ?? "");
      setStep("review");
    } catch (submitError) {
      console.error(submitError);
      setError(
        submitError instanceof Error
          ? `${submitError.message.replace(/^\d+:\s*/, "")} You can try again, call ${businessPhone}, or email ${businessEmail}.`
          : `Something went wrong building the quote. You can try again, call ${businessPhone}, or email ${businessEmail}.`,
      );
      setStep("build");
    }
  }

  function savePendingQuote(nextQuote: DisplayQuote) {
    if (typeof window === "undefined") return;
    // Issue #35 S-11: freeze the quote exactly as the customer saw it. The
    // snapshot travels with the saved quote and is embedded in the booking
    // record, so a later pricing change can never rewrite this quote.
    const quoteSnapshot = createWebsiteQuoteSnapshot({
      form: formState,
      groups: withPromoLine(nextQuote.groups, promo),
      subtotal: nextQuote.subtotal,
      discount: nextQuote.discount + (promo?.amount ?? 0),
      total: totalToPay,
      flags: nextQuote.flags,
      requiresReview: nextQuote.requiresReview ?? false,
      reviewReasons: nextQuote.reviewReasons ?? [],
      promoCode: promoCodeInput.trim() || null,
      pricingSource: `${quoteSourceMode ?? "form"}:${priceSource}`,
      createdAt: new Date().toISOString(),
    });
    const payload: PendingQuoteStorage = {
      zipCode: /^\d{5}$/.test(formState.zipCode) ? formState.zipCode : undefined,
      total: totalToPay,
      summary: nextQuote.summary,
      groups: withPromoLine(nextQuote.groups, promo),
      flags: nextQuote.flags,
      followUp: nextQuote.followUp,
      promoCode: promoCodeInput.trim() || undefined,
      requiresReview: nextQuote.requiresReview ?? false,
      reviewReasons: nextQuote.reviewReasons ?? [],
      quoteSnapshot,
    };
    window.localStorage.setItem(pendingQuoteStorageKey, JSON.stringify(payload));
  }

  function validateContactInfo(): boolean {
    if (!quoteRequest.name.trim()) {
      setQuoteRequestError("Please enter your name.");
      return false;
    }
    if (!isValidPhoneNumber(quoteRequest.phone)) {
      setQuoteRequestError("Please enter a valid phone number.");
      return false;
    }
    if (!isValidOptionalEmail(quoteRequest.email)) {
      setQuoteRequestError(
        "Please enter a valid email address or leave it blank.",
      );
      return false;
    }
    setQuoteRequestError("");
    return true;
  }

  function handleReviewApproval() {
    if (describeOutletFollowUpNeeded && !describeOutletAnswer) {
      setError(
        "Please answer the quick wire-concealment question so we can finalize the review clearly.",
      );
      return;
    }
    setError("");
    setQuoteRequestError("");
    setStep("contact");
  }

  /** Re-prices the review with a package's real components applied to the customer's TVs. */
  function applyPackage(id: "essential" | "clean" | "complete") {
    const nextState = applyPackageToFormState(formState, id);
    const nextQuote = buildAugmentedQuote(calculateQuote(nextState), standaloneServices);
    setFormState(nextState);
    const local = normalizeQuoteForDisplayTotals({ ...nextQuote, summary: buildLocalQuoteSummary(nextQuote, nextState, standaloneServices) });
    setQuote(local);
    if (priceSource === "engine") void priceForReview(nextState, local).then(setQuote);
  }

  function handleEditQuote() {
    setQuoteRequestError("");
    setQuoteRequestStatus("idle");
    setNextStepIntent(null);
    setError("");
    setStep("build");
  }

  function handleScheduleNow() {
    if (!quote) return;
    // Issue #35: a quote that still needs review (or is only partially priced)
    // cannot be accepted as a final price or turned into a confirmed booking.
    // The inquiry paths (send quote / request follow-up) stay open.
    if (quoteDisplayState(quote) !== "firm") {
      setQuoteRequestError(
        "This quote needs a quick review before it can be booked — use “Send Me This Quote” or “Request Follow-Up” and we'll confirm the final price with you first.",
      );
      return;
    }
    if (describeOutletFollowUpNeeded && !describeOutletAnswer) {
      setError("Answer the wire-concealment question before choosing a time.");
      return;
    }
    if (Object.keys(photos).length > 0) {
      setStep("contact");
      return;
    }
    // Booking already collects contact details. Don't ask for them twice.
    try {
      savePendingQuote(quote);
    } catch {
      setError("We couldn't carry your quote to booking. Try again, or call 404-702-4748.");
      return;
    }
    setError("");
    setLocation("/booking");
  }

  async function handleFollowUpRequest(
    intent: Exclude<NextStepIntent, "schedule" | null>,
  ) {
    if (!quote) return;
    if (!validateContactInfo()) return;
    setQuoteRequestStatus("submitting");
    setNextStepIntent(intent);
    try {
      const followUpPreference =
        intent === "send_quote"
          ? "Customer requested this quote be sent for follow-up."
          : "Customer requested follow-up before booking.";
      // Says plainly whether the promo is in the total, so it is never taken off twice.
      const promoNote = !promo
        ? null
        : promo.status === "applied"
          ? `Promo ${promo.code}: $${promo.amount} is ALREADY taken off the total. Don't take it off again.`
          : promo.status === "too_small"
            ? `Promo ${promo.code}: NOT taken off. The job is under the ${promo.minimumTotal} dollar minimum.`
            : `Promo ${promo.code}${promo.code === seasonalTheme.promoCode && seasonalTheme.promoDiscount ? ` (${seasonalTheme.promoDiscount})` : ""}: NOT taken off yet. Take it off once when you approve the price. Never below $100, or $200 with a fireplace TV.`;
      const contactSummary = [
        followUpPreference,
        promoNote,
        quoteRequest.email.trim()
          ? `Email: ${quoteRequest.email.trim()}`
          : null,
        // What the owner needs for the technical check.
        ...(quoteSourceMode === "form"
          ? formState.tvs
              .map((tv, index) => {
                const facts = [tv.exactInches ? `${tv.exactInches}"` : tv.sizeChoice ? `${tv.sizeChoice}"` : "", tv.model?.trim() ? `model ${tv.model.trim()}` : tv.modelUnknown ? "customer does not know the model" : "", photos[tv.id] ? "sticker photo attached" : ""].filter(Boolean);
                return facts.length ? `TV ${index + 1}: ${facts.join(", ")}` : null;
              })
          : [quoteSourceMode === "text" && cleanedTextInput ? `Customer wrote: ${cleanedTextInput}` : voiceTranscript ? `Customer said: ${voiceTranscript}` : null]),
      ]
        .filter(Boolean)
        .join("\n");
      const response = await apiRequest("POST", "/api/quote-request", {
        name: quoteRequest.name.trim(),
        phone: quoteRequest.phone.trim(),
        quoteTotal: totalToPay,
        quoteItems: flattenQuoteItems(withPromoLine(quote.groups, promo)),
        quoteSummary: [quote.summary, contactSummary].filter(Boolean).join("\n\n"),
        zipCode: formState.zipCode || "N/A",
        // Issue #35 flag propagation: review state reaches the owner inquiry.
        requiresReview: quoteDisplayState(quote) !== "firm",
        reviewReasons: quote.reviewReasons ?? [],
        flags: quote.flags,
        photos: quotePhotoAttachments(photos, quoteSourceMode === "form" ? photoTvIds : []),
      });
      const sent = (await response.json().catch(() => ({}))) as { photosFailed?: number };
      setPhotosFailed(Boolean(sent.photosFailed));
      setQuoteRequestStatus("success");
      setStep("booking");
    } catch (submitError) {
      console.error(submitError);
      setQuoteRequestStatus("idle");
      setQuoteRequestError(
        "We couldn't send that quote just now. Please call or email us and we'll take it from there.",
      );
    }
  }

  // ── Text and email, no form needed ────────────────────────────────────────
  const quoteLink = typeof window === "undefined" || quoteSourceMode !== "form"
    ? ""
    : `${window.location.origin}/quote#q=${encodeQuote({ form: formState, standalone: standaloneServices })}`;
  const quoteMessage = (() => {
    if (!quote) return "";
    const state = quoteDisplayState(quote);
    const lines = withPromoLine(quote.groups, promo).map((group) => `${group.title}: ${group.items.map((item) => item.name).join(", ")}`);
    const said = quoteSourceMode === "text" && cleanedTextInput ? `\nI wrote: ${cleanedTextInput.slice(0, 400)}` : "";
    return `${state === "review-only" ? "Custom quote" : quoteHasUnpricedLines(quote) ? `Priced so far: $${totalToPay} (some items still need a price)` : `Total: $${totalToPay}${state === "partial" ? " (needs your review)" : ""}`}\n${lines.join("\n")}${formState.zipCode ? `\nZIP ${formState.zipCode}` : ""}${said}${quoteLink ? `\n${quoteLink}` : ""}`;
  })();
  const digits = businessPhone.replace(/\D/g, "");
  const textUsHref = `sms:${digits}?&body=${encodeURIComponent(`Hi! I'd like this TV quote.\n${quoteMessage}`)}`;
  const emailUsHref = `mailto:${businessEmail}?subject=${encodeURIComponent("My TV quote")}&body=${encodeURIComponent(`Hi! I'd like this TV quote.\n${quoteMessage}`)}`;
  const textMyselfHref = `sms:?&body=${encodeURIComponent(`My Picture Perfect TV Install quote\n${quoteLink}`)}`;
  const [linkCopied, setLinkCopied] = useState(false);
  async function copyQuoteLink() {
    try {
      await navigator.clipboard.writeText(quoteLink);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2500);
    } catch {
      setError("We couldn't copy the link. Your quote is still saved on this phone.");
    }
  }

  async function copyPhoneNumber() {
    try {
      await navigator.clipboard.writeText(businessPhone);
      setCopyStatus("copied");
      window.setTimeout(() => setCopyStatus("idle"), 1800);
    } catch (copyError) {
      console.error(copyError);
    }
  }

  function resetTool() {
    recognitionRef.current?.abort();
    setIsRecording(false);
    setError("");
    setQuote(null);
    setTextInput("");
    setTextZipCode("");
    setTextZipError("");
    setTextZipAutoDetected(false);
    setTextZipTouched(false);
    setVoiceTranscript("");
    setVoiceError("");
    setMicrophonePermission("unknown");
    setZipError("");
    setStandaloneServices(createDefaultStandaloneServices());
    setQuoteRequest({ name: "", phone: "", email: "" });
    setQuoteRequestError("");
    setQuoteRequestStatus("idle");
    setNextStepIntent(null);
    setCopyStatus("idle");
    setQuoteSourceMode(null);
    setDescribeOutletAnswer(null);
    const nextState = createDefaultQuoteFormState();
    setFormState(nextState);
    setActiveTvId(nextState.tvs[0]?.id ?? "");
    setTvCountLabel("1");
    setMode("form");
    setPhotos({});
    setSavedQuote(null);
    setResumeMessage("");
    const nextStandalone = createDefaultStandaloneServices();
    setStandaloneServices(nextStandalone);
    firstForm.current = nextState;
    firstStandalone.current = nextStandalone;
    clearDraft();
    setPromoCodeInput(seasonalTheme.promoCode ?? "");
    setStep("build");
  }

  // ── Microphone helpers ────────────────────────────────────────────────────

  async function refreshMicrophonePermission(): Promise<MicrophonePermissionState> {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setMicrophonePermission("unsupported");
      return "unsupported";
    }
    if (!navigator.permissions?.query) {
      setMicrophonePermission("unknown");
      return "unknown";
    }
    try {
      const permissionStatus = await navigator.permissions.query({
        name: "microphone" as PermissionName,
      });
      const nextState = permissionStatus.state as MicrophonePermissionState;
      setMicrophonePermission(nextState);
      return nextState;
    } catch {
      setMicrophonePermission("unknown");
      return "unknown";
    }
  }

  async function requestMicrophoneAccess(): Promise<boolean> {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setMicrophonePermission("unsupported");
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      setMicrophonePermission("granted");
      return true;
    } catch (requestError) {
      const errorName =
        requestError instanceof DOMException ? requestError.name : "";
      setMicrophonePermission(
        errorName === "NotAllowedError" || errorName === "PermissionDeniedError"
          ? "denied"
          : "unknown",
      );
      return false;
    }
  }

  async function toggleRecording() {
    if (!browserSupportsSpeechRecognition) {
      setVoiceError(
        "Voice quotes are not supported in this browser. Please use the builder or type your request instead.",
      );
      return;
    }
    if (isRecording) {
      recognitionRef.current?.stop();
      return;
    }
    const Recognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceError(
        "Voice quotes are not supported in this browser. Please use the builder or type your request instead.",
      );
      return;
    }
    let permissionState = microphonePermission;
    if (permissionState === "unknown") {
      permissionState = await refreshMicrophonePermission();
    }
    if (permissionState === "denied") {
      setVoiceError(
        "Microphone access is blocked right now. Allow microphone access in your browser settings, then refresh or try again. If you want to keep moving, use Describe It instead.",
      );
      return;
    }
    if (permissionState === "unsupported") {
      setVoiceError(
        "This browser doesn't expose microphone access the way voice quotes need. Please use Describe It instead.",
      );
      return;
    }
    if (permissionState === "prompt" || permissionState === "unknown") {
      const granted = await requestMicrophoneAccess();
      if (!granted) {
        setVoiceError(
          "We need microphone access to capture your voice note. Please allow access in your browser prompt, or use Describe It instead.",
        );
        return;
      }
    }
    const recognition = new Recognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0]?.transcript ?? "")
        .join(" ")
        .trim();
      setVoiceTranscript(transcript);
      setVoiceError("");
      setMicrophonePermission("granted");
    };
    recognition.onerror = (event) => {
      setVoiceError(
        event.error === "not-allowed"
          ? "Microphone access was blocked. Please allow it in your browser settings, then refresh or try again. You can also use Describe It instead."
          : "We couldn't capture your voice note. Please try again or use the text mode instead.",
      );
      if (event.error === "not-allowed") setMicrophonePermission("denied");
      setIsRecording(false);
    };
    recognition.onend = () => setIsRecording(false);
    recognitionRef.current = recognition;
    setVoiceTranscript("");
    setVoiceError("");
    setIsRecording(true);
    recognition.start();
  }

  // ── Exported state object ─────────────────────────────────────────────────

  return {
    // navigation
    step, setStep, stepFlow,
    // form data
    mode, setMode,
    formState, setFormState,
    standaloneServices, setStandaloneServices,
    tvCountLabel, setTvCountLabel,
    activeTvId, setActiveTvId,
    // save, photos, share
    savedQuote, resumeMessage,
    resumeSaved: () => savedQuote && openSavedQuote(savedQuote, "Picked up where you left off. The price shown is today's price."),
    dropSaved: () => { clearDraft(); setSavedQuote(null); },
    photos, setPhoto, photosFailed,
    quoteLink, textUsHref, emailUsHref, textMyselfHref, copyQuoteLink, linkCopied,
    // quote
    quote, setQuote,
    error, setError,
    // text / describe
    textInput, setTextInput,
    textZipCode, setTextZipCode,
    textZipError, setTextZipError,
    textZipAutoDetected, setTextZipAutoDetected,
    textZipTouched, setTextZipTouched,
    // voice
    voiceTranscript, voiceError, setVoiceError,
    microphonePermission, isRecording,
    // zip
    zipError, setZipError,
    // promo
    promoCodeInput, setPromoCodeInput,
    promo, totalToPay,
    // contact
    quoteRequest, setQuoteRequest,
    quoteRequestError, quoteRequestStatus,
    // intent
    nextStepIntent,
    // copy
    copyStatus,
    // source / outlet
    quoteSourceMode,
    describeOutletAnswer, setDescribeOutletAnswer,
    // AI / turnstile
    aiQuoteConfig,
    turnstileToken, turnstileError,
    honeypotValue, setHoneypotValue,
    // refs
    recognitionRef, turnstileContainerRef, turnstileWidgetIdRef,
    // seasonal
    seasonalTheme,
    // computed
    liveQuote,
    priceSource,
    cleanedTextInput,
    describeCharacterCount,
    describeUsageRatio,
    aiQuoteEnabled,
    turnstileRequired,
    aiQuoteConfigLoaded,
    isZipValid,
    isTextZipValid,
    travelContext,
    textTravelContext,
    reviewGroups,
    reviewFlags,
    reviewDiscountLabel,
    describeOutletFollowUpNeeded,
    reviewNeedsPhotoHelper,
    browserSupportsSpeechRecognition,
    // handlers
    handleFormQuote, prepareGuidedBooking,
    handleNarrativeQuote,
    handleDescribeItQuote,
    handleReviewApproval,
    handleEditQuote,
    applyPackage,
    handleScheduleNow,
    handleFollowUpRequest,
    copyPhoneNumber,
    resetTool,
    toggleRecording,
    setLocation,
  };
}

export type QuoteToolState = ReturnType<typeof useQuoteState>;

// ── Context ────────────────────────────────────────────────────────────────
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const QuoteToolContext = createContext<QuoteToolState>(null as any);
export const useQuoteContext = () => useContext(QuoteToolContext);
