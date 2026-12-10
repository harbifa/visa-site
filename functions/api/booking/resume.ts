// POST /api/booking/resume — body { bookingId }.
// Used when the customer comes back from Moyasar's checkout ("Back") or retries later: returns the
// still-payable checkout URL of their own unfinished booking, or tells them it is already paid.
// The booking id is a random UUID known only to the customer's browser.
import type { Env } from '../../_lib/env';
import { errorJson, isUuid, json, readJsonBody } from '../../_lib/http';
import { INVOICE_TTL_MINUTES, getBooking, publicBooking, syncBookingWithMoyasar } from '../../_lib/booking';
import { fetchInvoice, moyasarConf } from '../../_lib/moyasar';

export const onRequestPost: PagesFunction<Env> = async ({ request, env, waitUntil }) => {
  const body = (await readJsonBody(request, 1_000)) as { bookingId?: unknown } | null;
  const id = typeof body?.bookingId === 'string' ? body.bookingId : '';
  if (!isUuid(id)) return errorJson('not_found', 404);

  let booking = await getBooking(env, id);
  if (!booking) return errorJson('not_found', 404);

  try {
    booking = await syncBookingWithMoyasar(env, waitUntil, booking);
    const fresh = booking.created_at + (INVOICE_TTL_MINUTES - 1) * 60_000 > Date.now();
    if (booking.status === 'pending' && booking.invoice_id && fresh) {
      const invoice = await fetchInvoice(moyasarConf(env), booking.invoice_id);
      if (invoice.status === 'initiated') {
        return json({ ok: true, booking: publicBooking(booking), paymentUrl: invoice.url });
      }
    }
  } catch (err) {
    console.error('[booking] resume check failed', id, err instanceof Error ? err.message : err);
    return errorJson('payment_unavailable', 502);
  }
  return json({ ok: true, booking: publicBooking(booking) });
};
