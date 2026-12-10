# تفعيل التخزين المركزي لقسم الروابط والخدمات — بيئة اختبار

هذا تكامل تجريبي مستقل. لا يغيّر Apps Script المنشور ولا موقع الإنتاج، ولا ينشئ مشروع Google Apps Script تلقائيًا.

## الملفات
- `important-services-central-storage.gs`: دوال التخزين والتحقق وواجهات GET/POST المساعدة.
- `IMPORTANT-SERVICES-INTEGRATION.md`: خطوات الدمج والاختبار.
- المصدر المرجعي الذي يجب بناء نسخة الاختبار منه محفوظ في مكتبة الملفات باسم `Apps-Script-code-reference-2026-12-10.gs`.

## نقاط الدمج الدقيقة في المصدر المرجعي
### 1) داخل `doGet(e)`
بعد:
```js
const p = (e && e.parameter) ? e.parameter : {};
const action = p.action || "";
```
أضف:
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
المعالجة هنا مهمة حتى يرجع JSONP صالحًا عند تعذر Drive بدل رد HTML يكسر تحميل `script`.

### 2) داخل `doPost(e)` في كتلة `try`
أضف قبل الاستجابة الافتراضية للعملية غير المعروفة:
```js
if (action === "getImportantServicesAdmin") {
  return getImportantServicesAdmin_(p);
}
if (action === "saveImportantServices") {
  return saveImportantServices_(p);
}
```

### 3) داخل `doPost(e)` في كتلة `catch`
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
الدوال نفسها تلتقط أخطاء التحقق والتخزين، والفرع أعلاه يلتقط أخطاء dispatch غير المتوقعة.

## فحوصات المطابقة التي أُجريت على المرجع
- `outputWithCallback(data, callback)` موجود ويقبل أسماء callbacks بصيغة JavaScript.
- `jsonOutput(data)` موجود.
- `ALLOWED_PAGE_ORIGINS` موجود ويحتوي أصل موقع GitHub Pages المعتمد.
- `verifyAdminToken(token)` و`verifyAdminSession(token)` موجودتان، وتُستدعيان معًا في قراءتي الإدارة والحفظ.
- `isFolderInsideFolder(folder, parentFolderId)` موجود؛ يقبل عنصر Drive له `getParents()`، ويمكن استعماله للتحقق من أن ملف JSON داخل المجلد المعتمد.
- واجهة الموقع ترسل `token` و`adminSessionToken` و`origin` و`nonce`، وتنتظر `type: "importantServicesResult"` مع مطابقة مصدر الرسالة وإطار الطلب.
- واجهة الموقع تطلب GET باسم `importantServices` وتتوقع `{success:true, settings:{...}}`.

## سلوك التخزين والحماية
- لا تتم مشاركة مجلد التخزين أو ملف JSON مع الجمهور.
- `ScriptProperties` تحتفظ بمعرّفي المجلد والملف فقط.
- القراءة العامة لا تنشئ أي عنصر في Drive؛ إذا لم يوجد مخزن بعد، ترجع إعدادات افتراضية فارغة.
- أول حفظ إداري ناجح فقط ينشئ المجلد والملف، بعد التحقق من Google token والجلسة الإدارية.
- GET العام يعيد الخدمات ذات `visible === true` فقط.
- POST الإدارة يعيد كل الخدمات، بما فيها المخفية، بعد التحقق المزدوج.
- لا ينفّذ HTML خامًا؛ التضمين محدود بنطاقات Google Forms وMicrosoft Forms.
- يستخدم قفل ScriptLock عند إنشاء المخزن وعند الكتابة.
- الحدود: 100 خدمة و80,000 حرف للبيانات.

## إعداد أصل المعاينة للاختبار فقط

رابط المعاينة الثابت للفرع الحالي:
`https://omar-school-image-preview-2026120-git-8a72a9-dodydiaa-2012-8141.vercel.app`

إذا كان الاختبار سيُجرى من معاينة Vercel، فأضف هذا الأصل حرفيًا إلى `ALLOWED_PAGE_ORIGINS` داخل مشروع Apps Script التجريبي فقط، ولا تضفه إلى مشروع الإنتاج.

تنبيه مهم: تسجيل Google في صفحة المعاينة يعتمد أيضًا على إعدادات Authorized JavaScript origins في عميل OAuth. المرجع الحالي يستخدم عميل OAuth نفسه الخاص بالموقع؛ لا تغيّر إعداداته المشتركة لمجرد الاختبار. يلزم عميل OAuth تجريبي منفصل أو طريقة اختبار معتمدة لا تكشف/تشارك رموز الدخول. لم يتم تعديل إعدادات OAuth أو إضافة أصل المعاينة إليها.

## خطة الاختبار قبل أي نشر
1. أنشئ مشروع Apps Script جديدًا مستقلًا للاختبار من نسخة المرجع، ولا تعدّل المشروع المنشور.
2. أضف ملف الدوال هذا وادمج نقاط `doGet` و`doPost` أعلاه.
3. راجع إعدادات النشر التجريبي وصلاحية الوصول قبل إتاحة رابط الاختبار.
4. اختبر GET قبل أي حفظ: يجب أن يعيد إعدادات افتراضية فارغة، وألا ينشئ مجلدًا أو ملفًا في Drive.
5. اختبر GET بعد إضافة خدمات تجريبية: يجب ألا يعيد العناصر المخفية.
6. اختبر POST الإدارة برمز Google صحيح وجلسة صحيحة، ثم اختبر رفض الرمز الخاطئ والجلسة المنتهية أو المفقودة.
7. اختبر حفظ رابط HTTPS، وGoogle Forms، وMicrosoft Forms؛ وارفض HTTP وHTML الخام والنطاقات غير المسموحة للتضمين.
8. اختبر أن مجلد وملف البيانات خاصان، وأن تعديل/نقل الملف خارج المجلد يوقف الوصول إليه.
9. اختبر الموقع على معاينة Vercel باستخدام عنوان Apps Script التجريبي فقط.
10. لا تغيّر عنوان Apps Script في إعداد الإنتاج، ولا تنشر على الإنتاج، إلا بعد مراجعة النتائج وموافقة صريحة مستقلة.

## ما لم يتم
لم يتم إنشاء مشروع Apps Script داخل حساب Google، ولم يتم النشر التجريبي أو إنشاء مجلد Drive. لا تتوفر في هذه الجلسة أداة مباشرة لإنشاء/نسخ مشروع Apps Script؛ لذلك جهزنا كود التكامل وتعليماته داخل فرع GitHub التجريبي دون لمس حساب Google أو الإنتاج.
