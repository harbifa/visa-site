// Transactional email via Resend (https://resend.com/docs/api-reference/emails/send-email).
import type { Env } from './env';
import type { BookingRow } from './booking';

const OFFICE_ADDRESS = {
  en: 'Al Radhwah Street, An Nuzhah District, Makkah 24221, Saudi Arabia',
  ar: 'شارع الرضوة، حي النزهة، مكة المكرمة 24221، المملكة العربية السعودية',
};
const OFFICE_PHONE = '+966501367513';
const OFFICE_WHATSAPP_URL = 'https://wa.me/966501367513';

export const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Strip CR/LF so user input can never inject headers into the subject line. */
const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();

export const bookingRef = (id: string) => id.slice(0, 8).toUpperCase();

const pad = (n: number) => String(n).padStart(2, '0');

const formatDate = (date: string, lang: 'ar' | 'en') => {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)));
};

/** International digits for a wa.me link: Saudi local 05XXXXXXXX → 9665XXXXXXXX, 00… → … */
const waNumber = (phone: string): string => {
  let d = phone.replace(/[^\d]/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  else if (/^05\d{8}$/.test(d)) d = '966' + d.slice(1);
  else if (/^5\d{8}$/.test(d)) d = '966' + d;
  return d;
};

const formatTime = (hour: number) => `${pad(hour)}:00 – ${pad(hour + 1)}:00`;

const sar = (halalas: number) => (halalas / 100).toFixed(2);

const layout = (lang: 'ar' | 'en', title: string, bodyHtml: string) => `<!DOCTYPE html>
<html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:Tahoma,Arial,sans-serif;color:#111827;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:24px 0;"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;">
<tr><td style="background:#1e3a8a;color:#ffffff;padding:20px 24px;font-size:20px;font-weight:bold;text-align:${lang === 'ar' ? 'right' : 'left'};">${escapeHtml(title)}</td></tr>
<tr><td style="padding:24px;font-size:15px;line-height:1.7;text-align:${lang === 'ar' ? 'right' : 'left'};">${bodyHtml}</td></tr>
<tr><td style="background:#f9fafb;color:#6b7280;padding:16px 24px;font-size:12px;text-align:center;">Shawamek Visa Immigration · ${OFFICE_PHONE} · shawmekimmigration.com</td></tr>
</table></td></tr></table></body></html>`;

const row = (label: string, value: string) =>
  `<tr><td style="padding:6px 0;color:#6b7280;width:40%;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:6px 0;font-weight:bold;">${value}</td></tr>`;

const sendEmail = async (
  env: Env,
  msg: { to: string[]; subject: string; html: string; replyTo?: string; idempotencyKey: string },
): Promise<boolean> => {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    console.warn('[email] RESEND_API_KEY or EMAIL_FROM not configured; skipping email:', msg.subject);
    return false;
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
      // Resend de-duplicates requests with the same key for 24h, so a retry after a timeout or
      // a crash can never deliver the same email twice.
      'Idempotency-Key': msg.idempotencyKey,
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: msg.to,
      subject: oneLine(msg.subject),
      html: msg.html,
      ...(msg.replyTo ? { reply_to: msg.replyTo } : {}),
    }),
  });
  if (!res.ok) {
    console.error('[email] Resend error', res.status, await res.text().catch(() => ''));
    return false;
  }
  return true;
};

