# Calendar integration design and reconciliation runbook

Status: design for the next increment, **not implemented or connected**. No calendar credentials, events, customer records or live Calendar API were accessed in this session. The existing service remains forced mock; dashboard links remain manually saved drafts.

## Authentication and boundaries

Use an authenticated server-only transport behind existing owner authorization. Default all integration behavior to disabled, independent of whether credentials happen to exist. Proposed modes: disabled, preview, enabled. Enabling requires a saved owner authorization record, configured exact calendar ID and verified server credential; suppression must take precedence over enabled mode. Never accept an arbitrary calendar ID, target URL, credentials or write mode from a public booking request.

Prefer a dedicated app-created secondary calendar with an owner OAuth grant limited to `calendar.app.created`. If the owner explicitly requires their existing owned calendar, use the narrower applicable event scope `calendar.events.owned`, with a single configured calendar allowlist. Do not request full calendar management, ACL, Gmail or domain-wide delegation. Google documents both scope choices and recommends narrowly focused access in its [Calendar scopes reference](https://developers.google.com/workspace/calendar/api/auth).

OAuth setup must validate state, use a fixed registered HTTPS redirect and keep refresh/client credentials in server secret storage. Never put them in VITE variables, frontend bundles, repo files, URLs or logs. Authorization expiry/revocation must show authentication_required rather than success. The runtime should expose disabled, suppressed, setup_required, authentication_required, pending, synced, conflict and failed with sanitized error codes and last successful revision, not “synced” because credentials exist. No recurring third-party SaaS is proposed; API quotas and current provider terms must be reviewed at owner setup.

Use an injected transport interface for OAuth token refresh and Calendar requests, bounded timeouts and sanitized errors. Do not revive the old API-key/mock code as if an API key authorizes writes. Transport tests must never load live credentials or network adapters.

## Identity, writes and event ownership

- New event ID: `b` plus the hex SHA-256 of a stable deployment namespace and canonical booking ID. Persist calendar/event mapping and booking revision. The ID must stay constant when date, time, name or address changes. Hex conforms to the documented event ID alphabet; Google supports client-specified IDs to help prevent duplicate creation ([events.insert](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert)).
- Store booking identity and revision in private extended properties and persist the expected event ETag. The DB mapping is authoritative for explicitly adopted legacy events; do not derive a new ID for an adopted event.
- Use existing Atlanta instant conversion and explicit `America/New_York` start/end timezone. Preserve the actual booked duration; do not silently assume two hours for every service as scope expands.
- For initial upsert, get deterministic/mapped identity, insert if absent; after a 409 or ambiguous timeout, get and verify ownership/revision before deciding whether another operation is needed. Never insert a random alternate ID.
- Reschedule updates the same event, with ETag/revision checks and owner review on manual external edits. Cancellation acts only on a verified owned/mapped event; already absent/cancelled is an idempotent terminal result. Never delete or update an unrelated manual event based only on similar title/time.
- Use no customer attendees/invitations and no conference data; request `sendUpdates=none` for this internal owner calendar. Google describes this parameter and cautions that notification/synchronization behavior has limitations, so it must not be treated as an absolute no-email guarantee for attendee events ([events.insert](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert)). Customer messaging remains separately controlled. Preview mode must call no mutation method at all.
- Persist sync intent before writes and confirmed result afterward. Retry with the same identity/revision; no blind startup loops, bulk backfill or automatic recovery that overwrites owner edits. A calendar failure must never discard a saved booking or silently announce availability.

## Mandatory reconciliation preview

Before enabling any writes, add an owner-only **preview** that consumes an explicit booking-ID allowlist and bounded date window. First test with synthetic booking/event fixtures; only a separately authorized owner run may inspect live data. Preview itself performs no writes and sends nothing.

Output a review table containing booking ID/revision, proposed action (create/update/cancel/adopt/skip/conflict), proposed event identity, current mapping/ETag, reason, and explicit owner decision. Minimize customer information in exports and logs. A run token must bind the approved preview hash, expiry, exact IDs/revisions and actions. Apply must reject stale previews, changed bookings, changed ETags or unapproved IDs; record each outcome and permit resuming only unfinished actions with the same identities.

**Booking #22 / Garland is a mandatory hold.** The owner reports a manually created Dec 11, 5:30–7:30 PM America/New_York event. Do not fetch it in development, infer its event ID/year, insert a replacement, or include it in default backfill. Preview must classify #22 as manual_review_required until the owner explicitly supplies and verifies the real event mapping or elects to exclude it. Adoption requires an exact selected event and owner approval before tagging/updating it. A title/time match alone is insufficient. Until resolved, skip #22 on create, reschedule and cancel automation.

Initial rollout: disabled → synthetic mocked-transport tests → isolated staging calendar under separate owner authorization → owner-reviewed reconciliation preview → explicit approved run → opt-in sync for new bookings. No activation, calendar creation, OAuth grant or live run is authorized by this document itself.

## Tests required before activation

1. Disabled/unconfigured/suppressed paths make zero network or write calls; expired OAuth fails closed with sanitized status.
2. Owner auth is enforced and public bookings cannot select credentials, mode or calendar.
3. Winter, summer, DST-transition dates, midnight crossings and actual durations produce correct Atlanta instants.
4. Duplicate initial requests, concurrent inserts, timeout-after-acceptance and 409 return one deterministic identity.
5. Repeated reschedules update the same event; stale revision/ETag blocks overwrite; unrelated or manually changed events require review.
6. Repeated cancellation is safe; no customer attendees/messages are generated.
7. #22 cannot be created or mutated until exact mapping/exclusion is explicitly approved; preview performs zero writes.
8. Reconciliation run rejects expired or altered approvals and resumes partial failure without duplicates.
9. Calendar outage leaves the booking saved, failure visible and canonical database availability intact.

No calendar transport or mocked-calendar transport tests were implemented in the current receipt reliability slice. These are next-phase acceptance criteria, not passing-test claims.
