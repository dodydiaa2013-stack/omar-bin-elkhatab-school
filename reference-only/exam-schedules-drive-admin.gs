/*
 * إدارة جداول الامتحانات عبر Google Drive
 * ملف إضافي مرجعي — لا يُنشر منفردًا ولا يستبدل ملف Apps Script الحالي.
 *
 * يعتمد على الدوال والثوابت الموجودة في reference-only/الاخير.gs:
 * ALLOWED_PAGE_ORIGINS, isPhotoAlbumAdminAuthorized, isImageMimeType,
 * getSafeFileName, decodeImageData, setPublicImage, getImageUrl,
 * isFileInsideFolder, outputWithCallback, jsonOutput.
 *
 * هيكل Drive المطلوب:
 * جداول الامتحانات/
 *   جدول امتحانات الصف الأول الثانوي/
 *   جدول امتحانات الصف الثاني الثانوي/
 *
 * أضف إلى doGet:
 * if (action === "examSchedules") {
 *   return outputWithCallback(getExamSchedulesForClient_(), p.callback);
 * }
 *
 * أضف إلى doPost:
 * if (action === "uploadExamScheduleImage") return uploadExamScheduleImage(p);
 * if (action === "replaceExamScheduleImage") return replaceExamScheduleImage(p);
 * if (action === "deleteExamScheduleImage") return deleteExamScheduleImage(p);
 *
 * كل عمليات الكتابة تتحقق من Google ID token + جلسة الإدارة على الخادم،
 * ومن Origin المسموح، ومن أن الملف داخل مجلد الصف المحدد.
 */

const EXAM_SCHEDULE_GRADE_FOLDERS_ = {
  first: {
    id: "1cHJ7p2mVTJBWDlqEcBlKXxYjypO8J6no",
    name: "جدول امتحانات الصف الأول الثانوي"
  },
  second: {
    id: "1hf796yeindiWagBDwX7exz8xqewrDQgs",
    name: "جدول امتحانات الصف الثاني الثانوي"
  }
};

function getExamScheduleGradeFolder_(grade) {
  const key = String(grade || "").trim();
  const config = EXAM_SCHEDULE_GRADE_FOLDERS_[key];
  if (!config) throw new Error("الصف المحدد غير مسموح به.");

  let folder;
  try {
    folder = DriveApp.getFolderById(config.id);
  } catch (error) {
    throw new Error("تعذر الوصول إلى مجلد " + config.name + ". راجع معرّف المجلد وصلاحيات حساب Apps Script.");
  }

  if (folder.isTrashed() || folder.getName() !== config.name) {
    throw new Error("مجلد الصف المحدد غير صالح أو تم نقله إلى سلة المهملات.");
  }
  return folder;
}

function getExamScheduleImagesForGrade_(grade) {
  const folder = getExamScheduleGradeFolder_(grade);
  const files = folder.getFiles();
  const images = [];

  while (files.hasNext()) {
    const file = files.next();
    const mimeType = String(file.getMimeType() || "").toLowerCase();
    if (file.isTrashed() || !isImageMimeType(mimeType)) continue;

    images.push({
      id: file.getId(),
      name: file.getName(),
      mimeType: mimeType,
      url: getImageUrl(file.getId()),
      updatedAt: file.getLastUpdated().getTime()
    });
  }

  images.sort(function(a, b) {
    return b.updatedAt - a.updatedAt;
  });
  // يعرض النظام صورة واحدة فقط لكل صف، وهي الأحدث.
  return images.slice(0, 1);
}

function getExamSchedulesForClient_() {
  try {
    return {
      success: true,
      schedules: {
        first: getExamScheduleImagesForGrade_("first"),
        second: getExamScheduleImagesForGrade_("second")
      }
    };
  } catch (error) {
    return {
      success: false,
      schedules: { first: [], second: [] },
      message: error && error.message ? error.message : "تعذر قراءة جداول الامتحانات."
    };
  }
}

function assertExamScheduleOrigin_(p) {
  const origin = String(p && p.origin || "");
  if (!ALLOWED_PAGE_ORIGINS.includes(origin)) {
    throw new Error("مصدر الطلب غير مسموح.");
  }
}

