import type { Env } from './env';
import { cancelInvoice, fetchInvoice, moyasarConf, type MoyasarInvoice } from './moyasar';
import { sendCustomerEmail, sendStaffEmail } from './email';
import { slotStartMs } from './schedule';

export type BookingStatus = 'pending' | 'confirmed' | 'expired' | 'failed' | 'cancelled' | 'paid_conflict';

export interface BookingRow {
  id: string;
  consultation_type: 'office' | 'online';
  slot_date: string;
  slot_hour: number;
  amount_halalas: number;
  currency: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  notes: string | null;
  lang: 'ar' | 'en';
  status: BookingStatus;
  invoice_id: string | null;
  payment_id: string | null;
  client_ip: string | null;
  created_at: number;
  hold_expires_at: number;
  confirmed_at: number | null;
  email_attempt_at: number | null;
  customer_email_sent_at: number | null;
  staff_email_sent_at: number | null;
  emails_sent_at: number | null;
  next_check_at: number | null;
}

type WaitUntil = (p: Promise<unknown>) => void;

/** A pending hold lasts at least this long. The Moyasar invoice expires earlier (INVOICE_TTL).
 *  A hold is never released just because time passed: it is released only after Moyasar
 *  confirms its invoice is unpaid and unpayable (see releaseHold). */
export const HOLD_MINUTES = 30;
export const INVOICE_TTL_MINUTES = 15;
/** A delivery claim older than this may be retried by the next status check / callback. */
export const EMAIL_RETRY_MS = 2 * 60_000;
/** Max stale holds reconciled with Moyasar per request, and the time budget for one sweep. */
const RECONCILE_BATCH = 5;
const RECONCILE_BUDGET_MS = 10_000;
/** An unresolved stale hold (Moyasar unreachable / invoice on_hold) is re-checked after this. */
const RECONCILE_BACKOFF_MS = 5 * 60_000;

export const isUniqueViolation = (err: unknown) => err instanceof Error && /UNIQUE constraint failed/i.test(err.message);

export const getBooking = (env: Env, id: string) =>
  env.DB.prepare('SELECT * FROM bookings WHERE id = ?').bind(id).first<BookingRow>();

export const getBookingByInvoice = (env: Env, invoiceId: string) =>
  env.DB.prepare('SELECT * FROM bookings WHERE invoice_id = ?').bind(invoiceId).first<BookingRow>();

const isInvoicePaidFor = (invoice: MoyasarInvoice, b: BookingRow) =>
  invoice.id === b.invoice_id &&
  invoice.status === 'paid' &&
  invoice.amount === b.amount_halalas &&
  invoice.currency?.toUpperCase() === b.currency.toUpperCase();

/** Invoice states in which no further payment can happen. */
// `refunded` on a still-pending booking: the money went back, so the slot can be freed.
const UNPAYABLE = new Set(['canceled', 'expired', 'failed', 'voided', 'refunded']);

/**
 * Confirm a booking whose invoice Moyasar reports as paid. Safe to call many times /
 * concurrently: the status transition is a conditional UPDATE and only its winner sends emails.
 * A paid booking becomes `paid_conflict` (staff must reschedule/refund) when its slot was meanwhile
 * taken, or when the payment is only discovered after the appointment start time.
 */
const confirmPaid = async (env: Env, waitUntil: WaitUntil, booking: BookingRow, invoice: MoyasarInvoice) => {
  const paymentId = invoice.payments?.find((p) => p.status === 'paid')?.id ?? null;
  const now = Date.now();
  const late = slotStartMs(booking.slot_date, booking.slot_hour) <= now;

  let transitioned = false;
  if (!late) {
    try {
      const res = await env.DB.prepare(
        `UPDATE bookings SET status = 'confirmed', payment_id = ?, confirmed_at = ?
         WHERE id = ? AND status IN ('pending', 'expired', 'cancelled', 'failed')`,
      )
        .bind(paymentId, now, booking.id)
        .run();
      transitioned = res.meta.changes === 1;
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
    }
  }
  if (!transitioned) {
    // late payment, or the slot is held/confirmed for someone else → manual handling
    await env.DB.prepare(
      `UPDATE bookings SET status = 'paid_conflict', payment_id = ?, confirmed_at = ?
       WHERE id = ? AND status IN ('pending', 'expired', 'cancelled', 'failed')`,
    )
      .bind(paymentId, now, booking.id)
      .run();
  }
  const fresh = (await getBooking(env, booking.id)) ?? booking;
  await deliverPendingEmails(env, waitUntil, fresh);
  return fresh;
};

