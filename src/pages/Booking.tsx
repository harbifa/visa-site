import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Building2, Video, Clock, ChevronLeft, ChevronRight, CalendarDays, ShieldCheck, Loader2, Check } from 'lucide-react';
import { useLanguage } from '../hooks/useLanguage';
import {
  bookingContent,
  forgetCheckout,
  formatDateLong,
  formatHour,
  recalledCheckout,
  rememberCheckout,
  type BookingLang,
} from './booking/content';

type ConsultationType = 'office' | 'online';

interface SlotsResponse {
  ok: boolean;
  today: string;
  lastDate: string;
  prices: { office: number; online: number; currency: string };
  weekdays?: Record<ConsultationType, number[]>; // JS weekday numbers (Sun=0 … Sat=6)
  days: { date: string; available: number[] }[];
}

// Fallback prices for display before the API answers. The server decides the real price.
const DEFAULT_PRICES = { office: 200, online: 100 };

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
// Saturday-first column index (Sat=0 … Fri=6) from JS getUTCDay (Sun=0 … Sat=6).
const satFirstIndex = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 1) % 7;
};

const Booking = () => {
  const { currentLanguage } = useLanguage();
  const lang: BookingLang = currentLanguage === 'ar' ? 'ar' : 'en';
  const t = bookingContent[lang];
  const isRTL = lang === 'ar';

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const stepHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const firstRender = useRef(true);
  // Move keyboard / screen-reader focus to the new step's heading when the step changes.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    stepHeadingRef.current?.focus();
  }, [step]);
  const [type, setType] = useState<ConsultationType | null>(null);
  const [slots, setSlots] = useState<SlotsResponse | null>(null);
  const [slotsState, setSlotsState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedHour, setSelectedHour] = useState<number | null>(null);
  const [viewMonth, setViewMonth] = useState<{ y: number; m: number } | null>(null);
  const [form, setForm] = useState({ name: '', email: '', phone: '', notes: '' });
  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const prices = slots?.prices ?? DEFAULT_PRICES;

  // Unfinished checkout of this browser (back from Moyasar via ?resume=<id>, or remembered locally).
  // `activeCheckoutId` is tracked separately from the banner, so it is always sent as
  // previousBookingId on the next submit (the server then cancels or detects it as paid).
  const [searchParams] = useSearchParams();
  const [activeCheckoutId, setActiveCheckoutId] = useState<string | null>(null);
  const [resume, setResume] = useState<{ id: string; paymentUrl: string; type: ConsultationType; date: string; hour: number } | null>(null);
  const resumeRequest = useRef(0);
  const checkResume = useCallback(async (id: string, fromCheckout: boolean) => {
    const req = ++resumeRequest.current; // ignore answers to earlier checks
    setActiveCheckoutId(id);
    setResume(null);
    try {
      const res = await fetch('/api/booking/resume', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ bookingId: id }),
      });
      if (req !== resumeRequest.current) return;
      if (res.status === 404) {
        forgetCheckout(id);
        setActiveCheckoutId(null);
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as {
        paymentUrl?: string;
        booking?: { id: string; status: string; type: ConsultationType; date: string; hour: number };
      };
      if (req !== resumeRequest.current) return;
      const b = data.booking;
      if (!b) return;
      if (data.paymentUrl) {
        setResume({ id: b.id, paymentUrl: data.paymentUrl, type: b.type, date: b.date, hour: b.hour });
      } else if (b.status === 'confirmed' || b.status === 'paid_conflict') {
        // Paid: show it. The confirmation page forgets the remembered checkout.
        if (fromCheckout) window.location.assign(`/booking/confirmation?booking=${encodeURIComponent(b.id)}`);
      } else if (b.status !== 'pending') {
        forgetCheckout(b.id);
        setActiveCheckoutId(null);
      }
    } catch {
      /* best effort */
    }
  }, []);
  useEffect(() => {
    const fromUrl = searchParams.get('resume');
    const id = fromUrl || recalledCheckout();
    if (id && /^[0-9a-f-]{36}$/i.test(id)) checkResume(id, !!fromUrl);
    // Leaving the page or changing the query invalidates any answer still in flight.
    return () => {
      resumeRequest.current++;
    };
  }, [searchParams, checkResume]);

  const loadSlots = useCallback(async () => {
    setSlotsState('loading');
    try {
      const res = await fetch('/api/booking/slots', { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as SlotsResponse;
      setSlots(data);
      setSlotsState('idle');
      setViewMonth((vm) => vm ?? { y: Number(data.today.slice(0, 4)), m: Number(data.today.slice(5, 7)) });
    } catch {
      setSlotsState('error');
    }
  }, []);

  useEffect(() => {
    loadSlots();
  }, [loadSlots]);

  // Whether the chosen consultation type is offered on this calendar column (Sat=0 … Fri=6).
  const isOpenColumn = useCallback(
    (column: number) => !slots?.weekdays || !type || slots.weekdays[type].includes((column + 6) % 7),
    [slots, type],
  );

  // Free hours per date for the chosen consultation type.
  const availability = useMemo(() => {
    const map = new Map<string, number[]>();
    slots?.days.forEach((d) => map.set(d.date, isOpenColumn(satFirstIndex(d.date)) ? d.available : []));
    return map;
  }, [slots, isOpenColumn]);

  // If a refresh removed the selected time, or the new type is not offered on the selected day, clear it.
  useEffect(() => {
    if (selectedDate && !isOpenColumn(satFirstIndex(selectedDate))) {
      setSelectedDate(null);
      setSelectedHour(null);
    } else if (selectedDate && selectedHour !== null && slots) {
      const hours = availability.get(selectedDate) ?? [];
      if (!hours.includes(selectedHour)) setSelectedHour(null);
    }
  }, [availability, isOpenColumn, selectedDate, selectedHour, slots]);

  const monthLabel = (y: number, m: number) =>
    new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(y, m - 1, 1)));

  const calendarCells = useMemo(() => {
    if (!viewMonth) return [];
    const { y, m } = viewMonth;
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const first = ymd(y, m, 1);
    const cells: (string | null)[] = Array(satFirstIndex(first)).fill(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(ymd(y, m, d));
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [viewMonth]);

  const canPrev = !!(slots && viewMonth && ymd(viewMonth.y, viewMonth.m, 1) > slots.today.slice(0, 8) + '01');
  const canNext = !!(slots && viewMonth && ymd(viewMonth.y, viewMonth.m, 31) < slots.lastDate);
  const shiftMonth = (delta: number) =>
    setViewMonth((vm) => {
      if (!vm) return vm;
      const d = new Date(Date.UTC(vm.y, vm.m - 1 + delta, 1));
      return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1 };
    });

  const hoursForSelected = selectedDate ? availability.get(selectedDate) ?? [] : [];
  const morning = hoursForSelected.filter((h) => h < 12);
  const evening = hoursForSelected.filter((h) => h >= 12);

  const errorText = (code: string) => (t.errors as Record<string, string>)[code] ?? t.errors.generic;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!type || !selectedDate || selectedHour === null) return;
    if (!agreed) {
      setError(t.errors.agree);
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/booking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          type,
          date: selectedDate,
          hour: selectedHour,
          name: form.name,
          email: form.email,
          phone: form.phone,
          notes: form.notes,
          lang,
          previousBookingId: activeCheckoutId ?? recalledCheckout() ?? undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; paymentUrl?: string; error?: string; bookingId?: string };
      if (res.ok && data.paymentUrl) {
        if (data.bookingId) rememberCheckout(data.bookingId);
        window.location.assign(data.paymentUrl);
        return; // keep the spinner while the browser navigates
      }
      if (data.error === 'already_paid' && data.bookingId) {
        // An earlier checkout for this customer was already paid: show that booking.
        window.location.assign(`/booking/confirmation?booking=${encodeURIComponent(data.bookingId)}`);
        return;
      }
      const code = data.error || 'generic';
      setError(errorText(code));
      if (code === 'checkout_in_progress' && data.bookingId) checkResume(data.bookingId, false);
      if (code === 'slot_taken' || code === 'slot_unavailable') {
        setSelectedHour(null);
        setStep(2);
        loadSlots();
      }
    } catch {
      setError(t.errors.generic);
    }
    setSubmitting(false);
  };

  const inputClass =
    'w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent';
  const PrevIcon = isRTL ? ChevronRight : ChevronLeft;
  const NextIcon = isRTL ? ChevronLeft : ChevronRight;

  const renderTypeCard = (value: ConsultationType) => {
    const info = t.type[value];
    const Icon = value === 'office' ? Building2 : Video;
    const selected = type === value;
    return (
      <button
        key={value}
        type="button"
        onClick={() => {
          setType(value);
          setStep(2);
        }}
        aria-pressed={selected}
        className={`text-start w-full rounded-2xl border-2 p-6 transition-all hover:shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
          selected ? 'border-blue-600 bg-blue-50' : 'border-gray-200 bg-white hover:border-blue-300'
        }`}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="w-12 h-12 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
            <Icon size={24} />
          </div>
          <div className="text-end">
            <div className="text-3xl font-bold text-blue-900">
              {prices[value]} <span className="text-base font-medium">{t.type.sar}</span>
            </div>
            <div className="text-xs text-gray-500">{t.type.vat}</div>
          </div>
        </div>
        <h3 className="mt-4 text-xl font-bold text-gray-900">{info.name}</h3>
        <p className="mt-1 text-gray-600">{info.desc}</p>
        <div className="mt-4 inline-flex items-center gap-2 text-sm text-gray-700 bg-gray-100 rounded-full px-3 py-1">
          <Clock size={14} /> {t.type.duration}
        </div>
      </button>
    );
  };

  const renderSummary = () =>
    type && selectedDate && selectedHour !== null ? (
      <div className="rounded-xl bg-gray-50 border border-gray-200 p-5 space-y-2 text-gray-800">
        <h3 className="font-bold text-gray-900 mb-2">{t.details.summary}</h3>
        <div className="flex justify-between gap-4">
          <span className="text-gray-600">{t.steps[0]}</span>
          <span className="font-medium text-end">{t.type[type].name}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-gray-600">{t.steps[1]}</span>
          <span className="font-medium text-end">
            {formatDateLong(selectedDate, lang)} · <span dir="ltr">{formatHour(selectedHour, lang)}</span>
          </span>
        </div>
        <div className="flex justify-between gap-4 pt-2 border-t border-gray-200 text-lg">
          <span className="font-bold">{t.details.total}</span>
          <span className="font-bold text-blue-900">
            {prices[type]} {t.type.sar} <span className="text-xs font-normal text-gray-500">({t.type.vat})</span>
          </span>
        </div>
      </div>
    ) : null;

  return (
    <div className="min-h-screen bg-gray-50">
      <section className="bg-gradient-to-r from-blue-900 to-blue-700 text-white py-16">
        <div className="max-w-5xl mx-auto px-4 text-center">
          <h1 className="text-4xl lg:text-5xl font-bold mb-4">{t.hero.title}</h1>
          <p className="text-lg lg:text-xl text-blue-100 max-w-3xl mx-auto">{t.hero.subtitle}</p>
        </div>
      </section>

      <section className="py-10">
        <div className="max-w-5xl mx-auto px-4">
          {resume?.paymentUrl && (
            <div className="mb-8 rounded-2xl border-2 border-amber-300 bg-amber-50 p-5" role="status">
              <h2 className="font-bold text-amber-900 mb-1">{t.resume.title}</h2>
              <p className="text-amber-900 mb-2">
                {t.type[resume.type].name} · {formatDateLong(resume.date, lang)} ·{' '}
                <span dir="ltr">{formatHour(resume.hour, lang)}</span>
              </p>
              <p className="text-sm text-amber-800 mb-4">{t.resume.text}</p>
              <div className="flex flex-wrap gap-3">
                <a
                  href={resume.paymentUrl}
                  className="inline-flex items-center px-5 py-2.5 rounded-lg bg-blue-700 text-white font-semibold hover:bg-blue-800"
                >
                  {t.resume.continue}
                </a>
                <button
                  type="button"
                  onClick={() => setResume((r) => (r ? { ...r, paymentUrl: '' } : r))}
                  className="inline-flex items-center px-5 py-2.5 rounded-lg border border-gray-300 bg-white font-semibold hover:bg-gray-50"
                >
                  {t.resume.other}
                </button>
              </div>
            </div>
          )}

          {/* Stepper */}
          <ol className="flex items-center justify-center gap-2 sm:gap-4 mb-8" aria-label={isRTL ? 'خطوات الحجز' : 'Booking steps'}>
            {t.steps.map((label, i) => {
              const n = (i + 1) as 1 | 2 | 3;
              const done = step > n;
              const active = step === n;
              return (
                <li key={label} className="flex items-center gap-2">
                  <span
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold ${
                      done ? 'bg-green-600 text-white' : active ? 'bg-blue-700 text-white' : 'bg-gray-200 text-gray-600'
                    }`}
                    aria-current={active ? 'step' : undefined}
                  >
                    {done ? <Check size={16} /> : n}
                  </span>
                  <span className={`hidden sm:inline text-sm ${active ? 'font-bold text-gray-900' : 'text-gray-600'}`}>
                    {label}
                  </span>
                  {i < 2 && <span className="w-6 sm:w-10 h-px bg-gray-300" />}
                </li>
              );
            })}
          </ol>

          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 sm:p-8">
            {step === 1 && (
              <div>
                <h2 ref={stepHeadingRef} tabIndex={-1} className="text-2xl font-bold text-gray-900 mb-6 focus:outline-none">{t.type.title}</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {renderTypeCard('office')}
                  {renderTypeCard('online')}
                </div>
              </div>
            )}

            {step === 2 && (
              <div>
                <div className="flex items-center justify-between mb-6 gap-4 flex-wrap">
                  <h2 ref={stepHeadingRef} tabIndex={-1} className="text-2xl font-bold text-gray-900 focus:outline-none">{t.date.title}</h2>
                  {type && (
                    <button type="button" onClick={() => setStep(1)} className="text-sm text-blue-700 hover:underline">
                      {t.type[type].name} · {prices[type]} {t.type.sar} — {t.nav.change}
                    </button>
                  )}
                </div>

                {slotsState === 'loading' && !slots && (
                  <div className="flex items-center gap-2 text-gray-600 py-10 justify-center">
                    <Loader2 className="animate-spin" size={20} /> {t.date.loading}
                  </div>
                )}
                {slotsState === 'error' && (
                  <div className="text-center py-10">
                    <p className="text-red-600 mb-4">{t.date.loadError}</p>
                    <button type="button" onClick={loadSlots} className="px-4 py-2 rounded-lg bg-blue-700 text-white">
                      {t.date.retry}
                    </button>
                  </div>
                )}

                {slots && viewMonth && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    {/* Calendar */}
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <button
                          type="button"
                          onClick={() => shiftMonth(-1)}
                          disabled={!canPrev}
                          aria-label={t.date.prevMonth}
                          className="p-2 rounded-lg hover:bg-gray-100 disabled:opacity-30 disabled:hover:bg-transparent"
                        >
                          <PrevIcon size={20} />
                        </button>
                        <div className="font-bold text-gray-900">{monthLabel(viewMonth.y, viewMonth.m)}</div>
                        <button
                          type="button"
                          onClick={() => shiftMonth(1)}
                          disabled={!canNext}
                          aria-label={t.date.nextMonth}
                          className="p-2 rounded-lg hover:bg-gray-100 disabled:opacity-30 disabled:hover:bg-transparent"
                        >
                          <NextIcon size={20} />
                        </button>
                      </div>
                      <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-gray-500 mb-1">
                        {t.date.weekdays.map((w, i) => (
                          <div key={w} className={isOpenColumn(i) ? '' : 'text-red-400'}>
                            {w}
                          </div>
                        ))}
                      </div>
                      <div className="grid grid-cols-7 gap-1">
                        {calendarCells.map((date, i) => {
                          if (!date) return <div key={`e${i}`} />;
                          const inRange = date >= slots.today && date <= slots.lastDate;
                          const hours = availability.get(date) ?? [];
                          const closed = !isOpenColumn(satFirstIndex(date));
                          const enabled = inRange && !closed && hours.length > 0;
                          const selected = selectedDate === date;
                          return (
                            <button
                              key={date}
                              type="button"
                              disabled={!enabled}
                              onClick={() => {
                                setSelectedDate(date);
                                setSelectedHour(null);
                              }}
                              aria-pressed={selected}
                              aria-label={formatDateLong(date, lang)}
                              title={closed && inRange ? t.date.closedDay : undefined}
                              className={`aspect-square rounded-lg text-sm flex items-center justify-center transition-colors ${
                                selected
                                  ? 'bg-blue-700 text-white font-bold'
                                  : enabled
                                    ? 'bg-blue-50 text-blue-900 hover:bg-blue-100 font-medium'
                                    : 'text-gray-300 cursor-not-allowed'
                              } ${closed && inRange ? 'line-through' : ''}`}
                            >
                              {Number(date.slice(8))}
                            </button>
                          );
                        })}
                      </div>
                      <p className="mt-3 text-xs text-gray-500 flex items-center gap-1">
                        <CalendarDays size={14} className="shrink-0" /> {type && `${t.date.openDays[type]} · `}{t.date.timezone}
                      </p>
                    </div>

                    {/* Times */}
                    <div>
                      <h3 className="font-bold text-gray-900 mb-3">{t.date.timeTitle}</h3>
                      {!selectedDate && <p className="text-gray-500">{t.date.pickDay}</p>}
                      {selectedDate && (
                        <>
                          <p className="text-sm text-gray-700 mb-4">{formatDateLong(selectedDate, lang)}</p>
                          {hoursForSelected.length === 0 && <p className="text-gray-500">{t.date.noSlots}</p>}
                          {[
                            { label: t.date.morning, hours: morning },
                            { label: t.date.evening, hours: evening },
                          ].map(
                            (group) =>
                              group.hours.length > 0 && (
                                <div key={group.label} className="mb-4">
                                  <div className="text-sm text-gray-500 mb-2">{group.label}</div>
                                  <div className="grid grid-cols-3 gap-2">
                                    {group.hours.map((h) => (
                                      <button
                                        key={h}
                                        type="button"
                                        onClick={() => setSelectedHour(h)}
                                        aria-pressed={selectedHour === h}
                                        className={`py-2 rounded-lg border text-sm font-medium transition-colors ${
                                          selectedHour === h
                                            ? 'bg-blue-700 border-blue-700 text-white'
                                            : 'border-gray-300 text-gray-800 hover:border-blue-500'
                                        }`}
                                      >
                                        <span dir="ltr">{formatHour(h, lang)}</span>
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              ),
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}

                {error && <p className="mt-6 text-red-600" role="alert">{error}</p>}

                <div className="mt-8 flex justify-between gap-4">
                  <button type="button" onClick={() => setStep(1)} className="px-5 py-3 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50">
                    {t.nav.back}
                  </button>
                  <button
                    type="button"
                    disabled={!selectedDate || selectedHour === null}
                    onClick={() => {
                      setError(null);
                      setStep(3);
                    }}
                    className="px-6 py-3 rounded-lg bg-blue-700 text-white font-medium hover:bg-blue-800 disabled:opacity-40"
                  >
                    {t.nav.next}
                  </button>
                </div>
              </div>
            )}

            {step === 3 && (
              <form onSubmit={submit} noValidate={false}>
                <h2 ref={stepHeadingRef} tabIndex={-1} className="text-2xl font-bold text-gray-900 mb-6 focus:outline-none">{t.details.title}</h2>
                <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
                  <div className="lg:col-span-3 space-y-5">
                    <div>
                      <label htmlFor="bk-name" className="block text-sm font-medium text-gray-700 mb-2">
                        {t.details.name} *
                      </label>
                      <input
                        id="bk-name"
                        type="text"
                        required
                        minLength={2}
                        maxLength={100}
                        autoComplete="name"
                        className={inputClass}
                        value={form.name}
                        onChange={(e) => setForm({ ...form, name: e.target.value })}
                      />
                    </div>
                    <div>
                      <label htmlFor="bk-email" className="block text-sm font-medium text-gray-700 mb-2">
                        {t.details.email} *
                      </label>
                      <input
                        id="bk-email"
                        type="email"
                        required
                        maxLength={254}
                        autoComplete="email"
                        dir="ltr"
                        className={inputClass}
                        value={form.email}
                        onChange={(e) => setForm({ ...form, email: e.target.value })}
                      />
                    </div>
                    <div>
                      <label htmlFor="bk-phone" className="block text-sm font-medium text-gray-700 mb-2">
                        {t.details.phone} *
                      </label>
                      <input
                        id="bk-phone"
                        type="tel"
                        required
                        maxLength={30}
                        autoComplete="tel"
                        dir="ltr"
                        placeholder={t.details.phonePlaceholder}
                        className={inputClass}
                        value={form.phone}
                        onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      />
                    </div>
                    <div>
                      <label htmlFor="bk-notes" className="block text-sm font-medium text-gray-700 mb-2">
                        {t.details.notes}
                      </label>
                      <textarea
                        id="bk-notes"
                        rows={4}
                        maxLength={1000}
                        placeholder={t.details.notesPlaceholder}
                        className={inputClass}
                        value={form.notes}
                        onChange={(e) => setForm({ ...form, notes: e.target.value })}
                      />
                    </div>
                    <label className="flex items-start gap-3 text-sm text-gray-700">
                      <input
                        type="checkbox"
                        checked={agreed}
                        onChange={(e) => setAgreed(e.target.checked)}
                        className="mt-1 h-4 w-4"
                      />
                      <span>
                        {t.details.agree}{' '}
                        <Link to="/refund-policy" target="_blank" className="text-blue-700 underline">
                          {t.details.refundPolicy}
                        </Link>
                      </span>
                    </label>
                  </div>

                  <div className="lg:col-span-2 space-y-4">
                    {renderSummary()}
                    <p className="text-sm text-gray-600 flex items-start gap-2">
                      <Clock size={16} className="mt-0.5 shrink-0" /> {t.details.hold}
                    </p>
                    <p className="text-sm text-gray-600 flex items-start gap-2">
                      <ShieldCheck size={16} className="mt-0.5 shrink-0 text-green-600" /> {t.details.secure}
                    </p>
                  </div>
                </div>

                {error && <p className="mt-6 text-red-600" role="alert">{error}</p>}

                <div className="mt-8 flex justify-between gap-4">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    disabled={submitting}
                    className="px-5 py-3 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50"
                  >
                    {t.nav.back}
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-6 py-3 rounded-lg bg-green-600 text-white font-bold hover:bg-green-700 disabled:opacity-60 inline-flex items-center gap-2"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="animate-spin" size={18} /> {t.details.paying}
                      </>
                    ) : (
                      <>
                        {t.details.pay}
                        {type ? ` — ${prices[type]} ${t.type.sar}` : ''}
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};

export default Booking;