function examSchedulePostMessage_(p, result) {
  p = p || {};
  const requestedOrigin = String(p.origin || "");
  const allowedOrigin = ALLOWED_PAGE_ORIGINS.includes(requestedOrigin)
    ? requestedOrigin
    : "";

  if (!allowedOrigin) {
    return jsonOutput({ success: false, message: "مصدر الطلب غير مسموح." });
  }

  const payload = JSON.stringify({
    type: "examScheduleResult",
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

function isExamScheduleFile_(file, folder) {
  return !!file &&
    !file.isTrashed() &&
    isFileInsideFolder(file, folder.getId()) &&
    isImageMimeType(String(file.getMimeType() || "").toLowerCase());
}

function cleanupExamScheduleImages_(folder, keepFileId) {
  const files = folder.getFiles();
  let failed = 0;
  while (files.hasNext()) {
    const file = files.next();
    if (file.isTrashed() || file.getId() === String(keepFileId || "")) continue;
    if (!isImageMimeType(String(file.getMimeType() || "").toLowerCase())) continue;
    try {
      file.setTrashed(true);
      if (!file.isTrashed()) failed++;
    } catch (error) {
      failed++;
      console.error("تعذر نقل صورة جدول قديمة إلى المهملات: " + error.message);
    }
  }
  return failed;
}

function uploadExamScheduleImage(p) {
  p = p || {};
  let createdFile = null;

  try {
    assertExamScheduleOrigin_(p);
    if (!isPhotoAlbumAdminAuthorized(p)) {
      throw new Error("غير مصرح لك برفع جداول الامتحانات.");
    }

    const grade = String(p.grade || "").trim();
    const folder = getExamScheduleGradeFolder_(grade);
    const fileName = getSafeFileName(p.fileName || "exam-schedule");
    const mimeType = String(p.mimeType || "").toLowerCase();
    const data = String(p.data || "");
    if (!data) throw new Error("لم يتم إرسال صورة الجدول.");

    const bytes = decodeImageData(data, mimeType);
    const blob = Utilities.newBlob(bytes, mimeType, fileName);
    createdFile = folder.createFile(blob);
    setPublicImage(createdFile);

    const saved = DriveApp.getFileById(createdFile.getId());
    if (!isExamScheduleFile_(saved, folder) ||
        saved.getSize() !== bytes.length ||
        saved.getSharingAccess() !== DriveApp.Access.ANYONE_WITH_LINK) {
      throw new Error("لم يكتمل التحقق من حفظ صورة الجدول وصلاحية عرضها.");
    }

    const cleanupFailures = cleanupExamScheduleImages_(folder, saved.getId());
    return examSchedulePostMessage_(p, {
      success: true,
      message: cleanupFailures ? "تم رفع الجدول، لكن تعذر تنظيف بعض الصور القديمة." : "تم رفع جدول الامتحانات بنجاح.",
      grade: grade,
      image: {
        id: saved.getId(),
        name: saved.getName(),
        url: getImageUrl(saved.getId()),
        updatedAt: saved.getLastUpdated().getTime()
      }
    });
  } catch (error) {
    if (createdFile) {
      try { createdFile.setTrashed(true); } catch (cleanupError) {
        console.error("تعذر تنظيف ملف الجدول بعد فشل التحقق: " + cleanupError.message);
      }
    }
    return examSchedulePostMessage_(p, {
      success: false,
      message: error && error.message ? error.message : "تعذر رفع جدول الامتحانات."
    });
  }
}

function replaceExamScheduleImage(p) {
  p = p || {};
  let newFile = null;

  try {
    assertExamScheduleOrigin_(p);
    if (!isPhotoAlbumAdminAuthorized(p)) {
      throw new Error("غير مصرح لك باستبدال جداول الامتحانات.");
    }

    const grade = String(p.grade || "").trim();
    const oldFileId = String(p.imageId || p.fileId || "").trim();
    if (!oldFileId) throw new Error("لم يتم تحديد صورة الجدول المراد استبدالها.");

    const folder = getExamScheduleGradeFolder_(grade);
    const oldFile = DriveApp.getFileById(oldFileId);
    if (!isExamScheduleFile_(oldFile, folder)) {
      throw new Error("الصورة القديمة ليست صورة صالحة داخل مجلد الصف المحدد.");
    }

    const fileName = getSafeFileName(p.fileName || "exam-schedule");
    const mimeType = String(p.mimeType || "").toLowerCase();
    const data = String(p.data || "");
    if (!data) throw new Error("لم يتم إرسال صورة الجدول الجديدة.");

    const bytes = decodeImageData(data, mimeType);
    newFile = folder.createFile(Utilities.newBlob(bytes, mimeType, fileName));
    setPublicImage(newFile);

    const saved = DriveApp.getFileById(newFile.getId());
    if (!isExamScheduleFile_(saved, folder) ||
        saved.getSize() !== bytes.length ||
        saved.getSharingAccess() !== DriveApp.Access.ANYONE_WITH_LINK) {
      throw new Error("لم يكتمل التحقق من صورة الجدول الجديدة.");
    }

    // لا ننقل الصورة القديمة إلى المهملات إلا بعد نجاح حفظ الصورة الجديدة والتحقق منها.
    oldFile.setTrashed(true);
    if (!oldFile.isTrashed()) {
      throw new Error("تم حفظ الصورة الجديدة، لكن تعذر تأكيد حذف الصورة القديمة. راجع القائمة قبل إعادة المحاولة.");
    }
    const cleanupFailures = cleanupExamScheduleImages_(folder, saved.getId());

    return examSchedulePostMessage_(p, {
      success: true,
      message: cleanupFailures ? "تم استبدال الجدول، لكن تعذر تنظيف بعض الصور القديمة." : "تم استبدال جدول الامتحانات بنجاح.",
      grade: grade,
      oldFileId: oldFileId,
      image: {
        id: saved.getId(),
        name: saved.getName(),
        url: getImageUrl(saved.getId()),
        updatedAt: saved.getLastUpdated().getTime()
      }
    });
  } catch (error) {
    // إذا لم تُحذف الصورة القديمة، ننظف النسخة الجديدة عند فشل العملية.
    if (newFile) {
      try {
        const oldId = String(p.imageId || p.fileId || "").trim();
        const oldStillExists = oldId && !DriveApp.getFileById(oldId).isTrashed();
        if (oldStillExists) newFile.setTrashed(true);
      } catch (cleanupError) {
        console.error("تعذر تنظيف صورة الجدول الجديدة بعد فشل الاستبدال: " + cleanupError.message);
      }
    }
    return examSchedulePostMessage_(p, {
      success: false,
      message: error && error.message ? error.message : "تعذر استبدال جدول الامتحانات."
    });
  }
}

function deleteExamScheduleImage(p) {
  p = p || {};

  try {
    assertExamScheduleOrigin_(p);
    if (!isPhotoAlbumAdminAuthorized(p)) {
      throw new Error("غير مصرح لك بحذف جداول الامتحانات.");
    }

    const grade = String(p.grade || "").trim();
    const fileId = String(p.imageId || p.fileId || "").trim();
    if (!fileId) throw new Error("لم يتم تحديد صورة الجدول المراد حذفها.");

    const folder = getExamScheduleGradeFolder_(grade);
    const file = DriveApp.getFileById(fileId);
    if (!isExamScheduleFile_(file, folder)) {
      throw new Error("الصورة المحددة لا تتبع مجلد الصف المختار.");
    }

    const cleanupFailures = cleanupExamScheduleImages_(folder, "");
    if (cleanupFailures) {
      throw new Error("تعذر حذف كل صور الجدول. راجع مجلد الصف وحاول مرة أخرى.");
    }

    return examSchedulePostMessage_(p, {
      success: true,
      message: "تم حذف صورة الجدول بنجاح.",
      grade: grade,
      fileId: fileId
    });
  } catch (error) {
    return examSchedulePostMessage_(p, {
      success: false,
      message: error && error.message ? error.message : "تعذر حذف جدول الامتحانات."
    });
  }
}
