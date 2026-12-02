# ربط توسعة قوائم فصول تانية بنسخة Apps Script المعتمدة

هذه مذكرة دمج للمراجعة فقط. لا تحتوي أسرارًا أو بيانات اعتماد، ولا تعني أن التعديل نُشر.

## الملف الذي يضاف

انسخ محتوى الملف كاملًا:

`reference-only/توسعة-قوائم-فصول-تانية.gs`

إلى مشروع Apps Script المعتمد، على مستوى الملف (top-level)، بعد الدوال المساعدة الحالية. لا تضعه داخل `doGet` أو `doPost` أو داخل دالة أخرى.

يضيف الملف ثوابت الصف الثاني ودواله المستقلة، ولا يستبدل دوال الصف الأول. لا تعدّل `ALLOWED_CLASSES` أو `SCHEDULE_FOLDER_NAME` أو دوال الصف الأول.

## 1) إضافة مسارات GET

داخل `doGet(e))، بعد قراءة `action` وبجوار مسارات القوائم الحالية، أضف:

```javascript
if (action === "secondGradeScheduleUploadStatus") {
  return getSecondGradeScheduleUploadStatus(p);
}

if (action === "secondGradeSchedules") {
  return outputWithCallback(
    {
      success: true,
      schedules: getSecondGradeSchedules()
    },
    p.callback
  );
}
```

قراءة القوائم متاحة للزوار مثل قراءة قوائم الصف الأول؛ أما الاستعلام عن نتيجة الرفع فيتحقق من Origin ورمز Google وجلسة المسؤول داخل `getSecondGradeScheduleUploadStatus`.

## 2) إضافة مسارات POST

داخل `doPost(e)`، داخل كتلة `try` وبجوار مسارات قوائم الصف الأول، أضف:

```javascript
if (action === "uploadSecondGradeSchedule") {
  return uploadSecondGradeScheduleImage(p);
}

if (action === "deleteSecondGradeSchedule") {
  return deleteSecondGradeScheduleImage(p);
}

if (action === "bulkDeleteSecondGradeSchedules") {
  return bulkDeleteSecondGradeSchedules(p);
}
```

## 3) توجيه أخطاء الرفع في catch الخارجي

داخل `catch (error)` في `doPost`، بعد تعريف `message` وقبل مسارات الرفع الأخرى، أضف:

```javascript
if (action === "uploadSecondGradeSchedule") {
  return secondGradeScheduleUploadPostMessage(p, {
    success: false,
    message: message
  });
}
```

دالة الرفع نفسها تتعامل مع أخطائها المعتادة وتعيد رسالة `postMessage`؛ هذا المسار الخارجي يغطي أي خطأ غير متوقع يصل إلى catch العام.

## 4) الاعتماديات التي يجب أن تبقى كما هي

تعتمد التوسعة على دوال موجودة بالفعل في نسخة Apps Script المرجعية:

- `ALLOWED_PAGE_ORIGINS`
- `verifyAdminToken` و`verifyAdminSession`
- `decodeImageData` و`MAX_FILE_SIZE`
- `getSafeFileName` و`getImageUrl`
- `setPublicImage`
- `isFileInsideFolder`
- `outputWithCallback` و`jsonOutput`

لا تنشئ نسخًا ثانية من هذه الدوال ولا تعدّلها من أجل الصف الثاني. التوسعة تستخدم ثابتًا مستقلًا `SECOND_GRADE_CLASSES` للفصول 2/1–2/6، ومجلدًا مستقلًا اسمه `قوائم فصول تانية`.

## 5) فحوص قبل النشر

- التأكد من وجود مجلد Drive واحد فقط بالاسم `قوائم فصول تانية`.
- التأكد من أن `ALLOWED_PAGE_ORIGINS` يتضمن أصل موقع الإنتاج الصحيح.
- اختبار القراءة للفصول الستة.
- اختبار رفض رفع فصل خارج 2/1–2/6، ورفض Origin غير مسموح، ورمز Google أو جلسة مسؤول غير صالحة.
- اختبار رفع صورة، واستبدالها، والتحقق من أن القديمة انتقلت إلى سلة المهملات.
- اختبار رفض حذف ملف خارج مجلد الصف الثاني أو لا يحمل وصف الفصل المطابق.
- اختبار الحذف الفردي والجماعي، بما في ذلك اختيار ملف غير تابع للمجلد.
- التأكد من أن عمليات الصف الأول ما زالت تعمل دون تغيير.
- التأكد من سياسة مشاركة الصور: `setPublicImage` تجعل الصورة قابلة للعرض لمن لديه الرابط، كما في قوائم الصف الأول.

## حالة التنفيذ

- أُعدّت هذه التعليمات من مراجعة ملف Apps Script المرجعي وملف توسعة الصف الثاني.
- لم يتم تعديل مشروع Apps Script المنشور أو تشغيله.
- لم يتم إجراء عمليات فعلية على Google Drive.
- لا يُعتبر هذا الدمج مختبرًا أو جاهزًا للنشر قبل تنفيذ قائمة الفحوص أعلاه.
