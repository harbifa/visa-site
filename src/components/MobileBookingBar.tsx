import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CalendarCheck } from 'lucide-react';

// Always-visible "Book a consultation" button on phones and tablets, where the
// header link is hidden inside the menu. Hidden on the booking and payment pages.
const MobileBookingBar = () => {
  const { t } = useTranslation();
  const { pathname } = useLocation();

  if (pathname.startsWith('/booking') || pathname.startsWith('/payment')) return null;

  return (
    <>
      {/* Spacer so the fixed bar never covers the end of the footer */}
      <div className="h-20 lg:hidden" aria-hidden="true" />
      <div className="fixed inset-x-0 bottom-0 z-40 lg:hidden bg-white/95 backdrop-blur border-t border-gray-200 px-4 py-3 shadow-[0_-4px_12px_rgba(0,0,0,0.08)]">
        <Link
          to="/booking"
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 hover:bg-blue-800 py-3 text-base font-semibold text-white transition-colors"
        >
          <CalendarCheck size={20} />
          {t('navigation.book_consultation')}
        </Link>
      </div>
    </>
  );
};

export default MobileBookingBar;