/**
 * Check the booking's invoice with Moyasar (server-side, secret key) and confirm the booking if
 * it is really paid with the expected amount and currency.
 */
export const syncBookingWithMoyasar = async (env: Env, waitUntil: WaitUntil, booking: BookingRow): Promise<BookingRow> => {
  if (booking.status === 'confirmed' || booking.status === 'paid_conflict') {
    await deliverPendingEmails(env, waitUntil, booking);
    return booking;
  }
  if (!booking.invoice_id) return booking;

  const invoice = await fetchInvoice(moyasarConf(env), booking.invoice_id);
  if (isInvoicePaidFor(invoice, booking)) return confirmPaid(env, waitUntil, booking, invoice);
  if (invoice.status === 'paid') {
    // Paid but amount/currency mismatch: never confirm; flag in logs for manual review.
    console.error('[booking] invoice paid with unexpected amount/currency', booking.id, invoice.amount, invoice.currency);
  }
  return booking;
};

/**
 * Release a pending hold ONLY once Moyasar says its invoice cannot be paid any more.
 * Unpaid live invoices are cancelled first. If the invoice turns out to be paid, the booking is
 * confirmed instead. If Moyasar cannot be reached, the hold is kept (outcome unknown).
 * Returns true when the slot was released.
 */
export const releaseHold = async (
  env: Env,
  waitUntil: WaitUntil,
  b: BookingRow,
  newStatus: 'expired' | 'cancelled',
): Promise<boolean> => {
  // Guarded on the exact invoice we checked: if an invoice was attached after `b` was read, the
  // UPDATE matches nothing and the hold stays (it will be checked again with the real invoice).
  const release = async () => {
    const res = await env.DB.prepare(
      `UPDATE bookings SET status = ? WHERE id = ? AND status = 'pending' AND invoice_id IS ?`,
    )
      .bind(newStatus, b.id, b.invoice_id)
      .run();
    return res.meta.changes === 1;
  };
  if (b.status !== 'pending') return false;
  if (!b.invoice_id) {
    // Invoice was never attached (creation failed or still in flight). Only release old ones.
    return b.created_at < Date.now() - 5 * 60_000 ? release() : false;
  }
  const conf = moyasarConf(env);
  try {
    let invoice = await fetchInvoice(conf, b.invoice_id);
    if (invoice.status === 'initiated') {
      try {
        invoice = await cancelInvoice(conf, b.invoice_id);
      } catch {
        invoice = await fetchInvoice(conf, b.invoice_id); // maybe it was paid in the meantime
      }
    }
    if (isInvoicePaidFor(invoice, b) || invoice.status === 'paid') {
      await syncBookingWithMoyasar(env, waitUntil, b);
      return false;
    }
    if (UNPAYABLE.has(invoice.status)) return release();
    return false; // on_hold / still initiated / unknown → keep holding
  } catch (err) {
    console.error('[booking] could not reconcile hold with Moyasar; keeping it', b.id, err instanceof Error ? err.message : err);
    return false;
  }
};

/**
 * Reconcile pending holds whose minimum hold time has passed. Rows that stay unresolved are backed
 * off (next_check_at) so a few stuck invoices cannot starve the rest of the queue, and a sweep stops
 * after a fixed time budget (each Moyasar call also has its own timeout).
 */
