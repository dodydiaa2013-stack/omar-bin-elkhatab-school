const NOTIFICATIONS_FOLDER_PROP_ = "SITE_NOTIFICATIONS_FOLDER_ID_V1";
const NOTIFICATIONS_FILE_PROP_ = "SITE_NOTIFICATIONS_FILE_ID_V1";
const NOTIFICATIONS_FOLDER_MARKER_ = "OBK_SITE_NOTIFICATIONS_FOLDER_V1";
const NOTIFICATIONS_FILE_MARKER_ = "OBK_SITE_NOTIFICATIONS_DATA_V1";
const NOTIFICATIONS_MAX_ITEMS_ = 30;
const NOTIFICATIONS_MAX_JSON_CHARS_ = 2000000;
const NOTIFICATIONS_ALLOWED_TABS_ = ["home","about-school","results","leaders","tablet","schedules","exam-schedules","alerts","student-queries","important-services"];

function getNotificationsStoreFolder_() {
  const props = PropertiesService.getScriptProperties();
  const savedId = String(props.getProperty(NOTIFICATIONS_FOLDER_PROP_) || "").trim();
  if (savedId) {
    let folder;
    try { folder = DriveApp.getFolderById(savedId); } catch (error) { throw new Error("تعذر الوصول إلى مجلد تخزين الإشعارات."); }
    if (folder.isTrashed() || String(folder.getDescription() || "") !== NOTIFICATIONS_FOLDER_MARKER_) throw new Error("مجلد تخزين الإشعارات لا يطابق علامة التحقق؛ أوقفنا الوصول إليه.");
    return folder;
  }
  const folder = DriveApp.createFolder("بيانات إشعارات موقع مدرسة عمر بن الخطاب");
  folder.setDescription(NOTIFICATIONS_FOLDER_MARKER_);
  props.setProperty(NOTIFICATIONS_FOLDER_PROP_, folder.getId());
  return folder;
}

// يجب استدعاء هذه الدالة أثناء امتلاك ScriptLock عند الإنشاء أو الكتابة.
function getNotificationsStoreFile_() {
  const props = PropertiesService.getScriptProperties();
  const folder = getNotificationsStoreFolder_();
  const savedId = String(props.getProperty(NOTIFICATIONS_FILE_PROP_) || "").trim();
  if (savedId) {
    let file;
    try { file = DriveApp.getFileById(savedId); } catch (error) { throw new Error("تعذر الوصول إلى ملف بيانات الإشعارات المحفوظ."); }
    if (file.isTrashed() || String(file.getDescription() || "") !== NOTIFICATIONS_FILE_MARKER_ || !isFileInsideFolder(file, folder.getId())) throw new Error("ملف بيانات الإشعارات لا يتبع مجلد التخزين المعتمد.");
    return file;
  }
  const file = folder.createFile("site-notifications-v1.json", JSON.stringify({version:1,notifications:[]}), MimeType.PLAIN_TEXT);
  file.setDescription(NOTIFICATIONS_FILE_MARKER_);
  props.setProperty(NOTIFICATIONS_FILE_PROP_, file.getId());
  return file;
}

function readNotificationsStore_() {
  // طلبات القراءة العامة لا تنشئ مجلدًا أو ملفًا في Drive؛ الإنشاء يحدث عند أول نشر فعلي فقط.
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty(NOTIFICATIONS_FOLDER_PROP_) || !props.getProperty(NOTIFICATIONS_FILE_PROP_)) {
    return {version:1,notifications:[]};
  }
  const raw = String(getNotificationsStoreFile_().getBlob().getDataAsString("UTF-8") || "");
  if (raw.length > NOTIFICATIONS_MAX_JSON_CHARS_) throw new Error("تجاوز ملف الإشعارات الحجم الآمن المحدد.");
  let data;
  try { data = raw ? JSON.parse(raw) : {version:1,notifications:[]}; } catch (error) { throw new Error("ملف بيانات الإشعارات تالف؛ أوقفنا التعديل لحماية البيانات."); }
  if (!data || !Array.isArray(data.notifications)) throw new Error("بنية ملف الإشعارات غير صالحة.");
  return {version:1,notifications:data.notifications};
}

function writeNotificationsStore_(data) {
  const json = JSON.stringify({version:1,notifications:(data.notifications || []).slice(0,NOTIFICATIONS_MAX_ITEMS_)});
  if (json.length > NOTIFICATIONS_MAX_JSON_CHARS_) throw new Error("حجم بيانات الإشعارات أكبر من الحد المسموح.");
  getNotificationsStoreFile_().setContent(json);
}

function notificationVisitorId_(value) {
  const id = String(value || "").trim();
  if (!/^[A-Za-z0-9_-]{16,120}$/.test(id)) throw new Error("معرّف زائر الإشعارات غير صالح.");
  return id;
}

