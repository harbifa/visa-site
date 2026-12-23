// Business schedule for consultations. All times are Asia/Riyadh (UTC+3, no DST).

export const RIYADH_OFFSET_HOURS = 3;
export const SLOT_HOURS = [9, 10, 11, 17, 18, 19, 20, 21] as const; // start hours, 1-hour slots
export const MAX_DAYS_AHEAD = 30; // how far ahead customers may book
export const MIN_LEAD_MINUTES = 60; // a slot must start at least this long from now

export const PRICES_HALALAS = {
  office: 20000, // 200 SAR incl. VAT
  online: 10000, // 100 SAR incl. VAT
} as const;

export type ConsultationType = keyof typeof PRICES_HALALAS;

/** Weekdays (JS getUTCDay) on which each consultation type can be booked. */
export const WORKING_WEEKDAYS: Record<ConsultationType, readonly number[]> = {
  office: [1, 3, 4], // Mon, Wed, Thu
  online: [6, 0, 1, 2, 3, 4], // Sat → Thu (Friday closed)
};

export const isConsultationType = (v: unknown): v is ConsultationType => v === 'office' || v === 'online';

const pad = (n: number) => String(n).padStart(2, '0');

/** Today's date in Riyadh as YYYY-MM-DD. */
export const riyadhToday = (nowMs = Date.now()): string => {
  const d = new Date(nowMs + RIYADH_OFFSET_HOURS * 3_600_000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};

/** Strict YYYY-MM-DD validation (rejects 2025-02-30 etc). */
export const isValidDateString = (s: unknown): s is string => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};

export const addDays = (date: string, days: number): string => {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
};

export const weekdayOf = (date: string): number => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};

/** Epoch ms of the slot start (Riyadh local date+hour → UTC). */
export const slotStartMs = (date: string, hour: number): number => {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d, hour - RIYADH_OFFSET_HOURS, 0, 0);
};

export const isWorkingDay = (date: string, type: ConsultationType): boolean =>
  WORKING_WEEKDAYS[type].includes(weekdayOf(date));

export const isSlotHour = (h: unknown): h is (typeof SLOT_HOURS)[number] =>
  typeof h === 'number' && Number.isInteger(h) && (SLOT_HOURS as readonly number[]).includes(h);

/** Last date customers may book (inclusive). */
export const lastBookableDate = (nowMs = Date.now()): string => addDays(riyadhToday(nowMs), MAX_DAYS_AHEAD);

/** Whether a given slot can be booked right now for this consultation type (ignores existing bookings). */
export const isBookableSlot = (date: string, hour: number, type: ConsultationType, nowMs = Date.now()): boolean => {
  if (!isValidDateString(date) || !isSlotHour(hour)) return false;
  if (!isWorkingDay(date, type)) return false;
  if (date < riyadhToday(nowMs) || date > lastBookableDate(nowMs)) return false;
  return slotStartMs(date, hour) - nowMs >= MIN_LEAD_MINUTES * 60_000;
};
