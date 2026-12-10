# تكامل قسم «روابط وخدمات إلكترونية هامة» مع Apps Script الحالي

هذه مذكرة دمج لمشروع Apps Script الحالي نفسه. لا تنشئ مشروعًا جديدًا، ولا تضيف كلمة مرور أو خطوة دخول أو عميل OAuth أو إعدادات OAuth.

## الملفات

- `important-services-central-storage.gs`: الدوال الجديدة المضافة لقسم الخدمات فقط.
- `IMPORTANT-SERVICES-INTEGRATION.md`: نقاط الدمج والاستبدال والفحوصات.
- `reference-only/الاخير.gs`: نسخة مرجعية للمراجعة فقط، وليست إثباتًا على الكود المنشور الحي.

## توافق الواجهة والخادم

واجهة `index.html` تستخدم `IMPORTANT_SERVICES_SCRIPT_URL = GOOGLE_SCRIPT_URL`؛ أي أنها توجه طلبات القسم إلى عنوان Apps Script الحالي نفسه. لا يتغير `GOOGLE_SCRIPT_URL` ولا بقية عمليات الموقع.

الواجهة ترسل POST كـ HTML form عادي (حقول مخفية)، لذلك `e.parameter` في `doPost(e)` يستقبل `action`, `origin`, `nonce`, `token`, `adminSessionToken`, و`settings` دون الحاجة إلى تحليل `postData.contents`.

## التعديلات المطلوبة داخل المصدر الحالي

### 1) إضافة دوال الملف الجديد

أضف محتوى `important-services-central-storage.gs` كاملًا إلى مشروع Apps Script الحالي، كملف مصدر إضافي أو في نهاية ملف موجود. لا تستبدل الدوال العامة الموجودة مثل `verifyAdminToken` أو `verifyAdminSession` أو `outputWithCallback` أو `jsonOutput` أو `isFolderInsideFolder`.

### 2) تعديل `doGet(e)`

بعد تعريف `p` و`action` مباشرة، أضف هذا المسار قبل بقية الفروع أو قبل الاستجابة الافتراضية:

```js
if (action === "importantServices") {
  try {
    return outputWithCallback(getImportantServicesPublic_(), p.callback);
  } catch (error) {
    return outputWithCallback({
      success: false,
      message: error && error.message
        ? error.message
        : "تعذر تحميل الخدمات الإلكترونية."
    }, p.callback);
  }
}
```

هذا GET عام؛ لا يطلب تسجيل دخول، ويعيد الخدمات المنشورة فقط. إذا لم يوجد مخزن بعد، يعيد إعدادات فارغة دون إنشاء مجلد أو ملف.

### 3) تعديل `doPost(e)` داخل كتلة `try`

أضف قبل الاستجابة الافتراضية للعملية غير المعروفة:

```js
if (action === "getImportantServicesAdmin") {
  return getImportantServicesAdmin_(p);
}
if (action === "saveImportantServices") {
  return saveImportantServices_(p);
}
```

### 4) تعديل كتلة `catch` داخل `doPost(e)`

بعد استخراج `message` أضف:

```js
if (
  action === "getImportantServicesAdmin" ||
  action === "saveImportantServices"
) {
  return importantServicesPostMessage_(p, {
    success: false,
    message: message
  });
}
```

الدالتان الجديدتان تعالجان أخطاء التحقق والتخزين داخليًا؛ هذا الفرع يغطي أخطاء التوجيه غير المتوقعة.

## الدوال الموجودة التي لا تُستبدل

- `doGet(e)`: تعديل إضافة مسار GET فقط، وليس استبدال الدالة كاملة.
- `doPost(e)`: تعديل إضافة مساري POST وفرع أخطاء فقط، وليس استبدال الدالة كاملة.
- `verifyAdminToken(token)`: تبقى كما هي.
- `verifyAdminSession(token)`: تبقى كما هي.
- `outputWithCallback(data, callback)`: تبقى كما هي.
- `jsonOutput(data)`: تبقى كما هي.
- `isFolderInsideFolder(folder, parentFolderId)`: تبقى كما هي.

## الحماية والتخزين

