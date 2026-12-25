# Owner rule for all product changes

Before editing, use `npm run agent:preflight` to inspect the checkout, branch, remote-main distance, and dirty state. It is read-only; use `npm run agent:preflight:fetch` only when refreshing `origin/main` is useful.

Use everyday language in screens, notifications, emails and assistant replies. Use short action labels. Tell the reader what happened, why it matters and what to do next. Keep technical information under Advanced Details. Design for iPhone first. Combine repetitive steps when that is safe. Make errors, costs and unfinished work clear. Apply this rule when changing existing features and when building new ones.

## Architecture guardrail for all new or changed features

- Keep business decisions and invariants in small, named, testable domain modules. Use the application's existing language and module layout; do not introduce a framework or a new layer just to satisfy this rule.
- Application use cases orchestrate those rules and explicit dependencies. Keep HTTP handlers, UI components, database queries, file storage, authentication providers, SMS, and other external services at the edges. Pass plain data into domain rules; do not import provider clients, request/response objects, or environment bindings into them. Inject time or other nondeterministic inputs when relevant.
- Maintain one authoritative implementation of pricing, payment state, eligibility, permissions, and state transitions. UI estimates and previews must not become independent authorities. Enforce authentication and authorization on the server for every protected operation, and preserve database constraints, transactions, idempotency and audit records.
- Test new or changed rules without external services, including failure, boundary, and unauthorized cases. Add integration tests for adapter behavior and the affected use case; run the repository's existing verification commands before merge.
- Apply incrementally. Reuse well-tested existing modules, extract only when it serves the feature or fixes a demonstrated problem, and keep behavior compatible. Do not perform broad rewrites, migrations, dependency swaps, or unrelated refactors for architectural purity.

### PPTVInstall examples
- Keep the authoritative quote and payment rules in existing shared/business modules (including `shared/jobos/ownerDay.ts` where appropriate). An agreed price is not collected money; only recorded payments count. Keep receipt eligibility and review/consent rules separate from SMS delivery, and never bypass the existing owner approval and opt-out controls.
- Calendar, provider, database and messaging adapters should supply data and execute approved effects. Use the same rules for website booking, My Day, and manually entered jobs; preserve duplicate prevention and existing payment history.
