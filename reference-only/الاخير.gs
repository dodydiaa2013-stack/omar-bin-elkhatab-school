
const CLIENT_ID = "889693944069-h03fc0msck71367f96gqb9nh5stgvqk0.apps.googleusercontent.com";
const ALLOWED_EMAIL = "";
const FOLDER_NAME = "صور مدرسة عمر بن الخطاب ث بنين";
const SCHEDULE_FOLDER_NAME = "قوائم فصول مدرسة عمر بن الخطاب ث بنين";
const PHOTO_ALBUMS_FOLDER_NAME = "ألبومات معرض مدرسة عمر بن الخطاب ث بنين";
const MAX_FILE_SIZE = 4 * 1024 * 1024;
const ALLOWED_CLASSES = ["1/1", "1/2", "1/3", "1/4", "1/5", "1/6", "1/7", "1/8"];
  const RECOVERY_EMAIL = "";
const ALLOWED_PAGE_ORIGINS = [
  "https://dodydiaa2013-stack.github.io"
  ];
/* =========================
   المجلدات
========================= */

function getFolder() {
  const folders = DriveApp.getFoldersByName(FOLDER_NAME);
  return folders.hasNext()
    ? folders.next()
    : DriveApp.createFolder(FOLDER_NAME);
}

function getScheduleFolder() {
  const folders = DriveApp.getFoldersByName(SCHEDULE_FOLDER_NAME);
  return folders.hasNext()
    ? folders.next()
    : DriveApp.createFolder(SCHEDULE_FOLDER_NAME);
}
/* =========================
   مجلدات معرض الألبومات
========================= */


const PHOTO_ALBUM_CATEGORY_PREFIX_ = "PHOTO_ALBUM_CATEGORY_V1:";

function getPhotoAlbumCategoryMetadata_(folder) {
  const raw = String(folder.getDescription() || "");
  if (raw.indexOf(PHOTO_ALBUM_CATEGORY_PREFIX_) !== 0) return null;
  try {
    const data = JSON.parse(raw.slice(PHOTO_ALBUM_CATEGORY_PREFIX_.length));
    return {
      id: folder.getId(),
      title: String(data.title || folder.getName()).slice(0, 80),
      description: String(data.description || "").slice(0, 160),
      updatedAt: data.updatedAt || ""
    };
  } catch (error) {
    throw new Error("بيانات أحد تصنيفات المعرض غير صالحة.");
  }
}

function savePhotoAlbumCategoryMetadata_(folder, data) {
  const old = getPhotoAlbumCategoryMetadata_(folder) || {};
  const title = String(data.title !== undefined ? data.title : old.title || "").trim();
  const description = String(data.description !== undefined ? data.description : old.description || "").trim();
  if (!title || title.length > 80 || description.length > 160) {
    throw new Error("اسم التصنيف أو وصفه غير صالح.");
  }
  const metadata = { title: title, description: description, updatedAt: new Date().toISOString() };
  folder.setName(title);
  folder.setDescription(PHOTO_ALBUM_CATEGORY_PREFIX_ + JSON.stringify(metadata));
  return { id: folder.getId(), title: title, description: description, updatedAt: metadata.updatedAt };
}

function getPhotoAlbumCategoryFolder_(categoryId) {
  const id = String(categoryId || "").trim();
  if (!id || id.length > 200) throw new Error("معرّف التصنيف غير صالح.");
  let folder;
  try { folder = DriveApp.getFolderById(id); } catch (error) {
    throw new Error("التصنيف المحدد غير موجود.");
  }
  if (folder.isTrashed() || !isFolderInsideFolder(folder, getPhotoAlbumsFolder().getId()) ||
      !getPhotoAlbumCategoryMetadata_(folder)) {
    throw new Error("التصنيف المحدد لا يتبع معرض الصور.");
  }
  return folder;
}

function getPhotoAlbumCategories() {
  const root = getPhotoAlbumsFolder();
  const folders = root.getFolders();
  const categories = [];
  while (folders.hasNext()) {
    const folder = folders.next();
    const metadata = getPhotoAlbumCategoryMetadata_(folder);
    if (metadata) categories.push(metadata);
  }
  return categories;
}

function createPhotoAlbumCategory(p) {
  try {
    if (!isPhotoAlbumAdminAuthorized(p)) throw new Error("غير مصرح لك بإنشاء تصنيف.");
    const title = String(p.title || "").trim();
    const description = String(p.description || "").trim();
    if (!title || title.length > 80 || description.length > 160) throw new Error("اسم التصنيف أو وصفه غير صالح.");
    const root = getPhotoAlbumsFolder();
    const folder = root.createFolder(title);
    const metadata = savePhotoAlbumCategoryMetadata_(folder, { title: title, description: description });
    return photoAlbumPostMessage(p, { success: true, category: metadata });
  } catch (error) {
    return photoAlbumPostMessage(p, { success: false, message: error.message || "تعذر إنشاء التصنيف." });
  }
}

function updatePhotoAlbumCategory(p) {
  try {
    if (!isPhotoAlbumAdminAuthorized(p)) throw new Error("غير مصرح لك بتعديل التصنيف.");
    const folder = getPhotoAlbumCategoryFolder_(p.categoryId);
    const metadata = savePhotoAlbumCategoryMetadata_(folder, {
      title: p.title, description: p.description
    });
    return photoAlbumPostMessage(p, { success: true, category: metadata });
  } catch (error) {
    return photoAlbumPostMessage(p, { success: false, message: error.message || "تعذر تعديل التصنيف." });
  }
}

function deletePhotoAlbumCategory(p) {
  try {
    if (!isPhotoAlbumAdminAuthorized(p)) throw new Error("غير مصرح لك بحذف التصنيف.");
    const folder = getPhotoAlbumCategoryFolder_(p.categoryId);
    if (folder.getFolders().hasNext() || folder.getFiles().hasNext()) {
      throw new Error("لا يمكن حذف تصنيف يحتوي على ألبومات أو ملفات.");
    }
    folder.setTrashed(true);
    return photoAlbumPostMessage(p, { success: true, message: "تم حذف التصنيف الفارغ." });
  } catch (error) {
    return photoAlbumPostMessage(p, { success: false, message: error.message || "تعذر حذف التصنيف." });
  }
}

function getPhotoAlbums() {
  const root = getPhotoAlbumsFolder();
  const topFolders = root.getFolders();
  const albums = [];

  function appendAlbum_(folder, category) {
    const metadata = getPhotoAlbumMetadata(folder);
    const files = folder.getFiles();
    const images = [];
    const media = [];
    let coverUrl = "";

    while (files.hasNext()) {
      const file = files.next();
      const mime = String(file.getMimeType() || "").toLowerCase();
      const id = file.getId();
      if (isImageMimeType(mime)) {
        if (id === metadata.coverFileId) {
          coverUrl = getImageUrl(id);
          continue;
        }
        const image = { id: id, name: file.getName(), url: getImageUrl(id) };
        images.push(image);
        media.push({ type: "image", id: id, name: file.getName(), url: image.url });
      } else if (mime === "video/mp4") {
        media.push({ type: "video", id: id, driveFileId: id, name: file.getName() });
      }
    }

    (metadata.videoEmbeds || []).forEach(function(item) {
      const videoId = String(item.videoId || "");
      const embedId = String(item.id || "");
      if (!/^[A-Za-z0-9_-]{11}$/.test(videoId) ||
          !/^youtube:[A-Za-z0-9]{20,40}$/.test(embedId)) return;
      media.push({
        type: "youtube", id: embedId, videoId: videoId,
        name: String(item.title || "فيديو YouTube").slice(0, 100)
      });
    });

    const orderedImages = applySavedPhotoContentOrder_(images, "albumImages", folder.getId());
    const orderedMedia = [];
    const imageById = new Map(orderedImages.map(function(item) { return [String(item.id), item]; }));
    media.forEach(function(item) {
      if (item.type === "image" && imageById.has(String(item.id))) orderedMedia.push(item);
      else if (item.type === "video" || item.type === "youtube") orderedMedia.push(item);
    });

    albums.push({
      id: folder.getId(),
      title: metadata.title,
      description: metadata.description,
      categoryId: category ? category.id : "legacy",
      categoryTitle: category ? category.title : "ألبومات سابقة",
      coverFileId: metadata.coverFileId || "",
      coverUrl: coverUrl || (metadata.coverFileId ? getImageUrl(metadata.coverFileId) : ""),
      imageCount: orderedImages.length,
      videoCount: media.filter(function(item) { return item.type === "video" || item.type === "youtube"; }).length,
      images: orderedImages,
      media: orderedMedia,
      updatedAt: metadata.updatedAt
    });
  }

  while (topFolders.hasNext()) {
    const folder = topFolders.next();
    const category = getPhotoAlbumCategoryMetadata_(folder);
    if (category) {
      const children = folder.getFolders();
      while (children.hasNext()) appendAlbum_(children.next(), category);
    } else {
      // الألبومات القديمة تظل في مكانها ولا يتم نقلها أو تعديل صلاحياتها.
      appendAlbum_(folder, null);
    }
  }

  return applySavedPhotoContentOrder_(albums, "albums", "");
}

function isFolderInsideFolder(folder, parentFolderId) {
  const parents = folder.getParents();

  while (parents.hasNext()) {
    if (parents.next().getId() === parentFolderId) {
      return true;
    }
  }

  return false;
}
/* =========================
   بيانات الألبومات
========================= */

function getPhotoAlbumMetadata(folder) {
  const description = folder.getDescription();
  const empty = {
    title: folder.getName(), description: "", coverFileId: "",
    videoEmbeds: [], updatedAt: ""
  };
  if (!description) return empty;
  try {
    const data = JSON.parse(description);
    return {
      title: data.title || folder.getName(),
      description: data.description || "",
      coverFileId: data.coverFileId || "",
      videoEmbeds: Array.isArray(data.videoEmbeds) ? data.videoEmbeds : [],
      updatedAt: data.updatedAt || ""
    };
  } catch (error) {
    return empty;
  }
}

function savePhotoAlbumMetadata(folder, data) {
  const oldData = getPhotoAlbumMetadata(folder);
  const metadata = {
    title: data.title || oldData.title,
    description: data.description !== undefined ? data.description : oldData.description,
    coverFileId: data.coverFileId !== undefined ? data.coverFileId : oldData.coverFileId,
    videoEmbeds: data.videoEmbeds !== undefined ? data.videoEmbeds : (oldData.videoEmbeds || []),
    updatedAt: new Date().toISOString()
  };
  folder.setDescription(JSON.stringify(metadata));
  return metadata;
}
/* =========================
   قراءة ألبومات معرض الصور
========================= */

function savePhotoAlbumCover(folder, p) {
  if (!p.coverData) {
    return getPhotoAlbumMetadata(folder);
  }

  const mimeType = String(p.coverMimeType || "").trim();
  const fileName = getSafeFileName(p.coverName || "album-cover");

  if (!isImageMimeType(mimeType)) {
    throw new Error("ملف الغلاف يجب أن يكون صورة");
  }

  const bytes = decodeImageData(p.coverData, mimeType);

  if (!bytes || bytes.length === 0) {
    throw new Error("بيانات صورة الغلاف غير صالحة");
  }

  if (bytes.length > MAX_FILE_SIZE) {
    throw new Error("حجم صورة الغلاف يجب ألا يتجاوز 4 ميجابايت");
  }

  const blob = Utilities.newBlob(
    bytes,
    mimeType,
    fileName
  );

  const file = folder.createFile(blob);

  setPublicImage(file);

  return savePhotoAlbumMetadata(folder, {
    coverFileId: file.getId()
  });
}