function getNotificationTarget(target) {
  let value = target;
  if (typeof value === "string") { try { value = JSON.parse(value); } catch (error) { value = {tabId:value}; } }
  if (!value || typeof value !== "object" || Array.isArray(value)) return {tabId:"alerts"};
  const safe = {};
  const tabId = String(value.tabId || value.sectionId || "").trim();
  if (NOTIFICATIONS_ALLOWED_TABS_.includes(tabId)) safe.tabId = tabId;
  const elementId = String(value.elementId || value.anchorId || "").trim();
  if (elementId && /^[A-Za-z0-9_-]{1,120}$/.test(elementId)) safe.elementId = elementId;
  const pageEditId = String(value.pageEditId || "").trim();
  if (pageEditId && /^[A-Za-z0-9_-]{1,200}$/.test(pageEditId)) safe.pageEditId = pageEditId;
  // معرفات المحتوى الداخلي تسمح فقط بأحرف ومعرّفات Google Drive الآمنة.
  ["albumId","mediaId","imageId","categoryId","serviceId"].forEach(function(key) {
    const id = String(value[key] || "").trim();
    if (id && /^[A-Za-z0-9_-]{1,200}$/.test(id)) safe[key] = id;
  });
  const className = String(value.className || "").trim();
  if (/^[12]\/[1-8]$/.test(className)) safe.className = className;
  const grade = String(value.grade || "").trim();
  if (grade === "first" || grade === "second") safe.grade = grade;
  const url = String(value.url || "").trim();
  if (/^https:\/\/[^\s"'<>]{1,1500}$/i.test(url)) safe.url = url;
  if (!safe.tabId && !safe.url) safe.tabId = "alerts";
  return safe;
}

function createNotification(data) {
  data = data || {};
  const title = String(data.title || "").trim().slice(0,120);
  const description = String(data.description || data.message || "").trim().slice(0,500);
  const contentType = String(data.contentType || data.type || "announcement").trim().slice(0,40);
  if (!title || !description) throw new Error("عنوان الإشعار ووصفه مطلوبان.");
  const idempotencyKey = String(data.idempotencyKey || data.eventId || "").trim().slice(0,180);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const store = readNotificationsStore_();
    if (idempotencyKey) {
      const duplicate = store.notifications.find(item => String(item.idempotencyKey || "") === idempotencyKey);
      if (duplicate) return {success:true,duplicate:true,notification:duplicate};
    }
    const item = {
      id:Utilities.getUuid(), title:title, description:description, message:description,
      createdAt:new Date().toISOString(), contentType:contentType,
      target:getNotificationTarget(data.target), idempotencyKey:idempotencyKey, readBy:[]
    };
    store.notifications.unshift(item);
    store.notifications = store.notifications.sort((a,b)=>String(b.createdAt||"").localeCompare(String(a.createdAt||""))).slice(0,NOTIFICATIONS_MAX_ITEMS_);
    writeNotificationsStore_(store);
    return {success:true,duplicate:false,notification:item};
  } finally { lock.releaseLock(); }
}

function sendWebPushNotification_(notification) {
  const props = PropertiesService.getScriptProperties();
  const endpoint = String(props.getProperty("WEB_PUSH_API_URL") || "").trim();
  const token = String(props.getProperty("WEB_PUSH_ADMIN_TOKEN") || "").trim();
  // لا نرسل شيئًا حتى يكتمل إعداد Cloudflare؛ يظل جرس الموقع مستقلًا ويعمل كالمعتاد.
  if (!endpoint || !token) return {success:false, skipped:true, reason:"not_configured"};
  let url;
  try { url = new URL(endpoint); } catch (_) { throw new Error("عنوان خدمة Web Push غير صالح."); }
  if (url.protocol !== "https:" || !/\.pages\.dev$/i.test(url.hostname) || !/\/api\/push\/send\/?$/i.test(url.pathname)) {
    throw new Error("عنوان خدمة Web Push يجب أن يكون endpoint آمنًا على Cloudflare Pages.");
  }
  const payload = {
    id: String(notification.id || ""),
    title: String(notification.title || "مدرسة عمر بن الخطاب الثانوية بنين").slice(0,120),
    body: String(notification.description || notification.message || "").slice(0,240),
    target: getNotificationTarget(notification.target),
    tag: String(notification.id || "school-site-update")
  };
  const response = UrlFetchApp.fetch(endpoint, {
    method: "post",
    contentType: "application/json",
    headers: { Authorization: "Bearer " + token },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
  const code = response.getResponseCode();
  const raw = String(response.getContentText() || "");
  if (code < 200 || code >= 300) throw new Error("تعذر إرسال إشعارات الموبايل عبر Cloudflare (HTTP " + code + ").");
  let result;
  try { result = JSON.parse(raw); } catch (_) { throw new Error("استجابة خدمة Web Push غير مفهومة."); }
  return result;
}

function publishNotification(data) {
  // يُرسل Push بعد حفظ الإشعار داخل Drive، ولا يعيد إرسال الإشعار المكرر.
  const result = createNotification(data);
  if (result && result.success && !result.duplicate && result.notification) {
    try {
      result.push = sendWebPushNotification_(result.notification);
    } catch (error) {
      console.warn("تعذر إرسال Web Push؛ ظل إشعار الموقع محفوظًا: " + (error && error.message ? error.message : error));
      result.push = {success:false, skipped:true};
    }
  }
  return result;
}

function getNotifications(visitorId) {
  const id = notificationVisitorId_(visitorId);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const store = readNotificationsStore_();
    const notifications = store.notifications.slice(0,NOTIFICATIONS_MAX_ITEMS_).map(item => {
      const isRead = (Array.isArray(item.readBy) ? item.readBy : []).includes(id);
      return {
        id:String(item.id||""), title:String(item.title||""),
        description:String(item.description||item.message||""),
        message:String(item.description||item.message||""),
        createdAt:String(item.createdAt||""), contentType:String(item.contentType||"announcement"),
        target:getNotificationTarget(item.target), isRead:isRead, read:isRead
      };
    });
    return {success:true,notifications:notifications,items:notifications};
  } finally { lock.releaseLock(); }
}

function getUnreadCount(visitorId) {
  const result = getNotifications(visitorId);
  const count = result.notifications.filter(item=>!item.isRead).length;
  return {success:true,count:count,unreadCount:count};
}

function markNotificationRead(data) {
  data = data || {};
  const visitorId = notificationVisitorId_(data.visitorId);
  const notificationId = String(data.notificationId || data.id || "").trim();
  if (!notificationId || notificationId.length>120) throw new Error("معرّف الإشعار غير صالح.");
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const store = readNotificationsStore_();
    const item = store.notifications.find(entry=>String(entry.id||"")===notificationId);
    if (!item) throw new Error("الإشعار المطلوب غير موجود ضمن آخر 30 إشعارًا.");
    if (!Array.isArray(item.readBy)) item.readBy=[];
    if (!item.readBy.includes(visitorId)) {
      item.readBy.push(visitorId);
      if (item.readBy.length>1000) item.readBy=item.readBy.slice(-1000);
      writeNotificationsStore_(store);
    }
    return {success:true,notificationId:notificationId};
  } finally { lock.releaseLock(); }
}

function markAllNotificationsRead(data) {
  data=data||{};
  const visitorId=notificationVisitorId_(data.visitorId);
  const lock=LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const store=readNotificationsStore_();
    store.notifications.forEach(item=>{
      if (!Array.isArray(item.readBy)) item.readBy=[];
      if (!item.readBy.includes(visitorId)) {
        item.readBy.push(visitorId);
        if (item.readBy.length>1000) item.readBy=item.readBy.slice(-1000);
      }
    });
    writeNotificationsStore_(store);
    return {success:true,markedCount:store.notifications.length};
  } finally { lock.releaseLock(); }
}

