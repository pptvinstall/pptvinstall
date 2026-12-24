# Owner rule for all product changes

Before editing, use `npm run agent:preflight` to inspect the checkout, branch, remote-main distance, and dirty state. It is read-only; use `npm run agent:preflight:fetch` only when refreshing `origin/main` is useful.

Use everyday language in screens, notifications, emails and assistant replies. Use short action labels. Tell the reader what happened, why it matters and what to do next. Keep technical information under Advanced Details. Design for iPhone first. Combine repetitive steps when that is safe. Make errors, costs and unfinished work clear. Apply this rule when changing existing features and when building new ones.

## Keep the rules separate from the plumbing

**Business rules live in their own files. Plumbing stays at the edges. Never mix them.**

- **Rules** are decisions about the business: prices, what counts as paid, which times can be booked, what a receipt says.
- **Plumbing** is everything the app is plugged into: the database, file storage, hosting, login, email, texts, calendar, card payments.

A rule takes plain data in and gives an answer back. It never reads the database, calls another service, or looks at a web request. The plumbing gets the data, asks the rule, then acts on the answer.

### When you build something new

1. Write the rule first, in its own file, with a test that needs no database or internet.
2. Then connect the page, the route and the database to it.
3. Keep one copy of each rule. If a price or a paid check already exists, use it. Don't write a second one.
4. Check logins and permissions on the server, even when the screen already hides something.

### Good examples here

- `client/src/data/tv-prices.ts`: the only place TV mounting prices are set. Read prices from it instead of typing them again.
- `shared/pricing/`: the pricing engine, tested in `tests/pricing/`.
- `shared/jobos/invoice.ts`: decides when an invoice is paid. An agreed price is not a payment.
- `shared/schedule.ts`: decides which start times fit.

Plumbing lives in `server/`, such as `server/storage.db.ts`, `server/email.ts` and `server/services/`. Database tables are in `shared/schema.ts` and `shared/jobos-schema.ts`, so those two files are plumbing too.

### Don't

- Don't rewrite working code just to follow this page. Use it for new features and let it spread.
- Don't hide a price or a paid check inside a page, a route or a database query.
