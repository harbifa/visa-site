import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Clock, XCircle, AlertTriangle, Loader2, MessageCircle } from 'lucide-react';
import { useLanguage } from '../hooks/useLanguage';
import { WHATSAPP_URL, bookingContent, forgetCheckout, formatDateLong, formatHour, type BookingLang } from './booking/content';

interface PublicBooking {
  id: string;
  reference: string;
  status: 'pending' | 'confirmed' | 'expired' | 'failed' | 'cancelled' | 'paid_conflict';
  type: 'office' | 'online';
  date: string;
  hour: number;
  amount: number;
  currency: string;
  emailSent?: boolean;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_POLLS = 10;
const POLL_MS = 3000;

const BookingConfirmation = () => {
  const { currentLanguage } = useLanguage();
  const lang: BookingLang = currentLanguage === 'ar' ? 'ar' : 'en';
  const t = bookingContent[lang];
  const [searchParams] = useSearchParams();
  const id = searchParams.get('booking') || '';

  const [booking, setBooking] = useState<PublicBooking | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'notfound' | 'error'>(UUID_RE.test(id) ? 'loading' : 'notfound');
  const [polling, setPolling] = useState(false);
  const polls = useRef(0);
  const timer = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/booking/${encodeURIComponent(id)}`, { headers: { Accept: 'application/json' } });
      if (res.status === 404) {
        setState('notfound');
        return null;
      }
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { booking: PublicBooking };
      setBooking(data.booking);
      if (data.booking.status !== 'pending') forgetCheckout(data.booking.id);
      setState('ready');
      return data.booking;
    } catch {
      setState((s) => (s === 'ready' ? s : 'error'));
      return null;
    }
  }, [id]);

  // Poll a few times while the payment confirmation may still be in flight.
  const startPolling = useCallback(() => {
    polls.current = 0;
    setPolling(true);
    const tick = async () => {
      polls.current += 1;
      const b = await load();
      if (b && b.status === 'pending' && polls.current < MAX_POLLS) {
        timer.current = window.setTimeout(tick, POLL_MS);
      } else {
        setPolling(false);
      }
    };
    tick();
  }, [load]);

  useEffect(() => {
    if (!UUID_RE.test(id)) return;
    startPolling();
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [id, startPolling]);

  const card = (icon: React.ReactNode, title: string, text: string, tone: string, extra?: React.ReactNode) => (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-8 text-center">
      <div className={`mx-auto w-16 h-16 rounded-full flex items-center justify-center mb-4 ${tone}`}>{icon}</div>
      <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 mb-3">{title}</h1>
      <p className="text-gray-600 max-w-xl mx-auto">{text}</p>
      {extra}
    </div>
  );

  const details = booking && (
    <dl className="mt-6 max-w-md mx-auto text-start bg-gray-50 rounded-xl border border-gray-200 p-5 space-y-2">
      <div className="flex justify-between gap-4">
        <dt className="text-gray-600">{t.confirm.reference}</dt>
        <dd className="font-bold" dir="ltr">{booking.reference}</dd>
      </div>
      <div className="flex justify-between gap-4">
        <dt className="text-gray-600">{t.steps[0]}</dt>
        <dd className="font-medium text-end">{t.type[booking.type].name}</dd>
      </div>
      <div className="flex justify-between gap-4">
        <dt className="text-gray-600">{t.steps[1]}</dt>
        <dd className="font-medium text-end">
          {formatDateLong(booking.date, lang)} · <span dir="ltr">{formatHour(booking.hour, lang)}</span>
        </dd>
      </div>
      <div className="flex justify-between gap-4">
        <dt className="text-gray-600">{t.details.total}</dt>
        <dd className="font-medium">
          {booking.amount} {t.type.sar}
        </dd>
      </div>
    </dl>
  );

  const actions = (primary: 'book' | 'home') => (
    <div className="mt-8 flex flex-wrap justify-center gap-3">
      {primary === 'book' ? (
        <Link to="/booking" className="px-6 py-3 rounded-lg bg-blue-700 text-white font-medium hover:bg-blue-800">
          {t.confirm.bookAgain}
        </Link>
      ) : (
        <Link to="/" className="px-6 py-3 rounded-lg bg-blue-700 text-white font-medium hover:bg-blue-800">
          {t.confirm.home}
        </Link>
      )}
      <a
        href={WHATSAPP_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="px-6 py-3 rounded-lg border border-green-600 text-green-700 font-medium hover:bg-green-50 inline-flex items-center gap-2"
      >
        <MessageCircle size={18} /> {t.confirm.whatsapp}
      </a>
    </div>
  );

  let content: React.ReactNode;
  if (state === 'loading' || (polling && booking?.status === 'pending')) {
    content = card(<Loader2 size={32} className="animate-spin" />, t.confirm.checking, '', 'bg-blue-100 text-blue-700');
  } else if (state === 'notfound') {
    content = card(<XCircle size={32} />, t.confirm.notFoundTitle, t.confirm.notFoundText, 'bg-red-100 text-red-600', actions('book'));
  } else if (state === 'error' || !booking) {
    content = card(
      <AlertTriangle size={32} />,
      t.confirm.pendingTitle,
      t.errors.generic,
      'bg-yellow-100 text-yellow-700',
      <div className="mt-6">
        <button type="button" onClick={startPolling} className="px-6 py-3 rounded-lg bg-blue-700 text-white font-medium">
          {t.confirm.refresh}
        </button>
      </div>,
    );
  } else if (booking.status === 'confirmed') {
    content = card(
      <CheckCircle2 size={36} />,
      t.confirm.confirmedTitle,
      booking.emailSent ? t.confirm.confirmedText : t.confirm.confirmedTextSending,
      'bg-green-100 text-green-600',
      <>
        {details}
        <p className="mt-4 text-sm text-gray-700">{booking.type === 'online' ? t.confirm.onlineNote : t.confirm.officeNote}</p>
        {actions('home')}
      </>,
    );
  } else if (booking.status === 'paid_conflict') {
    content = card(<AlertTriangle size={32} />, t.confirm.conflictTitle, t.confirm.conflictText, 'bg-yellow-100 text-yellow-700', <>{details}{actions('home')}</>);
  } else if (booking.status === 'pending') {
    content = card(
      <Clock size={32} />,
      t.confirm.pendingTitle,
      t.confirm.pendingText,
      'bg-yellow-100 text-yellow-700',
      <div className="mt-6">
        <button type="button" onClick={startPolling} className="px-6 py-3 rounded-lg bg-blue-700 text-white font-medium">
          {t.confirm.refresh}
        </button>
      </div>,
    );
  } else {
    content = card(<XCircle size={32} />, t.confirm.notPaidTitle, t.confirm.notPaidText, 'bg-red-100 text-red-600', actions('book'));
  }

  return (
    <div className="min-h-screen bg-gray-50 py-16">
      <div className="max-w-3xl mx-auto px-4" role="status" aria-live="polite" aria-atomic="true">
        {content}
      </div>
    </div>
  );
};

export default BookingConfirmation;
