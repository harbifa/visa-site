// GET /api/booking/slots?from=YYYY-MM-DD&days=N
// Returns bookable hours per date (Asia/Riyadh). Never reveals who booked.
// `available` is what is free for any type; `weekdays` says on which weekdays each type can be booked
// (one consultant, so a taken hour is taken for both types).
import type { Env } from '../../_lib/env';
import { errorJson, json } from '../../_lib/http';
import { reconcileStaleHolds } from '../../_lib/booking';
import {
  MAX_DAYS_AHEAD,
  PRICES_HALALAS,
  SLOT_HOURS,
  WORKING_WEEKDAYS,
  addDays,
  isBookableSlot,
  isValidDateString,
  lastBookableDate,
  riyadhToday,
} from '../../_lib/schedule';

export const onRequestGet: PagesFunction<Env> = async ({ request, env, waitUntil }) => {
  const url = new URL(request.url);
  const now = Date.now();
  const today = riyadhToday(now);
  const last = lastBookableDate(now);

  const fromParam = url.searchParams.get('from');
  if (fromParam !== null && !isValidDateString(fromParam)) return errorJson('invalid_date', 400);
  const from = !fromParam || fromParam < today ? today : fromParam;

  const daysParam = Number(url.searchParams.get('days') ?? MAX_DAYS_AHEAD + 1);
  const days = Number.isFinite(daysParam) ? Math.min(Math.max(Math.trunc(daysParam), 1), MAX_DAYS_AHEAD + 1) : MAX_DAYS_AHEAD + 1;
  let to = addDays(from, days - 1);
  if (to > last) to = last;

  // Release finished holds whose invoices Moyasar confirms are unpayable; a hold whose payment
  // outcome is unknown stays taken.
  // Runs in the background so the listing never waits for Moyasar.
  waitUntil(
    reconcileStaleHolds(env, waitUntil, now).catch((err) =>
      console.error('[slots] reconcile failed', err instanceof Error ? err.message : err),
    ),
  );

  const taken = new Set<string>();
  if (from <= to) {
    const { results } = await env.DB.prepare(
      `SELECT slot_date, slot_hour FROM bookings
       WHERE slot_date BETWEEN ? AND ?
         AND status IN ('pending', 'confirmed')`,
    )
      .bind(from, to)
      .all<{ slot_date: string; slot_hour: number }>();
    for (const r of results) taken.add(`${r.slot_date}|${r.slot_hour}`);
  }

  const out: { date: string; available: number[] }[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    out.push({
      date: d,
      available: SLOT_HOURS.filter(
        (h) => (isBookableSlot(d, h, 'online', now) || isBookableSlot(d, h, 'office', now)) && !taken.has(`${d}|${h}`),
      ),
    });
  }

  return json({
    ok: true,
    timezone: 'Asia/Riyadh',
    today,
    lastDate: last,
    slotHours: SLOT_HOURS,
    prices: { office: PRICES_HALALAS.office / 100, online: PRICES_HALALAS.online / 100, currency: 'SAR' },
    weekdays: WORKING_WEEKDAYS,
    days: out,
  });
};
