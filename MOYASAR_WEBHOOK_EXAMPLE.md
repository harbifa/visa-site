> ⛔ **هذا الدليل ملغي (ديسمبر 2026).** يشرح طريقة دفع وwebhook قديمة ما عادت مستخدمة، وبعض الملفات اللي يذكرها انحذفت.
> نظام الحجز الجديد ينشئ لكل حجز فاتورة من ميسّر فيها رابط إشعار خاص فيها، وما يحتاج أي webhook ولا رمز سري في لوحة ميسّر.
> المرجع المعتمد: `BOOKING_SETUP.md`، والتفاصيل التقنية في `AGENTS.md`.

# مثال عملي لتكوين Webhook في ميسر

> ⚠️ **ملف قديم — تحديث أمني (ديسمبر 2026):** أي متغير يبدأ بـ`VITE_` يصير مكشوفاً في ملفات الموقع العامة.
> المفتاح السري لميسّر اسمه الآن `MOYASAR_SECRET_KEY` (بدون `VITE_`) ويُضاف كـ Secret في Cloudflare فقط، وما فيه حاجة لـ webhook secret.
> المرجع المعتمد: `BOOKING_SETUP.md`.

## 📋 ملء الحقول في ميسر

### 🔗 Webhook Endpoint URL
```
https://shawmekimmigration.com/payment/callback
```
**تغيير مطلوب**: استبدل `shawmekimmigration.com` بدومين موقعك الفعلي

### 🔐 Secret Token
```
YOUR_WEBHOOK_TOKEN
```
**لا تغيير مطلوب**: استخدم هذا الـ token بالضبط

### 📡 HTTP Method
اختر: **POST**

### 🎯 Payment Events
اختر هذه الأحداث:
- ✅ **PAYMENT_PAID** (الدفع تم بنجاح)
- ✅ **PAYMENT_FAILED** (الدفع فشل)
- ✅ **PAYMENT_AUTHORIZED** (الدفع مصرح)
- ✅ **PAYMENT_VOIDED** (الدفع ملغي)

## 📝 ملف .env المطلوب

أضف هذا السطر إلى ملف `.env`:
```env
```

## ✅ مثال كامل للإعدادات

```
Webhook Endpoint URL: https://your-domain.com/payment/callback
Secret Token: YOUR_WEBHOOK_TOKEN
HTTP Method: POST
Payment Events: PAYMENT_PAID, PAYMENT_FAILED, PAYMENT_AUTHORIZED, PAYMENT_VOIDED
```

## 🚀 اختبار الإعدادات

بعد الحفظ، يمكنك اختبار الإعدادات من خلال:
1. إجراء دفعة تجريبية
2. التحقق من وصول الإشعارات إلى `/payment/callback`
3. التأكد من عدم وجود أخطاء في console المتصفح

## 📞 الدعم الفني

إذا واجهت أي مشاكل، تواصل مع:
- دعم ميسر: [support@moyasar.com](mailto:support@moyasar.com)
- الوثائق: [moyasar.com/docs](https://moyasar.com/docs) 