function deleteOldNotifications() {
  const lock=LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const store=readNotificationsStore_();
    const before=store.notifications.length;
    store.notifications=store.notifications.sort((a,b)=>String(b.createdAt||"").localeCompare(String(a.createdAt||""))).slice(0,NOTIFICATIONS_MAX_ITEMS_);
    writeNotificationsStore_(store);
    return {success:true,deletedCount:Math.max(0,before-store.notifications.length)};
  } finally { lock.releaseLock(); }
}

function assertNotificationPostRequest_(p) {
  p=p||{};
  if (!ALLOWED_PAGE_ORIGINS.includes(String(p.origin||""))) throw new Error("مصدر الطلب غير مسموح.");
  if (!/^[A-Za-z0-9_-]{10,120}$/.test(String(p.nonce||""))) throw new Error("رقم طلب الإشعار غير صالح.");
  notificationVisitorId_(p.visitorId);
  return true;
}

function notificationPostMessage_(p,result) {
  p=p||{};
  const origin=String(p.origin||"");
  const nonce=String(p.nonce||"");
  if (!ALLOWED_PAGE_ORIGINS.includes(origin) || !/^[A-Za-z0-9_-]{10,120}$/.test(nonce)) return jsonOutput({success:false,message:"مصدر الطلب أو رقمه غير صالح."});
  const payload=JSON.stringify({type:"siteNotificationResult",nonce:nonce,result:result||{}}).replace(/</g,"\\u003c");
  return HtmlService.createHtmlOutput(
    "<!DOCTYPE html><html><head><meta charset=\"UTF-8\"></head><body><script>"+
    "window.top.postMessage("+payload+","+JSON.stringify(origin)+");"+
    "</script></body></html>"
  ).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function publishNotificationSafely_(data) {
  try {
    return publishNotification(data);
  } catch (error) {
    console.error("تعذر إنشاء إشعار بعد نجاح نشر المحتوى: " + (error && error.message ? error.message : error));
    return {success:false,notificationSkipped:true};
  }
}