- كل طلب إداري يستدعي دالتي التحقق الأصليتين `verifyAdminToken` و`verifyAdminSession` داخل المشروع نفسه.
- لا تُقبل الطلبات إلا من أصل موجود بالفعل في `ALLOWED_PAGE_ORIGINS`.
- الردود الإدارية ترسل `postMessage` إلى الأصل المسموح نفسه، مع `nonce`، والواجهة تتحقق من مصدر الرسالة وإطار الطلب.
- مجلد Drive وملف JSON ينشآن عند أول حفظ إداري موثّق فقط. يجب فحص صلاحيات المشاركة الفعلية في Drive قبل الاعتماد؛ لا تعتبر هذه المذكرة دليلًا على إعدادات المشاركة.
- `ScriptProperties` تحتفظ بمعرّفي المجلد والملف فقط.
- القراءة العامة لا تعرض العناصر المخفية أو أي معلومات إدارية.
- يستخدم `ScriptLock` لتنسيق القراءة/إنشاء المخزن والكتابة ومنع الكتابات المتزامنة المتداخلة.
- الحد الأقصى 100 خدمة و80,000 حرف.
- الروابط الخارجية يجب أن تكون HTTPS، وكل خدمة تحتاج رابطًا أصليًا لزر الفتح البديل. التضمين محصور بمسار Google Forms المباشر viewform أو Microsoft Forms Pages/ResponsePage.aspx؛ الروابط المختصرة لا تُحوّل تلقائيًا إلى تضمين.
- لا يوجد `localStorage` كمصدر لحفظ بيانات القسم.

## نقاط فحص توافق قبل النشر

1. تأكيد أن `GOOGLE_SCRIPT_URL` في الفرع ما زال عنوان Apps Script الحالي نفسه.
2. دمج الدوال ونقاط `doGet` و`doPost` في نسخة من المصدر الحالي، دون استبدال وظائف أخرى.
3. اختبار GET عام قبل أول حفظ: `?action=importantServices&callback=...` ويجب أن يعيد JSONP صالحًا مع قائمة فارغة.
4. اختبار GET بعد الحفظ: لا تظهر إلا الخدمات التي `visible === true`.
5. اختبار POST الإدارة بعد تسجيل الدخول الحالي فقط: يجب أن تنجح قراءة الإدارة والحفظ دون خطوة دخول جديدة.
6. اختبار رفض Google token غير صحيح، والجلسة المفقودة/المنتهية، والأصل غير المسموح.
7. اختبار رابط HTTPS صحيح، ورابط HTTP مرفوض، وروابط Google Forms بصيغة viewform وMicrosoft Forms بصيغة Pages/ResponsePage.aspx، والتأكد من إضافة معامل التضمين تلقائيًا، ورفض أي iframe من نطاق آخر.
8. اختبار الإضافة والتعديل والإخفاء والإظهار والحذف وإعادة الترتيب، مع 100 عنصر وحد 80,000 حرف.
9. التأكد من أن المجلد والملف غير مشاركين مع الجمهور، وأن ملف البيانات يظل داخل المجلد المعتمد.
10. اختبار بقية وظائف الموقع الحالية للتأكد من عدم تأثرها.

## الحالة الحالية وحدود التنفيذ

- هذا التعديل يجهز المصدر داخل فرع GitHub التجريبي فقط.
- لم يتم تعديل مشروع Apps Script الحي أو نشر إصدار جديد.
- لا يمكن اعتبار نسخة `reference-only/الاخير.gs` مطابقة تلقائيًا لما هو منشور حاليًا؛ يلزم مطابقة المصدر الفعلي في محرر Apps Script قبل نشر الدمج.
- لا يتم دمج الفرع إلى `main` أو تغيير الإنتاج إلا بموافقة صريحة مستقلة.


## استكمال الواجهة على فرع المعاينة

- رابط الخدمة الأصلي أصبح إلزاميًا لكل عنصر، بما في ذلك النماذج، لضمان بقاء زر الفتح الخارجي متاحًا إذا منع المتصفح عرض iframe.
- الواجهة والخادم يضيفان معامل التضمين إلى Google Forms (embedded=true) وMicrosoft Forms المباشر (embed=true).
- لا تُحوّل روابط Microsoft المختصرة /r/ تلقائيًا؛ تبقى روابط فتح خارجي فقط.
- معاينة OG الاختيارية أضيفت في واجهة الموقع فقط، ولا تحتاج تعديلًا إضافيًا في Apps Script أو مخزن Drive. يحاول المتصفح قراءة `og:title` و`og:description` و`og:image` مباشرة من الرابط عبر CORS، مع مهلة 5 ثوانٍ، وحد قراءة 512 KiB، ومن دون إرسال ملفات تعريف الارتباط أو مُحيل الصفحة. لا تُقبل إلا صفحات HTTPS من أسماء نطاقات (لا عناوين IP أو localhost)، وتُعرض البيانات كنص آمن، وتُقبل صورة HTTPS فقط. إذا منع الموقع CORS أو لم يرسل بيانات OG أو لم تكن الاستجابة HTML، لا تظهر صورة بديلة ولا بيانات مصطنعة، ويظل زر الرابط العادي ظاهرًا. لا يوجد وسيط أو مزود خارجي أو خدمة مدفوعة.
