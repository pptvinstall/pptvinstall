# Owner rule for all product changes

Before editing, use `npm run agent:preflight` to inspect the checkout, branch, remote-main distance, and dirty state. It is read-only; use `npm run agent:preflight:fetch` only when refreshing `origin/main` is useful.

Use everyday language in screens, notifications, emails and assistant replies. Use short action labels. Tell the reader what happened, why it matters and what to do next. Keep technical information under Advanced Details. Design for iPhone first. Combine repetitive steps when that is safe. Make errors, costs and unfinished work clear. Apply this rule when changing existing features and when building new ones.

## Keep the rules separate from the plumbing

Read `ARCHITECTURE.md` before you build or change a feature. In short: business rules live in their own files, plumbing (database, storage, login, email) stays at the edges, and the two never mix. Use it for new work, and don't rewrite working code just to follow it.
