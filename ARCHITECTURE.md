# Architecture Rule: Rules First, Plumbing at the Edges

One rule for every change in this repo, human or AI: **business rules live in their own modules. Infrastructure stays at the edges. Never mix the two.**

## What counts as business rules (the domain)
- Pricing: $100 per TV standard drywall, $100 visit minimum, fireplace from $200, behind-TV outlet +$100. TVs over 85 inches have their own set prices. `client/src/data/tv-prices.ts` is the only place TV mounting prices are set, so read them from there.
- What counts as booked, completed, paid, and owed.
- Scheduling and availability rules.
- Receipt, review, and customer message wording rules.

These already live in `shared/` (for example `shared/jobos/`) with tests. New rules go there too, as plain functions that take data in and return data out.

## What counts as plumbing (infrastructure)
- Database reads and writes, file storage, hosting (Render), calendar sync, texting/email sending, payment processing, login.

Plumbing code may call rule modules. Rule modules must never call the database, the network, or the hosting layer directly. If a rule needs data, the caller fetches it and passes it in.

## How to build a new feature
1. Write or extend the rule in `shared/` first, with a test.
2. Wire the plumbing (route, page, storage) around it.
3. If you cannot explain where the rule lives without mentioning the database or the host, stop and separate them first.

## What not to do
- Do not refactor working code just to follow this rule. Apply it to new work and let it spread.
- Do not bury a pricing or status decision inside a page component, a route handler, or a SQL query.
