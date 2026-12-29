# PPTVInstall Cloudflare compatibility prototype

This prototype only evaluates whether the Vite-built frontend can be served as
Cloudflare static assets while API requests continue to reach the existing
application backend. It does not move the Express server, database, or booking
data to Cloudflare. Render and Neon remain untouched.

The Worker serves non-API requests from `dist/public`. It forwards `/api` and
`/api/*` to `PPTV_ORIGIN` only when an HTTPS origin with no path, credentials,
query, or fragment is configured. With no origin configured, API requests fail
closed with a no-store 503 response. Upstream network failures return 502.
Cookies and application headers are preserved; hop-by-hop transport headers
are removed. Redirects are returned without automatically following them.

The Wrangler config intentionally has no route, custom domain, preview URL, or
backend origin. The user-visible deployment and release process would still
require Luna's coordination. Do not point the prototype at production before
reviewing auth cookies, CSRF/origin checks, upload sizes, streaming behavior,
and the current backend's trusted proxy configuration.

## Local verification

Build the existing frontend with `npm run build`, then run
`npx tsx --test tests/site/cloudflare-compatibility.test.ts`. A local Wrangler
preview is optional and requires Wrangler to be installed separately; this
prototype adds no dependency.
