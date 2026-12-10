/*
 * IMPORTANT SERVICES — INTEGRATION PATCH FOR THE EXISTING PRODUCTION APPS SCRIPT
 *
 * These are new helper/handler functions only. Merge the three dispatch snippets
 * documented in IMPORTANT-SERVICES-INTEGRATION.md into the EXISTING doGet/doPost.
 * The existing verifyAdminToken() and verifyAdminSession() are reused unchanged.
 * No new project, password, OAuth client, or login step is introduced.
 *
 * This file is a source patch only; it does not change the deployed Apps Script.
 */

const IMPORTANT_SERVICES_FOLDER_PROP_ = "IMPORTANT_SERVICES_STORE_FOLDER_ID";
const IMPORTANT_SERVICES_FILE_PROP_ = "IMPORTANT_SERVICES_STORE_FILE_ID";
const IMPORTANT_SERVICES_FOLDER_MARKER_ = "OBK_IMPORTANT_SERVICES_STORE_V1";
const IMPORTANT_SERVICES_FILE_MARKER_ = "OBK_IMPORTANT_SERVICES_DATA_V1";
const IMPORTANT_SERVICES_MAX_ITEMS_ = 100;
const IMPORTANT_SERVICES_MAX_JSON_CHARS_ = 80000;
const IMPORTANT_SERVICES_IMAGES_FOLDER_PROP_ = "IMPORTANT_SERVICES_IMAGES_FOLDER_ID";
const IMPORTANT_SERVICES_IMAGES_FOLDER_MARKER_ = "OBK_IMPORTANT_SERVICES_IMAGES_V1";
const IMPORTANT_SERVICES_IMAGE_FILE_MARKER_ = "OBK_IMPORTANT_SERVICES_IMAGE_V1";
const IMPORTANT_SERVICES_IMAGE_MAX_BYTES_ = 2 * 1024 * 1024;

function importantServicesDefaults_() {
  return {
    title: "روابط وخدمات إلكترونية هامة",
    intro: "روابط الخدمات والمنصات والنماذج الإلكترونية التي تهم الطلاب وأولياء الأمور.",
    linksTabTitle: "روابط وخدمات",
    formsTabTitle: "نماذج إلكترونية",
    items: []
  };
}

function getImportantServicesStoreFolder_() {
  const props = PropertiesService.getScriptProperties();
  const savedId = String(props.getProperty(IMPORTANT_SERVICES_FOLDER_PROP_) || "").trim();
  if (savedId) {
    let savedFolder;
    try { savedFolder = DriveApp.getFolderById(savedId); } catch (error) {
      throw new Error("تعذر الوصول إلى مجلد تخزين الخدمات المحفوظ.");
    }
    if (savedFolder.isTrashed() ||
        String(savedFolder.getDescription() || "") !== IMPORTANT_SERVICES_FOLDER_MARKER_) {
      throw new Error("مجلد تخزين الخدمات لا يطابق علامة التحقق؛ أوقفنا الوصول إليه.");
    }
    return savedFolder;
  }

  const folder = DriveApp.createFolder("بيانات خدمات موقع مدرسة عمر بن الخطاب");
  folder.setDescription(IMPORTANT_SERVICES_FOLDER_MARKER_);
  props.setProperty(IMPORTANT_SERVICES_FOLDER_PROP_, folder.getId());
  return folder;
}

// Caller must hold ScriptLock. This keeps folder/file creation and the first
// write in one critical section and avoids nested ScriptLock acquisition.
function getImportantServicesStoreFile_() {
  const props = PropertiesService.getScriptProperties();
  const folder = getImportantServicesStoreFolder_();
  const savedId = String(props.getProperty(IMPORTANT_SERVICES_FILE_PROP_) || "").trim();

  if (savedId) {
    let file;
    try { file = DriveApp.getFileById(savedId); } catch (error) {
      throw new Error("تعذر الوصول إلى ملف بيانات الخدمات المحفوظ.");
    }
    if (file.isTrashed() ||
        String(file.getDescription() || "") !== IMPORTANT_SERVICES_FILE_MARKER_ ||
        !isFolderInsideFolder(file, folder.getId())) {
      throw new Error("ملف بيانات الخدمات لا يتبع مجلد التخزين المعتمد.");
    }
    return file;
  }

  const initial = JSON.stringify(importantServicesDefaults_());
  const file = folder.createFile("important-services-v1.json", initial, MimeType.PLAIN_TEXT);
  file.setDescription(IMPORTANT_SERVICES_FILE_MARKER_);
  props.setProperty(IMPORTANT_SERVICES_FILE_PROP_, file.getId());
  return file;
}

