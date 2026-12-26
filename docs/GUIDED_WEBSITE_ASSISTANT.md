# Guided website installation assistant

## Current implementation

The installation assistant is the default quote entry on the homepage and quote
page; the direct booking entry recommends it before quick-booking alternatives.
Choose one-question-at-a-time or describe the entire job using free text.
The local, deterministic description extractor recognizes explicitly stated
count, exact TV sizes, placement, wall, mount, wire and removal facts; it
preserves distinct TV clauses, does not copy ambiguous details to other TVs,
shows a confirmation/edit screen and asks only unanswered questions.
Unknowns remain unknown, and unsupported or unconfirmed additional requests
route to technician review. The original description remains in the browser
and is transferred only to the photo-review form for the owner, never sent to
the estimate endpoint or an AI provider. The visitor can confirm that selected
scope covers all requested work before the complete-scope booking handoff.
The guided chat asks quantity, TV size, placement, wall material, mount, wire
concealment, and old-TV removal, one choice at a time.
The existing mount illustrations show the difference between fixed, tilt and
full motion. It requests ZIP only, not personal or payment details. A bounded
read-only endpoint revalidates facts and recalculates the existing catalog,
using a customer-only projection and the existing anti-leak assertion.
The assistant calls no AI, vision, SMS or payment provider.

For unresolved facts, transfer answers to photo review and optional emailed
preliminary estimate; a customer must provide their own email consent and photos.
For complete scope, load the existing quote builder for manual review and the
existing appointment-request workflow. This is not a booking confirmation.
Existing securely shared /q/:token quote links and estimate PDFs stay in their
established workflow. The chat can direct to /confirmation (recent request on
this device), /pay and the business contact for status or a receipt. It does
not expose anonymous customer search, mark jobs complete, collect card data,
confirm payment, or issue unauthenticated receipts.

## Next increment: customer journey and internal economics

- Bridge reviewed structured fields into the existing JobScope and Job OS
  owner intake once staff review is complete. Use a narrow customer projection,
  never serialize Cost-to-Serve, contribution margin, parts costs, travel fuel,
  owner compensation, helper payout, or private quote notes to customers.
- Use the existing pricing algorithms for catalog prices and owner-only
  economics (versioned config + travel + actuals), surface provenance when
  miles/MPG/traffic/fuel/parts are assumptions and calibrate with actual jobs.
  Current mount/material recipes are estimated costs, not stock availability.
- For authenticated status and receipts, use a revocable, scoped, expiring
  unguessable customer token issued by the authenticated booking/job workflow.
  Verify the underlying owner-confirmed state, avoid name/phone/ZIP lookup,
  use no-store and audit access. Keep quote, booking, invoice and paid receipt
  states distinct. Never let customer chat mark a job complete or paid.
- Use existing owner-owned installation photos and mount diagrams where they
  illustrate a choice; label examples, not proof of the customer's wall. Keep
  photos private in owner intake and require separate consent for external vision.
- Verify accessibility and the full guided, photo, booking, staff confirmation,
  payment and receipt journey in an outbound-suppressed staging environment.

## Optional model routing (future, disabled by default)

Default deterministic extraction of simple intents and explicit choices is
$0 API usage. The existing Anthropic provider and schema-oriented intake
adapter are adequate for a first optional routing experiment; no added provider
or subscriptions. With explicit budget approval and supported model IDs
configured, use a cheap allowlisted Haiku-tier model only for extracting
candidate structured facts from a bounded free-text message. Never generate or
trust prices, account status, payment details, or customer identity. Treat
unknown/conflicting facts as questions and require customer confirmation. Do not
automatically run vision or send images to a model.

For unusually ambiguous descriptions, offer manual review first; escalate to
a configured Sonnet-tier model only after explicit approval and a reserved
budget slot. No paid fallback or retries after timeout, malformed output,
refusal, rate limit or exhausted budget; ask the customer or use owner review.
Reserve per-turn input and output token ceilings (small extraction schema),
per-IP/session and global hourly/daily calls, model-specific spend cap, max
concurrency and hard timeout; trip a circuit breaker on repeated provider
errors. Record usage and cost estimates internally without customer free text.
Fail closed if model identifier, budget or credential configuration is missing.
No background, polling or speculative calls. Keep existing AI tools unchanged
until this policy has been separately approved and tested.

Current repository provider is Anthropic, default claude-sonnet-5-5 with low
effort; public text and owner intake allow 4,000 outbound tokens and vision
6,000. Public text currently allows 3/hour/IP with 30s cooldown in production,
one malformed-response retry, and configured Turnstile. Vision timeout is 60s;
text needs a hard timeout before routing expansion. Current public official
Anthropic rates can be checked at https://platform.claude.com/docs/en/about-claude/pricing
before owner approves a budget; no inference is made about production model
overrides or actual spending.