export const reconcileStaleHolds = async (env: Env, waitUntil: WaitUntil, nowMs = Date.now()) => {
  const { results } = await env.DB.prepare(
    `SELECT * FROM bookings
     WHERE status = 'pending' AND hold_expires_at < ? AND (next_check_at IS NULL OR next_check_at < ?)
     ORDER BY COALESCE(next_check_at, 0), hold_expires_at LIMIT ?`,
  )
    .bind(nowMs, nowMs, RECONCILE_BATCH)
    .all<BookingRow>();
  const started = Date.now();
  for (const b of results) {
    if (Date.now() - started > RECONCILE_BUDGET_MS) break;
    // Claim the row first (also sets its back-off), so overlapping sweeps never check it twice.
    const claim = await env.DB.prepare(
      `UPDATE bookings SET next_check_at = ?
       WHERE id = ? AND status = 'pending' AND (next_check_at IS NULL OR next_check_at < ?)`,
    )
      .bind(Date.now() + RECONCILE_BACKOFF_MS, b.id, nowMs)
      .run();
    if (claim.meta.changes !== 1) continue;
    await releaseHold(env, waitUntil, b, 'expired');
  }
};

/**
 * Send whichever confirmation emails have not been delivered yet. Called after the
 * confirm transition and again on every later status check / Moyasar callback, so a Resend
 * failure is retried. A short-lived claim (email_attempt_at) stops concurrent requests from
 * sending twice, each recipient is tracked separately, and Resend's Idempotency-Key prevents a
 * duplicate if a request is retried after Resend already accepted it.
 */
export const deliverPendingEmails = async (env: Env, waitUntil: WaitUntil, b: BookingRow): Promise<void> => {
  if (b.status !== 'confirmed' && b.status !== 'paid_conflict') return;
  if (b.customer_email_sent_at && b.staff_email_sent_at) return;

  const now = Date.now();
  const claim = await env.DB.prepare(
    `UPDATE bookings SET email_attempt_at = ?
     WHERE id = ? AND status IN ('confirmed', 'paid_conflict')
       AND (customer_email_sent_at IS NULL OR staff_email_sent_at IS NULL)
       AND (email_attempt_at IS NULL OR email_attempt_at < ?)`,
  )
    .bind(now, b.id, now - EMAIL_RETRY_MS)
    .run();
  if (claim.meta.changes !== 1) return; // someone else is sending, or it is too soon to retry

  const kind = b.status === 'confirmed' ? 'confirmed' : 'conflict';
  // Each delivery is recorded on its own: a failed write for one never skips the other.
  const markSent = async (column: 'customer_email_sent_at' | 'staff_email_sent_at') => {
    try {
      await env.DB.prepare(`UPDATE bookings SET ${column} = ? WHERE id = ?`).bind(Date.now(), b.id).run();
    } catch (e) {
      console.error('[booking] could not record email delivery', b.id, column, e);
    }
  };

  waitUntil(
    (async () => {
      // Each recipient is attempted independently: a failure for one never skips the other.
      const [customer, staff] = await Promise.allSettled([
        b.customer_email_sent_at ? Promise.resolve(false) : sendCustomerEmail(env, b, kind),
        b.staff_email_sent_at ? Promise.resolve(false) : sendStaffEmail(env, b, kind),
      ]);
      try {
        if (customer.status === 'fulfilled' && customer.value === true) await markSent('customer_email_sent_at');
        else if (customer.status === 'rejected') console.error('[booking] customer email error', b.id, customer.reason);
        // 'skipped' (no STAFF_EMAIL) is NOT recorded as delivered: staff must still be told.
        if (staff.status === 'fulfilled' && staff.value === true) await markSent('staff_email_sent_at');
        else if (staff.status === 'rejected') console.error('[booking] staff email error', b.id, staff.reason);
        await env.DB.prepare(
          `UPDATE bookings SET emails_sent_at = ?
           WHERE id = ? AND customer_email_sent_at IS NOT NULL AND staff_email_sent_at IS NOT NULL AND emails_sent_at IS NULL`,
        )
          .bind(Date.now(), b.id)
          .run();
      } catch (e) {
        console.error('[booking] email state update failed', b.id, e);
      }
    })(),
  );
};

/** Public, non-sensitive view of a booking for the confirmation page. */
export const publicBooking = (b: BookingRow) => ({
  id: b.id,
  reference: b.id.slice(0, 8).toUpperCase(),
  status: b.status,
  type: b.consultation_type,
  date: b.slot_date,
  hour: b.slot_hour,
  amount: b.amount_halalas / 100,
  currency: b.currency,
  lang: b.lang,
  emailSent: !!b.customer_email_sent_at,
});
