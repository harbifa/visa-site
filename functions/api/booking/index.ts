// POST /api/booking — hold a slot and create a Moyasar invoice for it.
// Body: { type: 'office'|'online', date: 'YYYY-MM-DD', hour: number, name, email, phone, notes?, lang: 'ar'|'en',
//         previousBookingId? (the checkout this browser opened before, if any) }
// The price is decided here on the server; the client never sends an amount.
import { paymentKeyProblem, type Env } from '../../_lib/env';
import { errorJson, isUuid, json, readJsonBody, siteOrigin } from '../../_lib/http';
import { PRICES_HALALAS, isBookableSlot, isConsultationType, isSlotHour, isValidDateString } from '../../_lib/schedule';
import {
  HOLD_MINUTES,
  INVOICE_TTL_MINUTES,
  getBooking,
  isUniqueViolation,
  reconcileStaleHolds,
  releaseHold,
  syncBookingWithMoyasar,
  type BookingRow,
} from '../../_lib/booking';
import { cancelInvoice, createInvoice, fetchInvoice, moyasarConf } from '../../_lib/moyasar';

const MAX_ACTIVE_HOLDS_PER_IP = 3;
const MAX_BOOKINGS_PER_IP_PER_HOUR = 10; // also caps invoice creation per IP

// Strip control characters (keeps newlines only where allowed).
const clean = (v: unknown, max: number, allowNewlines = false): string | null => {
  if (typeof v !== 'string') return null;
  let out = '';
  for (const ch of v) {
    const code = ch.codePointAt(0) ?? 0;
    if ((code < 32 || code === 127) && !(allowNewlines && ch === '\n')) continue;
    out += ch;
  }
  const s = out.trim();
  return s.length > max ? null : s;
};

const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;

