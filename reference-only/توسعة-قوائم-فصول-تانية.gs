/**
 * إضافة مستقلة لقوائم فصول تانية (2/1 إلى 2/6).
 * مصدر المراجعة: نسخة Apps Script التي أرسلها المستخدم بتاريخ 2026-12-02.
 *
 * مهم: هذا ملف توسعة للمراجعة فقط، وليس منشورًا على Apps Script.
 * أضف الثوابت والدوال إلى مشروع Apps Script، ثم أضف مسارات doGet/doPost
 * الواردة في آخر الملف. لا تستبدل الدوال الأصلية لقوائم الصف الأول.
 */
const SECOND_GRADE_SCHEDULE_FOLDER_NAME = "قوائم فصول تانية";
const SECOND_GRADE_CLASSES = ["2/1", "2/2", "2/3", "2/4", "2/5", "2/6"];

function getSecondGradeScheduleFolder() {
  const folders = DriveApp.getFoldersByName(SECOND_GRADE_SCHEDULE_FOLDER_NAME);

  if (!folders.hasNext()) {
    throw new Error("مجلد قوائم فصول تانية غير موجود في Google Drive");
  }

  const folder = folders.next();

  if (folders.hasNext()) {
    throw new Error("يوجد أكثر من مجلد باسم قوائم فصول تانية؛ أوقفنا العملية لتجنب استخدام مجلد غير مقصود");
  }

  return folder;
}
function assertSecondGradeScheduleOrigin_(p) {
  const origin = String((p && p.origin) || "");
  if (!ALLOWED_PAGE_ORIGINS.includes(origin)) {
    throw new Error("مصدر الطلب غير مسموح");
  }
}

function isAllowedSecondGradeClass(className) {
  return SECOND_GRADE_CLASSES.indexOf(String(className || "").trim()) !== -1;
}

