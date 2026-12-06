# Google search and ads plan for pptvinstall.com

Last updated December 6, 2026. Nothing here spends money. Every paid step waits for the owner's yes.

## What the site now has (this PR)

- **5 service pages** under `/services/...`: TV mounting, fireplace TV mounting, outlet behind TV, TV removal and remount for moves, and smart home installs. Each one has the price, what's included, three short questions, and Get my price / Book / Call / Text buttons. They are built to be ad landing pages.
- **Google business details** on every page, pointing to one business record, plus question-and-answer details on the FAQ, service and city pages.
- **Sitemap** lists all 22 public pages. A test fails if a page is added without it.
- **Ad tracking**, off until you add account IDs (see "Turn on tracking").
- **Privacy page** at `/privacy`. Google and Meta require one before ads. Read it first; it's your promise to customers.

## Google Business Profile checklist (free, do this first)

Your profile is the biggest free source of local calls. Check each item in the Google Business Profile app:

1. Business name is exactly "Picture Perfect TV Install" (no extra keywords; Google can suspend for that).
2. Main category: the closest TV mounting or home theater installer category Google offers you. Add "Handyman" or "Home automation company" as extra categories only if they fit your real work.
3. Service area, not an address: list the areas you really cover (Atlanta, Decatur, Marietta, Alpharetta, Roswell, Lawrenceville, Sandy Springs, Buckhead, Midtown). Hide your home address.
4. Hours match the site: weekdays after 5:30 PM, weekends about 11 AM to 7 PM.
5. Website link: https://pptvinstall.com. For the booking link, use https://pptvinstall.com/booking.
6. Services list with the same prices as the site: TV mounting from $100 with your mount, fireplace from $200, outlet behind TV $100, TV removal $50 per TV ($100 visit minimum).
7. Add 10 or more real job photos, then one new photo a week.
8. Ask every finished customer for a review with https://pptvinstall.com/review, and reply to each review.
9. Don't say "licensed" or "insured" anywhere until you have insurance (see `docs/MARKETING_RULES.md`).

## Which ads to start with

| Option | Where | Starter budget | Why |
| --- | --- | --- | --- |
| A. Google Search only | People searching "TV mounting near me" | $15/day (about $450/month) | People ready to book. Recommended first. |
| B. Google Search + Meta | Search, plus Facebook/Instagram video ads of real installs | $15/day + $5/day (about $600/month) | Adds people who see your work and remember you later. |
| C. Start smaller | Google Search, a few keywords | $8/day (about $240/month) | Lowest risk while you test. |

Rough math for option A, from LocaliQ's 2025 benchmarks for handyman services (median, US campaigns from April 2024 to March 2025): about $7 a click and about $54 a lead. That's roughly 8 leads a month at $450. These are national medians, not Atlanta TV mounting numbers, so treat them as a guess until your own ads have run for 2 to 4 weeks.

Google Local Services Ads (the "Google Screened" ads that charge per lead) need a background check and business verification, and Google's rules say you can only take work you're insured for. Skip them until you have insurance.

### Google Search starter setup (option A)

- **Location:** Metro Atlanta, people in or regularly in your areas.
- **Keywords (phrase match):** "tv mounting", "tv wall mount installation", "mount tv on wall", "fireplace tv mounting", "tv installation", "hide tv wires".
- **Negative keywords:** "diy", "how to", "jobs", "hiring", "bracket", "walmart", "best buy", "repair".
- **Ad landing pages:** send each ad group to its service page (for example, fireplace keywords to `/services/fireplace-tv-mounting`).
- **Schedule:** run ads all day, since people book for later.
- **Bidding:** start with "Maximize clicks" with a $6 max bid. Once 15 or more bookings are tracked, switch to "Maximize conversions".

### Meta starter setup (option B add-on)

- 15 to 30 second vertical videos of real installs (the gallery videos already work).
- Audience: people within your service area, ages 25 to 64. Keep it broad and let Meta find people.
- Button: "Book now" to `/services/tv-mounting`.

## Turn on tracking (after you say yes and create the accounts)

You create the ad accounts yourself; account sign-ups and payment info are yours to enter. Then:

1. **Google Ads:** Goals > Conversions > New conversion action > Website. Make 3 actions: "Booking completed", "Call or text tapped", "Contact form sent". Choose "Use Google tag" and "Set up manually". Each one shows a tag ID like `AW-123456789` and a label.
2. **Meta:** Events Manager > Connect data > Web > Meta pixel. Copy the pixel ID (numbers only).
3. **Keep these off** so the privacy page stays true: Google Ads "Enhanced conversions" and Meta "Automatic advanced matching". Both can read what people type into forms.
4. Send the IDs to Claude, or add them yourself in Render > your service > Environment:

| Setting | What to paste |
| --- | --- |
| `VITE_GOOGLE_ADS_ID` | The `AW-...` tag ID |
| `VITE_GOOGLE_ADS_BOOKING_LABEL` | Label from "Booking completed" |
| `VITE_GOOGLE_ADS_CALL_LABEL` | Label from "Call or text tapped" |
| `VITE_GOOGLE_ADS_LEAD_LABEL` | Label from "Contact form sent" |
| `VITE_META_PIXEL_ID` | The pixel ID |

5. Redeploy on Render so the site rebuilds with them. These IDs are public by design; they are not passwords.

## Advanced Details

- Tracking code: `client/src/lib/ads.ts` (Google Ads and Meta), `client/src/lib/gtag.ts` (shared Google tag), `client/src/lib/analytics.ts` (sends events to both).
- Conversions: a booking counts only when the server confirms it was saved (`booking_submitted`), with the booking number as the de-duplication ID. Every `tel:` and `sms:` link on the site counts as a call/text tap. The contact form counts as a lead.
- Meta loads with `autoConfig` off so it does not read buttons or page text on its own.
- Service page content: `client/src/data/service-pages.ts`; prices come from `client/src/data/pricing-data.ts`.
- Structured data helpers: `client/src/lib/structured-data.ts`; the business record with `@id` `https://pptvinstall.com/#business` is in `client/index.html`.
- Tests: `tests/site/seo.test.ts` (sitemap, titles, price floors, banned claims, ad conversion map).
