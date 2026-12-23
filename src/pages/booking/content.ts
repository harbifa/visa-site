// EN/AR strings for the consultation booking feature (same pattern as Contact.tsx: local content object).
export const bookingContent = {
  en: {
    hero: {
      title: 'Book a Consultation',
      subtitle: 'One-hour consultation with our certified immigration consultants — in our office or online.',
    },
    steps: ['Consultation type', 'Date & time', 'Your details'],
    type: {
      title: 'Choose consultation type',
      office: { name: 'In-office consultation', desc: 'Meet our consultant at our office in Makkah. Mondays, Wednesdays and Thursdays.' },
      online: { name: 'Online consultation', desc: 'Video call from anywhere. We send you the meeting link before the appointment.' },
      duration: '1 hour',
      vat: 'VAT included',
      sar: 'SAR',
    },
    date: {
      title: 'Choose a date',
      timeTitle: 'Available times',
      morning: 'Morning',
      evening: 'Evening',
      timezone: 'All times are Makkah time (GMT+3).',
      closedDay: 'Not available on this day',
      openDays: { office: 'In-office: Monday, Wednesday and Thursday only', online: 'Fridays closed' },
      noSlots: 'No available times on this day. Please pick another date.',
      pickDay: 'Pick a day on the calendar to see available times.',
      loading: 'Loading available times…',
      loadError: 'Could not load available times. Please try again.',
      retry: 'Retry',
      prevMonth: 'Previous month',
      nextMonth: 'Next month',
      weekdays: ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
      am: 'AM',
      pm: 'PM',
    },
    details: {
      title: 'Your details',
      name: 'Full name',
      email: 'Email address',
      phone: 'Mobile number (WhatsApp preferred)',
      phonePlaceholder: '+9665XXXXXXXX',
      notes: 'What would you like to discuss? (optional)',
      notesPlaceholder: 'e.g. Canada Express Entry, study visa for my son…',
      agree: 'I have read and agree to the',
      refundPolicy: 'Refund Policy',
      summary: 'Booking summary',
      total: 'Total',
      hold: 'Your slot is held for 15 minutes while you complete payment.',
      pay: 'Continue to secure payment',
      paying: 'Redirecting to payment…',
      secure: 'Payment is processed securely by Moyasar. We never see your card details.',
    },
    nav: { back: 'Back', next: 'Next', change: 'Change' },
    resume: {
      title: 'You have an unfinished booking',
      text: 'Your slot is still held. Complete the payment to confirm it, or choose a different time (the unfinished one will be cancelled).',
      continue: 'Continue to payment',
      other: 'Choose a different time',
    },
    errors: {
      slot_taken: 'Sorry, this time was just booked by someone else. Please choose another time.',
      slot_unavailable: 'This time is no longer available. Please choose another time.',
      invalid_name: 'Please enter your full name.',
      invalid_email: 'Please enter a valid email address.',
      invalid_phone: 'Please enter a valid mobile number (8–15 digits, may start with +).',
      invalid_notes: 'Notes are too long (max 1000 characters).',
      too_many_pending: 'You have too many unfinished bookings. Please complete payment or try again in 30 minutes.',
      payment_unavailable: 'The payment service is temporarily unavailable. Please try again shortly.',
      payment_not_configured: 'Online booking is temporarily unavailable. Please contact us on WhatsApp.',
      already_paid: 'You already paid for a booking. Opening it now…',
      checkout_in_progress: 'You already have an unfinished payment for a booking. Continue it below, or try again in a few minutes. If this keeps happening, contact us on WhatsApp.',
      agree: 'Please accept the refund policy to continue.',
      generic: 'Something went wrong. Please try again.',
    },
    confirm: {
      checking: 'Confirming your payment…',
      confirmedTitle: 'Your consultation is confirmed!',
      confirmedText: 'A confirmation email has been sent to you. We look forward to meeting you.',
      confirmedTextSending: 'Your payment is received. A confirmation email is on its way to you. We look forward to meeting you.',
      onlineNote: 'Our team will send you the meeting link before your appointment.',
      officeNote: 'Our office: Al Radhwah Street, An Nuzhah District, Makkah. Please arrive 10 minutes early.',
      reference: 'Booking reference',
      pendingTitle: 'Payment not completed yet',
      pendingText: 'We have not received a confirmed payment for this booking. If you just paid, please wait a moment and refresh.',
      refresh: 'Refresh',
      notPaidTitle: 'This booking was not completed',
      notPaidText: 'The payment was not completed and the time slot was released. You can book again.',
      conflictTitle: 'Payment received — we will contact you',
      conflictText: 'Your payment was received but we could not secure the selected time (it was taken or its time had passed). Our team will contact you to choose another time or refund you in full.',
      notFoundTitle: 'Booking not found',
      notFoundText: 'We could not find this booking. Please check the link or contact us.',
      bookAgain: 'Book a consultation',
      home: 'Back to home',
      whatsapp: 'Contact us on WhatsApp',
    },
  },
  ar: {
    hero: {
      title: 'احجز استشارة',
      subtitle: 'استشارة لمدة ساعة مع مستشارينا المعتمدين في الهجرة — حضورياً في المكتب أو أونلاين.',
    },
    steps: ['نوع الاستشارة', 'التاريخ والوقت', 'بياناتك'],
    type: {
      title: 'اختر نوع الاستشارة',
      office: { name: 'استشارة حضورية في المكتب', desc: 'قابل المستشار في مكتبنا بمكة المكرمة، أيام الاثنين والأربعاء والخميس.' },
      online: { name: 'استشارة أونلاين', desc: 'مكالمة فيديو من أي مكان، ونرسل لك رابط الاجتماع قبل الموعد.' },
      duration: 'ساعة واحدة',
      vat: 'شامل الضريبة',
      sar: 'ريال',
    },
    date: {
      title: 'اختر اليوم',
      timeTitle: 'الأوقات المتاحة',
      morning: 'الفترة الصباحية',
      evening: 'الفترة المسائية',
      timezone: 'كل الأوقات بتوقيت مكة المكرمة.',
      closedDay: 'غير متاح في هذا اليوم',
      openDays: { office: 'الحضور في المكتب: الاثنين والأربعاء والخميس فقط', online: 'الجمعة إجازة' },
      noSlots: 'لا توجد أوقات متاحة في هذا اليوم. اختر يوماً آخر.',
      pickDay: 'اختر يوماً من التقويم لعرض الأوقات المتاحة.',
      loading: 'جارٍ تحميل الأوقات المتاحة…',
      loadError: 'تعذّر تحميل الأوقات المتاحة. حاول مرة أخرى.',
      retry: 'إعادة المحاولة',
      prevMonth: 'الشهر السابق',
      nextMonth: 'الشهر التالي',
      weekdays: ['سبت', 'أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة'],
      am: 'ص',
      pm: 'م',
    },
    details: {
      title: 'بياناتك',
      name: 'الاسم الكامل',
      email: 'البريد الإلكتروني',
      phone: 'رقم الجوال (يفضّل الواتساب)',
      phonePlaceholder: '+9665XXXXXXXX',
      notes: 'وش الموضوع اللي تبغى تناقشه؟ (اختياري)',
      notesPlaceholder: 'مثال: الهجرة السريعة لكندا، تأشيرة دراسة لابني…',
      agree: 'قرأت وأوافق على',
      refundPolicy: 'سياسة الاسترجاع',
      summary: 'ملخص الحجز',
      total: 'الإجمالي',
      hold: 'نحجز لك الموعد 15 دقيقة لين تكمل الدفع.',
      pay: 'المتابعة إلى الدفع الآمن',
      paying: 'جارٍ تحويلك إلى صفحة الدفع…',
      secure: 'الدفع يتم بأمان عن طريق ميسّر، ولا نطّلع على بيانات بطاقتك.',
    },
    nav: { back: 'رجوع', next: 'التالي', change: 'تغيير' },
    resume: {
      title: 'عندك حجز لم يكتمل',
      text: 'موعدك ما زال محجوزاً لك. أكمل الدفع لتأكيده، أو اختر وقتاً آخر (وبنلغي الحجز غير المكتمل).',
      continue: 'إكمال الدفع',
      other: 'اختيار وقت آخر',
    },
    errors: {
      slot_taken: 'للأسف هذا الموعد انحجز للتو. اختر وقتاً آخر.',
      slot_unavailable: 'هذا الموعد لم يعد متاحاً. اختر وقتاً آخر.',
      invalid_name: 'اكتب اسمك الكامل.',
      invalid_email: 'اكتب بريداً إلكترونياً صحيحاً.',
      invalid_phone: 'اكتب رقم جوال صحيح (من 8 إلى 15 رقماً، ويمكن أن يبدأ بـ+).',
      invalid_notes: 'الملاحظات طويلة جداً (الحد 1000 حرف).',
      too_many_pending: 'عندك حجوزات كثيرة لم تكتمل. أكمل الدفع أو حاول بعد 30 دقيقة.',
      payment_unavailable: 'خدمة الدفع غير متاحة مؤقتاً. حاول بعد قليل.',
      payment_not_configured: 'الحجز الإلكتروني متوقف مؤقتاً. تواصل معنا على الواتساب.',
      already_paid: 'عندك حجز مدفوع مسبقاً، بنفتحه لك الحين…',
      checkout_in_progress: 'عندك عملية دفع لم تكتمل لحجز سابق. أكملها من الأسفل، أو حاول مرة أخرى بعد دقائق. وإذا تكررت المشكلة تواصل معنا على الواتساب.',
      agree: 'وافق على سياسة الاسترجاع للمتابعة.',
      generic: 'صار خطأ. حاول مرة أخرى.',
    },
    confirm: {
      checking: 'جارٍ تأكيد الدفع…',
      confirmedTitle: 'تم تأكيد حجز استشارتك!',
      confirmedText: 'أرسلنا لك رسالة تأكيد على بريدك الإلكتروني. نتطلع لمقابلتك.',
      confirmedTextSending: 'استلمنا دفعتك، ورسالة التأكيد في طريقها لبريدك الإلكتروني. نتطلع لمقابلتك.',
      onlineNote: 'سيرسل لك فريقنا رابط الاجتماع قبل الموعد.',
      officeNote: 'مكتبنا: شارع الرضوة، حي النزهة، مكة المكرمة. نرجو الحضور قبل الموعد بـ10 دقائق.',
      reference: 'رقم الحجز',
      pendingTitle: 'لم يكتمل الدفع بعد',
      pendingText: 'ما وصلنا تأكيد الدفع لهذا الحجز. إذا دفعت للتو انتظر لحظة وحدّث الصفحة.',
      refresh: 'تحديث',
      notPaidTitle: 'هذا الحجز لم يكتمل',
      notPaidText: 'لم يكتمل الدفع وتم إلغاء حجز الموعد. تقدر تحجز من جديد.',
      conflictTitle: 'استلمنا دفعتك — بنتواصل معك',
      conflictText: 'استلمنا الدفع لكن ما قدرنا نثبّت الموعد (انحجز لغيرك أو فات وقته). فريقنا بيتواصل معك لاختيار موعد بديل أو استرجاع المبلغ كاملاً.',
      notFoundTitle: 'الحجز غير موجود',
      notFoundText: 'ما لقينا هذا الحجز. تأكد من الرابط أو تواصل معنا.',
      bookAgain: 'احجز استشارة',
      home: 'الرجوع للرئيسية',
      whatsapp: 'تواصل معنا على الواتساب',
    },
  },
} as const;

