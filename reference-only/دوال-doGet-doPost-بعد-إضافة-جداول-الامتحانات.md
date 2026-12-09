# نسخ كاملة مرجعية لـ doGet و doPost بعد إضافة جداول الامتحانات

> **تنبيه حاسم:** هذه الدوال مبنية على نسخة المستودع `reference-only/الاخير.gs` وليست تأكيدًا أنها مطابقة حرفيًا لنسخة Web App المنشورة حاليًا. لا تستبدل دوال المشروع المنشور قبل مطابقتها مع الكود الموجود في محرر Apps Script. احتفظ بنسخة احتياطية من المشروع قبل أي تعديل.

## doGet(e)

```javascript
function doGet(e) {
  const p = (e && e.parameter) ? e.parameter : {};
  const action = p.action || "";

  if (action === "examSchedules") {
    return outputWithCallback(getExamSchedulesForClient_(), p.callback);
  }
  if (action === "galleryUploadStatus") {
  return getGalleryUploadStatus(p);
}
if (action === "scheduleUploadStatus") {
  return getScheduleUploadStatus(p);
}

  if (action === "secondGradeScheduleUploadStatus") {
    return getSecondGradeScheduleUploadStatus(p);
  }

  if (action === "secondGradeSchedules") {
    return outputWithCallback(
      { success: true, schedules: getSecondGradeSchedules() },
      p.callback
    );
  }
  if (action === "gallery") {
    const images = getGalleryImages();

    return outputWithCallback(
      { success: true, images: images },
      p.callback
    );
  }
if (action === "photoAlbumCategories") {
  return outputWithCallback({ success: true, categories: getPhotoAlbumCategories() }, p.callback);
}
if (action === "photoAlbums") {
  return outputWithCallback({ success: true, albums: getPhotoAlbums() }, p.callback);
}
  if (action === "schedules") {
    const schedules = getSchedules();

    return outputWithCallback(
      { success: true, schedules: schedules },
      p.callback
    );
  }
  if (action === "pageChanges") {
    if (String(p.environment || "") !== "PRODUCTION") {
      return outputWithCallback({
        success: false,
        environment: "PRODUCTION",
        message: "طلب قراءة النصوص لا يحمل علامة الإنتاج الصحيحة."
      }, p.callback);
    }
    return outputWithCallback(
      getPageChangesForClient_(),
      p.callback
    );
  }
  return ContentService.createTextOutput(
    "خدمة صور مدرسة عمر بن الخطاب تعمل"
  );
}
```

## doPost(e)