function validateImportantServicesUrl_(value, isEmbed) {
  var url = String(value || "").trim();
  if (!url) return "";

  if (url.length > 1000 || /[\u0000-\u0020\\]/.test(url)) {
    throw new Error("أحد روابط الخدمات غير صالح؛ يجب أن يكون عنوان HTTPS كاملًا.");
  }

  var match = url.match(/^https:\/\/([^\/?#]+)(\/[^?#]*)?(\?[^#]*)?(#.*)?$/i);
  if (!match) {
    throw new Error("أحد روابط الخدمات غير صالح؛ يجب استخدام HTTPS.");
  }

  var authority = match[1];
  var path = match[2] || "/";
  var hostMatch = authority.match(/^([a-z0-9.-]+)(?::([0-9]{1,5}))?$/i);
  if (!hostMatch) throw new Error("أحد روابط الخدمات غير صالح.");

  var host = hostMatch[1].toLowerCase();
  var port = hostMatch[2] || "";
  var labels = host.split(".");
  var validHost = labels.length >= 2 && labels.every(function(label) {
    return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label);
  });

  if (!validHost || (port && port !== "443")) {
    throw new Error("أحد روابط الخدمات غير صالح؛ يجب أن يكون عنوان HTTPS آمنًا.");
  }

  if (isEmbed) {
    var googleForms =
      host === "docs.google.com" &&
      /^\/forms\/(?:d\/e\/|u\/\d+\/d\/e\/)[^/]+\/viewform\/?$/i.test(path);
    var microsoftFormsHost =
      host === "forms.office.com" || host.endsWith(".forms.office.com") || host === "forms.cloud.microsoft";
    var microsoftFormsPath =
      /^\/Pages\/ResponsePage\.aspx$/i.test(path);
    var parameter = "";

    if (googleForms) parameter = "embedded";
    else if (microsoftFormsHost && microsoftFormsPath) parameter = "embed";
    else throw new Error("التضمين مسموح فقط برابط عرض Google Forms أو Microsoft Forms المباشر.");

    var hashIndex = url.indexOf("#");
    var fragment = hashIndex >= 0 ? url.substring(hashIndex) : "";
    var base = hashIndex >= 0 ? url.substring(0, hashIndex) : url;
    var parameterPattern = new RegExp("([?&])" + parameter + "=[^&]*", "i");

    if (parameterPattern.test(base)) {
      base = base.replace(parameterPattern, "$1" + parameter + "=true");
    } else {
      base += (base.indexOf("?") >= 0 ? "&" : "?") + parameter + "=true";
    }
    url = base + fragment;
  }

  return url;
}

function validateImportantServicesSettings_(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("بيانات إعدادات الخدمات غير صالحة.");
  }

  const title = String(input.title || "").trim();
  const intro = String(input.intro || "").trim();
  const linksTabTitle = String(input.linksTabTitle || "").trim();
  const formsTabTitle = String(input.formsTabTitle || "").trim();

  if (!title || title.length > 120 || intro.length > 500 ||
      !linksTabTitle || linksTabTitle.length > 60 ||
      !formsTabTitle || formsTabTitle.length > 60) {
    throw new Error("عنوان القسم أو وصفه أو أسماء تبويباته غير صالحة.");
  }

  if (!Array.isArray(input.items)) {
    throw new Error("قائمة الخدمات غير صالحة.");
  }
  const incoming = input.items;
  if (incoming.length > IMPORTANT_SERVICES_MAX_ITEMS_) {
    throw new Error("لا يمكن إضافة أكثر من 100 خدمة.");
  }

  const ids = {};
  const items = incoming.map(function(item, index) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new Error("توجد خدمة ببيانات غير صالحة.");
    }
    const id = String(item.id || "").trim();
    const category = String(item.category || "");
    const itemTitle = String(item.title || "").trim();
    const description = String(item.description || "").trim();
    const buttonLabel = String(item.buttonLabel || "فتح الخدمة").trim();
    const url = validateImportantServicesUrl_(item.url || "", false);
    const embedUrl = validateImportantServicesUrl_(item.embedUrl || "", true);
    let customImage = null;
    if (item.customImage && typeof item.customImage === "object" && !Array.isArray(item.customImage)) {
      const source = String(item.customImage.source || "");
      if (source === "external") {
        const imageUrl = validateImportantServicesUrl_(item.customImage.url || "", false);
        if (!imageUrl) throw new Error("رابط الصورة اليدوية غير صالح.");
        customImage = { source: "external", url: imageUrl };
      } else if (source === "drive") {
        const fileId = String(item.customImage.fileId || "").trim();
        if (!/^[A-Za-z0-9_-]{20,}$/.test(fileId)) throw new Error("معرّف صورة الخدمة غير صالح.");
        getImportantServicesImageFile_(fileId);
        customImage = { source: "drive", fileId: fileId, url: "https://drive.google.com/uc?export=view&id=" + encodeURIComponent(fileId) };
      } else {
        throw new Error("مصدر الصورة اليدوية غير معروف.");
      }
    }
    let preview = null;
    if (item.preview && typeof item.preview === "object" && !Array.isArray(item.preview)) {
      const previewTitle = String(item.preview.title || "").trim().slice(0, 240);
      const previewDescription = String(item.preview.description || "").trim().slice(0, 500);
      const previewImage = validateImportantServicesUrl_(item.preview.image || "", false);
      if (previewTitle || previewDescription || previewImage) {
        preview = {
          title: previewTitle,
          description: previewDescription,
          image: previewImage
        };
      }
    }

    if (!/^[A-Za-z0-9_-]{1,80}$/.test(id) || ids[id]) {
      throw new Error("معرّف إحدى الخدمات غير صالح أو مكرر.");
    }
    ids[id] = true;
    if (category !== "links" && category !== "forms") {
      throw new Error("نوع إحدى الخدمات غير مسموح.");
    }
    if (embedUrl && category !== "forms") {
      throw new Error("تضمين النماذج مسموح داخل تبويب النماذج الإلكترونية فقط.");
    }
    if (!itemTitle || itemTitle.length > 120 || description.length > 500 ||
        !buttonLabel || buttonLabel.length > 60 || !url) {
      throw new Error("بيانات إحدى الخدمات ناقصة؛ يجب توفير الرابط الأصلي لزر الفتح البديل.");
    }

    return {
      id: id,
      category: category,
      title: itemTitle,
      description: description,
      url: url,
      embedUrl: embedUrl,
      buttonLabel: buttonLabel,
      preview: preview,
      customImage: customImage,
      visible: item.visible === true,
      order: Math.max(0, Math.min(1000, Number.isInteger(Number(item.order)) ? Number(item.order) : index))
    };
  });

  const result = {
    title: title,
    intro: intro,
    linksTabTitle: linksTabTitle,
    formsTabTitle: formsTabTitle,
    items: items
  };
  if (JSON.stringify(result).length > IMPORTANT_SERVICES_MAX_JSON_CHARS_) {
    throw new Error("حجم بيانات الخدمات كبير جدًا؛ قلّل عدد الروابط أو الأوصاف.");
  }
  return result;
}

