# PPTVInstall 2.0 implementation — 2026-11-30

## Scope and branch

Implemented the booking receipt reliability slice on `codex/pptvinstall-2-0-20261130`, based on PR39's `32e0a0d`. That branch already existed at the requested base when this session began. The only initial untracked file was the owner's `CODEX-UPGRADE-BRIEF.md`; it was left unchanged.

Local refs contain PR39, main, and origin/main. Main is Luna's merged PR38 pricing foundation (`2b20536`). No separate local Muse pricing/deals branches were available; no remote changes were fetched or published. Pricing, estimator, travel policy, deals, customer records and approved service areas were not edited. No coordination messages were sent to other contributors.

Changes remain uncommitted on the requested base branch: an attempted local stage/commit was denied by the workspace's read-only `.git` protection (`.git/index.lock`: Permission denied). No approval escalation, alternate Git directory or external write was attempted. The increments below are grouped by concern for later review/commit; no commits were created in this session.

This is a completed, tested slice, **not completion of the entire upgrade**. Calendar transport, lifecycle notification tracking, payment aggregation and availability overrides remain separate phases.

## Reviewable increments and files

1. Durable receipt delivery engine:
   - `shared/booking-notifications.ts`: channel/status contracts and retry eligibility.
   - `shared/booking-notifications-schema.ts`, export in `shared/schema.ts`: additive delivery table.
   - `scripts/migrate-booking-notifications.sql`: manually reviewed migration, no backfill or boot hook.
   - `server/services/bookingNotifications.ts`: persisted state, atomic attempts, stale payload guard.
   - `server/services/bookingMail.ts`: SMTP acceptance checks and sanitized outcomes.
   - `server/email.ts`: independent channel adapter, truthful handoff status, removal of unverified one-hour confirmation/reminder promises from booking receipt copy.
   - `server/routes.ts`: persist before sending; preserve saved booking on failure; protected status, retry and offline-test endpoints; no-store headers; CRM capture failures no longer log raw provider/client objects.
2. Owner visibility and PR39 regression:
   - `client/src/pages/admin-bookings.tsx`: channel status, explicit single-channel confirmation, disabled unsafe retries, offline setup check, tracking error banner, wrapping mobile booking header.
   - `client/src/lib/booking-dashboard.ts`: extracted feed observation behavior; no unsupported Set spread.
   - `tests/site/booking-dashboard.test.ts`: first-load silence, new-ID alerts, duplicate IDs, stale responses and reappearing IDs.
3. Regression and operational evidence:
   - `tests/site/booking-notifications.test.ts`: real isolated PGlite persistence, concurrency, retry replay, restart safety, changed/cancelled/expired/untracked jobs, missing tracking, failed status persistence after acceptance, migration rerun.
   - `tests/site/booking-mail.test.ts`: recipient acceptance, missing credentials, suppression, rejection versus ambiguous disconnection, no raw SMTP detail leakage.
   - `tests/site/booking-notifications-api.test.ts`: real HTTP registration with isolated notification DB and synthetic booking storage; owner auth, explicit confirmation, safe configuration test, response privacy, saved-booking success despite tracking failure.
   - This report and `docs/CALENDAR_SYNC_RUNBOOK.md`.

## Delivery semantics and recovery

Only the initial customer receipt and owner receipt are tracked. There is no automatic SMS or calendar send in this flow. Each booking/channel has a persistent row, attempt counter, message-input hash and sanitized result. The table contains no recipient, message body, management token or raw exception.

The service commits `sending` with an atomic conditional update **before SMTP**. Requests must provide the exact current attempt counter. Concurrent retries and replayed older attempts cannot claim another send, even if the previous retry failed. The server requires `confirmSend: true`, authenticates through existing owner-token middleware, and checks that the future active booking still matches its original receipt inputs. Accepted, unknown, in-flight, interrupted, pending, historical, cancelled, changed and untracked receipts cannot be retried through this UI/API.

`accepted` means the SMTP result explicitly listed the intended recipient. It never means inbox delivery. Credentials existing or SMTP login succeeding do not prove a message was sent. Authentication/envelope rejection is retryable; timeouts, socket failures and connection closures are uncertain. Nodemailer can report ECONNECTION after DATA, so it is deliberately uncertain too. A process crash or failed DB status write after SMTP acceptance leaves `sending`; no automatic timeout reclaim is allowed.

If tracking initialization fails, no receipt is attempted, but the already saved booking still returns success with `confirmationEmailSent: false`. The admin status endpoint returns 503 and the dashboard displays a tracking warning. Old bookings have no invented delivery history and are not automatically enrolled or resent.

