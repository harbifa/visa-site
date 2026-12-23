# AGENTS.md — Project knowledge for reviewers (Codex / any agent)

This file is the single source of truth about this repository for an AI reviewer.
Read it fully before reviewing. The owner is non-technical and speaks Arabic; your
review output goes to another agent (Claude) who will apply fixes.

**Status (2026-12-23): the booking feature is LIVE in production since 2026-12-10** (`main` = `feature/consultation-booking`).
Current operational state, configuration and open items are in `HANDOFF.md`.

## 1. What this project is

Marketing + services website for **Alshawamekh (Shawamek) Visa Immigration**, an
immigration/visa consultancy office in Makkah, Saudi Arabia.
Production domain: `https://shawmekimmigration.com`. Hosted on **Cloudflare Pages**
(git-connected to `github.com/harbifa/visa-site`, branch `main`).

- Bilingual: English + Arabic (RTL). Default language for first visit is English.
- Originally scaffolded with Bolt (`.bolt/`), template `bolt-vite-react-ts`.

## 2. Stack

| Layer | Tech |
|---|---|
| Frontend | React 18 + TypeScript + Vite 5, Tailwind 3 (+ `tailwindcss-rtl`), `lucide-react` icons |
| Routing | `react-router-dom` v6 (`BrowserRouter`), routes in `src/App.tsx` |
| i18n | `i18next` + `react-i18next`. Start language = saved `preferredLanguage`, else English, set in `init` before the first render (no browser detection). Resources are **inline** in `src/config/i18n.ts` (~80 KB). `src/locales/*.json` are NOT used (dead). The booking feature keeps its EN/AR strings in `src/pages/booking/content.ts` (same local-content-object pattern as `Contact.tsx`). |
| Email (legacy forms) | EmailJS from the browser (`src/config/emailjs.ts`) — used by the Home assessment form and Contact form. |
| Payments | Moyasar (Saudi gateway). Amounts in halalas (1 SAR = 100). |
| Backend (NEW) | Cloudflare Pages Functions in `functions/` (Workers runtime), Cloudflare D1 (SQLite) bound as `DB`. |
| Transactional email (NEW) | Resend HTTP API, called only from Pages Functions. |
| PDF receipt | `jspdf` in the browser (`src/utils/pdfReceipt.ts`). |

Language handling is mixed: some pages use `t()`, others branch on `i18n.language === 'ar'`
inline. `src/hooks/useLanguage.ts` sets `<html dir/lang>`.

## 3. Repository map

```
functions/                 Cloudflare Pages Functions (server code, Workers runtime)
  _lib/                    shared server helpers (not routed: leading underscore)
  api/booking/...          booking endpoints
  api/payment/verify.ts    server-side verification for the generic /payment flow
migrations/                D1 SQL migrations (apply with wrangler d1 migrations apply). 0001 initial schema, 0002 checkout
                           guards (one pending per email+IP, next_check_at). BOTH applied to production and preview D1 (2026-12-09); add 0003+ for changes.
src/
  App.tsx                  all routes
  components/              Header, Footer, LanguageSwitcher, MobileBookingBar (fixed bottom booking button < lg)
  config/i18n.ts           inline translations
  config/payment.ts        public (publishable-key only) Moyasar config for the browser
  config/emailjs.ts        EmailJS ids (public by design)
  pages/                   one file per route; Booking.tsx + BookingConfirmation.tsx = new feature
  pages/booking/content.ts EN/AR strings + date/time formatters for the booking feature
  utils/pdfReceipt.ts      receipt PDF
wrangler.toml              Pages + D1 binding config
.dev.vars.example          template for local secrets (real file .dev.vars is gitignored)
BOOKING_SETUP.md           owner-facing setup steps (Arabic)
HANDOFF.md                 current live state, config, gotchas, open items (read first in a new session)
```

The many `*.md` files in the root (MOYASAR_*, PAYMENT_*, etc.) are old notes from earlier
iterations; several are outdated. Do not treat them as spec.

## 4. NEW FEATURE: paid consultation booking (the thing under review)