function getImportantServicesImagesFolder_() {
  const props = PropertiesService.getScriptProperties();
  const savedId = String(props.getProperty(IMPORTANT_SERVICES_IMAGES_FOLDER_PROP_) || "").trim();
  if (savedId) {
    let folder;
    try { folder = DriveApp.getFolderById(savedId); } catch (error) { throw new Error("تعذر الوصول إلى مجلد صور الخدمات."); }
    if (folder.isTrashed() || String(folder.getDescription() || "") !== IMPORTANT_SERVICES_IMAGES_FOLDER_MARKER_) {
      throw new Error("مجلد صور الخدمات لا يطابق علامة التحقق؛ أوقفنا الوصول إليه.");
    }
    return folder;
  }
  const folder = DriveApp.createFolder("صور الخدمات الإلكترونية - موقع مدرسة عمر بن الخطاب");
  folder.setDescription(IMPORTANT_SERVICES_IMAGES_FOLDER_MARKER_);
  props.setProperty(IMPORTANT_SERVICES_IMAGES_FOLDER_PROP_, folder.getId());
  return folder;
}

function getImportantServicesImageFile_(fileId) {
  let file;
  try { file = DriveApp.getFileById(fileId); } catch (error) { throw new Error("صورة الخدمة غير موجودة أو لا يمكن الوصول إليها."); }
  const folder = getImportantServicesImagesFolder_();
  if (file.isTrashed() || String(file.getDescription() || "") !== IMPORTANT_SERVICES_IMAGE_FILE_MARKER_ ||
      !isFolderInsideFolder(file, folder.getId()) || !/^image\/(png|jpeg|webp|gif)$/i.test(file.getMimeType())) {
    throw new Error("الصورة لا تتبع مخزن صور الخدمات المعتمد.");
  }
  return file;
}