Owner recovery:

1. Refresh the booking feed and receipt statuses. Verify recipient, date/time and job status.
2. For `failed`, `not_configured` or `suppressed`, resolve configuration and explicitly retry the one channel needed. A double click or replay cannot send the same attempt again.
3. For `unknown` or `sending`, review provider history and contact the customer manually as appropriate. Never reset rows, delete evidence or repeatedly resend to make the warning disappear. No automated recovery from uncertain SMTP state is provided.
4. For a changed or untracked booking, use a manually reviewed communication instead of replaying an obsolete receipt. There is no backfill button.

## Setup — no production action was performed

1. Review the additive SQL against the target schema; take the normal database backup. First apply it only to an independently verified isolated staging database. Do not use `scripts/run-migrations.sh`: it invokes broad schema push and initialization.
2. Keep `OUTBOUND_MODE=suppress` during staging verification. Start only against explicitly verified test/staging data. This session did not start the real application server or apply SQL outside ephemeral PGlite tests.
3. Confirm the status endpoint works and the dashboard shows new tracked test records. `POST /api/admin/booking-notifications/test` is a configuration-only check: it opens no SMTP connection, sends nothing, and inserts no booking or delivery row. It always reports authentication as unverified.
4. The existing owner-only Gmail diagnostic is a separate auth-only SMTP handshake. The owner rotated/redeployed the production app password; **owner verification is still outstanding**. No credentials were inspected and no live diagnostic was run here.
5. A later production rollout needs separate authorization, verified schema setup and deployment. Without the table, this revision intentionally suppresses booking receipts rather than sending without duplicate protection. Saved bookings continue to succeed, and tracking warns visibly.

Rollback code only through normal review; preserve the additive delivery table and its evidence. Do not drop the table as a retry mechanism. No automatic production migration or deployment was added.

## Baseline and verification

At `32e0a0d`:

- `npm.cmd run check`: failed only at admin-bookings.tsx:175, TS2802 (spreading Set under the implicit older TypeScript target). The new helper uses Array.from; final typecheck passes without widening tsconfig exclusions or changing compiler target.
- `npm.cmd test`: sandbox stopped tsx at `os.userInfo()` with `uv_os_get_passwd ENOMEM`, before application tests ran.
- `npm.cmd run build`: sandbox esbuild config bundling failed with access denied reading ancestor directory `../../..`, before application build. Direct backend esbuild has the same sandbox resolution failure, including with explicit relative entry and tsconfig. This is unresolved environment validation, not a demonstrated backend code failure.
- With the repo-local validation workaround below, baseline tests passed: 178 pricing, 185 JobOS, 35 site (398 total).
- Vite's native config loader built the baseline frontend successfully.

Final verification:

- Full `npm.cmd test` with outbound suppression and the sandbox workaround: 178 pricing, 185 JobOS, 49 site tests (412 total), zero failures.
- `npm.cmd run check`: passed.
- `node node_modules/vite/bin/vite.js build --configLoader native`: passed, 2,955 modules transformed. Existing stale Browserslist database warning remains; dependencies were not upgraded.
- Full default `npm.cmd run build` remains blocked by sandbox esbuild ancestor-directory permissions. The backend bundle is **not verified** in this environment; rerun the standard command in normal CI before release.
- `git diff --check`: passed.
- No browser/mobile visual audit was performed. Mobile changes are limited to header wrapping; accessibility and device validation remain in the backlog.

The full suite includes deliberately unreachable localhost DB tests which log expected health/CRM errors. New service tests replace only the outbound transport with local outcomes, retaining the real delivery service/store and DB. HTTP booking persistence is stubbed to synthetic test storage; notification SQL runs in PGlite only. No live customer/database/calendar/mail/SMS writes were made.

Sandbox workaround, validation only (not an application dependency or production fix): ignored `validation.tmp/sandbox-node.cjs` wraps `os.userInfo`, falling back to a synthetic local username only when the sandbox throws ERR_SYSTEM_ERROR. `NODE_OPTIONS=--require ./validation.tmp/sandbox-node.cjs` propagates it into npm test subprocesses; TMP and TEMP point to repo-local `validation.tmp`. Tests run with `APP_ENV=staging` and `OUTBOUND_MODE=suppress`. Logs are in ignored `validation.tmp/final-tests.log` and `validation.tmp/frontend-build.log`. No installed dependencies were edited.

## Residual risks and phased backlog

