/*
 * IMPORTANT SERVICES — CENTRAL PRIVATE DRIVE STORE
 * Patch for the existing Apps Script reference.
 *
 * Integration required:
 * 1) In doGet(e), before the default response, add:
 *    if (action === "importantServices") {
 *      return outputWithCallback(getImportantServicesPublic_(), p.callback);
 *    }
 * 2) In doPost(e), add these dispatches:
 *    if (action === "getImportantServicesAdmin") return getImportantServicesAdmin_(p);
 *    if (action === "saveImportantServices") return saveImportantServices_(p);
 * 3) In doPost's catch block, add:
 *    if (action === "getImportantServicesAdmin" || action === "saveImportantServices") {
 *      return importantServicesPostMessage_(p, { success:false, message:message });
 *    }
 *
 * No deployment or Script Properties are changed by this file alone.
 */

const IMPORTANT_SERVICES_FOLDER_PROP_ = "IMPORTANT_SERVICES_STORE_FOLDER_ID";
const IMPORTANT_SERVICES_FILE_PROP_ = "IMPORTANT_SERVICES_STORE_FILE_ID";
const IMPORTANT_SERVICES_FOLDER_MARKER_ = "OBK_IMPORTANT_SERVICES_STORE_V1";
const IMPORTANT_SERVICES_FILE_MARKER_ = "OBK_IMPORTANT_SERVICES_DATA_V1";
const IMPORTANT_SERVICES_MAX_ITEMS_ = 100;
const IMPORTANT_SERVICES_MAX_JSON_CHARS_ = 80000;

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

function getImportantServicesStoreFile_() {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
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
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function validateImportantServicesUrl_(value, isEmbed) {
  const url = String(value || "").trim();
  if (!url) return "";
  const parsed = url.match(/^https:\/\/([A-Za-z0-9.-]+)(?::([0-9]{1,5}))?(?:[/?#]|$)/i);
  if (url.length > 1000 || !parsed || /[\u0000-\u0020]/.test(url) ||
      parsed[1].indexOf("..") !== -1 || parsed[1].charAt(0) === "." ||
      parsed[1].charAt(parsed[1].length - 1) === "." ||
      /@/.test(url.split("/")[2] || "")) {
    throw new Error("أحد روابط الخدمات غير صالح؛ يجب أن يكون عنوان HTTPS كاملًا.");
  }
  if (isEmbed &&
      !/^(docs\.google\.com|forms\.office\.com)$/i.test(parsed[1])) {
    throw new Error("التضمين مسموح فقط لنماذج Google Forms أو Microsoft Forms.");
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

    if (!/^[A-Za-z0-9_-]{1,80}$/.test(id) || ids[id]) {
      throw new Error("معرّف إحدى الخدمات غير صالح أو مكرر.");
    }
    ids[id] = true;
    if (category !== "links" && category !== "forms") {
      throw new Error("نوع إحدى الخدمات غير مسموح.");
    }
    if (!itemTitle || itemTitle.length > 120 || description.length > 500 ||
        !buttonLabel || buttonLabel.length > 60 || (!url && !embedUrl)) {
      throw new Error("بيانات إحدى الخدمات ناقصة أو تتجاوز الحدود المسموحة.");
    }

    return {
      id: id,
      category: category,
      title: itemTitle,
      description: description,
      url: url,
      embedUrl: embedUrl,
      buttonLabel: buttonLabel,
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

function readImportantServicesSettings_() {
  const props = PropertiesService.getScriptProperties();
  const folderId = String(props.getProperty(IMPORTANT_SERVICES_FOLDER_PROP_) || "").trim();
  const fileId = String(props.getProperty(IMPORTANT_SERVICES_FILE_PROP_) || "").trim();

  // القراءة العامة لا تنشئ ملفات أو مجلدات في Drive.
  // يبدأ إنشاء المخزن فقط عند أول حفظ إداري موثّق.
  if (!folderId && !fileId) return importantServicesDefaults_();
  if (!folderId || !fileId) {
    throw new Error("إعدادات مخزن الخدمات غير مكتملة؛ أوقفنا القراءة لحماية البيانات.");
  }

  const file = getImportantServicesStoreFile_();
  const raw = String(file.getBlob().getDataAsString("UTF-8") || "").trim();
  if (!raw) return importantServicesDefaults_();
  let parsed;
  try { parsed = JSON.parse(raw); } catch (error) {
    throw new Error("ملف بيانات الخدمات تالف؛ لم نغيّر البيانات المحفوظة.");
  }
  return validateImportantServicesSettings_(parsed);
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
  const payload = JSON.stringify({
    type: "importantServicesResult",
    nonce: String(p.nonce || ""),
    result: result || {}
  }).replace(/</g, "\\u003c");

  return HtmlService.createHtmlOutput(
    "<!DOCTYPE html><html><head><meta charset=\"UTF-8\"></head><body><script>" +
    "window.top.postMessage(" + payload + "," + JSON.stringify(origin) + ");" +
    "</script></body></html>"
  ).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function getImportantServicesAdmin_(p) {
  p = p || {};
  try {
    if (!ALLOWED_PAGE_ORIGINS.includes(String(p.origin || ""))) {
      throw new Error("مصدر الطلب غير مسموح.");
    }
    verifyAdminToken(p.token || "");
    verifyAdminSession(p.adminSessionToken || "");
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
    if (!ALLOWED_PAGE_ORIGINS.includes(String(p.origin || ""))) {
      throw new Error("مصدر الطلب غير مسموح.");
    }
    verifyAdminToken(p.token || "");
    verifyAdminSession(p.adminSessionToken || "");

    const raw = String(p.settings || "");
    if (!raw || raw.length > IMPORTANT_SERVICES_MAX_JSON_CHARS_) {
      throw new Error("حجم بيانات الخدمات غير صالح.");
    }
    let parsed;
    try { parsed = JSON.parse(raw); } catch (error) {
      throw new Error("تعذر قراءة بيانات الخدمات المرسلة.");
    }
    const validated = validateImportantServicesSettings_(parsed);
    const file = getImportantServicesStoreFile_();
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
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