function uploadImportantServiceImage_(p) {
  p = p || {};
  try {
    validateImportantServicesAdminRequest_(p);
    const raw = String(p.settings || "");
    if (!raw || raw.length > 3000000) throw new Error("بيانات الصورة أكبر من الحد المسموح.");
    let input;
    try { input = JSON.parse(raw); } catch (error) { throw new Error("تعذر قراءة بيانات الصورة المرسلة."); }
    const match = String(input.dataUrl || "").match(/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/i);
    if (!match) throw new Error("نوع الصورة غير مسموح؛ استخدم PNG أو JPG أو WEBP أو GIF.");
    const mimeType = match[1].toLowerCase();
    const bytes = Utilities.base64Decode(match[2]);
    if (!bytes.length || bytes.length > IMPORTANT_SERVICES_IMAGE_MAX_BYTES_) throw new Error("الحد الأقصى لحجم صورة الخدمة 2 ميجابايت.");
    const signatures = {
      "image/png": bytes.length > 8 && bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71,
      "image/jpeg": bytes.length > 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255,
      "image/gif": bytes.length > 6 && bytes[0] === 71 && bytes[1] === 73 && bytes[2] === 70,
      "image/webp": bytes.length > 12 && bytes[0] === 82 && bytes[1] === 73 && bytes[2] === 70 && bytes[8] === 87 && bytes[9] === 69 && bytes[10] === 66 && bytes[11] === 80
    };
    if (!signatures[mimeType]) throw new Error("محتوى الملف لا يطابق نوع الصورة المعلن.");
    const safeName = String(input.fileName || "service-image").replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 80) || "service-image";
    const blob = Utilities.newBlob(bytes, mimeType, safeName);
    const folder = getImportantServicesImagesFolder_();
    const file = folder.createFile(blob);
    try {
      file.setDescription(IMPORTANT_SERVICES_IMAGE_FILE_MARKER_);
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (sharingError) {
      file.setTrashed(true);
      throw new Error("تعذر إتاحة عرض الصورة للزوار؛ راجع سياسة مشاركة ملفات Drive.");
    }
    return importantServicesPostMessage_(p, {
      success: true,
      customImage: { source: "drive", fileId: file.getId(), url: "https://drive.google.com/uc?export=view&id=" + encodeURIComponent(file.getId()) },
      message: "تم رفع صورة الخدمة."
    });
  } catch (error) {
    return importantServicesPostMessage_(p, { success: false, message: error.message || "تعذر رفع صورة الخدمة." });
  }
}