function secondGradeScheduleUploadPostMessage(p, result) {
  p = p || {};

  const requestedOrigin = String(p.origin || "");
  const allowedOrigin = ALLOWED_PAGE_ORIGINS.includes(requestedOrigin)
    ? requestedOrigin
    : "";

  if (!allowedOrigin) {
    return jsonOutput({
      success: false,
      message: "مصدر الطلب غير مسموح"
    });
  }

  const payload = JSON.stringify({
    type: "secondGradeScheduleUploadResult",
    nonce: String(p.nonce || ""),
    result: result || {}
  }).replace(/</g, "\\u003c");

  const html =
    "<!DOCTYPE html><html><body><script>" +
    "window.top.postMessage(" + payload + ", " +
    JSON.stringify(allowedOrigin) + ");" +
    "</script></body></html>";

  return HtmlService
    .createHtmlOutput(html)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function getSecondGradeSchedules() {
  const folder = getSecondGradeScheduleFolder();
  const files = folder.getFiles();
  const schedules = {};

  SECOND_GRADE_CLASSES.forEach(function(className) {
    schedules[className] = null;
  });

  while (files.hasNext()) {
    const file = files.next();

    if (!file.getMimeType().startsWith("image/")) {
      continue;
    }

    const description = file.getDescription() || "";
    const match = description.match(/^SECOND_GRADE_CLASS:(2\/[1-6])$/);

    if (!match) {
      continue;
    }

    const className = match[1];

    if (!isAllowedSecondGradeClass(className)) {
      continue;
    }

    const updatedAt = file.getLastUpdated().getTime();
    const current = schedules[className];

    // عند وجود أكثر من صورة للفصل، اعرض الأحدث بدل الاعتماد على ترتيب Drive.
    if (!current || updatedAt > current.updatedAt) {
      schedules[className] = {
        className: className,
        id: file.getId(),
        name: file.getName(),
        url: getImageUrl(file.getId()),
        updatedAt: updatedAt
      };
    }
  }

  return schedules;
}


/* =========================
   GET
========================= */

function uploadSecondGradeScheduleImage(p) {
  p = p || {};
  const startedAt = Date.now();
  const timings = {};
  const mark = (name, start) => { timings[name] = Date.now() - start; };
  const nonce = String(p.nonce || "");
  const validNonce = /^[A-Za-z0-9_-]{10,120}$/.test(nonce);
  const lock = LockService.getScriptLock();
  let lockAcquired = false;
  let newFile = null;
  let uploadCompleted = false;

  try {
    assertSecondGradeScheduleOrigin_(p);
    if (!validNonce) throw new Error("رقم طلب رفع القائمة غير صالح");

    let t = Date.now();
    verifyAdminToken(p.token || "");
    verifyAdminSession(p.adminSessionToken || "");
    mark("التحقق من الصلاحيات", t);

    const className = String(p.className || "").trim();
    const fileName = getSafeFileName(p.fileName);
    const mimeType = p.mimeType || "";
    const data = p.data || "";

    if (!isAllowedSecondGradeClass(className)) throw new Error("الفصل المحدد غير مسموح به");
    if (!data) throw new Error("لم يتم إرسال صورة");

    t = Date.now();
    const bytes = decodeImageData(data, mimeType);
    mark("فك بيانات الصورة", t);

    t = Date.now();
    lock.waitLock(25000);
    lockAcquired = true;
    mark("انتظار القفل", t);

    cleanupOldSecondGradeScheduleUploadResults_();

    const props = PropertiesService.getScriptProperties();
    const resultKey = "SECOND_GRADE_SCHEDULE_UPLOAD_RESULT_" + nonce;
    const previous = props.getProperty(resultKey);

    if (previous) {
      try {
        const saved = JSON.parse(previous);
        if (saved.savedAt && Date.now() - saved.savedAt < 10 * 60 * 1000) {
          return secondGradeScheduleUploadPostMessage(p, saved.result || {
            success: false,
            message: "تم العثور على نتيجة سابقة غير مكتملة."
          });
        }
      } catch (ignored) {}

      props.deleteProperty(resultKey);
    }

    t = Date.now();
    const folder = getSecondGradeScheduleFolder();
    const blob = Utilities.newBlob(bytes, mimeType, fileName);
    newFile = folder.createFile(blob);
    mark("إنشاء الملف في Drive", t);

    t = Date.now();
    newFile.setDescription("SECOND_GRADE_CLASS:" + className);
    mark("تسجيل بيانات الفصل", t);

    t = Date.now();
    setPublicImage(newFile);
    mark("ضبط صلاحيات الصورة", t);
    uploadCompleted = true;

    t = Date.now();
    const files = folder.getFiles();
    let scanned = 0, deleted = 0, deleteErrors = 0;

    while (files.hasNext()) {
      const oldFile = files.next();
      scanned++;

      if (
        oldFile.getId() !== newFile.getId() &&
        (oldFile.getDescription() || "") === "SECOND_GRADE_CLASS:" + className
      ) {
        try {
          oldFile.setTrashed(true);
          deleted++;
        } catch (deleteError) {
          deleteErrors++;
          console.error("تعذر حذف القائمة القديمة: " + deleteError.message);
        }
      }
    }

    mark("البحث عن الصور القديمة وحذفها", t);
    timings["عدد الملفات التي تم فحصها"] = scanned;
    timings["عدد الملفات القديمة المحذوفة"] = deleted;
    timings["عدد أخطاء الحذف"] = deleteErrors;

    const result = {
      success: true,
      message: deleteErrors
        ? "تم رفع الصورة الجديدة، وتعذر حذف إحدى الصور القديمة."
        : "تم رفع قائمة فصل الصف الثاني بنجاح",
      className: className,
      fileId: newFile.getId(),
      fileName: newFile.getName(),
      url: getImageUrl(newFile.getId())
    };

    props.setProperty(
      resultKey,
      JSON.stringify({ savedAt: Date.now(), result: result })
    );

    console.log("تشخيص رفع الفصل " + className + ": " + JSON.stringify(timings));
    console.log("إجمالي زمن العملية: " + (Date.now() - startedAt) + " ms");

    return secondGradeScheduleUploadPostMessage(p, result);

  } catch (error) {
    if (newFile && !uploadCompleted) {
      try {
        newFile.setTrashed(true);
      } catch (cleanupError) {
        console.error(cleanupError);
      }
    }

    const result = {
      success: false,
      message: error.message || "تعذر رفع قائمة فصل الصف الثاني"
    };

    if (lockAcquired && validNonce) {
      try {
        PropertiesService.getScriptProperties().setProperty(
          "SECOND_GRADE_SCHEDULE_UPLOAD_RESULT_" + nonce,
          JSON.stringify({ savedAt: Date.now(), result: result })
        );
      } catch (saveError) {
        console.error("تعذر حفظ نتيجة رفع الفصل: " + saveError.message);
      }
    }

    console.error("خطأ رفع الفصل: " + result.message);
    console.error("الأزمنة: " + JSON.stringify(timings));
    console.error("إجمالي زمن العملية: " + (Date.now() - startedAt) + " ms");

    return secondGradeScheduleUploadPostMessage(p, result);

  } finally {
    if (lockAcquired) lock.releaseLock();
  }
}

function deleteSecondGradeScheduleImage(p) {
  p = p || {};

  const lock = LockService.getScriptLock();
  let lockAcquired = false;

  try {
    assertSecondGradeScheduleOrigin_(p);
    verifyAdminToken(p.token || "");
    verifyAdminSession(p.adminSessionToken || "");

    const fileId = String(p.fileId || "").trim();
    const className = String(p.className || "").trim();

    if (!fileId || !isAllowedSecondGradeClass(className)) {
      throw new Error("بيانات حذف القائمة غير صحيحة");
    }

    lock.waitLock(20000);
    lockAcquired = true;

    const folder = getSecondGradeScheduleFolder();
    const file = DriveApp.getFileById(fileId);

    if (!isFileInsideFolder(file, folder.getId())) {
      throw new Error("الصورة ليست داخل مجلد قوائم فصول تانية");
    }

    if (!file.getMimeType().startsWith("image/")) {
      throw new Error("الملف المحدد ليس صورة");
    }

    if (file.getDescription() !== "SECOND_GRADE_CLASS:" + className) {
      throw new Error("الصورة لا تخص الفصل المحدد");
    }

    file.setTrashed(true);

    if (!file.isTrashed()) {
      throw new Error("لم يتم تأكيد نقل القائمة إلى سلة المهملات");
    }

    return jsonOutput({
      success: true,
      message: "تم حذف قائمة فصل الصف الثاني بنجاح",
      className: className,
      fileId: fileId
    });

  } finally {
    if (lockAcquired) lock.releaseLock();
  }
}

function bulkDeleteSecondGradeSchedules(p) {
  p = p || {};

  const lock = LockService.getScriptLock();
  let lockAcquired = false;

  try {
    assertSecondGradeScheduleOrigin_(p);
    // التحقق من حساب المسؤول وجلسة المسؤول.
    verifyAdminToken(p.token || "");
    verifyAdminSession(p.adminSessionToken || "");

    // قراءة العناصر المحددة.
    let selections;

    try {
      selections = JSON.parse(String(p.selections || ""));
    } catch (error) {
      throw new Error("قائمة الفصول المحددة غير صالحة");
    }

    if (
      !Array.isArray(selections) ||
      selections.length === 0 ||
      selections.length > SECOND_GRADE_CLASSES.length
    ) {
      throw new Error("عدد قوائم فصول تانية المحددة غير صالح");
    }

    // التحقق من البيانات ومنع التكرار.
    const seenFileIds = new Set();
    const seenClasses = new Set();

    const normalizedSelections = selections.map(function(item) {
      if (!item || typeof item !== "object") {
        throw new Error("توجد بيانات غير صالحة ضمن القوائم المحددة");
      }

      const className = String(item.className || "").trim();
      const fileId = String(item.fileId || "").trim();

      if (!isAllowedSecondGradeClass(className) || !fileId || fileId.length > 200) {
        throw new Error("بيانات إحدى قوائم فصول تانية غير صحيحة");
      }

      if (seenFileIds.has(fileId)) {
        throw new Error("توجد صورة مكررة ضمن قائمة الحذف");
      }

      if (seenClasses.has(className)) {
        throw new Error("تم تحديد أكثر من قائمة للفصل نفسه");
      }

      seenFileIds.add(fileId);
      seenClasses.add(className);

      return {
        className: className,
        fileId: fileId
      };
    });

    // منع تعارض الحذف مع عمليات أخرى.
    lock.waitLock(20000);
    lockAcquired = true;

    const folder = getSecondGradeScheduleFolder();

    // التحقق من جميع الملفات قبل حذف أي ملف.
    const targets = normalizedSelections.map(function(selection) {
      const file = DriveApp.getFileById(selection.fileId);

      if (!isFileInsideFolder(file, folder.getId())) {
        throw new Error(
          "إحدى الصور المحددة ليست داخل مجلد قوائم فصول تانية"
        );
      }

      if (!file.getMimeType().startsWith("image/")) {
        throw new Error("أحد الملفات المحددة ليس صورة");
      }

      if (
        file.getDescription() !==
        "SECOND_GRADE_CLASS:" + selection.className
      ) {
        throw new Error(
          "إحدى الصور لا تخص الفصل المحدد لها"
        );
      }

      return {
        className: selection.className,
        fileId: selection.fileId,
        file: file
      };
    });

    // تنفيذ الحذف والتحقق من نتيجة كل ملف.
    const results = [];

    targets.forEach(function(target) {
      try {
        target.file.setTrashed(true);

        if (!target.file.isTrashed()) {
          throw new Error("لم يتم تأكيد نقل الصورة إلى سلة المهملات");
        }

        results.push({
          className: target.className,
          fileId: target.fileId,
          deleted: true
        });

      } catch (error) {
        results.push({
          className: target.className,
          fileId: target.fileId,
          deleted: false,
          message: error.message || "تعذر حذف القائمة"
        });
      }
    });

    const deletedCount = results.filter(function(item) {
      return item.deleted;
    }).length;

    const failedCount = results.length - deletedCount;

    return jsonOutput({
      success: failedCount === 0,
      message: failedCount === 0
        ? "تم حذف قوائم فصول تانية المحددة بنجاح"
        : "تم حذف بعض القوائم وتعذر حذف قوائم أخرى",
      deletedCount: deletedCount,
      failedCount: failedCount,
      results: results
    });

  } catch (error) {
    return jsonOutput({
      success: false,
      message: error.message || "تعذر تنفيذ الحذف الجماعي"
    });

  } finally {
    if (lockAcquired) {
      lock.releaseLock();
    }
  }
}

function cleanupOldSecondGradeScheduleUploadResults_() {
  const props = PropertiesService.getScriptProperties();
  const all = props.getProperties();
  const prefix = "SECOND_GRADE_SCHEDULE_UPLOAD_RESULT_";
  const now = Date.now();
  const maxAge = 10 * 60 * 1000;

  Object.keys(all).forEach(function(key) {
    if (key.indexOf(prefix) !== 0) return;

    try {
      const saved = JSON.parse(all[key]);

      if (!saved.savedAt || now - saved.savedAt >= maxAge) {
        props.deleteProperty(key);
      }
    } catch (error) {
      props.deleteProperty(key);
    }
  });
}

function getSecondGradeScheduleUploadStatus(p) {
  p = p || {};

  const nonce = String(p.nonce || "");
  const callback = String(p.callback || "");
  const origin = String(p.origin || "");

  if (!ALLOWED_PAGE_ORIGINS.includes(origin)) {
    return outputWithCallback({
      success: false,
      found: false,
      message: "مصدر الطلب غير مسموح"
    }, callback);
  }

  if (!/^[A-Za-z0-9_-]{10,120}$/.test(nonce)) {
    return outputWithCallback({
      success: false,
      found: false,
      message: "رقم الطلب غير صالح"
    }, callback);
  }

  try {
    verifyAdminToken(p.token || "");
    verifyAdminSession(p.adminSessionToken || "");
  } catch (error) {
    return outputWithCallback({
      success: false,
      found: false,
      message: error.message || "انتهت جلسة المسؤول"
    }, callback);
  }

  cleanupOldSecondGradeScheduleUploadResults_();

  const props = PropertiesService.getScriptProperties();
  const key = "SECOND_GRADE_SCHEDULE_UPLOAD_RESULT_" + nonce;
  const savedValue = props.getProperty(key);

  if (!savedValue) {
    return outputWithCallback({
      success: true,
      found: false
    }, callback);
  }

  try {
    const saved = JSON.parse(savedValue);

    if (!saved.savedAt || Date.now() - saved.savedAt >= 10 * 60 * 1000) {
      props.deleteProperty(key);

      return outputWithCallback({
        success: true,
        found: false
      }, callback);
    }

    return outputWithCallback({
      success: true,
      found: true,
      result: saved.result || {}
    }, callback);

  } catch (error) {
    props.deleteProperty(key);

    return outputWithCallback({
      success: false,
      found: false,
      message: "تعذر قراءة نتيجة الرفع"
    }, callback);
  }
}

 /*
 * أضف داخل doGet قبل مسار pageChanges:
 * if (action === "secondGradeScheduleUploadStatus") return getSecondGradeScheduleUploadStatus(p);
 * if (action === "secondGradeSchedules") {
 *   return outputWithCallback({ success: true, schedules: getSecondGradeSchedules() }, p.callback);
 * }
 *
 * أضف داخل doPost مع مسارات القوائم الحالية:
 * if (action === "uploadSecondGradeSchedule") return uploadSecondGradeScheduleImage(p);
 * if (action === "deleteSecondGradeSchedule") return deleteSecondGradeScheduleImage(p);
 * if (action === "bulkDeleteSecondGradeSchedules") return bulkDeleteSecondGradeSchedules(p);
 *
 * أضف في catch الخاص بـ doPost توجيه خطأ الرفع:
 * if (action === "uploadSecondGradeSchedule") return secondGradeScheduleUploadPostMessage(p, { success: false, message: message });
 *
 * قبل النشر: راجع اختبارًا يدويًا للقراءة والرفع والاستبدال والحذف الفردي والجماعي،
 * وتأكد من رفض 1/1 و2/7 وأي معرّف ملف خارج مجلد الصف الثاني.
 */
