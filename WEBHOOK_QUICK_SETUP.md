> ⛔ **هذا الدليل ملغي (ديسمبر 2026).** يشرح طريقة دفع وwebhook قديمة ما عادت مستخدمة، وبعض الملفات اللي يذكرها انحذفت.
> نظام الحجز الجديد ينشئ لكل حجز فاتورة من ميسّر فيها رابط إشعار خاص فيها، وما يحتاج أي webhook ولا رمز سري في لوحة ميسّر.
> المرجع المعتمد: `BOOKING_SETUP.md`، والتفاصيل التقنية في `AGENTS.md`.

# ⚡ إعداد Webhook سريع

> ⚠️ **ملف قديم — تحديث أمني (ديسمبر 2026):** أي متغير يبدأ بـ`VITE_` يصير مكشوفاً في ملفات الموقع العامة.
> المفتاح السري لميسّر اسمه الآن `MOYASAR_SECRET_KEY` (بدون `VITE_`) ويُضاف كـ Secret في Cloudflare فقط، وما فيه حاجة لـ webhook secret.
> المرجع المعتمد: `BOOKING_SETUP.md`.

## 📋 املأ الحقول في ميسر:

### 1. **Webhook Endpoint URL**
```
https://shawmekimmigration.com/payment/callback
```
⚠️ **استبدل** `shawmekimmigration.com` بدومين موقعك

### 2. **Secret Token**
```
YOUR_WEBHOOK_TOKEN
```
✅ **لا تغير** - استخدم هذا النص بالضبط

### 3. **HTTP Method**
اختر: **POST**

### 4. **Payment Events**
اختر هذه الأحداث:
- ✅ PAYMENT_PAID
- ✅ PAYMENT_FAILED  
- ✅ PAYMENT_AUTHORIZED
- ✅ PAYMENT_VOIDED

### 5. **اضغط Submit**

## 📝 أضف إلى ملف .env:

```env
```

## ✅ انتهى!

بعد هذه الخطوات سيعمل الـ webhook بشكل صحيح. 