function readImportantServicesSettings_() {
  const props = PropertiesService.getScriptProperties();
  const folderId = String(props.getProperty(IMPORTANT_SERVICES_FOLDER_PROP_) || "").trim();
  const fileId = String(props.getProperty(IMPORTANT_SERVICES_FILE_PROP_) || "").trim();

  // Public reads do not create Drive files or folders.
  if (!folderId && !fileId) return importantServicesDefaults_();
  if (!folderId || !fileId) {
    throw new Error("إعدادات مخزن الخدمات غير مكتملة؛ أوقفنا القراءة لحماية البيانات.");
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const file = getImportantServicesStoreFile_();
    const raw = String(file.getBlob().getDataAsString("UTF-8") || "").trim();
    if (!raw) return importantServicesDefaults_();
    let parsed;
    try { parsed = JSON.parse(raw); } catch (error) {
      throw new Error("ملف بيانات الخدمات تالف؛ لم نغيّر البيانات المحفوظة.");
    }
    return validateImportantServicesSettings_(parsed);
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function getImportantServicesPublic_() {
  const settings = readImportantServicesSettings_();
  settings.items = settings.items.filter(function(item) { return item.visible === true; });
  return { success: true, settings: settings };
}

function importantServicesPostMessage_(p, result) {
  p = p || {};
  const origin = String(p.origin || "");
  if (!ALLOWED_PAGE_ORIGINS.includes(origin)) {
    return jsonOutput({ success: false, message: "مصدر الطلب غير مسموح." });
  }
  const requestedNonce = String(p.nonce || "");
  const safeNonce = /^[A-Za-z0-9_-]{10,120}$/.test(requestedNonce) ? requestedNonce : "";
  const payload = JSON.stringify({
    type: "importantServicesResult",
    nonce: safeNonce,
    result: result || {}
  }).replace(/</g, "\\u003c");

  return HtmlService.createHtmlOutput(
    "<!DOCTYPE html><html><head><meta charset=\"UTF-8\"></head><body><script>" +
    "window.top.postMessage(" + payload + "," + JSON.stringify(origin) + ");" +
    "</script></body></html>"
  ).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function validateImportantServicesAdminRequest_(p) {
  p = p || {};
  const origin = String(p.origin || "");
  const nonce = String(p.nonce || "");
  const token = String(p.token || "").trim();
  const sessionToken = String(p.adminSessionToken || "").trim();

  if (!ALLOWED_PAGE_ORIGINS.includes(origin)) {
    throw new Error("مصدر الطلب غير مسموح.");
  }
  if (!/^[A-Za-z0-9_-]{10,120}$/.test(nonce)) {
    throw new Error("رقم الطلب غير صالح.");
  }
  if (!token || token.length > 10000 ||
      !sessionToken || sessionToken.length > 256) {
    throw new Error("بيانات جلسة المسؤول غير مكتملة.");
  }

  // Reuse the exact two checks already used by the current admin workflow.
  verifyAdminToken(token);
  verifyAdminSession(sessionToken);
}

function getImportantServicesAdmin_(p) {
  p = p || {};
  try {
    validateImportantServicesAdminRequest_(p);
    return importantServicesPostMessage_(p, {
      success: true,
      settings: readImportantServicesSettings_()
    });
  } catch (error) {
    return importantServicesPostMessage_(p, {
      success: false,
      message: error.message || "تعذر تحميل بيانات إدارة الخدمات."
    });
  }
}

function saveImportantServices_(p) {
  p = p || {};
  try {
    validateImportantServicesAdminRequest_(p);

    const raw = String(p.settings || "");
    if (!raw || raw.length > IMPORTANT_SERVICES_MAX_JSON_CHARS_) {
      throw new Error("حجم بيانات الخدمات غير صالح.");
    }
    let parsed;
    try { parsed = JSON.parse(raw); } catch (error) {
      throw new Error("تعذر قراءة بيانات الخدمات المرسلة.");
    }
    const validated = validateImportantServicesSettings_(parsed);

    // Lock covers reading/creating the Drive objects and replacing the JSON file.
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const file = getImportantServicesStoreFile_();
      file.setContent(JSON.stringify(validated));
    } finally {
      if (lock.hasLock()) lock.releaseLock();
    }

    return importantServicesPostMessage_(p, {
      success: true,
      message: "تم حفظ الخدمات مركزيًا بنجاح.",
      count: validated.items.length
    });
  } catch (error) {
    return importantServicesPostMessage_(p, {
      success: false,
      message: error.message || "تعذر حفظ الخدمات."
    });
  }
}