```javascript
function doPost(e) {
  const p = (e && e.parameter) ? e.parameter : {};
  const action = p.action || "";

  try {
    if (action === "adminLogin") {
      return adminLogin(p);
    }

    if (action === "adminLogout") {
      return adminLogout(p);
    }

    if (action === "requestPasswordRecovery") {
      return requestPasswordRecovery(p);
    }

    if (action === "verifyPasswordRecoveryCode") {
      return verifyPasswordRecoveryCode(p);
    }

    if (action === "resetAdminPassword") {
      return resetAdminPassword(p);
    }

    if (action === "verifyDeveloperGoogle") {
      return verifyDeveloperGoogle(p);
    }

    if (action === "savePageChanges") {
      return savePageChanges(p);
    }

    if (action === "checkProductionPageReviewStatus") {
      return checkProductionPageReviewStatus(p);
    }

    if (action === "uploadGalleryImage") {
      return uploadGalleryImage(p);
    }

    if (action === "replaceGalleryImage") {
      return replaceGalleryImage(p);
    }

    if (action === "delete") {
      return deleteGalleryImage(p);
    }

    if (action === "uploadSchedule") {
      return uploadScheduleImage(p);
    }

    if (action === "deleteSchedule") {
      return deleteScheduleImage(p);
    }

    if (action === "bulkDeleteSchedules") {
      return bulkDeleteSchedules(p);
    }

    if (action === "uploadSecondGradeSchedule") {
      return uploadSecondGradeScheduleImage(p);
    }

    if (action === "deleteSecondGradeSchedule") {
      return deleteSecondGradeScheduleImage(p);
    }

    if (action === "bulkDeleteSecondGradeSchedules") {
      return bulkDeleteSecondGradeSchedules(p);
    }

    if (action === "createPhotoAlbumCategory") return createPhotoAlbumCategory(p);
    if (action === "updatePhotoAlbumCategory") return updatePhotoAlbumCategory(p);
    if (action === "deletePhotoAlbumCategory") return deletePhotoAlbumCategory(p);
    if (action === "uploadPhotoAlbumVideo") return uploadPhotoAlbumVideo(p);
    if (action === "deletePhotoAlbumVideo") return deletePhotoAlbumVideo(p);

    if (action === "createPhotoAlbum") {
      return createPhotoAlbum(p);
    }

    if (action === "updatePhotoAlbum") {
      return updatePhotoAlbum(p);
    }

    if (action === "uploadPhotoAlbumImage") {
      return uploadPhotoAlbumImage(p);
    }

    if (action === "uploadExamScheduleImage") {
      return uploadExamScheduleImage(p);
    }

    if (action === "replaceExamScheduleImage") {
      return replaceExamScheduleImage(p);
    }

    if (action === "deleteExamScheduleImage") {
      return deleteExamScheduleImage(p);
    }

    if (action === "updatePhotoAlbumCover") {
      return updatePhotoAlbumCover(p);
    }

    if (action === "replacePhotoAlbumImage") {
      return replacePhotoAlbumImage(p);
    }

    if (action === "savePhotoContentOrder") {
      return savePhotoContentOrder(p);
    }

    if (action === "bulkDeletePhotoContent") {
      return bulkDeletePhotoContent(p);
    }

    if (action === "deletePhotoAlbumImage") {
      return deletePhotoAlbumImage(p);
    }

    if (action === "deletePhotoAlbum") {
      return deletePhotoAlbum(p);
    }

    // نموذج تواصل معنا
    if (action === "contactMessage") {
      return handleContactMessage_(p);
    }

    return jsonOutput({
      success: false,
      message: "العملية المطلوبة غير معروفة أو غير مدعومة."
    });

  } catch (error) {
    const message = error.message || "تعذر تنفيذ العملية";
    if (action === "contactMessage") {
  return contactMessageResponse_(p, false, message);
}

    if (action === "adminLogout") {
      return adminLogoutPostMessage(p, {
        success: false,
        message: message
      });
    }

    if (action === "verifyDeveloperGoogle") {
      return developerGooglePostMessage(p, {
        success: false,
        message: message
      });
    }

    if (action === "savePageChanges") {
      return pageChangesPostMessage(p, {
        success: false,
        message: message
      });
    }

    if (action === "checkProductionPageReviewStatus") {
      return productionPageReviewStatusPostMessage(p, {
        success: false,
        status: "error",
        message: message
      });
    }

    if (action === "uploadSchedule") {
      return scheduleUploadPostMessage(p, {
        success: false,
        message: message
      });
    }

    if (action === "uploadSecondGradeSchedule") {
      return secondGradeScheduleUploadPostMessage(p, {
        success: false,
        message: message
      });
    }

    if (action === "uploadGalleryImage") {
      return galleryUploadPostMessage(p, {
        success: false,
        message: message
      });
    }

    if ([
      "createPhotoAlbum",
      "updatePhotoAlbum",
      "uploadPhotoAlbumImage",
      "uploadPhotoAlbumVideo",
      "updatePhotoAlbumCover",
      "replacePhotoAlbumImage",
      "deletePhotoAlbumImage",
      "deletePhotoAlbum",
      "savePhotoContentOrder",
      "bulkDeletePhotoContent"
    ].includes(action)) {
      return photoAlbumPostMessage(p, {
        success: false,
        message: message
      });
    }

    if ([
      "uploadExamScheduleImage",
      "replaceExamScheduleImage",
      "deleteExamScheduleImage"
    ].includes(action)) {
      return examSchedulePostMessage_(p, {
        success: false,
        message: message
      });
    }

    return jsonOutput({
      success: false,
      message: message
    });
  }
}
```

## الملف الإضافي المطلوب

بعد إضافة الدالتين أعلاه، أضف محتوى الملف:

`reference-only/exam-schedules-drive-admin.gs`

ولا تنسخ أي ثوابت إعداد حساسة من ملف مرجعي عام. ملف الدوال الجديد يحتوي معرّفي مجلدي Drive اللذين أرسلهما المستخدم، ويعتمد على دوال التحقق والصور الموجودة أصلًا في مشروع Apps Script.
