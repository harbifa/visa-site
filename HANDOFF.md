# HANDOFF — current state of the site (read this first in a new session)

Last updated: 2026-12-23. Owner: Fuad (non-technical, Arabic only — every reply to him must be fully Arabic;
English only for on-screen button names inside «» or code blocks). Full technical spec: `AGENTS.md`.
Owner-facing setup guide (Arabic): `BOOKING_SETUP.md`.

## 1. What is live in production (https://shawmekimmigration.com)

Branch `main` = `feature/consultation-booking` up to `5e22c5c` (fast-forward merged 2026-12-10), then the 2026-12-23
price/days change below, also fast-forward merged. Both branches are at the same commit.

| Commit | What |
|---|---|
| `1be5471` | Paid consultation booking (Pages Functions + D1 + Moyasar invoices + Resend) and removal of Moyasar secret keys from browser code |
| `247aa2e` | Empty commit used to redeploy Preview after adding secrets |
| `5e22c5c` | `src/components/MobileBookingBar.tsx`: fixed bottom «احجز استشارة» button on screens < lg; hidden on `/booking*` and `/payment*`; spacer so it never covers the footer |

Verified after launch: home, `/booking`, `/payment`, `/contact` return 200; `/api/booking/slots` works on the custom
domain against the production D1; production JS bundle contains **no** `sk_` key (only the public `pk_live_`);
a live booking reaches the Moyasar hosted page with 75.00 SAR (owner did not pay — he declined a paid live test to
avoid the refund delay and Moyasar fee). Office logo now shows on Moyasar's checkout (set by the owner in the
Moyasar dashboard). The owner wants Moyasar's checkout text to stay in English — do not translate invoice descriptions.

Production DB on 2026-12-23: 4 rows, all `expired` (abandoned unpaid checkouts, slots released correctly).
**No real paid booking yet.** When the owner reports the first real customer, check it:

```
npx wrangler d1 execute visa-site-db --remote --json --command "SELECT substr(id,1,8) ref,status,consultation_type,slot_date,slot_hour,amount_halalas,customer_email_sent_at IS NOT NULL cust,staff_email_sent_at IS NOT NULL staff FROM bookings ORDER BY created_at DESC LIMIT 5"
```

**Changed and deployed to `main` 2026-12-23:** prices 200 SAR (office) / 100 SAR (online); in-office days Mon, Wed, Thu only
(online stays Sat–Thu). See `functions/_lib/schedule.ts`. No migration needed.

**Also 2026-12-23:** fixed the mixed Arabic/English page for first-time visitors with an Arabic browser. The start language
(saved choice, else English) is now set in `src/config/i18n.ts` before the first render.
Owner's decision: the Contact page keeps the general working hours (Sat–Thu); only in-office *appointments* are Mon/Wed/Thu.

## 2. Cloudflare configuration (done)

- Pages project `visa-site` (git: `harbifa/visa-site`). Custom domain attached to this project.
- D1: `visa-site-db` (production, id `7cbec90f-…`) and `visa-site-db-preview` (preview, `--env preview`, id `32a273f1-…`).
  Migrations 0001 + 0002 applied to both. New schema changes → `migrations/0003_*.sql`, apply to both
  (`--remote`, and `--env preview --remote` for preview).
- `wrangler.toml` is the source of truth for non-secret vars (dashboard «Text» variables are ignored).
  Dashboard only accepts Secrets. Present as Secret in **both** Production and Preview:
  `MOYASAR_SECRET_KEY` (sk_live_ / sk_test_), `RESEND_API_KEY`, `STAFF_EMAIL` (production holds two
  comma-separated addresses chosen by the owner). Check names (never values) with
  `npx wrangler pages secret list --project-name visa-site [--env preview]`.
- Leftover harmless production Text vars: `VITE_BASE_URL`, `VITE_MOYASAR_PUBLISHABLE_KEY`, `VITE_PAYMENT_ENV`.
- Resend: domain `shawmekimmigration.com` verified (region Tokyo), records on `send.` / `rsend.` / `resend._domainkey` /
  `_dmarc`. Receiving is OFF. Root MX (Cloudflare Email Routing for `info@`) untouched — never add a root MX.

## 3. Security incident (closed)

The old production bundle contained the live Moyasar secret key via a dashboard var `VITE_MOYASAR_SECRET_KEY`.
On 2026-12-10 the owner regenerated the live and test keys and deleted `VITE_MOYASAR_SECRET_KEY` /
`VITE_MOYASAR_WEBHOOK_SECRET`. The old test key is still in git history (revoked). Never put a secret in a `VITE_*`
name or in `src/`.

## 4. Practical gotchas

- `*.pages.dev` does not open from the owner's home network (TLS handshake fails; ISP block). Test previews from
  his phone on mobile data, or fetch from outside with the Firecrawl scrape tool.
- After a production deploy shows `Active`, the custom domain keeps serving the previous build for a few minutes.
  Compare `assets/index-*.js` on the domain vs the deployment URL before concluding something failed.
- Preview deploy URLs change per commit (`<hash>.visa-site.pages.dev`); always give the owner the newest one.
- Emails are retried on the next status poll (`GET /api/booking/:id`) if they failed — no cron.
- Local dev: `.dev.vars` (gitignored, mock Moyasar on `MOYASAR_API_URL`), `npx wrangler pages dev dist`;
  `.claude/launch.json` runs plain Vite on :5179 for UI checks (not committed).
- Reviews: Codex `gpt-6.2-sol` via `codex exec` read-only; keep `AGENTS.md` current before asking for a review.

## 5. Open items / ideas (none in progress)

1. Verify the first real paid booking end-to-end (DB row `confirmed`, both emails sent) when the owner reports it.
2. Optional follow-up: move the legacy `/payment` page (in-page card form with the publishable key, receipt verified
   server-side by `/api/payment/verify`) to the same server-created invoice flow as bookings.
3. Optional: Cloudflare Turnstile / WAF rate limiting if booking spam appears.
