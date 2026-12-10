// GET /api/booking/:id — booking status for the confirmation page.
// If the booking is not yet confirmed, re-checks the invoice with Moyasar (server-side).
import type { Env } from '../../_lib/env';
import { errorJson, isUuid, json } from '../../_lib/http';
import { getBooking, publicBooking, releaseHold, syncBookingWithMoyasar } from '../../_lib/booking';

export const onRequestGet: PagesFunction<Env> = async ({ params, env, waitUntil }) => {
  const id = typeof params.id === 'string' ? params.id : '';
  if (!isUuid(id)) return errorJson('not_found', 404);

  let booking = await getBooking(env, id);
  if (!booking) return errorJson('not_found', 404);

  try {
    booking = await syncBookingWithMoyasar(env, waitUntil, booking);
  } catch (err) {
    // Moyasar unreachable: report current state; the page will retry.
    console.error('[booking] sync failed', id, err instanceof Error ? err.message : err);
  }

  // An unpaid hold whose time is up should read as expired, not "pending" forever — but only
  // once Moyasar confirms its invoice can no longer be paid.
  if (booking.status === 'pending' && booking.hold_expires_at < Date.now()) {
    await releaseHold(env, waitUntil, booking, 'expired');
    booking = (await getBooking(env, id)) ?? booking;
  }

  return json({ ok: true, booking: publicBooking(booking) });
};