### Business rules (from the owner — authoritative)
- Customer books a **1-hour consultation**.
- Two types: **in office (حضوري) = 200 SAR**, **online = 100 SAR** (owner's change, 2026-12-23; before: 115 / 75). Prices are VAT-inclusive (15%).
- Working days: **online: Saturday → Thursday** (Friday closed); **in office: Monday, Wednesday, Thursday only**
  (owner's change, 2026-12-23). Single source: `WORKING_WEEKDAYS` in `functions/_lib/schedule.ts`; the server enforces it on
  `POST /api/booking` and sends it to the page as `weekdays` in the slots response.
- Working hours (Asia/Riyadh, UTC+3, no DST): morning **09:00–12:00**, evening **17:00–22:00**.
  → slot start hours: `9, 10, 11, 17, 18, 19, 20, 21` (8 slots/day).
- **One customer per slot** regardless of type (single consultant).
- Flow: choose type → choose date + time → enter details → pay → booking confirmed → emails.
- After confirmation, emails go to: the **customer** and a **staff email** (address decided
  later by the owner → must be configurable via env var `STAFF_EMAIL`, no code change).
- Online consultations: the meeting link is sent **manually by staff**; the customer email
  just says the link will be sent before the appointment.

### Architecture
1. `GET /api/booking/slots?from=YYYY-MM-DD&days=N` → first reconciles stale holds with Moyasar (below), then
   returns available hours per date (Riyadh time; hides past hours, days closed for both types, and every `pending`/`confirmed` slot; the page
   filters the days further by the chosen type using `weekdays`).
2. `POST /api/booking` → validates input, reconciles stale holds, then handles the customer's unfinished checkout:
   pending rows with the same email AND IP, plus the `previousBookingId` the browser remembers (localStorage, bound to
   the same email). If that previous booking is already `confirmed`/`paid_conflict` → `409 already_paid`.
   An identical retry (same date/hour/type, invoice still fresh, `initiated`) **reuses the existing invoice**.
   A different choice first **cancels the old invoice at Moyasar** and continues only if it is now unpayable; if it
   turns out paid → `already_paid`; if the outcome is unknown (Moyasar down, invoice still being created, on_hold)
   → `409 checkout_in_progress` and **no second checkout is opened**. A unique partial index
   `(customer_email, client_ip) WHERE status='pending'` makes concurrent requests from one customer atomic (the
   loser gets `checkout_in_progress`). Then it inserts a `pending` hold (unique partial index on
   `(slot_date, slot_hour)` for `pending`/`confirmed`; per-IP limits — 3 active holds, 10 bookings/hour — inside the
   same INSERT…SELECT…WHERE), creates a Moyasar **Invoice** with the **server-defined price** (`back_url` =
   `/booking?resume=<id>`), **always records `invoice_id` on the row first**, and returns the hosted URL only if the
   row is still `pending` with that invoice (otherwise it cancels the invoice; the link stays for callbacks).
   `POST /api/booking/resume {bookingId}` returns the still-payable checkout URL (or the paid state) so the booking page
   can show a "continue payment / choose another time" banner after Moyasar's Back link.
3. Customer pays on Moyasar's hosted page (no card data touches our site).
4. **A hold is never released just because time passed.** `releaseHold` frees a slot only after Moyasar says the
   invoice is unpayable (`canceled/expired/failed/voided`), cancelling still-`initiated` invoices first. If the
   invoice is paid → confirm instead. If Moyasar is unreachable → keep holding (outcome unknown). The release UPDATE
   is guarded on the exact `invoice_id` that was checked (`invoice_id IS ?`). Reconcile: batch of 5, 10 s budget,
   every Moyasar call has an 8 s timeout, unresolved rows are backed off 5 min via `next_check_at`.
5. Confirmation happens ONLY after the server re-fetches the invoice with the secret key and checks
   `status === 'paid'` + amount + currency + id. Triggers: success redirect page polling `GET /api/booking/:id`,
   the invoice `callback_url` (`POST /api/booking/moyasar-callback`, body untrusted), and the reconcile pass.
6. Confirmation is a conditional UPDATE (idempotent). If the slot is held/confirmed for someone else, **or the
   payment is discovered after the appointment start**, the booking becomes `paid_conflict` → staff alert email.
7. Emails: per-recipient sent columns, 2-minute claim (`email_attempt_at`), independent attempts per recipient
   with a 10 s timeout, and Resend `Idempotency-Key` per booking+kind+recipient.
8. Environments: Production (branch `main`) and Preview (other branches) use **separate D1 databases**
   (`wrangler.toml` `[env.preview]`). `paymentKeyProblem(env, {requireEmail})` is bound to the Pages
   environment via `DEPLOY_ENV` set in `wrangler.toml` (`[vars]` production, `[env.preview.vars]` preview; `.dev.vars`
   sets `local`), so the custom domain and the `<project>.pages.dev` alias behave the same. production requires
   `PAYMENT_MODE=live` + `sk_live_` key (+ `RESEND_API_KEY`/`EMAIL_FROM`/`STAFF_EMAIL` for bookings; the legacy
   receipt verifier passes `requireEmail:false`); preview/local require `PAYMENT_MODE=test` + `sk_test_`; anything
   else (incl. missing DEPLOY_ENV) refuses payments.

### Secrets / env (Cloudflare Pages → Settings → Variables and Secrets; local: `.dev.vars`)
Because `wrangler.toml` exists it is the source of truth: dashboard "Text" variables do NOT apply. Non-secret values
(`DEPLOY_ENV`, `PAYMENT_MODE`, `SITE_URL`, `EMAIL_FROM`) are in `wrangler.toml` `[vars]` / `[env.preview.vars]`; only
Secrets (`MOYASAR_SECRET_KEY`, `RESEND_API_KEY`, `STAFF_EMAIL`) are set in the dashboard. The legacy `/payment` VITE_* values are derived in `vite.config.ts` from `CF_PAGES_BRANCH` at build time (publishable key only).
- `MOYASAR_SECRET_KEY` (secret, server only — NEVER `VITE_*`)
- `PAYMENT_MODE` = `live` (Production) / `test` (Preview, local) — required, must match the key prefix and DEPLOY_ENV
- `DEPLOY_ENV` — set by `wrangler.toml` (not a dashboard variable); `local` in `.dev.vars`
- `RESEND_API_KEY` (secret), `EMAIL_FROM` (e.g. `Shawamek <booking@shawmekimmigration.com>`)
- `STAFF_EMAIL` (comma-separated allowed)
- `SITE_URL` (e.g. `https://shawmekimmigration.com`) used to build redirect URLs
- `MOYASAR_API_URL` (optional) overrides the Moyasar API base — ONLY for local testing against a mock; must be unset in production
- Anything prefixed `VITE_` is bundled into public JS. Only publishable keys may be `VITE_`.

## 5. Security fixes included in this change
- Removed Moyasar **secret** key from all browser code (`src/config/payment.ts`,
  deleted unused `src/api/create-payment.ts`, `src/utils/moyasar.ts`, `src/utils/webhook.ts`).
- Removed `console.log` of the Moyasar key in `App.tsx`.
- `/payment/callback` (generic payment page) no longer trusts `?status=paid&amount=...` from the
  URL: it calls `GET /api/payment/verify?id=` which fetches the payment from Moyasar server-side.
- Known remaining risk: the old **test** secret key is in git history → owner should rotate it.

### Accepted risks / out of scope (decided, do not re-report unless you find a concrete exploit)
- Email retries run only on later status polls / Moyasar callbacks (Pages has no cron). Duplicates are prevented by
  per-recipient columns + a 2-min claim + Resend `Idempotency-Key`.
- `/api/payment/verify` returns the payer's name for their own receipt; the lookup key is Moyasar's random UUID payment id.
- Legacy `/payment` page (pre-existing, not part of the booking feature) still collects card data in-page with the
  publishable key and its receipt is not bound to a server-side order. Planned follow-up: move it to the same
  server-created invoice flow as bookings. The verifier uses the captured amount for `captured` payments.
- No customer accounts: per-customer limits rely on email+IP; distributed abuse would need Cloudflare Turnstile /
  WAF rate limiting (owner-side configuration, planned if abuse appears).
- Checkout ownership = same email + same public IP (or the booking UUID the browser holds). Two people sharing an
  email address AND a public IP (e.g. one household) are treated as one customer: one can resume/replace the other's
  unpaid checkout. Resume only returns a link to pay that booking. No customer accounts / email verification by design.
- A persistently `on_hold` invoice keeps its slot and blocks that customer's replacement checkout (they get
  `checkout_in_progress` with a WhatsApp hint); staff resolve these manually. Rare.
- Local testing uses `MOYASAR_API_URL` pointing at a mock (only honoured for localhost).

## 6. How to run / check
```
npm install
npm run build                     # vite build → dist/
npx tsc --noEmit -p tsconfig.app.json
npx tsc --noEmit -p functions/tsconfig.json
npx wrangler d1 migrations apply visa-site-db --local
npx wrangler pages dev dist       # serves dist + functions on :8788 (needs .dev.vars)
```

Verified locally, fourth pass (after Sol round 3): reconcile now runs in `waitUntil` (slots/POST never wait for it);
the predecessor-paid check is inside the atomic INSERT (`NOT EXISTS … id = previousBookingId AND status IN
(confirmed, paid_conflict)`); other unfinished rows are resolved before an identical one is reused; invoices carry
`metadata.booking_id` and the callback re-links an unlinked invoice only when the body names a real booking with no
invoice and Moyasar's own invoice carries that booking id (502 on transient failure) — tested; reconcile claims each row
(`next_check_at`) before contacting Moyasar so overlapping sweeps don't double-check; reuse re-checks the row and the
remembered predecessor right before returning the link; the INSERT predecessor guard is email-scoped;
`refunded` counts as unpayable — tested; Arabic-Indic phone digits normalised — tested; staff `skipped` is no longer
recorded as delivered; confirmation copy uses `emailSent`; host-bound payment rule (10 unit cases); Booking.tsx tracks
`activeCheckoutId` separately and ignores stale resume responses. All earlier e2e cases pass.
Verified locally, third pass (after Sol round 2): Moyasar down during a changed retry → `checkout_in_progress`, no new
invoice; two concurrent requests from one customer → one 201 + one `checkout_in_progress`, one pending row; old checkout
confirmed by reconcile + retry with `previousBookingId` → `already_paid`; `back_url` carries `resume=`; resume endpoint
returns the payable URL (404 for unknown id) and the banner renders; 6 stuck `on_hold` holds do not starve an expired
one (released on the 2nd sweep); `PAYMENT_MODE` rule (7 unit cases); all earlier e2e cases still pass.
Verified locally (against a Moyasar mock, 2026-12-08; second pass after GPT-6.2-Sol review): identical retry reuses
the invoice; changed retry cancels the old invoice first; stale unpaid hold is cancelled+expired on reconcile; stale
PAID hold is confirmed not released; payment after appointment start → paid_conflict; underpaid stays pending;
already-paid earlier checkout → `already_paid`; >10 KB body rejected. Earlier pass: slot listing (Friday empty, past hours hidden),
slot conflict → 409, price ignores client `amount`, forged callback does not confirm, underpaid invoice
does not confirm, concurrent callback + status polls confirm once and send emails once, own-hold release
on retry, per-IP hold limit (now atomic inside the INSERT), `/api/payment/verify`, email retry: per-recipient
delivery columns + 2-minute claim (`email_attempt_at`) — polls within 2 min do not resend, an expired claim retries once,
public booking view no longer exposes the customer name, `MOYASAR_API_URL` honoured only for localhost. NOT verified: real Moyasar sandbox (the old test key
in git is revoked) and real Resend delivery (no key yet).

## 7. Review checklist (what to focus on)
1. **Payment integrity**: can a user get a `confirmed` booking or a "paid" receipt without paying,
   with a lower price, or by replaying someone else's invoice/payment id?
2. **Double booking / races**: two users, same slot; hold expiry; payment after expiry.
3. **Time logic**: Riyadh timezone, open weekdays per consultation type, exact slot hours, past hours hidden,
   date range limits, DST-free assumptions.
4. **Secrets**: nothing secret in `src/` or `VITE_*`; no secret in logs/responses.
5. **Input validation / injection**: SQL is parameterized; email HTML escapes user input;
   header injection in email fields; length limits.
6. **Abuse**: slot-hoarding by spamming pending bookings (per-IP/email limits).
7. **Idempotency**: emails exactly once; callback + redirect racing.
8. **Workers runtime correctness**: no Node-only APIs; `waitUntil` usage; D1 API usage.
9. **UX/i18n**: Arabic RTL correctness, all strings translated, accessible form labels,
   mobile layout.
10. Breakage of existing pages/routes.

Report findings as: severity (critical/high/medium/low), file:line, problem, concrete fix.
Do not report pure style nits unless they hide a bug.
