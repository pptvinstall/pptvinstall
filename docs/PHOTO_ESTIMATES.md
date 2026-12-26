
## Photo-first preliminary estimates

Visitors may opt in to one email addressed to their own email and enter up to
eight TVs with explicit size, location, wall type, mount, wire and removal
choices. The server recalculates the existing catalog and does not trust
client-provided prices or use photo/AI inference. Unknown scope remains pending;
the stated subtotal is explicitly partial. The owner review notice receives
the existing normalized photos and request details; the customer receives only
the itemized structured estimate, no photos or private free text. No booking,
payment, final pricing, external image analysis or SMS is triggered.

The existing IP limit and short-lived request deduplication combine with a
two-per-recipient/hour and 30-per-instance/hour delivery cap. This in-memory
guard is single-instance only and resets on deployment; durable dedupe and
delivery tracking should be considered before scaling. The checkbox attests the
recipient email is the visitor's own, but mailbox ownership is not independently
verified. Customer content is limited to deterministic catalog facts and no
personal details. Use existing guarded Gmail transport; production SMTP
delivery must be verified after deployment with an owner-approved test.
