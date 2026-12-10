// POST /api/booking/moyasar-callback — Moyasar invoice `callback_url` notification.
// The body is NOT trusted (anyone can POST here). We only use it to find the booking by
// invoice id, then re-fetch the invoice from Moyasar with our secret key before confirming.
import type { Env } from '../../_lib/env';
import { isUuid, json, readJsonBody } from '../../_lib/http';
import { getBooking, getBookingByInvoice, syncBookingWithMoyasar } from '../../_lib/booking';
import { fetchInvoice, moyasarConf } from '../../_lib/moyasar';

const looksLikeId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-zA-Z_-]{8,64}$/.test(v);

export const onRequestPost: PagesFunction<Env> = async ({ request, env, waitUntil }) => {
  const body = (await readJsonBody(request, 200_000)) as Record<string, unknown> | null;
  // Accept both a bare invoice object and an event wrapper { data: invoice|payment }.
  const data = (body?.data && typeof body.data === 'object' ? body.data : body) as Record<string, unknown> | null;
  const invoiceId = looksLikeId(data?.invoice_id) ? data!.invoice_id : looksLikeId(data?.id) ? data!.id : null;

  if (invoiceId) {
    let booking = await getBookingByInvoice(env, invoiceId as string);
    if (!booking) {
      // Invoice not linked yet (our write of invoice_id failed or timed out). Only when the body
      // names a real booking that has no invoice yet do we ask Moyasar (so random POSTs cause no
      // gateway calls). The link is made only if Moyasar's own copy of the invoice carries that
      // booking id; amount/currency are then checked by syncBookingWithMoyasar before confirming.
      const meta = data?.metadata as Record<string, unknown> | undefined;
      const claimedId = typeof meta?.booking_id === 'string' && isUuid(meta.booking_id) ? meta.booking_id : null;
      const orphan = claimedId ? await getBooking(env, claimedId) : null;
      if (orphan && !orphan.invoice_id) {
        try {
          const inv = await fetchInvoice(moyasarConf(env), invoiceId as string);
          if (inv.id === invoiceId && inv.metadata?.booking_id === orphan.id) {
            await env.DB.prepare('UPDATE bookings SET invoice_id = ? WHERE id = ? AND invoice_id IS NULL')
              .bind(inv.id, orphan.id)
              .run();
            const linked = await getBooking(env, orphan.id);
            if (linked?.invoice_id === inv.id) booking = linked;
          }
        } catch (err) {
          console.error('[callback] unlinked invoice recovery failed', orphan.id, err instanceof Error ? err.message : err);
          return json({ ok: false }, 502); // let Moyasar retry
        }
      }
    }
    if (booking) {
      try {
        await syncBookingWithMoyasar(env, waitUntil, booking);
      } catch (err) {
        console.error('[callback] sync failed', booking.id, err instanceof Error ? err.message : err);
        return json({ ok: false }, 502); // let Moyasar retry
      }
    }
  }
  // Always 200 for unknown ids so the endpoint can't be used to probe bookings.
  return json({ ok: true });
};
