# Client environment allowlist

## Finding and evidence (2026-12-25)

Render's key-name-only inventory for the live website listed `VITE_ANTHROPIC_API_KEY`. This is not proof of the key's value, validity, or exposure. No secret value was retrieved, printed, or changed. The public source had no direct references to that name, but `client/src/lib/ads.ts` read the whole Vite environment object. Vite exposes prefixed variables on the client and whole-object access creates a future build-time risk.

Read-only audit of the then-live build (`e21a8a609a19dd804cfaf399c6bec7c418f1bba0`) followed JS asset imports from the public quote page: 59 distinct public JS assets, 0 failed fetches, 0 remaining discovered chunks, 0 literal suspect-key-name matches, 0 Anthropic token-prefix or token-like patterns. This is no confirmed exposure in the inspected public assets, not proof of all older caches/builds or other channels.

## Hardening

Read only five explicitly approved ad IDs/labels via literal property accesses. This avoids bundling unrelated variables while preserving blank-default behavior when Node tests do not supply Vite env. A source AST test rejects whole-object, computed, optional, unapproved property and aliased import-meta accesses throughout client source. New browser settings must be explicitly reviewed; credentials always belong in server-only environment variables. No Render changes or credentials were included in this PR.

## Verification

A local production build with a deliberately fake private-prefixed canary and a fake public Ads ID produced 60 JS assets: zero private canary matches, zero suspect-key-name matches, one asset containing the fake approved public Ads ID. The positive control confirms the test did not merely suppress all public config. AST test reproduced old whole-map issue before fix and passed after fix. No real keys or ad calls used.

Before any approved production deployment, review and remove the unnecessary client-prefixed secret setting from Render separately, and consider rotation if older builds, logs or other evidence indicate exposure. Do not copy secret values or deploy this draft as a substitute for credential hygiene. No environment mutation or key rotation is authorized by this change.