const staffRecipients = (env: Env): string[] =>
  (env.STAFF_EMAIL || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const customerEmailHtml = (b: BookingRow) => {
  const ar = b.lang === 'ar';
  const typeLabel = ar
    ? b.consultation_type === 'office'
      ? 'استشارة حضورية في المكتب'
      : 'استشارة أونلاين'
    : b.consultation_type === 'office'
      ? 'In-office consultation'
      : 'Online consultation';
  const title = ar ? 'تم تأكيد حجز استشارتك' : 'Your consultation is confirmed';
  const greeting = ar
    ? `مرحباً ${escapeHtml(b.customer_name)}،<br>تم استلام الدفع وتأكيد موعدك. هذه تفاصيل الحجز:`
    : `Hello ${escapeHtml(b.customer_name)},<br>We received your payment and your appointment is confirmed. Here are the details:`;
  const details = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;">
${row(ar ? 'رقم الحجز' : 'Booking reference', bookingRef(b.id))}
${row(ar ? 'نوع الاستشارة' : 'Consultation type', escapeHtml(typeLabel))}
${row(ar ? 'التاريخ' : 'Date', escapeHtml(formatDate(b.slot_date, b.lang)))}
${row(ar ? 'الوقت' : 'Time', `<span dir="ltr">${formatTime(b.slot_hour)}</span> ${ar ? '(بتوقيت مكة المكرمة)' : '(Makkah time, GMT+3)'}`)}
${row(ar ? 'المبلغ المدفوع' : 'Amount paid', `${sar(b.amount_halalas)} ${ar ? 'ريال (شامل الضريبة)' : 'SAR (VAT included)'}`)}
</table>`;
  const where =
    b.consultation_type === 'office'
      ? ar
        ? `<p><strong>العنوان:</strong> ${OFFICE_ADDRESS.ar}<br>نرجو الحضور قبل الموعد بـ10 دقائق.</p>`
        : `<p><strong>Address:</strong> ${OFFICE_ADDRESS.en}<br>Please arrive 10 minutes early.</p>`
      : ar
        ? '<p>سيرسل لك أحد موظفينا <strong>رابط الاجتماع</strong> قبل الموعد على بريدك الإلكتروني أو الواتساب.</p>'
        : '<p>One of our staff will send you the <strong>meeting link</strong> before the appointment, by email or WhatsApp.</p>';
  const contact = ar
    ? `<p>لأي استفسار أو تعديل على الموعد تواصل معنا على <a href="${OFFICE_WHATSAPP_URL}">الواتساب</a> أو الرقم <span dir="ltr">${OFFICE_PHONE}</span>.</p>`
    : `<p>For questions or to reschedule, contact us on <a href="${OFFICE_WHATSAPP_URL}">WhatsApp</a> or call ${OFFICE_PHONE}.</p>`;
  return { title, html: layout(b.lang, title, `<p>${greeting}</p>${details}${where}${contact}`) };
};

const staffEmailHtml = (b: BookingRow, kind: 'confirmed' | 'conflict') => {
  const typeLabel = b.consultation_type === 'office' ? 'حضوري في المكتب' : 'أونلاين';
  const title =
    kind === 'confirmed'
      ? `حجز استشارة جديد (${typeLabel}) — ${b.slot_date} ${pad(b.slot_hour)}:00`
      : `⚠️ تعارض حجز مدفوع — يحتاج تدخّل — ${b.slot_date} ${pad(b.slot_hour)}:00`;
  const phoneDigits = waNumber(b.customer_phone);
  const intro =
    kind === 'confirmed'
      ? b.consultation_type === 'online'
        ? '<p>تم دفع وتأكيد حجز استشارة <strong>أونلاين</strong>. <strong>المطلوب:</strong> إرسال رابط الاجتماع للعميل قبل الموعد.</p>'
        : '<p>تم دفع وتأكيد حجز استشارة <strong>حضورية في المكتب</strong>.</p>'
      : '<p style="color:#b91c1c;"><strong>العميل دفع، لكن ما قدرنا نثبّت له الموعد: إما انحجز لعميل آخر، أو وصل تأكيد الدفع بعد وقت الموعد.</strong> تواصل مع العميل لتحديد موعد بديل أو استرجاع المبلغ من لوحة ميسّر.</p>';
  const details = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;">
${row('رقم الحجز', bookingRef(b.id))}
${row('نوع الاستشارة', typeLabel)}
${row('التاريخ', escapeHtml(formatDate(b.slot_date, 'ar')))}
${row('الوقت', `<span dir="ltr">${formatTime(b.slot_hour)}</span> (بتوقيت مكة)`)}
${row('المبلغ', `${sar(b.amount_halalas)} ريال`)}
${row('اسم العميل', escapeHtml(b.customer_name))}
${row('البريد', `<a href="mailto:${escapeHtml(encodeURIComponent(b.customer_email).replace(/%40/g, '@'))}" dir="ltr">${escapeHtml(b.customer_email)}</a>`)}
${row('الجوال', `<span dir="ltr">${escapeHtml(b.customer_phone)}</span>${phoneDigits ? ` · <a href="https://wa.me/${phoneDigits}">واتساب</a>` : ''}`)}
${row('لغة العميل', b.lang === 'ar' ? 'العربية' : 'English')}
${row('ملاحظات العميل', b.notes ? escapeHtml(b.notes).replace(/\n/g, '<br>') : '—')}
${row('رقم الدفع في ميسّر', b.payment_id ? `<span dir="ltr">${escapeHtml(b.payment_id)}</span>` : '—')}
</table>`;
  return { title, html: layout('ar', title, intro + details) };
};

const conflictCustomerHtml = (b: BookingRow) => {
  const ar = b.lang === 'ar';
  const title = ar ? 'استلمنا دفعتك — سنتواصل معك لتأكيد الموعد' : 'Payment received — we will contact you about your appointment';
  const body = ar
    ? `<p>مرحباً ${escapeHtml(b.customer_name)}،</p><p>استلمنا دفعتك (رقم الحجز <strong>${bookingRef(b.id)}</strong>)، لكن لم نتمكن من تثبيت الموعد الذي اخترته (حُجز قبل اكتمال الدفع أو مضى وقته). سيتواصل معك فريقنا قريباً لاختيار موعد بديل أو استرجاع المبلغ كاملاً.</p>`
    : `<p>Hello ${escapeHtml(b.customer_name)},</p><p>We received your payment (booking reference <strong>${bookingRef(b.id)}</strong>), but we could not secure the time you selected (it was taken before your payment completed, or its time has passed). Our team will contact you shortly to pick another time or issue a full refund.</p>`;
  return { title, html: layout(b.lang, title, body) };
};

/** Customer email. Returns true only when Resend accepted it. */
export const sendCustomerEmail = (env: Env, b: BookingRow, kind: 'confirmed' | 'conflict'): Promise<boolean> => {
  const msg = kind === 'confirmed' ? customerEmailHtml(b) : conflictCustomerHtml(b);
  return sendEmail(env, {
    to: [b.customer_email],
    subject: msg.title,
    html: msg.html,
    replyTo: staffRecipients(env)[0],
    idempotencyKey: `booking-${b.id}-${kind}-customer`,
  });
};

/** Staff email. Returns 'skipped' when STAFF_EMAIL is not configured (nothing to retry). */
export const sendStaffEmail = async (env: Env, b: BookingRow, kind: 'confirmed' | 'conflict'): Promise<boolean | 'skipped'> => {
  const to = staffRecipients(env);
  if (!to.length) {
    console.warn('[email] STAFF_EMAIL not configured; staff not notified for booking', b.id);
    return 'skipped';
  }
  const msg = staffEmailHtml(b, kind);
  return sendEmail(env, {
    to,
    subject: msg.title,
    html: msg.html,
    replyTo: b.customer_email,
    idempotencyKey: `booking-${b.id}-${kind}-staff`,
  });
};