function jsonOutput(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function scheduleUploadPostMessage(p, result) {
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
    type: "scheduleUploadResult",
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
function galleryUploadPostMessage(p, result) {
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
    type: "galleryUploadResult",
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
function pageChangesPostMessage(p, result) {
  const nonce = String(p && p.nonce || "");
  const requestedOrigin = String(p && p.origin || "");

  const allowedOrigin = ALLOWED_PAGE_ORIGINS.includes(requestedOrigin)
    ? requestedOrigin
    : "";

  if (!allowedOrigin) {
    return ContentService
      .createTextOutput(JSON.stringify({
        success: false,
        message: "مصدر الطلب غير مسموح"
      }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  const payload = JSON.stringify({
    type: "savePageChangesResult",
    nonce: nonce,
    result: Object.assign({}, result || {}, { environment: "PRODUCTION" })
  }).replace(/</g, "\\u003c");

  const html = `
    <!DOCTYPE html>
    <html>
      <head><meta charset="UTF-8"></head>
      <body>
        <script>
          window.top.postMessage(
            ${payload},
            ${JSON.stringify(allowedOrigin)}
          );
        </script>
      </body>
    </html>
  `;

  return HtmlService
    .createHtmlOutput(html)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function productionPageReviewStatusPostMessage(p, result) {
  p = p || {};
  const requestedOrigin = String(p.origin || "");
  const allowedOrigin = ALLOWED_PAGE_ORIGINS.includes(requestedOrigin)
    ? requestedOrigin
    : "";

  if (!allowedOrigin) {
    return jsonOutput({
      success: false,
      status: "error",
      message: "مصدر الطلب غير مسموح"
    });
  }

  const payload = JSON.stringify({
    type: "productionPageReviewStatusResult",
    nonce: String(p.nonce || ""),
    result: Object.assign({}, result || {}, { environment: "PRODUCTION" })
  }).replace(/</g, "\\u003c");

  const html = `
    <!DOCTYPE html>
    <html>
      <head><meta charset="UTF-8"></head>
      <body>
        <script>
          window.top.postMessage(
            ${payload},
            ${JSON.stringify(allowedOrigin)}
          );
        </script>
      </body>
    </html>
  `;

  return HtmlService
    .createHtmlOutput(html)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}


function checkProductionPageReviewStatus(p) {
  p = p || {};

  try {
    if (String(p.environment || "") !== "PRODUCTION") {
      throw new Error("تم رفض الطلب لأن البيئة المحددة ليست الإنتاج.");
    }

    verifyAdminToken(p.googleUploadToken || p.token || "");
    verifyAdminSession(p.adminSessionToken || "");

    const expectedHash = String(p.expectedHash || "").trim();
    if (!/^[A-Za-z0-9_-]{43}$/.test(expectedHash)) {
      throw new Error("بصمة النصوص المطلوبة للتحقق غير صالحة.");
    }

    const settings = getProductionPageChangesGitHubSettings_();
    const apiRoot = "https://api.github.com/repos/" + settings.repository;
    const owner = settings.repository.split("/")[0];
    const reviewBranch = "automation/page-text-sync";
    const headers = {
      Authorization: "Bearer " + settings.token,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28"
    };

    function getGithubJson_(url, label) {
      const response = UrlFetchApp.fetch(url, {
        method: "get",
        headers: headers,
        muteHttpExceptions: true
      });
      const status = response.getResponseCode();
      if (status !== 200) {
        throw new Error("تعذرت قراءة " + label + " من GitHub (HTTP " + status + ").");
      }
      return JSON.parse(response.getContentText() || "null");
    }

    function readGithubTextFile_(path, ref) {
      const url = apiRoot + "/contents/" + path + "?ref=" + encodeURIComponent(ref);
      const file = getGithubJson_(url, path);
      if (!file || file.encoding !== "base64" || !file.content) {
        throw new Error("استجابة الملف " + path + " من GitHub غير مكتملة.");
      }
      return Utilities.newBlob(
        Utilities.base64Decode(String(file.content).replace(/\s/g, ""))
      ).getDataAsString("UTF-8");
    }

    function pending_(message, number, url) {
      return productionPageReviewStatusPostMessage(p, {
        success: true,
        status: "pending",
        created: false,
        number: number || null,
        url: url || null,
        message: message
      });
    }

    const pullsUrl = apiRoot +
      "/pulls?state=open&head=" +
      encodeURIComponent(owner + ":" + reviewBranch) +
      "&base=main&per_page=20";
    const pulls = getGithubJson_(pullsUrl, "قائمة طلبات المراجعة");
    const reviewPR = (Array.isArray(pulls) ? pulls : []).find(function(pr) {
      return pr &&
        pr.state === "open" &&
        pr.head &&
        pr.head.ref === reviewBranch &&
        pr.base &&
        pr.base.ref === "main" &&
        pr.html_url &&
        pr.number &&
        pr.head.sha;
    });

    if (!reviewPR) {
      return pending_("لم يظهر طلب المراجعة بعد.");
    }

    if (reviewPR.draft !== true) {
      return pending_(
        "طلب المراجعة موجود لكنه ليس في حالة المسودة المطلوبة للمراجعة الآمنة.",
        reviewPR.number,
        reviewPR.html_url
      );
    }

    // لا نؤكد الطلب إلا إذا اقتصر التغيير على ملفي النصوص والصفحة.
    const changedFiles = getGithubJson_(
      apiRoot + "/pulls/" + reviewPR.number + "/files?per_page=100",
      "الملفات المعدلة في طلب المراجعة"
    );
    const allowedFiles = ["index.html", "page-changes-production.json"];
    if (!Array.isArray(changedFiles) ||
        changedFiles.length !== allowedFiles.length ||
        changedFiles.some(function(file) {
          return !file ||
            !allowedFiles.includes(file.filename) ||
            file.status !== "modified";
        }) ||
        allowedFiles.some(function(path) {
          return !changedFiles.some(function(file) { return file.filename === path; });
        })) {
      return pending_(
        "طلب المراجعة لا يقتصر على ملف الصفحة وملف النصوص المتوقعين؛ أوقفنا تأكيده.",
        reviewPR.number,
        reviewPR.html_url
      );
    }

    const actualPayload = validateProductionPageChangesPayload_(
      JSON.parse(readGithubTextFile_("page-changes-production.json", reviewBranch))
    );
    const actualHash = getPageChangesSyncHash_(actualPayload);
    if (actualHash !== expectedHash) {
      return pending_(
        "طلب المراجعة موجود، لكنه لم يتضمن أحدث نسخة محفوظة من النصوص بعد.",
        reviewPR.number,
        reviewPR.html_url
      );
    }

    // فحص تطابق معرّفات HTML وJSON من نفس نسخة فرع طلب المراجعة.
    const html = readGithubTextFile_("index.html", reviewBranch);
    // تجاهل JavaScript؛ نصوص محددات CSS ليست معرّفات عناصر HTML.
    const htmlWithoutScripts = html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "");
    const htmlIds = [];
    const idPattern = /data-page-edit-id\s*=\s*(["'])(.*?)\1/g;
    let match;
    while ((match = idPattern.exec(htmlWithoutScripts)) !== null) {
      const id = String(match[2] || "").trim();
      if (!id || htmlIds.indexOf(id) !== -1) {
        return pending_(
          "ملف الصفحة يحتوي على معرّف فارغ أو مكرر؛ لم نؤكد طلب المراجعة.",
          reviewPR.number,
          reviewPR.html_url
        );
      }
      htmlIds.push(id);
    }

    const jsonIds = actualPayload.changes.map(function(item) { return item.id; });
    if (htmlIds.length !== jsonIds.length ||
        htmlIds.some(function(id) { return jsonIds.indexOf(id) === -1; }) ||
        jsonIds.some(function(id) { return htmlIds.indexOf(id) === -1; })) {
      return pending_(
        "معرّفات عناصر الصفحة لا تطابق معرّفات ملف النصوص؛ لم نؤكد طلب المراجعة.",
        reviewPR.number,
        reviewPR.html_url
      );
    }

    // ننتظر فحص التحقق الخاص بطلب النصوص نفسه وعلى نفس SHA، ولا نقبل نتيجة قديمة.
    const checks = getGithubJson_(
      apiRoot + "/commits/" + encodeURIComponent(reviewPR.head.sha) +
        "/check-runs?per_page=100",
      "نتائج فحص تطابق نصوص الصفحة"
    );
    const validationCheck = checks && Array.isArray(checks.check_runs)
      ? checks.check_runs.find(function(check) {
          return check &&
            check.name === "validate-page-text" &&
            check.head_sha === reviewPR.head.sha &&
            check.app &&
            check.app.slug === "github-actions";
        })
      : null;

    if (!validationCheck || validationCheck.status !== "completed") {
      return pending_(
        "تم العثور على الطلب ومطابقة الملفات، وجارٍ انتظار فحص التحقق الآلي.",
        reviewPR.number,
        reviewPR.html_url
      );
    }

    if (validationCheck.conclusion !== "success") {
      return productionPageReviewStatusPostMessage(p, {
        success: false,
        status: "error",
        created: false,
        number: reviewPR.number,
        url: reviewPR.html_url,
        message: "فشل فحص تطابق نصوص الصفحة؛ لم نؤكد طلب المراجعة."
      });
    }

    return productionPageReviewStatusPostMessage(p, {
      success: true,
      status: "confirmed",
      created: true,
      number: reviewPR.number,
      url: reviewPR.html_url,
      message: "تم التأكد من تطابق بصمة النصوص ومعرّفات الصفحة والملفات المعدلة ونجاح الفحص الآلي."
    });

  } catch (error) {
    return productionPageReviewStatusPostMessage(p, {
      success: false,
      status: "error",
      created: false,
      message: error.message || "تعذر التحقق من حالة طلب المراجعة."
    });
  }
}

function photoAlbumPostMessage(p, result) {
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
    type: "photoAlbumResult",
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

function isPhotoAlbumAdminAuthorized(p) {
  if (!p || !p.token || !p.adminSessionToken) {
    return false;
  }

  return verifyAdminToken(p.token) &&
         verifyAdminSession(p.adminSessionToken);
}


/* =========================================
   ترتيب الصور والألبومات والحذف الجماعي
========================================= */


function getPhotoContentOrderKey_(scope, albumId) {
  const prefix = "PHOTO_CONTENT_ORDER_V1_";

  if (scope === "albumImages") {
    return prefix + "albumImages_" + encodeURIComponent(String(albumId));
  }

  return prefix + scope;
}


/* قراءة العناصر وفق الترتيب المحفوظ */
function applySavedPhotoContentOrder_(items, scope, albumId) {
  const key = getPhotoContentOrderKey_(scope, albumId);
  const savedValue = PropertiesService
    .getScriptProperties()
    .getProperty(key);

  if (!savedValue) return items;

  try {
    const savedIds = JSON.parse(savedValue);

    if (!Array.isArray(savedIds)) return items;

    const byId = new Map();

    items.forEach(function(item) {
      byId.set(String(item.id), item);
    });

    const ordered = [];
    const used = new Set();

    savedIds.forEach(function(id) {
      const normalizedId = String(id);

      if (byId.has(normalizedId) && !used.has(normalizedId)) {
        ordered.push(byId.get(normalizedId));
        used.add(normalizedId);
      }
    });

    // إضافة العناصر الجديدة التي لم تكن موجودة وقت حفظ الترتيب.
    items.forEach(function(item) {
      const id = String(item.id);

      if (!used.has(id)) {
        ordered.push(item);
        used.add(id);
      }
    });

    return ordered;

  } catch (error) {
    console.error("تعذر قراءة ترتيب المحتوى: " + error.message);
    return items;
  }
}


/* الحصول على العناصر الحالية حسب النطاق */

function getPhotoContentItemsForOrder_(scope, albumId) {
  const items = [];

  if (scope === "gallery") {
    const files = getFolder().getFiles();

    while (files.hasNext()) {
      const file = files.next();

      if (file.getMimeType().startsWith("image/")) {
        items.push({
          id: file.getId()
        });
      }
    }

    return items;
  }

  if (scope === "albums") {
    // جمع مجلدات الألبومات مباشرة لتجنب الاستدعاء الدائري.
    const root = getPhotoAlbumsFolder();
    const topFolders = root.getFolders();

    while (topFolders.hasNext()) {
      const folder = topFolders.next();
      const category = getPhotoAlbumCategoryMetadata_(folder);

      if (category) {
        const children = folder.getFolders();
        while (children.hasNext()) {
          items.push({ id: children.next().getId() });
        }
      } else {
        // الألبومات القديمة الموجودة مباشرة داخل مجلد المعرض.
        items.push({ id: folder.getId() });
      }
    }

    return items;
  }

  if (scope === "albumImages") {
    if (!albumId) {
      throw new Error("معرّف الألبوم غير موجود");
    }

    const folder = getPhotoAlbumFolder(albumId);
    const metadata = getPhotoAlbumMetadata(folder);
    const files = folder.getFiles();

    while (files.hasNext()) {
      const file = files.next();

      if (!isImageMimeType(file.getMimeType())) continue;

      // لا يدخل غلاف الألبوم ضمن ترتيب الصور أو الحذف الجماعي.
      if (file.getId() === metadata.coverFileId) continue;

      items.push({
        id: file.getId()
      });
    }

    return items;
  }

  throw new Error("نطاق المحتوى غير مسموح");
}



/* حفظ ترتيب المحتوى */

function savePhotoContentOrder(p) {
  p = p || {};

  try {
    if (!isPhotoAlbumAdminAuthorized(p)) {
      throw new Error("غير مصرح لك بتغيير ترتيب المحتوى");
    }

    const scope = String(p.scope || "").trim();
    const albumId = String(p.albumId || "").trim();

    if (!["gallery", "albums", "albumImages"].includes(scope)) {
      throw new Error("نطاق الترتيب غير صحيح");
    }

    if (scope === "albumImages" && !albumId) {
      throw new Error("معرّف الألبوم غير موجود");
    }

    let ids;

    try {
      ids = JSON.parse(String(p.ids || ""));
    } catch (error) {
      throw new Error("قائمة الترتيب غير صالحة");
    }

    if (!Array.isArray(ids) || ids.length > 5000 || !ids.length) {
      throw new Error("قائمة الترتيب فارغة أو أكبر من الحد المسموح");
    }

    ids = ids.map(function(id) {
      return String(id || "").trim();
    });

    if (ids.some(function(id) { return !id; })) {
      throw new Error("توجد معرّفات غير صالحة ضمن الترتيب");
    }

    if (new Set(ids).size !== ids.length) {
      throw new Error("توجد معرّفات مكررة ضمن الترتيب");
    }

    const lock = LockService.getScriptLock();
    lock.waitLock(20000);

    try {
      const currentItems = getPhotoContentItemsForOrder_(scope, albumId);
      const currentIds = new Set(
        currentItems.map(function(item) {
          return String(item.id);
        })
      );

      // يجب أن تكون القائمة المرسلة ترتيبًا كاملًا للعناصر الموجودة.
      if (
        ids.length !== currentIds.size ||
        ids.some(function(id) {
          return !currentIds.has(id);
        })
      ) {
        throw new Error(
          "تغيرت قائمة المحتوى. حدّث القائمة ثم حاول حفظ الترتيب مرة أخرى."
        );
      }

      const key = getPhotoContentOrderKey_(scope, albumId);

      PropertiesService.getScriptProperties().setProperty(
        key,
        JSON.stringify(ids)
      );

    } finally {
      lock.releaseLock();
    }

    return photoAlbumPostMessage(p, {
      success: true,
      message: "تم حفظ ترتيب المحتوى بنجاح",
      scope: scope,
      count: ids.length
    });

  } catch (error) {
    return photoAlbumPostMessage(p, {
      success: false,
      message: error.message || "تعذر حفظ الترتيب"
    });
  }
}


/* الحذف الجماعي الآمن */
/* الحذف الجماعي الآمن */
function bulkDeletePhotoContent(p) {
  p = p || {};

  try {
    if (!isPhotoAlbumAdminAuthorized(p)) {
      throw new Error("غير مصرح لك بحذف المحتوى");
    }

    const scope = String(p.scope || "").trim();
    const albumId = String(p.albumId || "").trim();

    if (!["gallery", "albums", "albumImages"].includes(scope)) {
      throw new Error("نطاق الحذف غير صحيح");
    }

    if (scope === "albumImages" && !albumId) {
      throw new Error("معرّف الألبوم غير موجود");
    }

    let ids;

    try {
      ids = JSON.parse(String(p.ids || ""));
    } catch (error) {
      throw new Error("قائمة الحذف غير صالحة");
    }

    if (!Array.isArray(ids) || !ids.length || ids.length > 5000) {
      throw new Error(
        "قائمة الحذف فارغة أو أكبر من الحد المسموح"
      );
    }

    ids = ids.map(function(id) {
      return String(id || "").trim();
    });

    if (ids.some(function(id) { return !id; })) {
      throw new Error("توجد معرّفات غير صالحة");
    }

    if (new Set(ids).size !== ids.length) {
      throw new Error(
        "توجد معرّفات مكررة في قائمة الحذف"
      );
    }

    const lock = LockService.getScriptLock();
    lock.waitLock(20000);

    try {
      const currentItems = getPhotoContentItemsForOrder_(
        scope,
        albumId
      );

      const currentIds = new Set(
        currentItems.map(function(item) {
          return String(item.id);
        })
      );

      // التحقق من جميع العناصر قبل حذف أي عنصر.
      if (ids.some(function(id) {
        return !currentIds.has(id);
      })) {
        throw new Error(
          "بعض العناصر المحددة غير موجودة أو لا تنتمي إلى هذا القسم"
        );
      }

      const targets = [];

      if (scope === "albums") {
        ids.forEach(function(id) {
          const folder = getPhotoAlbumFolder(id);
          targets.push({ id: id, item: folder });
        });

      } else {
        const parentFolder = scope === "gallery"
          ? getFolder()
          : getPhotoAlbumFolder(albumId);

        const metadata = scope === "albumImages"
          ? getPhotoAlbumMetadata(parentFolder)
          : null;

        ids.forEach(function(id) {
          const file = DriveApp.getFileById(id);

          if (!isFileInsideFolder(file, parentFolder.getId())) {
            throw new Error(
              "إحدى الصور المحددة خارج المجلد المطلوب"
            );
          }

          if (
            scope === "gallery" &&
            !file.getMimeType().startsWith("image/")
          ) {
            throw new Error(
              "أحد الملفات المحددة ليس صورة"
            );
          }

          if (
            scope === "albumImages" &&
            !isImageMimeType(file.getMimeType())
          ) {
            throw new Error(
              "أحد الملفات المحددة ليس صورة صالحة"
            );
          }

          if (
            scope === "albumImages" &&
            metadata.coverFileId === id
          ) {
            throw new Error(
              "لا يمكن حذف غلاف الألبوم ضمن الحذف الجماعي. غيّر الغلاف أولًا."
            );
          }

          targets.push({
            id: id,
            item: file
          });
        });
      }

      // بعد نجاح جميع عمليات التحقق تبدأ عمليات الحذف.
      targets.forEach(function(target) {
        target.item.setTrashed(true);
      });

      const props = PropertiesService.getScriptProperties();
      const orderKey = getPhotoContentOrderKey_(scope, albumId);

      const remainingIds = currentItems
        .map(function(item) {
          return String(item.id);
        })
        .filter(function(id) {
          return ids.indexOf(id) === -1;
        });

      props.setProperty(
        orderKey,
        JSON.stringify(remainingIds)
      );

      /*
       * لا نحذف ترتيب الصور الداخلية للألبومات المحذوفة.
       * نحتاج هذا الترتيب عند استعادة الألبوم.
       */

    } finally {
      lock.releaseLock();
    }

    return photoAlbumPostMessage(p, {
      success: true,
      message:
        "تم حذف العناصر المحددة بنجاح ونقلها إلى سلة مهملات Google Drive",
      scope: scope,
      deletedCount: ids.length
    });

  } catch (error) {
    return photoAlbumPostMessage(p, {
      success: false,
      message: error.message || "تعذر تنفيذ الحذف الجماعي"
    });
  }
}

function createPhotoAlbum(p) {
  try {
    if (!isPhotoAlbumAdminAuthorized(p)) throw new Error("غير مصرح لك بإنشاء ألبوم.");
    const title = String(p.title || "").trim();
    const description = String(p.description || "").trim();
    if (!title || title.length > 80 || description.length > 5000) throw new Error("اسم الألبوم أو وصفه غير صالح.");

    const categoryId = String(p.categoryId || "").trim();
    if (!categoryId) throw new Error("اختر تصنيفًا رئيسيًا قبل إنشاء الألبوم.");
    const parentFolder = getPhotoAlbumCategoryFolder_(categoryId);
    const albumFolder = parentFolder.createFolder(title);
    let metadata = savePhotoAlbumMetadata(albumFolder, {
      title: title, description: description, coverFileId: "",
      categoryId: categoryId
    });
    if (p.coverData) metadata = savePhotoAlbumCover(albumFolder, p);

    return photoAlbumPostMessage(p, {
      success: true,
      message: "تم إنشاء الألبوم بنجاح",
      album: {
        id: albumFolder.getId(), title: metadata.title,
        description: metadata.description, categoryId: categoryId,
        categoryTitle: getPhotoAlbumCategoryMetadata_(parentFolder).title,
        coverFileId: metadata.coverFileId || "",
        coverUrl: metadata.coverFileId ? getImageUrl(metadata.coverFileId) : "",
        imageCount: 0, images: [], media: [], updatedAt: metadata.updatedAt
      }
    });
  } catch (error) {
    return photoAlbumPostMessage(p, { success: false, message: error.message || "تعذر إنشاء الألبوم." });
  }
}

/* =========================
   تعديل بيانات الألبوم
========================= */

function updatePhotoAlbum(p) {
  try {
    const isAuthorized = isPhotoAlbumAdminAuthorized(p);

    if (!isAuthorized) {
      throw new Error("غير مصرح لك بتعديل الألبوم");
    }

    const albumId = String(p.albumId || "").trim();

    if (!albumId) {
      throw new Error("معرّف الألبوم غير موجود");
    }

    const albumFolder = getPhotoAlbumFolder(albumId);

    const title = String(p.title || "").trim();
    const description = String(p.description || "").trim();

    if (!title) {
      throw new Error("اكتب اسم الألبوم");
    }

    if (title.length > 80) {
      throw new Error("اسم الألبوم طويل جدًا");
    }

    if (description.length > 5000) {
      throw new Error("وصف الألبوم طويل جدًا");
    }

    albumFolder.setName(title);

    let metadata = savePhotoAlbumMetadata(
  albumFolder,
  {
    title: title,
    description: description
  }
);

if (p.coverData) {
  metadata = savePhotoAlbumCover(albumFolder, p);
}

    return photoAlbumPostMessage(p, {
      success: true,
      message: "تم تعديل بيانات الألبوم بنجاح",
      album: {
        id: albumFolder.getId(),
        title: metadata.title,
        description: metadata.description,
        coverFileId: metadata.coverFileId,
        coverUrl: metadata.coverFileId
          ? getImageUrl(metadata.coverFileId)
          : "",
        updatedAt: metadata.updatedAt
      }
    });

  } catch (error) {
    return photoAlbumPostMessage(p, {
      success: false,
      message: error.message
    });
  }
}
/* =========================
   رفع صورة داخل ألبوم
========================= */

function uploadPhotoAlbumImage(p) {
  try {
    const isAuthorized = isPhotoAlbumAdminAuthorized(p);

    if (!isAuthorized) {
      throw new Error("غير مصرح لك برفع الصور");
    }

    const albumId = String(p.albumId || "").trim();

    if (!albumId) {
      throw new Error("معرّف الألبوم غير موجود");
    }

    const albumFolder = getPhotoAlbumFolder(albumId);

    const fileName = getSafeFileName(p.fileName);
    const mimeType = p.mimeType || "";
    const data = p.data || "";

    if (!data) {
      throw new Error("بيانات الصورة غير موجودة");
    }

    const bytes = decodeImageData(data, mimeType);
    const blob = Utilities.newBlob(bytes, mimeType, fileName);

    const file = albumFolder.createFile(blob);

    // مشاركة الصورة نفسها فقط، وليس مجلد الألبوم.
    setPublicImage(file);

    const metadata = getPhotoAlbumMetadata(albumFolder);

    // جعل أول صورة مرفوعة غلافًا تلقائيًا.
    if (!metadata.coverFileId) {
      savePhotoAlbumMetadata(albumFolder, {
        coverFileId: file.getId()
      });
    }

    return photoAlbumPostMessage(p, {
      success: true,
      message: "تم رفع الصورة بنجاح",
      image: {
        id: file.getId(),
        name: file.getName(),
        url: getImageUrl(file.getId())
      }
    });

  } catch (error) {
    return photoAlbumPostMessage(p, {
      success: false,
      message: error.message
    });
  }
}
/* =========================
   تغيير غلاف الألبوم
========================= */

function updatePhotoAlbumCover(p) {
  try {
    const isAuthorized = isPhotoAlbumAdminAuthorized(p);

    if (!isAuthorized) {
      throw new Error("غير مصرح لك بتغيير الغلاف");
    }

    const albumId = String(p.albumId || "").trim();
    const fileId = String(p.fileId || "").trim();

    if (!albumId || !fileId) {
      throw new Error("بيانات الألبوم أو الصورة غير مكتملة");
    }

    const albumFolder = getPhotoAlbumFolder(albumId);
    const file = DriveApp.getFileById(fileId);

    if (!isFileInsideFolder(file, albumFolder.getId())) {
      throw new Error("الصورة ليست داخل هذا الألبوم");
    }

    if (!isImageMimeType(file.getMimeType())) {
      throw new Error("الملف المحدد ليس صورة");
    }

    const metadata = savePhotoAlbumMetadata(
      albumFolder,
      {
        coverFileId: fileId
      }
    );

    return photoAlbumPostMessage(p, {
      success: true,
      message: "تم تغيير غلاف الألبوم بنجاح",
      coverFileId: metadata.coverFileId,
      coverUrl: getImageUrl(fileId)
    });

  } catch (error) {
    return photoAlbumPostMessage(p, {
      success: false,
      message: error.message
    });
  }
}
/* =========================
   استبدال صورة داخل ألبوم
========================= */

function replacePhotoAlbumImage(p) {
  try {
    const isAuthorized = isPhotoAlbumAdminAuthorized(p);

    if (!isAuthorized) {
      throw new Error("غير مصرح لك باستبدال الصور");
    }

    const albumId = String(p.albumId || "").trim();
    const oldFileId = String(p.imageId || p.fileId || "").trim();

    if (!albumId || !oldFileId) {
      throw new Error(
        "بيانات الألبوم أو الصورة غير مكتملة"
      );
    }

    const albumFolder = getPhotoAlbumFolder(albumId);
    const oldFile = DriveApp.getFileById(oldFileId);

    if (!isFileInsideFolder(oldFile, albumFolder.getId())) {
      throw new Error(
        "الصورة القديمة ليست داخل هذا الألبوم"
      );
    }

    if (!isImageMimeType(oldFile.getMimeType())) {
      throw new Error("الملف القديم ليس صورة");
    }

    const fileName = getSafeFileName(p.fileName);
    const mimeType = p.mimeType || "";
    const data = p.data || "";

    if (!data) {
      throw new Error("بيانات الصورة الجديدة غير موجودة");
    }

    const bytes = decodeImageData(data, mimeType);
    const blob = Utilities.newBlob(
      bytes,
      mimeType,
      fileName
    );

    // إنشاء الصورة الجديدة أولًا.
    const newFile = albumFolder.createFile(blob);

    setPublicImage(newFile);

    const metadata = getPhotoAlbumMetadata(albumFolder);

    // إذا كانت الصورة القديمة هي الغلاف، نحدّث الغلاف.
    if (metadata.coverFileId === oldFileId) {
      savePhotoAlbumMetadata(albumFolder, {
        coverFileId: newFile.getId()
      });
    }

    // حذف الصورة القديمة بعد نجاح إنشاء الجديدة.
    oldFile.setTrashed(true);

    return photoAlbumPostMessage(p, {
      success: true,
      message: "تم استبدال الصورة بنجاح",
      oldFileId: oldFileId,
      image: {
        id: newFile.getId(),
        name: newFile.getName(),
        url: getImageUrl(newFile.getId())
      },
      coverFileId: metadata.coverFileId === oldFileId
        ? newFile.getId()
        : metadata.coverFileId
    });

  } catch (error) {
    return photoAlbumPostMessage(p, {
      success: false,
      message: error.message
    });
  }
}
/* =========================
   حذف صورة من ألبوم
========================= */

function deletePhotoAlbumImage(p) {
  try {
    const isAuthorized = isPhotoAlbumAdminAuthorized(p);

    if (!isAuthorized) {
      throw new Error("غير مصرح لك بحذف الصور");
    }

    const albumId = String(p.albumId || "").trim();
    const fileId = String(p.imageId || p.fileId || "").trim();

    if (!albumId || !fileId) {
      throw new Error(
        "بيانات الألبوم أو الصورة غير مكتملة"
      );
    }

    const albumFolder = getPhotoAlbumFolder(albumId);
    const file = DriveApp.getFileById(fileId);

    if (!isFileInsideFolder(file, albumFolder.getId())) {
      throw new Error("الصورة ليست داخل هذا الألبوم");
    }

    if (!isImageMimeType(file.getMimeType())) {
      throw new Error("الملف المحدد ليس صورة");
    }

    const metadata = getPhotoAlbumMetadata(albumFolder);

    if (metadata.coverFileId === fileId) {
      throw new Error(
        "لا يمكن حذف غلاف الألبوم. غيّر الغلاف أولًا"
      );
    }

    file.setTrashed(true);

    return photoAlbumPostMessage(p, {
      success: true,
      message: "تم حذف الصورة بنجاح",
      fileId: fileId
    });

  } catch (error) {
    return photoAlbumPostMessage(p, {
      success: false,
      message: error.message
    });
  }
}
/* =========================
   حذف ألبوم بالكامل
========================= */

function deletePhotoAlbum(p) {
  try {
    const isAuthorized = isPhotoAlbumAdminAuthorized(p);

    if (!isAuthorized) {
      throw new Error("غير مصرح لك بحذف الألبوم");
    }

    const albumId = String(p.albumId || "").trim();

    if (!albumId) {
      throw new Error("معرّف الألبوم غير موجود");
    }

    const albumFolder = getPhotoAlbumFolder(albumId);

    // نقل الألبوم ومحتوياته إلى سلة المهملات.
    albumFolder.setTrashed(true);

    return photoAlbumPostMessage(p, {
      success: true,
      message: "تم حذف الألبوم بنجاح"
    });

  } catch (error) {
    return photoAlbumPostMessage(p, {
      success: false,
      message: error.message
    });
  }
}

function normalizeYouTubeVideoId_(value) {
  const input = String(value || "").trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(input)) return input;
  const match = input.match(/^(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[?&#/].*)?$/i);
  if (!match) throw new Error("رابط YouTube غير صالح. استخدم رابط فيديو عام أو غير مدرج.");
  return match[1];
}

function addPhotoAlbumVideoEmbed(p) {
  try {
    if (!isPhotoAlbumAdminAuthorized(p)) throw new Error("غير مصرح لك بإضافة فيديو.");
    const album = getPhotoAlbumFolder(p.albumId);
    const videoId = normalizeYouTubeVideoId_(p.videoId);
    const title = String(p.title || "").trim().slice(0, 100) || "فيديو YouTube";
    const metadata = getPhotoAlbumMetadata(album);
    const embeds = Array.isArray(metadata.videoEmbeds) ? metadata.videoEmbeds.slice() : [];
    if (embeds.some(function(item) { return String(item.videoId) === videoId; })) {
      throw new Error("هذا الفيديو مضاف بالفعل إلى الألبوم.");
    }
    const embed = {
      id: "youtube:" + Utilities.getUuid().replace(/-/g, ""),
      videoId: videoId, title: title
    };
    embeds.push(embed);
    savePhotoAlbumMetadata(album, { videoEmbeds: embeds });
    return photoAlbumPostMessage(p, {
      success: true, message: "تمت إضافة فيديو YouTube.",
      video: { id: embed.id, type: "youtube", videoId: videoId, name: title }
    });
  } catch (error) {
    return photoAlbumPostMessage(p, { success: false, message: error.message || "تعذرت إضافة فيديو YouTube." });
  }
}


function uploadPhotoAlbumVideo(p) {
  let created = null;
  try {
    if (!isPhotoAlbumAdminAuthorized(p)) throw new Error("غير مصرح لك برفع الفيديو.");

    const album = getPhotoAlbumFolder(p.albumId);
    const mime = String(p.mimeType || "").toLowerCase();
    const name = getSafeFileName(p.fileName || "school-video.mp4");
    const data = String(p.data || "");
    const maxBytes = 10 * 1024 * 1024;

    if (mime !== "video/mp4" || !data || data.length > Math.ceil(maxBytes * 4 / 3) + 16) {
      throw new Error("الفيديو يجب أن يكون MP4 وبحجم لا يتجاوز 10 ميجابايت.");
    }

    const bytes = Utilities.base64Decode(data);

    if (bytes.length < 12 || bytes.length > maxBytes ||
        String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]) !== "ftyp") {
      throw new Error("محتوى الملف لا يطابق فيديو MP4 صالحًا أو يتجاوز الحد.");
    }

    created = album.createFile(Utilities.newBlob(bytes, mime, name));

    // التحقق من وجود الملف وصلاحيته بعد الحفظ.
    setPublicImage(created);

    const savedFile = DriveApp.getFileById(created.getId());

    if (!isFileInsideFolder(savedFile, album.getId()) ||
        String(savedFile.getMimeType()).toLowerCase() !== "video/mp4" ||
        savedFile.getSize() !== bytes.length ||
        savedFile.getSharingAccess() !== DriveApp.Access.ANYONE_WITH_LINK) {
      throw new Error("لم يكتمل التحقق من حفظ الفيديو وصلاحية عرضه داخل الألبوم.");
    }

    return photoAlbumPostMessage(p, {
      success: true,
      message: "تم حفظ الفيديو والتحقق من وجوده داخل الألبوم.",
      video: {
        id: savedFile.getId(),
        driveFileId: savedFile.getId(),
        type: "video",
        name: savedFile.getName(),
        size: savedFile.getSize()
      }
    });

  } catch (error) {
    if (created) {
      try {
        created.setTrashed(true);
      } catch (ignored) {}
    }

    return photoAlbumPostMessage(p, {
      success: false,
      message: error.message || "تعذر رفع الفيديو."
    });
  }
}


function deletePhotoAlbumVideo(p) {
  try {
    if (!isPhotoAlbumAdminAuthorized(p)) throw new Error("غير مصرح لك بحذف الفيديو.");
    const album = getPhotoAlbumFolder(p.albumId);
    const id = String(p.videoId || "").trim();
    if (!id || id.length > 200) throw new Error("معرّف الفيديو غير صالح.");
    if (id.indexOf("youtube:") === 0) {
      const metadata = getPhotoAlbumMetadata(album);
      const embeds = Array.isArray(metadata.videoEmbeds) ? metadata.videoEmbeds : [];
      const remaining = embeds.filter(function(item) { return String(item.id || "") !== id; });
      if (remaining.length === embeds.length) throw new Error("فيديو YouTube المحدد لا يتبع هذا الألبوم.");
      savePhotoAlbumMetadata(album, { videoEmbeds: remaining });
      return photoAlbumPostMessage(p, { success: true, message: "تم حذف فيديو YouTube من الألبوم." });
    }
    const file = DriveApp.getFileById(id);
    if (!isFileInsideFolder(file, album.getId()) || String(file.getMimeType()).toLowerCase() !== "video/mp4") {
      throw new Error("الفيديو المحدد لا يتبع هذا الألبوم.");
    }
    file.setTrashed(true);
    return photoAlbumPostMessage(p, { success: true, message: "تم حذف الفيديو." });
  } catch (error) {
    return photoAlbumPostMessage(p, { success: false, message: error.message || "تعذر حذف الفيديو." });
  }
}

function isAllowedClass(className) {
  return ALLOWED_CLASSES.indexOf(className) !== -1;
}

function getImageUrl(fileId) {
  return "https://drive.google.com/thumbnail?id=" +
    fileId + "&sz=w1200";
}

function isImageMimeType(mimeType) {
  return /^image\/(jpeg|png|webp|gif)$/.test(mimeType);
}

function getSafeFileName(fileName) {
  return String(fileName || "school-image")
    .replace(/[\\/:*?"<>|]/g, "_")
    .slice(0, 100);
}



function decodeImageData(data, mimeType) {
  mimeType = String(mimeType || "").toLowerCase();

  if (!data || !isImageMimeType(mimeType)) {
    throw new Error("بيانات الصورة أو نوعها غير صحيح");
  }

  if (data.length > Math.ceil(MAX_FILE_SIZE * 4 / 3) + 8) {
    throw new Error("حجم الصورة أكبر من 4 ميجابايت");
  }

  const bytes = Utilities.base64Decode(data);

  if (bytes.length > MAX_FILE_SIZE) {
    throw new Error("حجم الصورة أكبر من 4 ميجابايت");
  }

  if (!hasValidImageSignature_(bytes, mimeType)) {
    throw new Error("محتوى الملف لا يطابق نوع الصورة المعلن");
  }

  return stripImageExif_(bytes, mimeType);
}

function hasValidImageSignature_(bytes, mimeType) {
  if (!bytes || !bytes.length) return false;

  const b = i => bytes[i] & 0xFF;

  if (mimeType === "image/jpeg") {
    return bytes.length >= 3 &&
      b(0) === 0xFF && b(1) === 0xD8 && b(2) === 0xFF;
  }

  if (mimeType === "image/png") {
    const signature = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
    return bytes.length >= 8 &&
      signature.every((value, i) => b(i) === value);
  }

  if (mimeType === "image/gif") {
    return bytes.length >= 6 &&
      String.fromCharCode(...bytes.slice(0, 6)) === "GIF87a" ||
      bytes.length >= 6 &&
      String.fromCharCode(...bytes.slice(0, 6)) === "GIF89a";
  }

  if (mimeType === "image/webp") {
    return bytes.length >= 12 &&
      String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
      String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  }

  return false;
}


function setPublicImage(file) {
  file.setSharing(
    DriveApp.Access.ANYONE_WITH_LINK,
    DriveApp.Permission.VIEW
  );
}


/* =========================
   عرض معرض الصور
========================= */


function getGalleryImages() {
  const files = getFolder().getFiles();
  const images = [];

  while (files.hasNext()) {
    const file = files.next();

    if (file.getMimeType().startsWith("image/")) {
      images.push({
        id: file.getId(),
        name: file.getName(),
        url: getImageUrl(file.getId())
      });
    }
  }

  return applySavedPhotoContentOrder_(
    images,
    "gallery",
    ""
  );
}


function getSchedules() {
  const folder = getScheduleFolder();
  const files = folder.getFiles();
  const schedules = {};

  ALLOWED_CLASSES.forEach(function(className) {
    schedules[className] = null;
  });

  while (files.hasNext()) {
    const file = files.next();

    if (!file.getMimeType().startsWith("image/")) {
      continue;
    }

    const description = file.getDescription() || "";
    const match = description.match(/^CLASS:(1\/[1-8])$/);

    if (!match) {
      continue;
    }

    const className = match[1];

    if (!isAllowedClass(className)) {
      continue;
    }

    schedules[className] = {
      className: className,
      id: file.getId(),
      name: file.getName(),
      url: getImageUrl(file.getId())
    };
  }

  return schedules;
}


/* =========================
   GET
========================= */

function doGet(e) {
  const p = (e && e.parameter) ? e.parameter : {};
  const action = p.action || "";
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

function outputWithCallback(data, callback) {
  const result = JSON.stringify(data);

  if (callback && /^[a-zA-Z_$][\w.$]*$/.test(callback)) {
    return ContentService.createTextOutput(
      callback + "(" + result + ");"
    ).setMimeType(ContentService.MimeType.JAVASCRIPT);
  }

  return jsonOutput(data);
}


/* =========================
   POST
========================= */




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
    if (action === "addPhotoAlbumVideoEmbed") return addPhotoAlbumVideoEmbed(p);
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

    return jsonOutput({
      success: false,
      message: message
    });
  }
}


function uploadGalleryImage(p) {
  p = p || {};

  const nonce = String(p.nonce || "");
  const validNonce = /^[A-Za-z0-9_-]{10,120}$/.test(nonce);
  const lock = LockService.getScriptLock();
  let lockAcquired = false;

  try {
    if (!validNonce) {
      throw new Error("رقم طلب الرفع غير صالح.");
    }

    const token = p.token || "";
    const fileName = getSafeFileName(p.fileName);
    const mimeType = p.mimeType || "";
    const data = p.data || "";

    if (!token || !data) {
      throw new Error("بيانات الرفع غير مكتملة");
    }

    verifyAdminToken(token);
    verifyAdminSession(p.adminSessionToken || "");

    // منع إنشاء ملف مكرر لنفس الطلب.
    lock.waitLock(25000);
    lockAcquired = true;
    cleanupOldGalleryUploadResults_();
    const props = PropertiesService.getScriptProperties();
    const resultKey = "GALLERY_UPLOAD_RESULT_" + nonce;
    const previous = props.getProperty(resultKey);

    if (previous) {
      const saved = JSON.parse(previous);

      if (
        saved.savedAt &&
        Date.now() - saved.savedAt < 10 * 60 * 1000
      ) {
        return galleryUploadPostMessage(p, saved.result);
      }

      props.deleteProperty(resultKey);
    }

    const bytes = decodeImageData(data, mimeType);
    const blob = Utilities.newBlob(bytes, mimeType, fileName);
    const file = getFolder().createFile(blob);

    setPublicImage(file);

    const result = {
      success: true,
      message: "تم رفع الصورة وحفظها بنجاح",
      fileName: file.getName(),
      fileId: file.getId(),
      image: {
        id: file.getId(),
        name: file.getName(),
        url: getImageUrl(file.getId())
      },
      time: new Date().toISOString()
    };

    // حفظ نتيجة الطلب قبل إرسال تأكيد المتصفح.
    props.setProperty(
      resultKey,
      JSON.stringify({
        savedAt: Date.now(),
        result: result
      })
    );

    
    return galleryUploadPostMessage(p, result);

  } catch (error) {
    const result = {
      success: false,
      message: error.message || "تعذر رفع الصورة"
    };

    // حفظ نتيجة الفشل أيضًا لمنع إعادة تنفيذ الطلب نفسه.
    if (lockAcquired && validNonce) {
      try {
        PropertiesService.getScriptProperties().setProperty(
          "GALLERY_UPLOAD_RESULT_" + nonce,
          JSON.stringify({
            savedAt: Date.now(),
            result: result
          })
        );
      } catch (saveError) {
        console.error("تعذر حفظ نتيجة الرفع: " + saveError.message);
      }
    }

    return galleryUploadPostMessage(p, result);

  } finally {
    if (lockAcquired) {
      lock.releaseLock();
    }
  }
}

function replaceGalleryImage(p) {
  p = p || {};

  const nonce = String(p.nonce || "");
  const validNonce = /^[A-Za-z0-9_-]{10,120}$/.test(nonce);
  const lock = LockService.getScriptLock();
  let lockAcquired = false;
  let newFile = null;
  let replacementCompleted = false;

  try {
    if (!validNonce) {
      throw new Error("رقم طلب الاستبدال غير صالح.");
    }

    verifyAdminToken(p.token || "");
    verifyAdminSession(p.adminSessionToken || "");

    lock.waitLock(25000);
    lockAcquired = true;

    cleanupOldGalleryUploadResults_();
    const props = PropertiesService.getScriptProperties();
    const resultKey = "GALLERY_UPLOAD_RESULT_" + nonce;
    const previous = props.getProperty(resultKey);

    // منع تنفيذ الاستبدال مرتين إذا أعاد المتصفح إرسال الطلب نفسه.
    if (previous) {
      const saved = JSON.parse(previous);
      if (saved.savedAt && Date.now() - saved.savedAt < 10 * 60 * 1000) {
        return galleryUploadPostMessage(p, saved.result || {
          success: false,
          message: "تعذر قراءة نتيجة الاستبدال السابق."
        });
      }
      props.deleteProperty(resultKey);
    }

    const oldFileId = String(p.oldFileId || "").trim();
    const fileName = getSafeFileName(p.fileName);
    const mimeType = String(p.mimeType || "").trim();
    const data = p.data || "";

    if (!oldFileId || !data) {
      throw new Error("بيانات استبدال الصورة غير مكتملة.");
    }

    if (!isImageMimeType(mimeType)) {
      throw new Error("نوع الصورة غير مسموح. استخدم JPG أو PNG أو WEBP أو GIF.");
    }

    const folder = getFolder();
    const oldFile = DriveApp.getFileById(oldFileId);

    if (
      oldFile.isTrashed() ||
      !isFileInsideFolder(oldFile, folder.getId()) ||
      !isImageMimeType(oldFile.getMimeType())
    ) {
      throw new Error("الصورة الأصلية غير موجودة في معرض المدرسة أو لم تعد متاحة.");
    }

    const bytes = decodeImageData(data, mimeType);
    newFile = folder.createFile(Utilities.newBlob(bytes, mimeType, fileName));
    setPublicImage(newFile);

    // لا ننقل الصورة القديمة إلى المهملات إلا بعد إنشاء الجديدة وضبط صلاحياتها.
    oldFile.setTrashed(true);
    replacementCompleted = true;

    // الحفاظ على موضع الصورة القديمة في الترتيب المحفوظ.
    const orderKey = getPhotoContentOrderKey_("gallery", "");
    const savedOrder = props.getProperty(orderKey);
    if (savedOrder) {
      try {
        const ids = JSON.parse(savedOrder);
        if (Array.isArray(ids)) {
          props.setProperty(orderKey, JSON.stringify(ids.map(function(id) {
            return String(id) === oldFileId ? newFile.getId() : id;
          })));
        }
      } catch (orderError) {
        console.error("تعذر تحديث ترتيب المعرض أثناء الاستبدال: " + orderError.message);
      }
    }

    const result = {
      success: true,
      message: "تم استبدال الصورة بنجاح والحفاظ على ترتيبها.",
      fileName: newFile.getName(),
      fileId: newFile.getId(),
      image: {
        id: newFile.getId(),
        name: newFile.getName(),
        url: getImageUrl(newFile.getId())
      },
      replacedFileId: oldFileId,
      time: new Date().toISOString()
    };

    // حفظ التأكيد حتى يستطيع المتصفح استرجاعه إذا تعذر وصول postMessage.
    props.setProperty(resultKey, JSON.stringify({
      savedAt: Date.now(),
      result: result
    }));
   
    return galleryUploadPostMessage(p, result);

  } catch (error) {
    // إذا فشل الاستبدال قبل نقل الأصل إلى المهملات، نظّف الملف الجديد فقط.
    if (newFile && !replacementCompleted) {
      try {
        newFile.setTrashed(true);
      } catch (cleanupError) {
        console.error("تعذر تنظيف ملف الاستبدال غير المكتمل: " + cleanupError.message);
      }
    }

    const result = {
      success: false,
      message: error.message || "تعذر استبدال الصورة."
    };

    if (lockAcquired && validNonce) {
      try {
        PropertiesService.getScriptProperties().setProperty(
          "GALLERY_UPLOAD_RESULT_" + nonce,
          JSON.stringify({ savedAt: Date.now(), result: result })
        );
      } catch (saveError) {
        console.error("تعذر حفظ نتيجة فشل الاستبدال: " + saveError.message);
      }
    }

    return galleryUploadPostMessage(p, result);

  } finally {
    if (lockAcquired) lock.releaseLock();
  }
}


function deleteGalleryImage(p) {
  verifyAdminToken(p.token || "");
  verifyAdminSession(p.adminSessionToken || "");

  const fileId = p.fileId || "";

  if (!fileId) {
    throw new Error("معرّف الصورة غير موجود");
  }

  const folder = getFolder();
  const file = DriveApp.getFileById(fileId);

  if (
    !isFileInsideFolder(file, folder.getId()) ||
    !file.getMimeType().startsWith("image/")
  ) {
    throw new Error(
      "الصورة غير موجودة في مجلد صور المدرسة"
    );
  }

  file.setTrashed(true);

  return jsonOutput({
    success: true,
    message: "تم حذف الصورة بنجاح"
  });
}

/* =========================
   رفع أو استبدال صورة فصل
========================= */


function uploadScheduleImage(p) {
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
    if (!validNonce) throw new Error("رقم طلب رفع القائمة غير صالح");

    let t = Date.now();
    verifyAdminToken(p.token || "");
    verifyAdminSession(p.adminSessionToken || "");
    mark("التحقق من الصلاحيات", t);

    const className = String(p.className || "").trim();
    const fileName = getSafeFileName(p.fileName);
    const mimeType = p.mimeType || "";
    const data = p.data || "";

    if (!isAllowedClass(className)) throw new Error("الفصل المحدد غير مسموح به");
    if (!data) throw new Error("لم يتم إرسال صورة");

    t = Date.now();
    const bytes = decodeImageData(data, mimeType);
    mark("فك بيانات الصورة", t);

    t = Date.now();
    lock.waitLock(25000);
    lockAcquired = true;
    mark("انتظار القفل", t);

    cleanupOldScheduleUploadResults_();

    const props = PropertiesService.getScriptProperties();
    const resultKey = "SCHEDULE_UPLOAD_RESULT_" + nonce;
    const previous = props.getProperty(resultKey);

    if (previous) {
      try {
        const saved = JSON.parse(previous);
        if (saved.savedAt && Date.now() - saved.savedAt < 10 * 60 * 1000) {
          return scheduleUploadPostMessage(p, saved.result || {
            success: false,
            message: "تم العثور على نتيجة سابقة غير مكتملة."
          });
        }
      } catch (ignored) {}

      props.deleteProperty(resultKey);
    }

    t = Date.now();
    const folder = getScheduleFolder();
    const blob = Utilities.newBlob(bytes, mimeType, fileName);
    newFile = folder.createFile(blob);
    mark("إنشاء الملف في Drive", t);

    t = Date.now();
    newFile.setDescription("CLASS:" + className);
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
        (oldFile.getDescription() || "") === "CLASS:" + className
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
        : "تم رفع قائمة الفصل بنجاح",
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

    return scheduleUploadPostMessage(p, result);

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
      message: error.message || "تعذر رفع قائمة الفصل"
    };

    if (lockAcquired && validNonce) {
      try {
        PropertiesService.getScriptProperties().setProperty(
          "SCHEDULE_UPLOAD_RESULT_" + nonce,
          JSON.stringify({ savedAt: Date.now(), result: result })
        );
      } catch (saveError) {
        console.error("تعذر حفظ نتيجة رفع الفصل: " + saveError.message);
      }
    }

    console.error("خطأ رفع الفصل: " + result.message);
    console.error("الأزمنة: " + JSON.stringify(timings));
    console.error("إجمالي زمن العملية: " + (Date.now() - startedAt) + " ms");

    return scheduleUploadPostMessage(p, result);

  } finally {
    if (lockAcquired) lock.releaseLock();
  }
}



function deleteScheduleImage(p) {
  p = p || {};

  const lock = LockService.getScriptLock();
  let lockAcquired = false;

  try {
    verifyAdminToken(p.token || "");
    verifyAdminSession(p.adminSessionToken || "");

    const fileId = String(p.fileId || "").trim();
    const className = String(p.className || "").trim();

    if (!fileId || !isAllowedClass(className)) {
      throw new Error("بيانات حذف القائمة غير صحيحة");
    }

    lock.waitLock(20000);
    lockAcquired = true;

    const folder = getScheduleFolder();
    const file = DriveApp.getFileById(fileId);

    if (!isFileInsideFolder(file, folder.getId())) {
      throw new Error("الصورة ليست داخل مجلد قوائم الفصول");
    }

    if (!file.getMimeType().startsWith("image/")) {
      throw new Error("الملف المحدد ليس صورة");
    }

    if (file.getDescription() !== "CLASS:" + className) {
      throw new Error("الصورة لا تخص الفصل المحدد");
    }

    file.setTrashed(true);

    if (!file.isTrashed()) {
      throw new Error("لم يتم تأكيد نقل القائمة إلى سلة المهملات");
    }

    return jsonOutput({
      success: true,
      message: "تم حذف قائمة الفصل بنجاح",
      className: className,
      fileId: fileId
    });

  } finally {
    if (lockAcquired) lock.releaseLock();
  }
}



/* =========================
   التحقق من وجود الملف داخل مجلد محدد
========================= */
/* =========================================
   الحذف الجماعي الآمن لقوائم الفصول
========================================= */

function bulkDeleteSchedules(p) {
  p = p || {};

  const lock = LockService.getScriptLock();
  let lockAcquired = false;

  try {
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
      selections.length > ALLOWED_CLASSES.length
    ) {
      throw new Error("عدد قوائم الفصول المحددة غير صالح");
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

      if (!isAllowedClass(className) || !fileId || fileId.length > 200) {
        throw new Error("بيانات إحدى قوائم الفصول غير صحيحة");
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

    const folder = getScheduleFolder();

    // التحقق من جميع الملفات قبل حذف أي ملف.
    const targets = normalizedSelections.map(function(selection) {
      const file = DriveApp.getFileById(selection.fileId);

      if (!isFileInsideFolder(file, folder.getId())) {
        throw new Error(
          "إحدى الصور المحددة ليست داخل مجلد قوائم الفصول"
        );
      }

      if (!file.getMimeType().startsWith("image/")) {
        throw new Error("أحد الملفات المحددة ليس صورة");
      }

      if (
        file.getDescription() !==
        "CLASS:" + selection.className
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
        ? "تم حذف قوائم الفصول المحددة بنجاح"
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
function isFileInsideFolder(file, folderId) {
  const parents = file.getParents();

  while (parents.hasNext()) {
    if (parents.next().getId() === folderId) {
      return true;
    }
  }

  return false;
}

/* =========================
   التحقق من حساب المسؤول
========================= */

function verifyAdminToken(token) {
  if (!token) {
    throw new Error("يجب تسجيل الدخول بحساب المسؤول");
  }

  const response = UrlFetchApp.fetch(
    "https://oauth2.googleapis.com/tokeninfo?id_token=" +
    encodeURIComponent(token),
    { muteHttpExceptions: true }
  );

  if (response.getResponseCode() !== 200) {
    throw new Error("تعذر التحقق من حساب المسؤول");
  }

  const info = JSON.parse(response.getContentText());

  if (
    info.aud !== CLIENT_ID ||
    info.email !== ALLOWED_EMAIL ||
    String(info.email_verified) !== "true" ||
    Number(info.exp) * 1000 <= Date.now()
  ) {
    throw new Error("غير مصرح لك بتنفيذ هذا الإجراء");
  }

  return info.email;
}


/* =========================
   اختبار تشخيصي
========================= */


function initializeAdminPassword() {
  const properties = PropertiesService.getScriptProperties();

  const password = properties.getProperty("ADMIN_PASSWORD_TEMP");

  if (!password || password.length < 10) {
    throw new Error("كلمة المرور غير موجودة أو أقل من 10 أحرف");
  }

  const salt = Utilities.getUuid();

  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    salt + password,
    Utilities.Charset.UTF_8
  );

  const hash = Utilities.base64Encode(digest);

  properties.setProperties({
    ADMIN_PASSWORD_SALT: salt,
    ADMIN_PASSWORD_HASH: hash
  });

  properties.deleteProperty("ADMIN_PASSWORD_TEMP");

  return "تم إعداد بصمة كلمة مرور المسؤول بنجاح";
}
function verifyAdminPasswordOnServer(password) {
  if (!password) {
    return { success: false, message: "أدخل كلمة المرور" };
  }

  const properties = PropertiesService.getScriptProperties();
  const salt = properties.getProperty("ADMIN_PASSWORD_SALT");
  const savedHash = properties.getProperty("ADMIN_PASSWORD_HASH");

  if (!salt || !savedHash) {
    return { success: false, message: "إعداد كلمة المرور غير مكتمل" };
  }

  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    salt + password,
    Utilities.Charset.UTF_8
  );

  const enteredHash = Utilities.base64Encode(digest);

  if (enteredHash !== savedHash) {
    return { success: false, message: "كلمة المرور غير صحيحة" };
  }

  const token = Utilities.getUuid() + Utilities.getUuid();

  const authVersion = PropertiesService
  .getScriptProperties()
  .getProperty("ADMIN_AUTH_VERSION") || "1";

CacheService.getScriptCache().put(
  "ADMIN_SESSION_" + token,
  "authorized:" + authVersion,
  1800
);

  return {
    success: true,
    token: token,
    expiresIn: 1800
  };
}


function adminLogin(p) {
  p = p || {};

  const targetOrigin = String(p.origin || "");
  const originAllowed = ALLOWED_PAGE_ORIGINS.includes(targetOrigin);

  if (!originAllowed) {
    throw new Error("عنوان الموقع غير معتمد لتسجيل الدخول.");
  }

  try {
    const result = verifyAdminPasswordOnServer(p.password);

    const payload = JSON.stringify({
      type: "adminLoginResult",
      nonce: p.nonce || "",
      result: result
    }).replace(/</g, "\\u003c");

    return HtmlService.createHtmlOutput(
      "<!DOCTYPE html><html><body><script>" +
      "top.postMessage(" + payload + ", " +
      JSON.stringify(targetOrigin) + ");" +
      "</script></body></html>"
    ).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);

  } catch (error) {
    const payload = JSON.stringify({
      type: "adminLoginResult",
      nonce: p.nonce || "",
      result: {
        success: false,
        message: error.message || "تعذر تسجيل الدخول"
      }
    }).replace(/</g, "\\u003c");

    return HtmlService.createHtmlOutput(
      "<!DOCTYPE html><html><body><script>" +
      "top.postMessage(" + payload + ", " +
      JSON.stringify(targetOrigin) + ");" +
      "</script></body></html>"
    ).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }
}

function adminLogout(p) {
  p = p || {};

  const targetOrigin = String(p.origin || "");
  if (!ALLOWED_PAGE_ORIGINS.includes(targetOrigin)) {
    throw new Error("عنوان الموقع غير معتمد لتسجيل الخروج.");
  }

  const token = String(p.token || "").trim();
  const nonce = String(p.nonce || "");

  if (!token || token.length > 256) {
    throw new Error("جلسة المسؤول غير صالحة أو انتهت بالفعل.");
  }

  if (!/^[A-Za-z0-9_-]{10,120}$/.test(nonce)) {
    throw new Error("رقم طلب تسجيل الخروج غير صالح.");
  }

  // إلغاء جلسة المسؤول على الخادم فورًا، وليس الاكتفاء بإخفاء أدوات الإدارة.
  CacheService.getScriptCache().remove("ADMIN_SESSION_" + token);

  return adminLogoutPostMessage(p, {
    success: true,
    message: "تم تسجيل الخروج من الموقع بنجاح."
  });
}

function adminLogoutPostMessage(p, result) {
  p = p || {};

  const targetOrigin = String(p.origin || "");
  if (!ALLOWED_PAGE_ORIGINS.includes(targetOrigin)) {
    return jsonOutput({
      success: false,
      message: "عنوان الموقع غير معتمد لإتمام تسجيل الخروج."
    });
  }

  const payload = JSON.stringify({
    type: "adminLogoutResult",
    nonce: String(p.nonce || ""),
    result: result || { success: false, message: "تعذر تسجيل الخروج." }
  }).replace(/</g, "\\u003c");

  return HtmlService.createHtmlOutput(
    "<!DOCTYPE html><html><body><script>" +
    "top.postMessage(" + payload + ", " +
    JSON.stringify(targetOrigin) + ");" +
    "</script></body></html>"
  ).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}


function verifyAdminSession(token) {
  if (!token) {
    throw new Error("يجب تسجيل الدخول بحساب المسؤول أولاً");
  }

  const properties = PropertiesService.getScriptProperties();
  const currentVersion =
    properties.getProperty("ADMIN_AUTH_VERSION") || "1";

  const session = CacheService.getScriptCache().get(
    "ADMIN_SESSION_" + token
  );

  if (session !== "authorized:" + currentVersion) {
    throw new Error("انتهت جلسة المسؤول. سجّل الدخول مرة أخرى.");
  }

  return true;
}

function getProductionPageChangesGitHubSettings_() {
  const properties = PropertiesService.getScriptProperties();
  const token = properties.getProperty("GITHUB_PAGE_SYNC_TOKEN");
  const branch = properties.getProperty("GITHUB_PAGE_SYNC_BRANCH");

  if (!token || !branch) {
    throw new Error("إعدادات GitHub الخاصة بالإنتاج غير مكتملة.");
  }

  if (branch !== "automation/page-text-sync-input") {
    throw new Error("فرع استقبال تعديلات النصوص لا يطابق فرع الإنتاج المعتمد.");
  }

  return {
    token: token,
    branch: branch,
    repository: "dodydiaa2013-stack/omar-bin-elkhatab-school",
    path: "page-changes-production.json"
  };
}

function getProductionPageChangesApiUrl_(settings) {
  return "https://api.github.com/repos/" +
    settings.repository + "/contents/" + settings.path;
}



function getProductionPageChangesAllowedIds_() {
  return [
    "school-title", "school-administration", "home-title",
    "home-vision-text", "home-mission-text",
    "results-card-title", "results-card-description",
    "support-card-title", "support-card-description",
    "schedules-card-title", "schedules-card-description",
    "tablet-title", "tablet-description", "server-title",
    "tablet-support-title", "schedules-title",
    "schedules-description", "alerts-title", "alerts-description",
    "republic-header", "academic-year", "header-manager",
    "home-intro", "footer-leadership", "footer-school-name",
    "quick-links-title", "quick-results-link", "quick-tablet-link",
    "quick-schedules-link", "quick-gallery-link",
    "quick-student-queries-link", "quick-leaders-link",
    "support-section-title", "footer-manager",
    "support-responsibles-title", "support-diaa-name",
    "support-mona-name", "motto-tablet-title",
    "motto-tablet-description", "motto-dev-title",
    "motto-dev-description", "student-queries-title",
    "student-queries-description", "student-query-one-title",
    "student-query-two-title", "server-tip-1", "server-tip-2",
    "server-tip-3", "server-tip-4", "tablet-support-tip-1",
    "tablet-support-tip-2", "tablet-support-tip-3",
    "tablet-support-tip-4", "ticker-message-1",
    "ticker-message-2", "ticker-message-3", "ticker-message-4",
    "footer-copyright",
    "second-grade-secondGradeSchedules-title",
    "second-grade-secondGradeSchedules-description",
    "second-grade-auto-781d435c1dcdeb16",

    // Contact section
    "contact-heading",
    "contact-intro",
    "contact-label-name",
    "contact-label-email",
    "contact-label-phone",
    "contact-label-subject",
    "contact-label-message",
    "contact-submit-label",
    "contact-note",

    // Principal message section
    "principal-kicker",
    "principal-title",
    "principal-name",
    "principal-message",
    "principal-signature"
  ];
}



function validateProductionPageChangesPayload_(payload) {
  if (!payload || payload.success !== true || !Array.isArray(payload.changes) || payload.changes.length > 500) throw new Error("بنية ملف تعديلات نصوص الإنتاج في GitHub غير صحيحة.");
  const allowedIds = getProductionPageChangesAllowedIds_(), seenIds = new Set();
  payload.changes.forEach(function(item) {
    if (!item || typeof item.id !== "string" || typeof item.text !== "string" || !item.id || item.id.length > 200 || item.text.length > 10000 || seenIds.has(item.id)) throw new Error("توجد بيانات غير صالحة أو معرّفات مكررة في ملف نصوص الإنتاج.");
    if (!/^auto-[0-9a-f]{16}$/.test(item.id) && !allowedIds.includes(item.id)) throw new Error("يوجد معرّف غير معتمد في ملف نصوص الإنتاج: " + item.id);
    seenIds.add(item.id);
  });
  return { success:true, changes:payload.changes.map(function(item){return {id:item.id,text:item.text};}), updatedAt:payload.updatedAt||null };
}

function readProductionPageChangesFromGitHub_() {
  const settings = getProductionPageChangesGitHubSettings_();
  const apiUrl = getProductionPageChangesApiUrl_(settings);
  const headers = {
    Authorization: "Bearer " + settings.token,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28"
  };

  const response = UrlFetchApp.fetch(
    apiUrl + "?ref=" + encodeURIComponent(settings.branch),
    {
      method: "get",
      headers: headers,
      muteHttpExceptions: true
    }
  );

  const status = response.getResponseCode();

  if (status === 404) { throw new Error("ملف نصوص الإنتاج غير موجود في فرع GitHub المعتمد. أوقفنا القراءة والحفظ حفاظًا على البيانات، ولم ننشئ ملفًا فارغًا."); }

  if (status !== 200) {
    throw new Error("تعذرت قراءة ملف النصوص من GitHub. رمز الاستجابة: " + status);
  }

  const file = JSON.parse(response.getContentText() || "{}");
  if (file.encoding !== "base64" || !file.content || !file.sha) {
    throw new Error("استجابة ملف النصوص من GitHub غير مكتملة.");
  }

  const raw = Utilities.newBlob(
    Utilities.base64Decode(file.content.replace(/\s/g, ""))
  ).getDataAsString("UTF-8");

  const payload = validateProductionPageChangesPayload_(JSON.parse(raw));

  return {
    exists: true,
    sha: file.sha,
    payload: payload,
    settings: settings,
    headers: headers,
    apiUrl: apiUrl
  };
}

/** بصمة ثابتة لمحتوى النصوص لتأكيد الحفظ بعد الكتابة. */

function getPageChangesSyncHash_(payload) {
  const valid = validateProductionPageChangesPayload_(payload);
  const normalized = valid.changes.slice().sort(function(a, b) {
    return a.id.localeCompare(b.id);
  });

  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    JSON.stringify(normalized),
    Utilities.Charset.UTF_8
  );

  return Utilities.base64EncodeWebSafe(digest).replace(/=+$/, "");
}

/** قراءة النصوص للموقع من GitHub فقط. */

function getPageChangesForClient_() {
  return getSavedPageChanges();
}

/** اسم توافق داخلي؛ المصدر الوحيد الآن GitHub وليس Drive. */

function syncPageChangesFromGitHub_() {
  const result = readProductionPageChangesFromGitHub_();
  return {
    success: true,
    direction: "github-read",
    changes: result.payload.changes,
    updatedAt: result.payload.updatedAt
  };
}

/**
 * يطلب تشغيل مزامنة النصوص فور نجاح الحفظ والتحقق من GitHub.
 * يتطلب GitHub token بصلاحية Contents: write على مستودع الإنتاج.
 */

function triggerProductionPageTextSyncWorkflow_(settings) {
  const dispatchUrl =
    "https://api.github.com/repos/" +
    settings.repository +
    "/dispatches";

  const response = UrlFetchApp.fetch(dispatchUrl, {
    method: "post",
    contentType: "application/json",
    headers: {
      Authorization: "Bearer " + settings.token,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28"
    },
    payload: JSON.stringify({
      event_type: "production-page-text-saved",
      client_payload: {
        branch: settings.branch,
        path: settings.path
      }
    }),
    muteHttpExceptions: true
  });

  const status = response.getResponseCode();
  if (status !== 204) {
    let detail = "";
    try {
      const body = JSON.parse(response.getContentText() || "{}");
      detail = String(body.message || "").slice(0, 160);
    } catch (ignored) {}

    throw new Error(
      "تعذر بدء النشر التلقائي من GitHub. رمز الاستجابة: " +
      status + (detail ? " - " + detail : "")
    );
  }

  return true;
}

/**
 * فحص مستقل لحالة طلب المراجعة بعد انتهاء الحفظ.
 * لا ينتظر Workflow داخل طلب الحفظ، ولا يؤكد PR إلا بعد مطابقة بصمة ملفه.
 */
function getSavedPageChanges() {
  try {
    const payload = readProductionPageChangesFromGitHub_().payload;
    return Object.assign({}, payload, { environment: "PRODUCTION" });
  } catch (error) {
    console.error("تعذر قراءة تعديلات النصوص من GitHub: " + error.message);
    return {
      success: false,
      environment: "PRODUCTION",
      message: "تعذر قراءة تعديلات النصوص من مستودع الإنتاج. لم يتم اعتبارها قائمة فارغة."
    };
  }
}

/** نقطة دخول تحميل النصوص؛ لا توجد مزامنة عكسية أو نسخة Drive. */

/**
 * توحيد صيغ حقل changes القادمة من نماذج POST المختلفة.
 * يقبل المصفوفة المباشرة أو JSON string أو الأغلفة المتداخلة،
 * دون تغيير محتوى النصوص.
 */
function parsePageChangesInput_(rawValue) {
  if (rawValue === null || rawValue === undefined || rawValue === "") {
    throw new Error("بيانات التعديلات فارغة.");
  }

  let value = rawValue;

  if (typeof value === "string") {
    if (value.length > 100000) {
      throw new Error("بيانات التعديلات أكبر من الحجم المسموح.");
    }

    try {
      value = JSON.parse(value);
    } catch (error) {
      throw new Error("صيغة بيانات التعديلات غير صحيحة.");
    }
  } else if (typeof value !== "object") {
    throw new Error("صيغة بيانات التعديلات غير مدعومة.");
  } else {
    let serializedLength = 0;

    try {
      serializedLength = JSON.stringify(value).length;
    } catch (error) {
      throw new Error("تعذر قراءة بيانات التعديلات.");
    }

    if (serializedLength > 100000) {
      throw new Error("بيانات التعديلات أكبر من الحجم المسموح.");
    }
  }

  // فك الأغلفة المتداخلة بحد أقصى ثلاث مرات.
  for (let depth = 0; depth < 3; depth++) {
    if (Array.isArray(value)) return value;
    if (!value || typeof value !== "object") break;

    if (!Object.prototype.hasOwnProperty.call(value, "changes")) {
      if (Object.prototype.hasOwnProperty.call(value, "data")) {
        value = value.data;
        continue;
      }

      if (Object.prototype.hasOwnProperty.call(value, "payload")) {
        value = value.payload;
        continue;
      }

      break;
    }

    value = value.changes;

    if (typeof value === "string") {
      if (value.length > 100000) {
        throw new Error("بيانات التعديلات أكبر من الحجم المسموح.");
      }

      try {
        value = JSON.parse(value);
      } catch (error) {
        throw new Error("صيغة قائمة التعديلات الداخلية غير صحيحة.");
      }
    }
  }

  return Array.isArray(value) ? value : null;
}

function savePageChanges(p) {
  p = p || {};

  if (String(p.environment || "") !== "PRODUCTION") {
    throw new Error("تم رفض الحفظ لأن الطلب لا يحدد بيئة الإنتاج.");
  }

  verifyAdminToken(p.googleUploadToken || p.token || "");
  verifyAdminSession(p.adminSessionToken || "");

  // استقبال صيغ البيانات المختلفة باستخدام دالة التحليل الموحدة.
  const incomingChanges = parsePageChangesInput_(p.changes);

  if (
    !Array.isArray(incomingChanges) ||
    incomingChanges.length === 0 ||
    incomingChanges.length > 500
  ) {
    throw new Error(
      "قائمة التعديلات غير صحيحة: يجب إرسال مصفوفة تضم من 1 إلى 500 تعديل."
    );
  }

  const allowedIds = getProductionPageChangesAllowedIds_();

  const cleanChanges = [];
  const seenIds = new Set();

  incomingChanges.forEach(function(item) {
    if (
      !item ||
      typeof item.id !== "string" ||
      typeof item.text !== "string" ||
      item.id.length > 200 ||
      item.text.length > 10000
    ) {
      throw new Error("يوجد عنصر غير صالح ضمن التعديلات");
    }

    const isAutoId = /^auto-[0-9a-f]{16}$/.test(item.id);
    const isAllowedManualId = allowedIds.includes(item.id);

    if (!isAutoId && !isAllowedManualId) {
      throw new Error("يوجد معرّف عنصر غير مسموح بتعديله");
    }

    if (seenIds.has(item.id)) {
      throw new Error("يوجد معرّف مكرر ضمن التعديلات");
    }

    seenIds.add(item.id);

    cleanChanges.push({
      id: item.id,
      text: item.text
    });
  });

  if (!cleanChanges.length) {
    throw new Error("لا توجد تعديلات للحفظ");
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);

  try {
    // نقرأ أحدث نسخة من GitHub بعد الحصول على القفل.
    // ويُستخدم SHA في طلب PUT لمنع الكتابة فوق تعديل خارجي متزامن.
    const current = readProductionPageChangesFromGitHub_();

    if (!current.exists || !current.sha) {
      throw new Error(
        "تعذر تأكيد النسخة الحالية من ملف GitHub؛ أوقفنا الحفظ دون إنشاء ملف جديد."
      );
    }

    const merged = new Map();

    // احتفظ بكل المعرّفات السابقة دائمًا؛
    // لا يسمح مسار الإنتاج باستبدال القائمة كاملة.
    current.payload.changes.forEach(function(item) {
      merged.set(item.id, item.text);
    });

    cleanChanges.forEach(function(item) {
      merged.set(item.id, item.text);
    });

    const finalChanges = Array.from(merged.entries()).map(function(entry) {
      return {
        id: entry[0],
        text: entry[1]
      };
    });

    if (!finalChanges.length) {
      throw new Error("لا توجد نصوص لحفظها.");
    }

    const payloadToSave = {
      success: true,
      changes: finalChanges,
      updatedAt: new Date().toISOString()
    };

    const jsonContent = JSON.stringify(payloadToSave, null, 2) + "\n";

    const contentBase64 = Utilities.base64Encode(
      Utilities.newBlob(
        jsonContent,
        "application/json",
        current.settings.path
      ).getBytes()
    );

    const requestBody = {
      message: "Save production page text changes",
      content: contentBase64,
      branch: current.settings.branch
    };

    if (current.exists) {
      requestBody.sha = current.sha;
    }

    const putResponse = UrlFetchApp.fetch(current.apiUrl, {
      method: "put",
      contentType: "application/json",
      headers: current.headers,
      payload: JSON.stringify(requestBody),
      muteHttpExceptions: true
    });

    const putStatus = putResponse.getResponseCode();

    if (putStatus !== 200 && putStatus !== 201) {
      let apiMessage = "";

      try {
        const body = JSON.parse(
          putResponse.getContentText() || "{}"
        );

        apiMessage = String(body.message || "").slice(0, 180);
      } catch (ignored) {}

      if (putStatus === 409 || putStatus === 422) {
        throw new Error(
          "حدث تعديل متزامن على ملف GitHub. لم نستبدل النسخة الأخرى؛ أعد تحميل النصوص ثم حاول الحفظ."
        );
      }

      throw new Error(
        "رفض GitHub حفظ التعديلات. رمز الاستجابة: " +
        putStatus +
        (apiMessage ? " - " + apiMessage : "")
      );
    }

    // إعادة القراءة من GitHub نفسه والتحقق من تطابق كل النصوص.
    const verified = readProductionPageChangesFromGitHub_();

    if (
      getPageChangesSyncHash_(verified.payload) !==
      getPageChangesSyncHash_(payloadToSave)
    ) {
      throw new Error(
        "لم تتطابق النصوص بعد إعادة قراءتها من GitHub؛ لم يتم تأكيد الحفظ."
      );
    }

    // ابدأ Workflow فور تأكيد أن GitHub حفظ النصوص كما هي.
    // فشل إطلاق الحدث لا يلغي نجاح الحفظ؛ يوجد تشغيل مجدول احتياطيًا.
    let workflowTriggered = false;
    let workflowTriggerError = "";

    let reviewStatus = {
      status: "not_started",
      created: false
    };

    try {
      workflowTriggered =
        triggerProductionPageTextSyncWorkflow_(verified.settings);

      if (workflowTriggered) {
        reviewStatus = {
          status: "pending",
          created: false,
          message:
            "تم إطلاق Workflow. سيتم التحقق من طلب المراجعة بصورة مستقلة بعد تأكيد الحفظ."
        };
      }
    } catch (dispatchError) {
      workflowTriggerError =
        dispatchError.message || String(dispatchError);

      reviewStatus = {
        status: "dispatch_failed",
        created: false
      };

      console.error(
        "تعذر إطلاق أو تأكيد مزامنة نصوص الإنتاج: " +
        workflowTriggerError
      );
    }

    return pageChangesPostMessage(p, {
      success: true,
      environment: "PRODUCTION",
      githubSaved: true,
      githubVerified: true,
      workflowTriggered: workflowTriggered,
      workflowTriggerError: workflowTriggerError,
      workflowStatus: reviewStatus.status,
      reviewPrCreated: reviewStatus.created === true,
      reviewPrNumber: reviewStatus.number || null,
      reviewPrUrl: reviewStatus.url || "",
      workflowRunUrl: reviewStatus.runUrl || "",
      workflowStatusMessage: reviewStatus.message || "",
      reviewExpectedHash: getPageChangesSyncHash_(payloadToSave),
      htmlUpdatePending: true,
      message:
        "تم حفظ النصوص والتحقق منها في مستودع الإنتاج. يجري التحقق من طلب المراجعة بصورة مستقلة.",
      count: finalChanges.length
    });

  } finally {
    lock.releaseLock();
  }
}


function passwordRecoveryPostMessage(p, result) {
  p = p || {};

  const targetOrigin = String(p.origin || "");

  const allowedOrigins = [
    "https://dodydiaa2013-stack.github.io"
  ];

  if (!allowedOrigins.includes(targetOrigin)) {
    return HtmlService.createHtmlOutput(
      "Invalid recovery origin."
    ).setXFrameOptionsMode(
      HtmlService.XFrameOptionsMode.ALLOWALL
    );
  }

  const payload = JSON.stringify({
    type: "passwordRecoveryResult",
    nonce: String(p.nonce || ""),
    result: result
  }).replace(/</g, "\\u003c");

  const html =
    "<!DOCTYPE html><html><body><script>" +
    "top.postMessage(" + payload + ", " +
    JSON.stringify(targetOrigin) + ");" +
    "</script></body></html>";

  return HtmlService.createHtmlOutput(html)
    .setXFrameOptionsMode(
      HtmlService.XFrameOptionsMode.ALLOWALL
    );
}

function recoveryHash_(salt, code) {
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    salt + code,
    Utilities.Charset.UTF_8
  );
  return Utilities.base64Encode(digest);
}

function recoveryEqual_(a, b) {
  if (!a || !b || a.length !== b.length) return false;

  let difference = 0;
  for (let i = 0; i < a.length; i++) {
    difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return difference === 0;
}

function requestPasswordRecovery(p) {
  p = p || {};

  const requestOrigin = String(p.origin || "");

  if (requestOrigin !== "https://dodydiaa2013-stack.github.io") {
    return passwordRecoveryPostMessage(p, {
      success: false,
      message: "الموقع غير مصرح له بطلب استعادة كلمة المرور."
    });
  }

  // التحقق من البريد الذي أدخله المستخدم ومطابقته بالبريد البديل المحفوظ.
  // المقارنة لا تفرق بين الحروف الكبيرة والصغيرة.
  const enteredEmail = String(p.recoveryEmail || "").trim().toLowerCase();
  const savedRecoveryEmail = String(RECOVERY_EMAIL || "").trim().toLowerCase();

  if (
    !enteredEmail ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(enteredEmail) ||
    enteredEmail !== savedRecoveryEmail
  ) {
    return passwordRecoveryPostMessage(p, {
      success: false,
      message: "البريد الإلكتروني غير صحيح."
    });
  }

  const props = PropertiesService.getScriptProperties();
  const lock = LockService.getScriptLock();

  let code = "";
  let salt = "";

  try {
    if (MailApp.getRemainingDailyQuota() < 1) {
      throw new Error("تعذر إرسال البريد حاليًا. حاول لاحقًا.");
    }

    lock.waitLock(10000);

    try {
      const now = Date.now();
      const lastSend = Number(
        props.getProperty("ADMIN_RECOVERY_SEND_COOLDOWN") || "0"
      );

      if (lastSend && now - lastSend < 60000) {
        throw new Error("انتظر دقيقة قبل طلب رمز جديد.");
      }

      // الحد الأقصى 3 طلبات خلال 30 دقيقة.
      reserveRecoverySendSlotLocked_(props, now);

      const bytes = Utilities.computeDigest(
        Utilities.DigestAlgorithm.SHA_256,
        Utilities.getUuid() + now,
        Utilities.Charset.UTF_8
      );

      const number =
        (((bytes[0] & 255) * 16777216) +
         ((bytes[1] & 255) * 65536) +
         ((bytes[2] & 255) * 256) +
         (bytes[3] & 255)) % 1000000;

      code = String(number).padStart(6, "0");
      salt = Utilities.getUuid();

      props.setProperties({
        ADMIN_RECOVERY_CODE_HASH: recoveryHash_(salt, code),
        ADMIN_RECOVERY_CODE_SALT: salt,
        ADMIN_RECOVERY_ATTEMPTS: "0",
        ADMIN_RECOVERY_CODE_EXPIRES: String(now + 10 * 60 * 1000),
        ADMIN_RECOVERY_SEND_COOLDOWN: String(now)
      });

    } finally {
      if (lock.hasLock()) lock.releaseLock();
    }

    try {
      // الإرسال دائمًا إلى البريد المحفوظ، وليس إلى قيمة يحددها المستخدم.
      MailApp.sendEmail({
        to: RECOVERY_EMAIL,
        subject: "رمز استعادة كلمة مرور مدرسة عمر بن الخطاب",
        body:
          "رمز استعادة كلمة المرور هو: " + code +
          "\n\nصلاحية الرمز 10 دقائق." +
          "\nيسمح بخمس محاولات للتحقق." +
          "\nإذا لم تطلب هذا الرمز فتجاهل الرسالة."
      });

    } catch (mailError) {
      lock.waitLock(10000);

      try {
        props.deleteProperty("ADMIN_RECOVERY_CODE_HASH");
        props.deleteProperty("ADMIN_RECOVERY_CODE_SALT");
        props.deleteProperty("ADMIN_RECOVERY_ATTEMPTS");
        props.deleteProperty("ADMIN_RECOVERY_CODE_EXPIRES");
        props.deleteProperty("ADMIN_RECOVERY_SEND_COOLDOWN");
      } finally {
        if (lock.hasLock()) lock.releaseLock();
      }

      throw new Error("تعذر إرسال رسالة التحقق. حاول لاحقًا.");
    }

    return passwordRecoveryPostMessage(p, {
      success: true,
      message: "تم إرسال رمز التحقق إلى البريد البديل المعتمد."
    });

  } catch (error) {
    return passwordRecoveryPostMessage(p, {
      success: false,
      message: error.message || "حدث خطأ أثناء طلب الاستعادة."
    });
  }
}

function verifyPasswordRecoveryCode(p) {
  p = p || {};

  const requestOrigin = String(p.origin || "");

  if (requestOrigin !== "https://dodydiaa2013-stack.github.io") {
    return passwordRecoveryPostMessage(p, {
      success: false,
      message: "الموقع غير مصرح له بالتحقق من رمز الاستعادة."
    });
  }

  const props = PropertiesService.getScriptProperties();
  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(10000);

    const savedHash = props.getProperty("ADMIN_RECOVERY_CODE_HASH");
    const salt = props.getProperty("ADMIN_RECOVERY_CODE_SALT");
    const expires = Number(
      props.getProperty("ADMIN_RECOVERY_CODE_EXPIRES") || "0"
    );

    if (!savedHash || !salt || !expires || Date.now() >= expires) {
      props.deleteProperty("ADMIN_RECOVERY_CODE_HASH");
      props.deleteProperty("ADMIN_RECOVERY_CODE_SALT");
      props.deleteProperty("ADMIN_RECOVERY_ATTEMPTS");
      props.deleteProperty("ADMIN_RECOVERY_CODE_EXPIRES");

      throw new Error("انتهت صلاحية الرمز. اطلب رمزًا جديدًا.");
    }

    let attempts = Number(
      props.getProperty("ADMIN_RECOVERY_ATTEMPTS") || "0"
    );

    if (attempts >= 5) {
      throw new Error("تم تجاوز عدد المحاولات المسموح. اطلب رمزًا جديدًا.");
    }

    const code = String(p.code || "").trim();

    if (!/^\d{6}$/.test(code)) {
      attempts++;
      props.setProperty("ADMIN_RECOVERY_ATTEMPTS", String(attempts));

      if (attempts >= 5) {
        props.deleteProperty("ADMIN_RECOVERY_CODE_HASH");
        props.deleteProperty("ADMIN_RECOVERY_CODE_SALT");
        props.deleteProperty("ADMIN_RECOVERY_ATTEMPTS");
        props.deleteProperty("ADMIN_RECOVERY_CODE_EXPIRES");
      }

      throw new Error("رمز التحقق غير صحيح.");
    }

    const enteredHash = recoveryHash_(salt, code);

    if (!recoveryEqual_(savedHash, enteredHash)) {
      attempts++;
      props.setProperty("ADMIN_RECOVERY_ATTEMPTS", String(attempts));

      if (attempts >= 5) {
        props.deleteProperty("ADMIN_RECOVERY_CODE_HASH");
        props.deleteProperty("ADMIN_RECOVERY_CODE_SALT");
        props.deleteProperty("ADMIN_RECOVERY_ATTEMPTS");
        props.deleteProperty("ADMIN_RECOVERY_CODE_EXPIRES");

        throw new Error(
          "تم تجاوز عدد المحاولات المسموح. اطلب رمزًا جديدًا."
        );
      }

      throw new Error("رمز التحقق غير صحيح.");
    }

    // حذف رمز البريد بعد نجاح التحقق
    props.deleteProperty("ADMIN_RECOVERY_CODE_HASH");
    props.deleteProperty("ADMIN_RECOVERY_CODE_SALT");
    props.deleteProperty("ADMIN_RECOVERY_ATTEMPTS");
    props.deleteProperty("ADMIN_RECOVERY_CODE_EXPIRES");

    const resetToken = Utilities.getUuid() + Utilities.getUuid();
    const resetSalt = Utilities.getUuid();

    props.setProperties({
      ADMIN_RECOVERY_RESET_HASH: recoveryHash_(resetSalt, resetToken),
      ADMIN_RECOVERY_RESET_SALT: resetSalt,
      ADMIN_RECOVERY_RESET_EXPIRES: String(Date.now() + 10 * 60 * 1000)
    });

    return passwordRecoveryPostMessage(p, {
      success: true,
      resetToken: resetToken
    });

  } catch (error) {
    return passwordRecoveryPostMessage(p, {
      success: false,
      message: error.message || "حدث خطأ أثناء التحقق."
    });
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function resetAdminPassword(p) {
  p = p || {};

  const requestOrigin = String(p.origin || "");

  if (requestOrigin !== "https://dodydiaa2013-stack.github.io") {
    return passwordRecoveryPostMessage(p, {
      success: false,
      message: "الموقع غير مصرح له بتغيير كلمة المرور."
    });
  }

  const props = PropertiesService.getScriptProperties();
  const lock = LockService.getScriptLock();

  try {
    const resetToken = String(p.resetToken || "");
    const newPassword = String(p.newPassword || "");

    if (newPassword.length < 12 || newPassword.length > 128) {
      throw new Error("كلمة المرور يجب أن تكون من 12 إلى 128 حرفًا.");
    }

    if (!resetToken) {
      throw new Error("انتهت صلاحية عملية الاستعادة. اطلب رمزًا جديدًا.");
    }

    lock.waitLock(10000);

    const savedHash = props.getProperty("ADMIN_RECOVERY_RESET_HASH");
    const resetSalt = props.getProperty("ADMIN_RECOVERY_RESET_SALT");
    const expires = Number(
      props.getProperty("ADMIN_RECOVERY_RESET_EXPIRES") || "0"
    );

    if (!savedHash || !resetSalt || !expires || Date.now() >= expires) {
      throw new Error("انتهت صلاحية عملية الاستعادة. اطلب رمزًا جديدًا.");
    }

    const enteredHash = recoveryHash_(resetSalt, resetToken);

    if (!recoveryEqual_(savedHash, enteredHash)) {
      throw new Error("رمز الاستعادة غير صالح أو تم استخدامه.");
    }

    const salt = Utilities.getUuid();

    const digest = Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256,
      salt + newPassword,
      Utilities.Charset.UTF_8
    );

    const hash = Utilities.base64Encode(digest);

    const oldVersion = Number(
      props.getProperty("ADMIN_AUTH_VERSION") || "1"
    );

    props.setProperties({
      ADMIN_PASSWORD_SALT: salt,
      ADMIN_PASSWORD_HASH: hash,
      ADMIN_AUTH_VERSION: String(oldVersion + 1)
    });

    // إبطال رمز تغيير كلمة المرور بعد استخدامه
    props.deleteProperty("ADMIN_RECOVERY_RESET_HASH");
    props.deleteProperty("ADMIN_RECOVERY_RESET_SALT");
    props.deleteProperty("ADMIN_RECOVERY_RESET_EXPIRES");
    props.deleteProperty("ADMIN_RECOVERY_SEND_COOLDOWN");

    return passwordRecoveryPostMessage(p, {
      success: true,
      message: "تم تغيير كلمة المرور بنجاح."
    });

  } catch (error) {
    return passwordRecoveryPostMessage(p, {
      success: false,
      message: error.message || "حدث خطأ أثناء تغيير كلمة المرور."
    });
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function verifyDeveloperGoogle(p) {
  try {
    const token = String(
      p && (p.token || p.googleUploadToken) || ""
    ).trim();

    const allowedDeveloperEmail = ALLOWED_EMAIL;

    if (!token) {
      return developerGooglePostMessage(p, {
        success: false,
        message: "لم يتم استلام رمز حساب Google"
      });
    }

    // التحقق من صلاحية رمز Google واستخراج البريد الإلكتروني
    const email = verifyAdminToken(token);

    if (!email) {
      return developerGooglePostMessage(p, {
        success: false,
        message: "فشل التحقق من حساب Google"
      });
    }

    // التحقق من البريد المصرح له باستخدام وضع المطور
    const verifiedEmail = String(email).trim().toLowerCase();

    if (verifiedEmail !== allowedDeveloperEmail) {
      return developerGooglePostMessage(p, {
        success: false,
        message: "هذا الحساب غير مصرح له باستخدام وضع المطور"
      });
    }

    return developerGooglePostMessage(p, {
      success: true,
      email: verifiedEmail,
      message: "تم التحقق من حساب المطوّر بنجاح"
    });

  } catch (error) {
    return developerGooglePostMessage(p, {
      success: false,
      message: error.message || "حدث خطأ أثناء التحقق"
    });
  }
}

function developerGooglePostMessage(p, result) {
  const nonce = String(p && p.nonce || "");
  const requestedOrigin = String(p && p.origin || "");

  const allowedOrigin = ALLOWED_PAGE_ORIGINS.includes(requestedOrigin)
    ? requestedOrigin
    : "";

  if (!allowedOrigin) {
    return ContentService
      .createTextOutput(JSON.stringify({
        success: false,
        message: "مصدر الطلب غير مسموح"
      }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  const payload = JSON.stringify({
    type: "developerGoogleVerification",
    nonce: nonce,
    result: result || {}
  }).replace(/</g, "\\u003c");

  const html = `
    <!DOCTYPE html>
    <html>
      <head><meta charset="UTF-8"></head>
      <body>
        <script>
          window.top.postMessage(
            ${payload},
            ${JSON.stringify(allowedOrigin)}
          );
        </script>
      </body>
    </html>
  `;

  return HtmlService
    .createHtmlOutput(html)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function reserveRecoverySendSlotLocked_(props, now) {
  const key = "ADMIN_RECOVERY_SEND_HISTORY";
  const windowMs = 30 * 60 * 1000;
  const maxRequests = 3;

  let history = [];

  try {
    history = JSON.parse(props.getProperty(key) || "[]");

    if (!Array.isArray(history)) {
      history = [];
    }
  } catch (e) {
    history = [];
  }

  history = history.filter(timestamp =>
    Number.isFinite(timestamp) &&
    timestamp <= now &&
    now - timestamp < windowMs
  );

  if (history.length >= maxRequests) {
    const remainingMs = windowMs - (now - history[0]);
    const minutes = Math.ceil(remainingMs / 60000);

    throw new Error(
      "تم تجاوز الحد المسموح لطلبات الاستعادة. حاول مرة أخرى بعد " +
      minutes + " دقيقة."
    );
  }

  history.push(now);
  props.setProperty(key, JSON.stringify(history));
}


// الدالة الأصلية للاستخدام المستقل عند الحاجة

/* =====================================
   تنظيف بيانات EXIF من الصور قبل حفظها
===================================== */

function stripImageExif_(bytes, mimeType) {
  try {
    const type = String(mimeType || "").toLowerCase();

    if (type === "image/jpeg" || type === "image/jpg") {
      return stripJpegExif_(bytes);
    }

    if (type === "image/png") {
      return stripPngExif_(bytes);
    }

    if (type === "image/webp") {
      return stripWebpExif_(bytes);
    }

    // GIF يظل كما هو للحفاظ على الحركة
    return bytes;

  } catch (error) {
    console.error("تعذر تنظيف بيانات الصورة: " + error.message);
    return bytes;
  }
}


/* تنظيف JPEG دون إعادة ضغط الصورة */

function stripJpegExif_(bytes) {
  if (
    bytes.length < 4 ||
    (bytes[0] & 255) !== 255 ||
    (bytes[1] & 255) !== 216
  ) return bytes;

  let output = bytes.slice(0, 2);
  let pos = 2;

  while (pos < bytes.length) {
    const start = pos;

    if ((bytes[pos] & 255) !== 255) return bytes;

    while (pos < bytes.length && (bytes[pos] & 255) === 255) {
      pos++;
    }

    if (pos >= bytes.length) return bytes;

    const marker = bytes[pos] & 255;

    if (marker === 218 || marker === 217) {
      return output.concat(bytes.slice(start));
    }

    if (
      marker === 1 ||
      marker === 216 ||
      (marker >= 208 && marker <= 215)
    ) {
      output = output.concat(bytes.slice(start, pos + 1));
      pos++;
      continue;
    }

    if (pos + 2 >= bytes.length) return bytes;

    const length =
      ((bytes[pos + 1] & 255) << 8) |
      (bytes[pos + 2] & 255);

    if (length < 2) return bytes;

    const end = pos + 1 + length;

    if (end > bytes.length) return bytes;

    const isExif =
      marker === 225 &&
      length >= 8 &&
      (bytes[pos + 3] & 255) === 69 &&
      (bytes[pos + 4] & 255) === 120 &&
      (bytes[pos + 5] & 255) === 105 &&
      (bytes[pos + 6] & 255) === 102 &&
      (bytes[pos + 7] & 255) === 0 &&
      (bytes[pos + 8] & 255) === 0;

    if (!isExif) {
      output = output.concat(bytes.slice(start, end));
    }

    pos = end;
  }

    return bytes;
}


/* تنظيف PNG مع الحفاظ على الشفافية */

function stripPngExif_(bytes) {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];

  if (bytes.length < 20) return bytes;

  for (let i = 0; i < 8; i++) {
    if ((bytes[i] & 255) !== signature[i]) return bytes;
  }

  let output = bytes.slice(0, 8);
  let pos = 8;
  let foundEnd = false;

  while (pos + 12 <= bytes.length) {
    const length =
      ((bytes[pos] & 255) << 24) |
      ((bytes[pos + 1] & 255) << 16) |
      ((bytes[pos + 2] & 255) << 8) |
      (bytes[pos + 3] & 255);

    const size = length >>> 0;
    const end = pos + 12 + size;

    if (end > bytes.length) return bytes;

    const name = String.fromCharCode(
      bytes[pos + 4] & 255,
      bytes[pos + 5] & 255,
      bytes[pos + 6] & 255,
      bytes[pos + 7] & 255
    );

    if (name !== "eXIf") {
      output = output.concat(bytes.slice(pos, end));
    }

    pos = end;

    if (name === "IEND") {
      foundEnd = true;
      output = output.concat(bytes.slice(pos));
      break;
    }
  }

  return foundEnd ? output : bytes;
}


/* تنظيف WebP مع تحديث حجم الملف وعلامة EXIF */

function stripWebpExif_(bytes) {
  if (
    bytes.length < 12 ||
    String.fromCharCode(
      bytes[0] & 255,
      bytes[1] & 255,
      bytes[2] & 255,
      bytes[3] & 255
    ) !== "RIFF" ||
    String.fromCharCode(
      bytes[8] & 255,
      bytes[9] & 255,
      bytes[10] & 255,
      bytes[11] & 255
    ) !== "WEBP"
  ) return bytes;

  const declaredSize =
    (bytes[4] & 255) |
    ((bytes[5] & 255) << 8) |
    ((bytes[6] & 255) << 16) |
    ((bytes[7] & 255) << 24);

  if ((declaredSize >>> 0) !== bytes.length - 8) {
    return bytes;
  }

  let output = bytes.slice(0, 12);
  let pos = 12;
  let foundExif = false;
  let vp8xFlagsIndex = -1;

  while (pos + 8 <= bytes.length) {
    const name = String.fromCharCode(
      bytes[pos] & 255,
      bytes[pos + 1] & 255,
      bytes[pos + 2] & 255,
      bytes[pos + 3] & 255
    );

    const length =
      (bytes[pos + 4] & 255) |
      ((bytes[pos + 5] & 255) << 8) |
      ((bytes[pos + 6] & 255) << 16) |
      ((bytes[pos + 7] & 255) << 24);

    const size = length >>> 0;
    const end = pos + 8 + size + (size % 2);

    if (end > bytes.length) return bytes;

    if (name === "VP8X") {
      if (size !== 10 || vp8xFlagsIndex !== -1) {
        return bytes;
      }

      vp8xFlagsIndex = output.length + 8;
    }

    if (name === "EXIF") {
      foundExif = true;
    } else {
      output = output.concat(bytes.slice(pos, end));
    }

    pos = end;
  }

  if (pos !== bytes.length) return bytes;

  if (!foundExif) return bytes;

  // لا نعدل الملف إذا لم نجد رأس VP8X المطلوب.
  if (vp8xFlagsIndex === -1) return bytes;

  // إزالة علامة وجود EXIF من رأس VP8X.
const flag = (output[vp8xFlagsIndex] & 255) & ~0x08;

output[vp8xFlagsIndex] =
  flag > 127 ? flag - 256 : flag;

// تحديث حجم RIFF بعد حذف EXIF.
const newSize = output.length - 8;

const sizeBytes = [
  newSize & 255,
  (newSize >>> 8) & 255,
  (newSize >>> 16) & 255,
  (newSize >>> 24) & 255
];

for (let i = 0; i < 4; i++) {
  output[4 + i] =
    sizeBytes[i] > 127
      ? sizeBytes[i] - 256
      : sizeBytes[i];
}

return output;
}
function getGalleryUploadStatus(p) {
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

  cleanupOldGalleryUploadResults_();

  const props = PropertiesService.getScriptProperties();
  const key = "GALLERY_UPLOAD_RESULT_" + nonce;
  const savedValue = props.getProperty(key);

  if (!savedValue) {
    return outputWithCallback({
      success: true,
      found: false
    }, callback);
  }

  try {
    const saved = JSON.parse(savedValue);

    if (
      !saved.savedAt ||
      Date.now() - saved.savedAt >= 10 * 60 * 1000
    ) {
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
function cleanupOldGalleryUploadResults_() {
  const props = PropertiesService.getScriptProperties();
  const all = props.getProperties();
  const prefix = "GALLERY_UPLOAD_RESULT_";
  const now = Date.now();
  const maxAge = 10 * 60 * 1000;

  Object.keys(all).forEach(function(key) {
    if (key.indexOf(prefix) !== 0) return;

    try {
      const saved = JSON.parse(all[key]);

      if (
        !saved.savedAt ||
        now - saved.savedAt >= maxAge
      ) {
        props.deleteProperty(key);
      }
    } catch (error) {
      props.deleteProperty(key);
    }
  });
}

/* =========================================
   أدوات الوصول إلى مجلدات ألبومات الصور
========================================= */

/**
 * الوصول إلى المجلد الرئيسي لألبومات الصور.
 */
function getPhotoAlbumsFolder() {
  const folders = DriveApp.getFoldersByName(PHOTO_ALBUMS_FOLDER_NAME);

  if (!folders.hasNext()) {
    throw new Error(
      "مجلد ألبومات الصور غير موجود في Google Drive: " +
      PHOTO_ALBUMS_FOLDER_NAME
    );
  }

  const rootFolder = folders.next();

  // منع اختيار مجلد خاطئ عند وجود مجلدات متعددة بنفس الاسم.
  if (folders.hasNext()) {
    throw new Error(
      "يوجد أكثر من مجلد باسم ألبومات الصور في Google Drive. " +
      "يرجى مراجعة المجلدات المكررة."
    );
  }

  return rootFolder;
}


/**
 * الوصول إلى مجلد ألبوم محدد باستخدام معرفه في Google Drive.
 */
function getPhotoAlbumFolder(albumId) {
  const id = String(albumId || "").trim();
  if (!id || id.length > 200) throw new Error("معرّف الألبوم غير صالح.");
  let albumFolder;
  try { albumFolder = DriveApp.getFolderById(id); }
  catch (error) { throw new Error("تعذر العثور على مجلد الألبوم المحدد."); }
  if (albumFolder.isTrashed()) throw new Error("مجلد الألبوم موجود في سلة المهملات.");

  const root = getPhotoAlbumsFolder();
  const parents = albumFolder.getParents();
  if (!parents.hasNext()) throw new Error("مجلد الألبوم لا يتبع معرض الصور.");
  const parent = parents.next();
  const parentId = parent.getId();
  const isLegacyAlbum = parentId === root.getId();
  const isCategorizedAlbum = parentId !== root.getId() &&
    isFolderInsideFolder(parent, root.getId()) &&
    !!getPhotoAlbumCategoryMetadata_(parent);
  if (!isLegacyAlbum && !isCategorizedAlbum) {
    throw new Error("مجلد الألبوم لا يتبع معرض الصور أو أحد تصنيفاته.");
  }
  return albumFolder;
}

function cleanupOldScheduleUploadResults_() {
  const props = PropertiesService.getScriptProperties();
  const all = props.getProperties();
  const prefix = "SCHEDULE_UPLOAD_RESULT_";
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

function getScheduleUploadStatus(p) {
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

  cleanupOldScheduleUploadResults_();

  const props = PropertiesService.getScriptProperties();
  const key = "SCHEDULE_UPLOAD_RESULT_" + nonce;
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

/* =========================================================
   توسعة مستقلة لقوائم فصول الصف الثاني (2/1 إلى 2/6)
   أضيفت دون استبدال وظائف الصف الأول أو تعديل إعداداته.
========================================================= */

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
/**
 * استقبال رسالة نموذج التواصل.
 * الحقول المتوقعة:
 * fullName, email, country, phone, subject, message, captchaToken
 * وحقل اختياري مخفي لمكافحة الروبوتات: website
 */

function handleContactMessage_(p) {
  p = p || {};

  try {
    if (String(p.website || "").trim()) {
      throw new Error("تعذر قبول الرسالة.");
    }

    const fullName = String(p.fullName || "").trim();
    const email = String(p.email || "").trim();
    const country = String(p.country || "").trim().toUpperCase();
    const phone = String(p.phone || "").trim();
    const subject = String(p.subject || "").trim();
    const message = String(p.message || "").trim();
    const captchaToken = String(p.captchaToken || "").trim();

    if (!validateContactName_(fullName)) {
      throw new Error("يرجى كتابة الاسم بالكامل بأربع كلمات صحيحة على الأقل.");
    }

    if (!validateContactEmail_(email)) {
      throw new Error("صيغة البريد الإلكتروني غير صحيحة.");
    }

    const phoneResult = validateContactPhone_(phone, country);

    if (!phoneResult.valid) {
      throw new Error("رقم الهاتف غير صحيح للدولة المختارة.");
    }

    if (!validateContactContent_(subject, message)) {
      throw new Error("يرجى مراجعة موضوع الرسالة ونصها.");
    }

    if (!verifyContactCaptcha_(captchaToken)) {
      throw new Error(
        "تعذر التحقق من الحماية. يرجى تحديث الصفحة والمحاولة مرة أخرى."
      );
    }

    // التحقق من وجود مسار DNS لاستقبال البريد
    const domainRoute = checkEmailDomainMailRoute_(email);

    if (domainRoute === "invalid") {
      throw new Error(
        "نطاق البريد الإلكتروني غير موجود أو لا يستقبل الرسائل."
      );
    }

    const data = {
      fullName: fullName,
      email: email,
      country: country,
      phone: phoneResult.international,
      subject: subject,
      message: message
    };

    const fingerprint = [
      email.toLowerCase(),
      subject.toLowerCase(),
      message.toLowerCase()
    ].join("\n");

    const sent = applyContactRateLimit_(
      email,
      fingerprint,
      function () {
        sendContactEmail_(data);
      }
    );

    if (!sent) {
      throw new Error(
        "تم تجاوز حد الإرسال أو تكرار الرسالة. يرجى المحاولة لاحقًا."
      );
    }

    return contactMessageResponse_(
      p,
      true,
      "تم إرسال رسالتك بنجاح. شكرًا لتواصلك مع المدرسة."
    );

  } catch (error) {
    return contactMessageResponse_(
      p,
      false,
      error && error.message
        ? error.message
        : "تعذر إرسال الرسالة حاليًا. يرجى المحاولة لاحقًا."
    );
  }
}



/** التحقق من الاسم: أربع كلمات على الأقل، دون أرقام أو رموز غير مناسبة. */
function validateContactName_(name) {
  if (!name || name.length > 100) return false;

  const words = name.trim().split(/\s+/u).filter(Boolean);
  if (words.length < 4 || words.length > 10) return false;

  return words.every(function (word) {
    return /^[\p{L}\p{M}]+(?:[-'’][\p{L}\p{M}]+)*$/u.test(word);
  });
}


/** التحقق من بريد ASCII وتركيب النطاق. لا يثبت هذا ملكية البريد. */



function validateContactEmail_(email) {
  email = String(email || "").trim();

  // رفض المحارف غير ASCII والمسافات ومحارف التحكم
  if (!email || email.length > 254 || /[^\x21-\x7E]/.test(email)) {
    return false;
  }

  const at = email.indexOf("@");
  if (at <= 0 || at !== email.lastIndexOf("@")) return false;

  const local = email.substring(0, at);
  const domain = email.substring(at + 1);

  if (
    local.length > 64 ||
    local.startsWith(".") ||
    local.endsWith(".") ||
    local.indexOf("..") !== -1 ||
    !/^[A-Za-z0-9!#$%&'*+/=?^_`{|}~.-]+$/.test(local)
  ) {
    return false;
  }

  if (!domain || domain.length > 253 || domain.indexOf("..") !== -1) {
    return false;
  }

  const labels = domain.split(".");
  if (labels.length < 2) return false;

  const validLabels = labels.every(function (label) {
    return (
      label.length >= 1 &&
      label.length <= 63 &&
      !/^xn-/i.test(label) &&
      /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(label)
    );
  });

  if (!validLabels) return false;

  const tld = labels[labels.length - 1];

  return /^[A-Za-z]{2,63}$/.test(tld);
}





/**
 * تطبيع الهاتف والتحقق من طوله حسب الدولة.
 * هذه قواعد تحقق أولية وليست بديلًا عن مكتبة libphonenumber.
 */
function validateContactPhone_(phone, country) {
  const rules = {
    EG: { dial: "20", min: 10, max: 10, mobile: /^(10|11|12|15)/ },
    SA: { dial: "966", min: 9, max: 9 },
    AE: { dial: "971", min: 9, max: 9 },
    KW: { dial: "965", min: 8, max: 8 },
    QA: { dial: "974", min: 8, max: 8 },
    BH: { dial: "973", min: 8, max: 8 },
    OM: { dial: "968", min: 8, max: 8 },
    JO: { dial: "962", min: 8, max: 9 },
    PS: { dial: "970", min: 9, max: 9 },
    LB: { dial: "961", min: 7, max: 8 },
    IQ: { dial: "964", min: 10, max: 10 },
    SY: { dial: "963", min: 9, max: 9 },
    YE: { dial: "967", min: 9, max: 9 },
    LY: { dial: "218", min: 9, max: 9 },
    SD: { dial: "249", min: 9, max: 9 },
    MA: { dial: "212", min: 9, max: 9 },
    DZ: { dial: "213", min: 9, max: 9 },
    TN: { dial: "216", min: 8, max: 8 },
    US: { dial: "1", min: 10, max: 10 },
    CA: { dial: "1", min: 10, max: 10 },
    GB: { dial: "44", min: 10, max: 10 },
    DE: { dial: "49", min: 7, max: 12 },
    FR: { dial: "33", min: 9, max: 9 },
    IT: { dial: "39", min: 6, max: 11 },
    ES: { dial: "34", min: 9, max: 9 },
    NL: { dial: "31", min: 9, max: 9 },
    BE: { dial: "32", min: 8, max: 9 },
    CH: { dial: "41", min: 9, max: 9 },
    AT: { dial: "43", min: 7, max: 13 },
    SE: { dial: "46", min: 7, max: 10 },
    NO: { dial: "47", min: 8, max: 8 },
    DK: { dial: "45", min: 8, max: 8 },
    TR: { dial: "90", min: 10, max: 10 },
    GR: { dial: "30", min: 10, max: 10 },
    RU: { dial: "7", min: 10, max: 10 },
    IN: { dial: "91", min: 10, max: 10 },
    PK: { dial: "92", min: 10, max: 10 },
    BD: { dial: "880", min: 10, max: 10 },
    CN: { dial: "86", min: 11, max: 11 },
    JP: { dial: "81", min: 10, max: 10 },
    KR: { dial: "82", min: 9, max: 10 },
    MY: { dial: "60", min: 8, max: 10 },
    ID: { dial: "62", min: 9, max: 12 },
    AU: { dial: "61", min: 9, max: 9 },
    NZ: { dial: "64", min: 8, max: 10 },
    ZA: { dial: "27", min: 9, max: 9 },
    BR: { dial: "55", min: 10, max: 11 },
    MX: { dial: "52", min: 10, max: 10 }
  };

  const rule = rules[country];
  if (!rule || !phone) return { valid: false };

  let digits = String(phone).replace(/[٠-٩۰-۹]/g, function (d) {
    const ar = "٠١٢٣٤٥٦٧٨٩";
    const fa = "۰۱۲۳۴۵۶۷۸۹";
    const n = ar.indexOf(d);
    return String(n >= 0 ? n : fa.indexOf(d));
  });

  digits = digits.replace(/[\s().-]/g, "");
  if (!/^\+?\d+$/.test(digits)) return { valid: false };

  digits = digits.replace(/^\+/, "");
  if (digits.startsWith(rule.dial)) {
    digits = digits.substring(rule.dial.length);
  }

  // حذف صفر الاتصال المحلي.
  digits = digits.replace(/^0+/, "");

  if (digits.length < rule.min || digits.length > rule.max) {
    return { valid: false };
  }

  if (country === "EG" && !rule.mobile.test(digits)) {
    return { valid: false };
  }

  return {
    valid: true,
    international: "+" + rule.dial + digits
  };
}


/** فحص الموضوع والرسالة ومنع الروابط ووسوم HTML. */
function validateContactContent_(subject, message) {
  if (!subject || subject.length > 120) return false;
  // السماح بالرسائل القصيرة المفيدة، مع رفض الرسائل شديدة القِصر.
  if (!message || message.length < 3 || message.length > 3000) return false;

  const combined = subject + "\n" + message;

  if (/https?:\/\/|www\.|mailto:|<\s*\/?\s*[a-z][^>]*>/i.test(combined)) {
    return false;
  }

  // منع محارف التحكم غير الضرورية.
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(combined)) {
    return false;
  }

  return true;
}


/** التحقق من reCAPTCHA v3 من الخادم. */

/** التحقق من reCAPTCHA v3 من الخادم مع السماح بنطاقي المعاينة والإنتاج. */
function verifyContactCaptcha_(token) {
  if (!token || token.length > 5000) return false;

  const props = PropertiesService.getScriptProperties();
  const secret = props.getProperty("CONTACT_RECAPTCHA_SECRET");

  const allowedHostnames = String(
    props.getProperty("CONTACT_RECAPTCHA_HOSTNAME") || ""
  )
    .split(",")
    .map(function (host) {
      return host.trim().toLowerCase();
    })
    .filter(Boolean);

  if (!secret || !allowedHostnames.length) return false;

  let response;
  try {
    response = UrlFetchApp.fetch(
      "https://www.google.com/recaptcha/api/siteverify",
      {
        method: "post",
        payload: {
          secret: secret,
          response: token
        },
        muteHttpExceptions: true
      }
    );
  } catch (err) {
    return false;
  }

  if (response.getResponseCode() !== 200) return false;

  let result;
  try {
    result = JSON.parse(response.getContentText());
  } catch (err) {
    return false;
  }

  const hostname = String(result.hostname || "").toLowerCase();

  return (
    result.success === true &&
    result.action === "CONTACT_SUBMIT" &&
    Number(result.score) >= 0.5 &&
    allowedHostnames.includes(hostname)
  );
}



/**
 * تحديد المعدل ومنع التكرار.
 * لا تُستهلك الحصة إلا بعد نجاح MailApp.sendEmail.
 * القفل يمنع طلبين متزامنين من تجاوز الحد بسهولة.
 */
function applyContactRateLimit_(email, fingerprint, sendCallback) {
  const lock = LockService.getScriptLock();

  if (!lock.tryLock(15000)) {
    throw new Error("الخدمة مشغولة حاليًا. يرجى المحاولة بعد قليل.");
  }

  try {
    const props = PropertiesService.getScriptProperties();
    const cache = CacheService.getScriptCache();

    const today = Utilities.formatDate(
      new Date(),
      Session.getScriptTimeZone(),
      "yyyyMMdd"
    );

    // تنظيف عدادات الأيام السابقة لتجنب تراكم المفاتيح.
    const allProps = props.getProperties();
    Object.keys(allProps).forEach(function (key) {
      if (
        key.indexOf("CONTACT_DAILY_TOTAL_") === 0 &&
        key !== "CONTACT_DAILY_TOTAL_" + today
      ) {
        props.deleteProperty(key);
      }

      if (
        key.indexOf("CONTACT_DAILY_EMAIL_") === 0 &&
        key.indexOf("CONTACT_DAILY_EMAIL_" + today + "_") !== 0
      ) {
        props.deleteProperty(key);
      }
    });

    const emailHash = Utilities.base64EncodeWebSafe(
      Utilities.computeDigest(
        Utilities.DigestAlgorithm.SHA_256,
        email.toLowerCase(),
        Utilities.Charset.UTF_8
      )
    ).replace(/=+$/g, "");

    const messageHash = Utilities.base64EncodeWebSafe(
      Utilities.computeDigest(
        Utilities.DigestAlgorithm.SHA_256,
        fingerprint,
        Utilities.Charset.UTF_8
      )
    ).replace(/=+$/g, "");

    const globalKey = "CONTACT_DAILY_TOTAL_" + today;
    const emailKey = "CONTACT_DAILY_EMAIL_" + today + "_" + emailHash;
    const duplicateKey = "CONTACT_DUPLICATE_" + messageHash;

    const total = Number(props.getProperty(globalKey) || 0);
    const perEmail = Number(props.getProperty(emailKey) || 0);

    if (total >= 60 || perEmail >= 3) return false;
    if (cache.get(duplicateKey)) return false;

    // لا تُسجل الحصة إلا بعد نجاح الإرسال.
    sendCallback();

    props.setProperties({
      [globalKey]: String(total + 1),
      [emailKey]: String(perEmail + 1)
    }, false);

    cache.put(duplicateKey, "1", 600);
    return true;

  } finally {
    lock.releaseLock();
  }
}


/** إرسال الرسالة إلى البريد المخفي في Script Properties. */
function sendContactEmail_(data) {
  const recipient = PropertiesService.getScriptProperties()
    .getProperty("CONTACT_RECIPIENT_EMAIL");

  if (!recipient || !validateContactEmail_(recipient)) {
    throw new Error("إعداد بريد استقبال الرسائل غير صحيح.");
  }

  const body = [
    "رسالة جديدة من نموذج تواصل معنا بموقع مدرسة عمر بن الخطاب ث بنين",
    "",
    "الاسم: " + data.fullName,
    "البريد الإلكتروني: " + data.email,
    "الهاتف الدولي: " + data.phone,
    "الدولة: " + data.country,
    "",
    "موضوع الرسالة:",
    data.subject,
    "",
    "نص الرسالة:",
    data.message
  ].join("\n");

  try {
    MailApp.sendEmail({
      to: recipient,
      subject: "رسالة تواصل جديدة: " + data.subject,
      body: body,
      replyTo: data.email,
      name: "نموذج تواصل المدرسة"
    });
  } catch (err) {
    throw new Error("تعذر إرسال الرسالة حاليًا. يرجى المحاولة لاحقًا.");
  }
}

function contactMessageResponse_(p, success, message) {
  const requestId = String(p && p.requestId || "")
    .replace(/[^A-Za-z0-9_-]/g, "")
    .slice(0, 100);

  const payload = JSON.stringify({
    type: "school-contact-result",
    requestId: requestId,
    success: success === true,
    message: String(message || "")
  }).replace(/</g, "\\u003c");

  const html =
    '<!doctype html><html><head><meta charset="utf-8"></head>' +
    '<body><script>window.top.postMessage(' +
    payload +
    ',"*");</script></body></html>';

  return HtmlService.createHtmlOutput(html)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// الاستعلام عن سجل DNS من Google
function queryEmailDomainDns_(domain, type) {
  const url =
    "https://dns.google/resolve?name=" +
    encodeURIComponent(domain) +
    "&type=" +
    encodeURIComponent(type);

  try {
    const response = UrlFetchApp.fetch(url, {
      method: "get",
      headers: {
        Accept: "application/dns-json"
      },
      muteHttpExceptions: true,
      timeoutSeconds: 8
    });

    if (response.getResponseCode() !== 200) {
      return null;
    }

    const result = JSON.parse(response.getContentText());

    if (!result || typeof result.Status !== "number") {
      return null;
    }

    return result;

  } catch (error) {
    return null;
  }
}


// فحص وجود مسار لاستقبال البريد على النطاق
function checkEmailDomainMailRoute_(email) {
  const at = String(email || "").lastIndexOf("@");

  if (at <= 0) {
    return "invalid";
  }

  const domain = String(email).substring(at + 1).toLowerCase();

  // فحص سجلات MX أولًا
  const mx = queryEmailDomainDns_(domain, "MX");

  // تعذر الاستعلام: لا نرفض البريد بسبب عطل مؤقت
  if (!mx) {
    return "unknown";
  }

  // النطاق غير موجود
  if (mx.Status === 3) {
    return "invalid";
  }

  // خطأ DNS آخر أو استجابة غير حاسمة
  if (mx.Status !== 0) {
    return "unknown";
  }

  const mxAnswers = (mx.Answer || []).filter(function (record) {
    return Number(record.type) === 15;
  });

  if (mxAnswers.length) {
    // رفض Null MX الذي يعلن صراحة أن النطاق لا يستقبل البريد
    const nullMxOnly = mxAnswers.every(function (record) {
      return /^\s*\d+\s+\.\s*$/.test(String(record.data || ""));
    });

    return nullMxOnly ? "invalid" : "valid";
  }

  // لا توجد MX: نتحقق من A وAAAA
  // لأن بعض النطاقات تستخدم implicit MX
  const a = queryEmailDomainDns_(domain, "A");
  const aaaa = queryEmailDomainDns_(domain, "AAAA");

  if (!a || !aaaa) {
    return "unknown";
  }

  const hasA = (a.Answer || []).some(function (record) {
    return Number(record.type) === 1;
  });

  const hasAAAA = (aaaa.Answer || []).some(function (record) {
    return Number(record.type) === 28;
  });

  if (hasA || hasAAAA) {
    return "valid";
  }

  // لا توجد وجهة، والاستعلامان أعادا نتيجة DNS حاسمة
  if (
    [0, 3].includes(a.Status) &&
    [0, 3].includes(aaaa.Status)
  ) {
    return "invalid";
  }

  // أي نتيجة غير حاسمة تُعامل كعطل مؤقت
  return "unknown";
}

function testEmailDomainMailRoute() {
  const tests = [
    "test@example.invalid",
    "test@example.invalid"
  ];

  tests.forEach(function (email) {
    const result = checkEmailDomainMailRoute_(email);

    Logger.log(email + " | result=" + result);
  });
}
