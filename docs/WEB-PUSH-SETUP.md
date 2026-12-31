# إعداد إشعارات Web Push لموقع مدرسة عمر بن الخطاب

هذا التنفيذ تجريبي على فرع `feature/web-push-notifications-20261231`. لا يرسل أي إشعار ما لم تُضبط أسرار Cloudflare وخصائص Apps Script يدويًا. يظل جرس الموقع الحالي مستقلًا ويعمل حتى عند غياب إعداد Web Push.

## 1) إنشاء مفاتيح VAPID

من مجلد المشروع شغّل:

```sh
node scripts/generate-web-push-vapid.mjs
```

احتفظ بالقيم الناتجة في مكان آمن. لا ترفع المفتاح الخاص إلى GitHub ولا تضعه في `index.html` أو `sw.js`.

أنشئ رمز إدارة عشوائيًا طويلًا (32 بايت على الأقل) واحتفظ به؛ سيستخدم الرمز نفسه في Cloudflare وخصائص Apps Script.

## 2) تجهيز Cloudflare Pages

في مشروع `omar-bin-elkhatab-school-preview`:

1. أنشئ KV namespace باسم مناسب مثل `school-web-push-subscriptions`.
2. افتح **Settings → Functions → KV namespace bindings**.
3. أضف binding بالاسم الدقيق `PUSH_SUBSCRIPTIONS` واربطه بالـ namespace.
4. في **Settings → Variables and Secrets** أضف القيم لبيئة **Preview**:
   - `PUSH_VAPID_PUBLIC_KEY` — المفتاح العام الناتج.
   - `PUSH_VAPID_PRIVATE_KEY` — المفتاح الخاص الناتج، كـ Secret.
   - `PUSH_VAPID_SUBJECT` — عنوان تواصل صالح بصيغة `mailto:...`.
   - `PUSH_ADMIN_TOKEN` — رمز الإدارة العشوائي، كـ Secret.
5. اربط KV binding نفسه ببيئة Preview. لا تُفعّل Production في هذه المرحلة.

بعد حفظ الإعدادات، أعد نشر Preview للفرع التجريبي كي تتوفر المتغيرات والـ binding.

## 3) ربط Apps Script التجريبي

في **Project Settings → Script properties** لمشروع Apps Script التجريبي أضف:

- `WEB_PUSH_API_URL` = رابط معاينة الفرع الحالي متبوعًا بـ `/api/push/send`.
- `WEB_PUSH_ADMIN_TOKEN` = نفس قيمة `PUSH_ADMIN_TOKEN`.

لا تضف هذه القيم إلى ملفات المصدر أو المستودع. لا تغيّر نشر Apps Script الإنتاجي؛ اختبر أولًا على نسخة/نشر تجريبي منفصل.

## 4) اختبار الموبايل

1. افتح رابط Preview النهائي في Chrome على Android.
2. افتح جرس الإشعارات واضغط **تفعيل إشعارات الموبايل**.
3. وافق على إذن الإشعارات.
4. تحقق من ظهور حالة الاشتراك، ثم انشر إشعار اختبار من نسخة Apps Script التجريبية.
5. اختبر وصول الإشعار والتأكد من أن الضغط عليه يفتح القسم المقصود.

## ملاحظات أمان وتشغيل

- لا يوجد إرسال جماعي مجهول؛ مسار الإرسال يتطلب `PUSH_ADMIN_TOKEN`.
- تُحفظ اشتراكات الأجهزة في Cloudflare KV، ولا تُعرض للزوار.
- الاشتراكات المنتهية (HTTP 404/410) تُحذف تلقائيًا أثناء الإرسال.
- لا يتم إرسال أي شيء إلى المستخدم قبل موافقته على إذن الإشعارات.
- لا تغيّر إعدادات Production أو الموقع الأصلي أو Apps Script الإنتاجي خلال هذا الاختبار.
- يجب إعداد بيئة Production لاحقًا بشكل منفصل بعد نجاح الاختبار وموافقة صاحب الموقع.