export const onRequestPost: PagesFunction<Env> = async ({ request, env, waitUntil }) => {
  const body = (await readJsonBody(request)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object') return errorJson('invalid_body', 400);

  const type = body.type;
  const date = body.date;
  const hour = body.hour;
  const lang = body.lang === 'ar' ? 'ar' : 'en';
  const name = clean(body.name, 100);
  const email = clean(body.email, 254)?.toLowerCase() ?? null;
  const phoneRaw = clean(body.phone, 30);
  const notes = body.notes === undefined || body.notes === null || body.notes === '' ? '' : clean(body.notes, 1000, true);

  if (!isConsultationType(type)) return errorJson('invalid_type', 400);
  if (!isValidDateString(date) || !isSlotHour(hour)) return errorJson('invalid_slot', 400);
  if (!name || name.length < 2) return errorJson('invalid_name', 400);
  if (!email || !EMAIL_RE.test(email)) return errorJson('invalid_email', 400);
  // Arabic-Indic (٠-٩) and Eastern Arabic-Indic (۰-۹) digits are accepted and stored as 0-9.
  const phone = phoneRaw
    ? phoneRaw
        .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
        .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
        .replace(/[\s\-()]/g, '')
    : '';
  if (!/^\+?\d{8,15}$/.test(phone)) return errorJson('invalid_phone', 400);
  if (notes === null) return errorJson('invalid_notes', 400);

  const now = Date.now();
  if (!isBookableSlot(date, hour, type, now)) return errorJson('slot_unavailable', 409);
  const keyProblem = paymentKeyProblem(env);
  if (keyProblem) {
    console.error('[booking] payments disabled: PAYMENT_MODE / Moyasar key / email settings do not match DEPLOY_ENV');
    return errorJson(keyProblem, 503);
  }

  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const origin = siteOrigin(env, request);
  const conf = moyasarConf(env);

  // Free slots whose holds are over AND whose invoices Moyasar confirms are unpayable. Runs in the
  // background: those slots are already shown as unavailable, so this request never waits for it.
  waitUntil(reconcileStaleHolds(env, waitUntil, now).catch((e) => console.error('[booking] reconcile failed', e)));

  // The customer's unfinished checkout(s): same email AND IP (so nobody can touch someone else's
  // hold), plus the booking the browser says it came from (survives an IP change; still bound to
  // the same email). A unique index allows at most one pending row per email+IP.
  const previousId = typeof body.previousBookingId === 'string' && isUuid(body.previousBookingId) ? body.previousBookingId : null;
  if (previousId) {
    const prev = await env.DB.prepare('SELECT * FROM bookings WHERE id = ? AND customer_email = ?')
      .bind(previousId, email)
      .first<BookingRow>();
    if (prev && prev.status !== 'pending') {
      // A callback or the reconcile pass may already have confirmed it: never open a second checkout.
      const synced = await syncBookingWithMoyasar(env, waitUntil, prev).catch(() => prev);
      if (synced.status === 'confirmed' || synced.status === 'paid_conflict') {
        return json({ ok: false, error: 'already_paid', bookingId: synced.id }, 409);
      }
    }
  }
  const { results: ownHolds } = await env.DB.prepare(
    `SELECT * FROM bookings WHERE status = 'pending' AND customer_email = ? AND (client_ip = ? OR id = ?)`,
  )
    .bind(email, ip, previousId)
    .all<BookingRow>();
  // Resolve every other unfinished checkout before an identical one may be reused.
  const isSame = (b: BookingRow) => b.slot_date === date && b.slot_hour === hour && b.consultation_type === type &&
    b.amount_halalas === PRICES_HALALAS[type]; // after a price change the old invoice is replaced, not reused
  ownHolds.sort((a, b) => Number(isSame(a)) - Number(isSame(b)));
  for (const old of ownHolds) {
    const sameChoice = isSame(old);
    const invoiceFresh = old.created_at + (INVOICE_TTL_MINUTES - 2) * 60_000 > now;
    if (sameChoice && old.invoice_id && invoiceFresh) {
      // Identical retry: reuse the existing invoice instead of creating a second payable one.
      try {
        const inv = await fetchInvoice(conf, old.invoice_id);
        if (inv.status === 'initiated') {
          // Re-check right before handing the link out: still the same pending checkout, and the
          // remembered previous checkout was not paid meanwhile.
          const [cur, prev] = await Promise.all([
            getBooking(env, old.id),
            previousId && previousId !== old.id ? getBooking(env, previousId) : Promise.resolve(null),
          ]);
          if (prev && prev.customer_email === email && (prev.status === 'confirmed' || prev.status === 'paid_conflict')) {
            return json({ ok: false, error: 'already_paid', bookingId: prev.id }, 409);
          }
          if (cur?.status !== 'pending' || cur.invoice_id !== inv.id) {
            return json({ ok: false, error: 'checkout_in_progress', bookingId: old.id }, 409);
          }
          return json({ ok: true, bookingId: old.id, paymentUrl: inv.url, holdMinutes: INVOICE_TTL_MINUTES, reused: true }, 200);
        }
        if (inv.status === 'paid') {
          await syncBookingWithMoyasar(env, waitUntil, old);
          return json({ ok: true, bookingId: old.id, paymentUrl: `${origin}/booking/confirmation?booking=${old.id}` }, 200);
        }
      } catch {
        return json({ ok: false, error: 'checkout_in_progress', bookingId: old.id }, 409);
      }
    }
    // Different choice: cancel the old invoice at Moyasar first; continue only once it is unpayable.
    const released = await releaseHold(env, waitUntil, old, 'cancelled');
    if (!released) {
      const fresh = await getBooking(env, old.id);
      if (fresh?.status === 'confirmed' || fresh?.status === 'paid_conflict') {
        return json({ ok: false, error: 'already_paid', bookingId: old.id }, 409);
      }
      // Outcome unknown (Moyasar unreachable, invoice still being created, on_hold…): the old
      // invoice might still be paid, so do NOT open a second checkout. The customer can resume it.
      return json({ ok: false, error: 'checkout_in_progress', bookingId: old.id }, 409);
    }
  }

  const id = crypto.randomUUID();
  const amount = PRICES_HALALAS[type];
  try {
    // Anti-hoarding / anti-spam limits are checked inside the same INSERT statement, so concurrent
    // requests cannot all pass a separate count (D1 runs each statement atomically).
    const res = await env.DB.prepare(
      `INSERT INTO bookings (id, consultation_type, slot_date, slot_hour, amount_halalas, currency,
         customer_name, customer_email, customer_phone, notes, lang, status, client_ip, created_at, hold_expires_at)
       SELECT ?, ?, ?, ?, ?, 'SAR', ?, ?, ?, ?, ?, 'pending', ?, ?, ?
       WHERE (SELECT COUNT(*) FROM bookings WHERE status = 'pending' AND client_ip = ?) < ?
         AND (SELECT COUNT(*) FROM bookings WHERE client_ip = ? AND created_at > ?) < ?
         AND NOT EXISTS (SELECT 1 FROM bookings WHERE id = ? AND customer_email = ? AND status IN ('confirmed', 'paid_conflict'))`,
    )
      .bind(
        id, type, date, hour, amount, name, email, phone, notes || null, lang, ip, now, now + HOLD_MINUTES * 60_000,
        ip, MAX_ACTIVE_HOLDS_PER_IP,
        ip, now - 3_600_000, MAX_BOOKINGS_PER_IP_PER_HOUR,
        previousId, email,
      )
      .run();
    if (res.meta.changes !== 1) {
      // The previous checkout got paid while this request was running (callback / reconcile)?
      const prev = previousId ? await getBooking(env, previousId) : null;
      if (prev && prev.customer_email === email && (prev.status === 'confirmed' || prev.status === 'paid_conflict')) {
        return json({ ok: false, error: 'already_paid', bookingId: prev.id }, 409);
      }
      return errorJson('too_many_pending', 429);
    }
  } catch (err) {
    if (isUniqueViolation(err)) {
      // Either the slot is taken, or a concurrent request from the same customer won the race.
      if (err instanceof Error && /customer_email/i.test(err.message)) return errorJson('checkout_in_progress', 409);
      return errorJson('slot_taken', 409);
    }
    throw err;
  }

  const hh = String(hour).padStart(2, '0');
  const ref = id.slice(0, 8).toUpperCase();
  const description =
    type === 'office'
      ? `In-office consultation (1h) — ${date} ${hh}:00 Makkah time — Ref ${ref}`
      : `Online consultation (1h) — ${date} ${hh}:00 Makkah time — Ref ${ref}`;

  let invoiceId: string | null = null;
  try {
    const invoice = await createInvoice(conf, {
      amount,
      currency: 'SAR',
      description,
      callback_url: `${origin}/api/booking/moyasar-callback`,
      success_url: `${origin}/booking/confirmation?booking=${id}`,
      back_url: `${origin}/booking?resume=${id}`,
      expired_at: new Date(now + INVOICE_TTL_MINUTES * 60_000).toISOString(),
      // Lets the callback link the invoice to this booking even if our own write of invoice_id failed.
      metadata: { booking_id: id },
    });
    invoiceId = invoice.id;
    // Always record the invoice on the booking first, whatever its status, so callbacks and the
    // reconcile pass can still find it. Then hand out the checkout URL only if the hold is still ours.
    await env.DB.prepare('UPDATE bookings SET invoice_id = ? WHERE id = ? AND invoice_id IS NULL').bind(invoice.id, id).run();
    const row = await getBooking(env, id);
    if (row?.status !== 'pending' || row.invoice_id !== invoice.id) {
      // The hold was lost meanwhile. Make the invoice unpayable; if that fails it is still linked to
      // this booking, so a payment would be detected and handled as paid_conflict.
      await cancelInvoice(conf, invoice.id).catch(() => undefined);
      return errorJson('slot_unavailable', 409);
    }
    return json({ ok: true, bookingId: id, paymentUrl: invoice.url, holdMinutes: INVOICE_TTL_MINUTES }, 201);
  } catch (err) {
    console.error('[booking] invoice creation failed', id, err instanceof Error ? err.message : err);
    if (invoiceId) {
      const canceled = await cancelInvoice(conf, invoiceId).then(() => true, () => false);
      // If the invoice could not be cancelled it stays linked and pending; reconcile resolves it later.
      if (!canceled) return errorJson('payment_unavailable', 502);
    }
    await env.DB.prepare("UPDATE bookings SET status = 'failed' WHERE id = ? AND status = 'pending'").bind(id).run();
    return errorJson('payment_unavailable', 502);
  }
};