| Phase | Existing evidence / risk | Next reviewable change |
|---|---|---|
| 1A — before release | Default/backend build unverified due sandbox; SMTP owner verification pending; new table required | Run standard CI build, review/apply additive schema in staging, verify owner SMTP login separately. |
| 1B — lifecycle notifications | Reschedule/cancel emails still use legacy sending paths. Scheduler in `server/services/schedulerService.ts` uses process-local dedup, is started in server/index.ts, and follows up on yesterday's active appointments rather than verified completed jobs | Extend durable keys to event kind plus booking revision. Require verified completion and consent policy for review/referral followups. Add DB-backed dedup and explicit human approval; no new automatic campaigns. |
| 1C — reliability hardening | SMTP has no exactly-once delivery; a saved booking may precede row initialization if the process crashes; receipts remain synchronous | Keep uncertain attempts blocked. Add transactional outbox initialization tied to booking insert and bounded background processing, with durable event versions and status-write fault tests. Coordinate retries with concurrent reschedules/cancels; the current hash check is not a cross-operation booking lock. Paginate status reads as volume grows. |
| 2 — authenticated calendar | Legacy googleCalendarService forces mock, imports googleapis outside current dependencies and is excluded from typecheck. No runtime reference found in current server route registration. Calendar draft links are manual, ICS UIDs currently include Date.now | Implement the separately documented server-only adapter, test mocked transport, make stable download identities, owner-authorized reconciliation and explicit adoption/exclusion of manual event #22. No live integration or backfill implemented in this slice. |
| 3 — payments and command center | Current booking cards correctly label estimates. JobOS already has invoices, payments, receipts, profitability and intelligence | Add a read model from existing JobOS payment records joined through canonical jobs/bookings, excluding synthetic/voided data and distinguishing recorded, provider-settled, refunded and estimated amounts. Do not add a second payment ledger or infer collection from job completion. |
| 3 — lead followups | CRM already stores opt-ins, opt-outs and latest SMS state; dashboard has manual call/text links | Owner-reviewed task queue within CRM/JobOS with durable unique followup keys, consent and opt-out checks, visible attempts; never automatic duplicate sends. |
| 3 — availability | Existing route uses Atlanta time, two-hour same-day lead time, exact-slot DB advisory locks. No persisted same-day override/capacity controls found in current route | Add owner-audited date overrides to canonical availability with expiry, overlap/duration/travel buffers and transaction-level capacity checks shared by create and reschedule. Do not publish invented slots. |
| 4 — deals | Public promotions endpoint and legacy promotions-manager exist; Muse deals draft #37 not locally available | Reconcile with Muse's branch before changing deals/config/expiration or mounting a new manager. Preserve $100 minimum per house and standard TV, $200 fireplace drywall start, +$100 feasible behind-TV outlet, >85-inch review, brick/stone photo review and deterministic travel rules. No discount work here. |
| 4 — truthful social proof | home-v2 has named static testimonials and local work images; review count is hardcoded to 22 in client/src/lib/business.ts. /review already uses ReviewCTA. Legacy followup email has a different hardcoded review destination | Owner verifies provenance, current count and image permission; standardize the approved link. Do not invent reviews, refresh counts without evidence, gate negative feedback, or incentivize reviews. |
| 4 — referrals | Existing partner/referral text links and post-job email copy; no durable referral attribution/reward ledger found in inspected paths | Start with CRM source attribution and owner-approved terms, with no automatic discount or reward. Coordinate with Muse deals work. |
| 4 — route planning | Pricing scope supports travel and multi-address costs; no live route optimizer found in inspected paths | Owner-reviewed daily sequence and manual map deep links using existing job addresses. No paid routing subscription, no unapproved customer data export, no automatic appointment changes. |
| 4 — reporting | JobOS intelligence uses quoted/collected/actual data; server/analytics.ts generates random sample analytics | Trace mounting/consumption before removing or labeling simulated analytics. Build actual reporting on JobOS and canonical bookings; exclude test records and distinguish quotes from collection. |
| 5 — conversion | PR39 same-day text entry, availability error handling, fresh feed and manual calendar drafts retained | Device/keyboard/screen-reader QA, loading budgets, quote-to-book error recovery and truthful SEO/schema audit. Atlanta remains current scope; Augusta/SC requires explicit owner confirmation, never permanent advertising by assumption. |

The current slice does not change prices, external service subscriptions, production settings, customer records, consent policy or actual availability. No deployment, push, merge or real outbound operation was performed.