export type BookingLang = keyof typeof bookingContent;

/** Browser-side memory of the checkout this browser opened last (booking id only). */
export const CHECKOUT_STORAGE_KEY = 'shawamek.booking.checkout';
const CHECKOUT_MEMORY_MS = 2 * 60 * 60_000;

export const rememberCheckout = (bookingId: string) => {
  try {
    localStorage.setItem(CHECKOUT_STORAGE_KEY, JSON.stringify({ id: bookingId, at: Date.now() }));
  } catch {
    /* storage unavailable (private mode) */
  }
};

export const recalledCheckout = (): string | null => {
  try {
    const raw = localStorage.getItem(CHECKOUT_STORAGE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { id?: unknown; at?: unknown };
    if (typeof v.id === 'string' && typeof v.at === 'number' && Date.now() - v.at < CHECKOUT_MEMORY_MS) return v.id;
  } catch {
    /* ignore */
  }
  return null;
};

export const forgetCheckout = (bookingId?: string) => {
  try {
    if (!bookingId || recalledCheckout() === bookingId) localStorage.removeItem(CHECKOUT_STORAGE_KEY);
  } catch {
    /* ignore */
  }
};

export const WHATSAPP_URL = 'https://wa.me/966501367513';

export const formatHour = (hour: number, lang: BookingLang) => {
  const t = bookingContent[lang].date;
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:00 ${hour < 12 ? t.am : t.pm}`;
};

export const formatDateLong = (date: string, lang: BookingLang) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)));
};
