
const CLIENT_ID = "889693944069-h03fc0msck71367f96gqb9nh5stgvqk0.apps.googleusercontent.com";
function getAllowedDeveloperEmail_() {
  return String(
    PropertiesService.getScriptProperties().getProperty("ALLOWED_EMAIL") || ""
  ).trim().toLowerCase();
}
const FOLDER_NAME = "صور مدرسة عمر بن الخطاب ث بنين";
const SCHEDULE_FOLDER_NAME = "قوائم فصول مدرسة عمر بن الخطاب ث بنين";
const PHOTO_ALBUMS_FOLDER_NAME = "ألبومات معرض مدرسة عمر بن الخطاب ث بنين";
const MAX_FILE_SIZE = 4 * 1024 * 1024;
const ALLOWED_CLASSES = ["1/1", "1/2", "1/3", "1/4", "1/5", "1/6", "1/7", "1/8"];
function getRecoveryEmail_() {
  return String(
    PropertiesService.getScriptProperties().getProperty("RECOVERY_EMAIL") || ""
  ).trim().toLowerCase();
}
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
  const startedAt = Date.now();

  const timings = {
    getDescription: 0,
    getId: 0,
    getName: 0,
    parseJson: 0,
    total: 0
  };

  try {
    let stage = Date.now();
    const raw = String(folder.getDescription() || "");
    timings.getDescription = Date.now() - stage;

    if (raw.indexOf(PHOTO_ALBUM_CATEGORY_PREFIX_) !== 0) {
      return null;
    }

    stage = Date.now();
    const data = JSON.parse(
      raw.slice(PHOTO_ALBUM_CATEGORY_PREFIX_.length)
    );
    timings.parseJson = Date.now() - stage;

    stage = Date.now();
    const id = folder.getId();
    timings.getId = Date.now() - stage;

    stage = Date.now();
    const folderName = folder.getName();
    timings.getName = Date.now() - stage;

    return {
      id: id,
      title: String(data.title || folderName).slice(0, 80),
      description: String(data.description || "").slice(0, 160),
      updatedAt: data.updatedAt || ""
    };

  } catch (error) {
    throw new Error("بيانات أحد تصنيفات المعرض غير صالحة.");

  } finally {
    timings.total = Date.now() - startedAt;

    console.log(
      "PHOTO_CATEGORY_METADATA_TIMING " +
      JSON.stringify(timings)
    );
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
  return getPhotoAlbumListCache_(
    "PHOTO_ALBUM_CATEGORIES_V1",
    function () {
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
  );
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
  return getPhotoAlbumListCache_(
    "PHOTO_ALBUMS_LIST_V1",
    function () {
      const root = getPhotoAlbumsFolder();
      const topFolders = root.getFolders();
      const albums = [];

      function appendAlbum_(folder, category) {
        const metadata = getPhotoAlbumMetadata(folder);
        const files = folder.getFiles();

        let imageCount = 0;
        let videoCount = 0;
        let pdfCount = 0;

        while (files.hasNext()) {
          const file = files.next();
          const mime = String(file.getMimeType() || "").toLowerCase();
          const id = file.getId();

          if (isImageMimeType(mime)) {
            if (id !== metadata.coverFileId) imageCount++;
          } else if (mime === "video/mp4") {
            videoCount++;
          } else if (mime === "application/pdf") {
            pdfCount++;
          }
        }

        albums.push({
          id: folder.getId(),
          title: metadata.title,
          description: metadata.description,
          categoryId: category ? category.id : "legacy",
          categoryTitle: category ? category.title : "ألبومات سابقة",
          coverFileId: metadata.coverFileId || "",
          coverUrl: metadata.coverFileId
            ? getImageUrl(metadata.coverFileId)
            : "",
          imageCount: imageCount,
          videoCount: videoCount,
          pdfCount: pdfCount,
          images: [],
          media: [],
          documents: [],
          updatedAt: metadata.updatedAt
        });
      }

      while (topFolders.hasNext()) {
        const folder = topFolders.next();
        const category = getPhotoAlbumCategoryMetadata_(folder);

        if (category) {
          const children = folder.getFolders();

          while (children.hasNext()) {
            appendAlbum_(children.next(), category);
          }
        } else {
          appendAlbum_(folder, null);
        }
      }

      return applySavedPhotoContentOrder_(albums, "albums", "");
    }
  );
}


function getPhotoAlbumContents(albumId) {
  const startedAt = Date.now();

  const timings = {
    folderValidation: 0,
    metadataAndFileIterator: 0,
    fileScanning: 0,
    contentOrdering: 0,
    total: 0
  };

  const images = [];
  const media = [];
  const documents = [];

  let scannedFiles = 0;
  let videoCount = 0;
  let folder = null;
  let success = false;
  let errorMessage = "";

  try {
    let stageStartedAt = Date.now();

    // 1. التحقق من مجلد الألبوم وصلاحيته
    try {
      folder = getPhotoAlbumFolder(albumId);
    } finally {
      timings.folderValidation =
        Date.now() - stageStartedAt;
    }

    // 2. قراءة بيانات الألبوم
    stageStartedAt = Date.now();

    const metadata = getPhotoAlbumMetadata(folder);
    const files = folder.getFiles();

    timings.metadataAndFileIterator =
      Date.now() - stageStartedAt;

    // 3. قراءة محتويات الألبوم
    stageStartedAt = Date.now();

    while (files.hasNext()) {
      const file = files.next();
      scannedFiles++;

      const mime = String(
        file.getMimeType() || ""
      ).toLowerCase();

      const id = file.getId();
      const name = file.getName();

      if (isImageMimeType(mime)) {
        // الغلاف لا يدخل ضمن صور محتوى الألبوم.
        if (id === metadata.coverFileId) continue;

        const image = {
          id: id,
          name: name,
          url: getImageUrl(id)
        };

        images.push(image);

        media.push({
          type: "image",
          id: id,
          name: name,
          url: image.url
        });

      } else if (mime === "video/mp4") {
        media.push({
          type: "video",
          id: id,
          driveFileId: id,
          name: name
        });

      } else if (mime === "application/pdf") {
        documents.push({
          id: id,
          type: "pdf",
          name: name,
          instruction: file.getDescription() || "",
          downloadUrl:
            "https://drive.google.com/uc?export=download&id=" +
            encodeURIComponent(id),
          size: file.getSize()
        });
      }
    }

    timings.fileScanning =
      Date.now() - stageStartedAt;

    // 4. تطبيق ترتيب الصور المحفوظ
    stageStartedAt = Date.now();

    const orderedImages = applySavedPhotoContentOrder_(
      images,
      "albumImages",
      folder.getId()
    );

    const orderedImageIds = new Set(
      orderedImages.map(function(item) {
        return String(item.id);
      })
    );

    const orderedMedia = media.filter(function(item) {
      return item.type === "video" ||
        (
          item.type === "image" &&
          orderedImageIds.has(String(item.id))
        );
    });

    videoCount = media.filter(function(item) {
      return item.type === "video";
    }).length;

    timings.contentOrdering =
      Date.now() - stageStartedAt;

    success = true;

    // نفس شكل الاستجابة السابقة دون تغيير
    return {
      success: true,
      albumId: folder.getId(),
      images: orderedImages,
      media: orderedMedia,
      documents: documents,
      imageCount: orderedImages.length,
      videoCount: videoCount,
      pdfCount: documents.length
    };

  } catch (error) {
    errorMessage = String(
      error && error.message ? error.message : error
    );

    throw error;

  } finally {
    timings.total = Date.now() - startedAt;

    // تسجيل أزمنة التنفيذ حتى عند حدوث خطأ
    console.log(
      "PHOTO_ALBUM_CONTENTS_TIMING " +
      JSON.stringify({
        folderValidation: timings.folderValidation,
        metadataAndFileIterator:
          timings.metadataAndFileIterator,
        fileScanning: timings.fileScanning,
        contentOrdering: timings.contentOrdering,
        total: timings.total,
        scannedFiles: scannedFiles,
        imageCount: images.length,
        videoCount: videoCount,
        pdfCount: documents.length,
        success: success,
        error: errorMessage
      })
    );
  }
}



function isFolderInsideFolder(folder, parentFolderId) {
  const startedAt = Date.now();

  const timings = {
    getParents: 0,
    parentIdLookup: 0,
    total: 0,
    checkedParents: 0
  };

  try {
    let stage = Date.now();
    const parents = folder.getParents();
    timings.getParents = Date.now() - stage;

    while (parents.hasNext()) {
      stage = Date.now();

      const parent = parents.next();
      const currentParentId = parent.getId();

      timings.parentIdLookup += Date.now() - stage;
      timings.checkedParents++;

      if (currentParentId === parentFolderId) {
        return true;
      }
    }

    return false;

  } finally {
    timings.total = Date.now() - startedAt;

    console.log(
      "PHOTO_FOLDER_PARENT_CHECK " +
      JSON.stringify(timings)
    );
  }
}

/* =========================
   بيانات الألبومات
========================= */

function getPhotoAlbumMetadata(folder) {
  const description = folder.getDescription();
  const empty = {
    title: folder.getName(), description: "", coverFileId: "",
    updatedAt: ""
  };
  if (!description) return empty;
  try {
    const data = JSON.parse(description);
    return {
      title: data.title || folder.getName(),
      description: data.description || "",
      coverFileId: data.coverFileId || "",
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

  // إبطال كاش قوائم المعرض بعد نجاح عمليات التعديل فقط.
  invalidatePhotoAlbumListCaches_(p, result);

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
    if (!isPhotoAlbumAdminAuthorized(p)) {
      throw new Error("غير مصرح لك بإنشاء ألبوم.");
    }

    const title = String(p.title || "").trim();
    const description = String(p.description || "").trim();

    if (!title || title.length > 80 || description.length > 5000) {
      throw new Error("اسم الألبوم أو وصفه غير صالح.");
    }

    const categoryId = String(p.categoryId || "").trim();

    if (!categoryId) {
      throw new Error("اختر تصنيفًا رئيسيًا قبل إنشاء الألبوم.");
    }

    const parentFolder = getPhotoAlbumCategoryFolder_(categoryId);
    const albumFolder = parentFolder.createFolder(title);

    let metadata = savePhotoAlbumMetadata(albumFolder, {
      title: title,
      description: description,
      coverFileId: "",
      categoryId: categoryId
    });

    if (p.coverData) {
      metadata = savePhotoAlbumCover(albumFolder, p);
    }

    // إنشاء إشعار بعد نجاح إنشاء الألبوم وحفظ بياناته والغلاف الاختياري.
    publishNotificationSafely_({
      idempotencyKey: "album-created:" + albumFolder.getId(),
      title: "ألبوم صور جديد",
      description: "تم نشر ألبوم صور جديد بعنوان " +
        String(metadata.title || title).slice(0, 80) + ".",
      contentType: "image",
      target: {
        tabId: "alerts",
        albumId: albumFolder.getId(),
        categoryId: categoryId
      }
    });

    return photoAlbumPostMessage(p, {
      success: true,
      message: "تم إنشاء الألبوم بنجاح",
      album: {
        id: albumFolder.getId(),
        title: metadata.title,
        description: metadata.description,
        categoryId: categoryId,
        categoryTitle: getPhotoAlbumCategoryMetadata_(parentFolder).title,
        coverFileId: metadata.coverFileId || "",
        coverUrl: metadata.coverFileId
          ? getImageUrl(metadata.coverFileId)
          : "",
        imageCount: 0,
        images: [],
        media: [],
        updatedAt: metadata.updatedAt
      }
    });

  } catch (error) {
    return photoAlbumPostMessage(p, {
      success: false,
      message: error.message || "تعذر إنشاء الألبوم."
    });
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

    // إنشاء إشعار بعد نجاح رفع الصورة وتحديث بيانات الألبوم.
    publishNotificationSafely_({
      idempotencyKey: "album-image:" + file.getId(),
      title: "صور جديدة في ألبومات المدرسة",
      description: "تمت إضافة صور جديدة إلى ألبوم " +
        String(albumFolder.getName()).slice(0, 80) + ".",
      contentType: "image",
      target: {
        tabId: "alerts",
        albumId: albumFolder.getId(),
        mediaId: file.getId()
      }
    });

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


function uploadPhotoAlbumVideo(p) {
  let created = null;

  try {
    if (!isPhotoAlbumAdminAuthorized(p)) {
      throw new Error("غير مصرح لك برفع الفيديو.");
    }

    const album = getPhotoAlbumFolder(p.albumId);
    const mime = String(p.mimeType || "").toLowerCase();
    const name = getSafeFileName(p.fileName || "school-video.mp4");
    const data = String(p.data || "");
    const maxBytes = 10 * 1024 * 1024;

    if (
      mime !== "video/mp4" ||
      !data ||
      data.length > Math.ceil(maxBytes * 4 / 3) + 16
    ) {
      throw new Error("الفيديو يجب أن يكون MP4 وبحجم لا يتجاوز 10 ميجابايت.");
    }

    const bytes = Utilities.base64Decode(data);

    if (
      bytes.length < 12 ||
      bytes.length > maxBytes ||
      String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]) !== "ftyp"
    ) {
      throw new Error("محتوى الملف لا يطابق فيديو MP4 صالحًا أو يتجاوز الحد.");
    }

    created = album.createFile(Utilities.newBlob(bytes, mime, name));

    // التحقق من وجود الملف وصلاحيته بعد الحفظ.
    setPublicImage(created);

    const savedFile = DriveApp.getFileById(created.getId());

    if (
      !isFileInsideFolder(savedFile, album.getId()) ||
      String(savedFile.getMimeType()).toLowerCase() !== "video/mp4" ||
      savedFile.getSize() !== bytes.length ||
      savedFile.getSharingAccess() !== DriveApp.Access.ANYONE_WITH_LINK
    ) {
      throw new Error("لم يكتمل التحقق من حفظ الفيديو وصلاحية عرضه داخل الألبوم.");
    }

    // إنشاء إشعار بعد نجاح حفظ الفيديو والتحقق منه.
    publishNotificationSafely_({
      idempotencyKey: "album-video:" + savedFile.getId(),
      title: "فيديو جديد في معرض المدرسة",
      description: "تم نشر فيديو جديد ضمن ألبوم " +
        String(album.getName()).slice(0, 80) + ".",
      contentType: "video",
      target: {
        tabId: "alerts",
        albumId: album.getId(),
        mediaId: savedFile.getId()
      }
    });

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





/* =========================
   GET
========================= */


function doGet(e) {
  const p = (e && e.parameter) ? e.parameter : {};
  const action = p.action || "";

  // إشعارات الموقع — قراءة آخر الإشعارات
  if (action === "getNotifications") {
    try {
      return outputWithCallback(
        getNotifications(p.visitorId),
        p.callback
      );
    } catch (error) {
      return outputWithCallback({
        success: false,
        message: error.message || "تعذر تحميل الإشعارات."
      }, p.callback);
    }
  }

  // إشعارات الموقع — عدد الإشعارات غير المقروءة
  if (action === "getUnreadCount") {
    try {
      return outputWithCallback(
        getUnreadCount(p.visitorId),
        p.callback
      );
    } catch (error) {
      return outputWithCallback({
        success: false,
        message: error.message || "تعذر حساب الإشعارات غير المقروءة."
      }, p.callback);
    }
  }

  // روابط وخدمات إلكترونية هامة — قراءة الخدمات المنشورة للزوار
  if (action === "importantServices") {
    try {
      return outputWithCallback(
        getImportantServicesPublic_(),
        p.callback
      );
    } catch (error) {
      return outputWithCallback({
        success: false,
        message: error && error.message
          ? error.message
          : "تعذر تحميل الخدمات الإلكترونية."
      }, p.callback);
    }
  }

  // صور الخدمات المنشورة — تحميل الصورة من Drive عبر الخادم
  if (action === "importantServiceImage") {
    try {
      return outputWithCallback(
        getImportantServiceImageForPublic_(p.fileId),
        p.callback
      );
    } catch (error) {
      return outputWithCallback({
        success: false,
        message: error && error.message
          ? error.message
          : "تعذر تحميل صورة الخدمة."
      }, p.callback);
    }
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

  if (action === "examSchedules") {
    return outputWithCallback(
      getExamSchedulesForClient_(),
      p.callback
    );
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
    return outputWithCallback(
      { success: true, categories: getPhotoAlbumCategories() },
      p.callback
    );
  }

  // بيانات بطاقات الألبومات فقط
  if (action === "photoAlbums") {
    return outputWithCallback(
      { success: true, albums: getPhotoAlbums() },
      p.callback
    );
  }

  // محتويات ألبوم واحد فقط عند فتحه
  // قياس مستقل لقراءة الألبوم وتحويل JSON وإنشاء الاستجابة
  if (action === "photoAlbumContents") {
    const diagnosticStartedAt = Date.now();

    const diagnostic = {
      albumReadMs: 0,
      jsonStringifyMs: 0,
      responseBuildMs: 0,
      totalMs: 0,
      success: false,
      error: ""
    };

    try {
      // 1. قياس قراءة محتويات الألبوم
      let stageStartedAt = Date.now();
      let album;

      try {
        album = getPhotoAlbumContents(p.albumId);
      } finally {
        diagnostic.albumReadMs =
          Date.now() - stageStartedAt;
      }

      const responseData = {
        success: true,
        album: album
      };

      // 2. قياس تحويل البيانات إلى JSON
      stageStartedAt = Date.now();
      const result = JSON.stringify(responseData);

      diagnostic.jsonStringifyMs =
        Date.now() - stageStartedAt;

      // 3. قياس إنشاء استجابة JSONP أو JSON
      stageStartedAt = Date.now();

      let response;

      if (
        p.callback &&
        /^[a-zA-Z_$][\w.$]*$/.test(p.callback)
      ) {
        response = ContentService
          .createTextOutput(
            p.callback + "(" + result + ");"
          )
          .setMimeType(
            ContentService.MimeType.JAVASCRIPT
          );
      } else {
        response = ContentService
          .createTextOutput(result)
          .setMimeType(
            ContentService.MimeType.JSON
          );
      }

      diagnostic.responseBuildMs =
        Date.now() - stageStartedAt;

      diagnostic.success = true;

      return response;

    } catch (error) {
      diagnostic.error = String(
        error && error.message ? error.message : error
      );

      const responseData = {
        success: false,
        message: error && error.message
          ? error.message
          : "تعذر تحميل محتويات الألبوم."
      };

      // قياس تحويل استجابة الخطأ
      let stageStartedAt = Date.now();
      const result = JSON.stringify(responseData);

      diagnostic.jsonStringifyMs +=
        Date.now() - stageStartedAt;

      // قياس إنشاء استجابة الخطأ بنفس آلية JSONP السابقة
      stageStartedAt = Date.now();

      let response;

      if (
        p.callback &&
        /^[a-zA-Z_$][\w.$]*$/.test(p.callback)
      ) {
        response = ContentService
          .createTextOutput(
            p.callback + "(" + result + ");"
          )
          .setMimeType(
            ContentService.MimeType.JAVASCRIPT
          );
      } else {
        response = ContentService
          .createTextOutput(result)
          .setMimeType(
            ContentService.MimeType.JSON
          );
      }

      diagnostic.responseBuildMs +=
        Date.now() - stageStartedAt;

      return response;

    } finally {
      diagnostic.totalMs =
        Date.now() - diagnosticStartedAt;

      console.log(
        "PHOTO_ALBUM_RESPONSE_DIAGNOSTIC " +
        JSON.stringify(diagnostic)
      );
    }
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

    // إشعارات الموقع — تحديد إشعار كمقروء
    if (action === "markNotificationRead") {
      assertNotificationPostRequest_(p);
      return notificationPostMessage_(p, markNotificationRead(p));
    }

    // إشعارات الموقع — تحديد الكل كمقروء
    if (action === "markAllNotificationsRead") {
      assertNotificationPostRequest_(p);
      return notificationPostMessage_(p, markAllNotificationsRead(p));
    }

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

    // إدارة روابط وخدمات إلكترونية هامة
    if (action === "getImportantServicesAdmin") {
      return getImportantServicesAdmin_(p);
    }

    if (action === "saveImportantServices") {
      return saveImportantServices_(p);
    }

    if (action === "previewImportantService") {
      return previewImportantService_(p);
    }

    // رفع صورة تعريفية لخدمة إلكترونية
    if (action === "uploadImportantServiceImage") {
      return uploadImportantServiceImage_(p);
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

    // جداول امتحانات الصف الأول والثاني الثانوي
    if (action === "uploadExamScheduleImage") {
      return uploadExamScheduleImage(p);
    }

    if (action === "replaceExamScheduleImage") {
      return replaceExamScheduleImage(p);
    }

    if (action === "deleteExamScheduleImage") {
      return deleteExamScheduleImage(p);
    }

    if (action === "createPhotoAlbumCategory") {
      return createPhotoAlbumCategory(p);
    }

    if (action === "updatePhotoAlbumCategory") {
      return updatePhotoAlbumCategory(p);
    }

    if (action === "deletePhotoAlbumCategory") {
      return deletePhotoAlbumCategory(p);
    }

    if (action === "uploadPhotoAlbumVideo") {
      return uploadPhotoAlbumVideo(p);
    }

    if (action === "deletePhotoAlbumVideo") {
      return deletePhotoAlbumVideo(p);
    }

    if (action === "createPhotoAlbum") {
      return createPhotoAlbum(p);
    }

    if (action === "updatePhotoAlbum") {
      return updatePhotoAlbum(p);
    }

    if (action === "uploadPhotoAlbumImage") {
      return uploadPhotoAlbumImage(p);
    }

    // رفع ملف PDF إلى الألبوم
    if (action === "uploadPhotoAlbumPdf") {
      return uploadPhotoAlbumPdf(p);
    }

    // حذف ملف PDF من الألبوم
    if (action === "deletePhotoAlbumPdf") {
      return deletePhotoAlbumPdf(p);
    }

    // تعديل النص الإرشادي لملف PDF
    if (action === "updatePhotoAlbumPdfInstruction") {
      return updatePhotoAlbumPdfInstruction(p);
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

    // معالجة أخطاء الإشعارات
    if (
      action === "markNotificationRead" ||
      action === "markAllNotificationsRead"
    ) {
      return notificationPostMessage_(p, {
        success: false,
        message: error.message || "تعذر تحديث الإشعار."
      });
    }

    const message = error.message || "تعذر تنفيذ العملية";

    // معالجة أخطاء إدارة الخدمات الإلكترونية
    if (
      action === "getImportantServicesAdmin" ||
      action === "saveImportantServices" ||
      action === "previewImportantService" ||
      action === "uploadImportantServiceImage"
    ) {
      return importantServicesPostMessage_(p, {
        success: false,
        message: message
      });
    }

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

    // معالجة أخطاء عمليات الألبومات
    if ([
      "createPhotoAlbum",
      "updatePhotoAlbum",
      "uploadPhotoAlbumImage",
      "uploadPhotoAlbumVideo",
      "uploadPhotoAlbumPdf",
      "deletePhotoAlbumPdf",
      "updatePhotoAlbumPdfInstruction",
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

    // إعادة نتيجة أخطاء عمليات جداول الامتحانات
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

    // تحرير القفل قبل إنشاء الإشعار؛ لأن مخزن الإشعارات
    // يستخدم ScriptLock نفسه.
    if (lockAcquired) {
      lock.releaseLock();
      lockAcquired = false;
    }

    // إنشاء إشعار بعد نجاح حفظ الصورة وضبط صلاحية عرضها.
    publishNotificationSafely_({
      idempotencyKey: "gallery-image:" + file.getId(),
      title: "صورة جديدة في معرض الأنشطة",
      description: "تم نشر صورة جديدة في معرض أنشطة المدرسة.",
      contentType: "image",
      target: {
        tabId: "tablet",
        mediaId: file.getId(),
        elementId: "tablet-gallery-image-" + file.getId()
      }
    });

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

    // تحرير القفل قبل إنشاء الإشعار لأن مخزن الإشعارات يستخدم ScriptLock نفسه.
    if (lockAcquired) {
      lock.releaseLock();
      lockAcquired = false;
    }

    // إنشاء إشعار بعد نجاح رفع القائمة وحفظها.
    publishNotificationSafely_({
      idempotencyKey: "class-schedule:" + newFile.getId(),
      title: "قائمة فصل دراسي جديدة",
      description: "تم نشر قائمة الفصل " + className + ".",
      contentType: "schedule",
      target: {
        tabId: "schedules",
        className: className,
        elementId: "schedule-card-" + className.replace("/", "-")
      }
    });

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
    String(info.email || "").trim().toLowerCase() !== getAllowedDeveloperEmail_() ||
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
    "quick-schedules-link", "quick-exam-schedules-link",
    "quick-gallery-link",
    "quick-student-queries-link",
    "quick-important-services-link",
    "quick-leaders-link",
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
    "footer-school-address",
    "footer-working-hours",
    "footer-school-address-label",
    "footer-working-hours-label",
    // Exam schedules
    "exam-schedules-tab-title",
    "exam-schedules-title",
    "exam-first-grade-title",
    "exam-second-grade-title",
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
    "principal-signature",

    // عناوين إعدادات الخدمات الإلكترونية
    "important-services-admin-heading-label",
    "important-services-admin-intro-label",
    "important-services-admin-links-tab-label",
    "important-services-admin-forms-tab-label",
    "important-services-admin-save-label",
    "important-services-admin-reload-label"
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

  // الاحتفاظ بالنصوص التي تغيرت فعلًا فقط لاستخدامها في الإشعار.
  let actuallyChangedPageItems = [];
  let notificationResult = null;

  try {
    // نقرأ أحدث نسخة من GitHub بعد الحصول على القفل.
    // ويُستخدم SHA في طلب PUT لمنع الكتابة فوق تعديل خارجي متزامن.
    const current = readProductionPageChangesFromGitHub_();

    if (!current.exists || !current.sha) {
      throw new Error(
        "تعذر تأكيد النسخة الحالية من ملف GitHub؛ أوقفنا الحفظ دون إنشاء ملف جديد."
      );
    }

    // تحديد النصوص التي تغيرت فعلًا مقارنة بالنسخة الحالية في GitHub.
    const previousTextById = new Map(
      current.payload.changes.map(function(item) {
        return [item.id, item.text];
      })
    );

    actuallyChangedPageItems = cleanChanges.filter(function(item) {
      return previousTextById.get(item.id) !== item.text;
    });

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

    // إنشاء إشعار فقط عند وجود نصوص تغيرت فعلًا.
    if (actuallyChangedPageItems.length) {
      const firstChanged = actuallyChangedPageItems[0];

      // تحديد القسم الذي ينتمي إليه أول نص تغيّر فعليًا.
      let pageTabIds = {};

      try {
        const parsedPageTabIds = JSON.parse(
          String(p.pageTabIds || "{}")
        );

        if (
          parsedPageTabIds &&
          typeof parsedPageTabIds === "object" &&
          !Array.isArray(parsedPageTabIds)
        ) {
          pageTabIds = parsedPageTabIds;
        }
      } catch (ignored) {}

      // إذا شملت عملية الحفظ قسم «عن المدرسة»، اربط الإشعار بأول حقل تغيّر فيه.
      const aboutSchoolChangedItem = actuallyChangedPageItems.find(function(item) {
        return String(pageTabIds[item.id] || "") === "about-school";
      });
      const notificationItem = aboutSchoolChangedItem || firstChanged;
      const notificationTabId = String(
        pageTabIds[notificationItem.id] || p.pageTabId || "home"
      );

      const pageChangeFingerprint = Utilities.base64EncodeWebSafe(
        Utilities.computeDigest(
          Utilities.DigestAlgorithm.SHA_256,
          String(p.nonce || "") + "|" +
          actuallyChangedPageItems.map(function(item) {
            return item.id + "|" + item.text;
          }).join("\n"),
          Utilities.Charset.UTF_8
        )
      ).replace(/=+$/g, "");

      // حرر القفل قبل الكتابة في مخزن الإشعارات لأنه يستخدم ScriptLock نفسه.
      if (lock.hasLock()) lock.releaseLock();

      notificationResult = publishNotificationSafely_({
        idempotencyKey: "page-text-update:" + pageChangeFingerprint,
        title: notificationTabId === "about-school"
          ? "تحديث جديد في قسم عن المدرسة"
          : "تحديث جديد في محتوى الموقع",
        description: notificationTabId === "about-school"
          ? "تم تحديث محتوى قسم عن المدرسة. اضغط لعرض التحديث."
          : actuallyChangedPageItems.length === 1
            ? "تم نشر تحديث جديد في أحد أقسام موقع المدرسة."
            : "تم نشر تحديثات جديدة في " +
              actuallyChangedPageItems.length +
              " مواضع من موقع المدرسة.",
        contentType: "announcement",
        target: {
          tabId: notificationTabId,
          pageEditId: notificationItem.id
        }
      });
    }

    return pageChangesPostMessage(p, {
      success: true,
      environment: "PRODUCTION",
      githubSaved: true,
      githubVerified: true,
      notificationCreated: notificationResult ? notificationResult.success === true : null,
      notificationError: notificationResult && notificationResult.success !== true
        ? String(notificationResult.error || "تعذر إنشاء إشعار للزوار.").slice(0, 240)
        : "",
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
    if (lock.hasLock()) lock.releaseLock();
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
  const savedRecoveryEmail = getRecoveryEmail_();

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
        to: getRecoveryEmail_(),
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

    const allowedDeveloperEmail = getAllowedDeveloperEmail_();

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
  const props = PropertiesService.getScriptProperties();
  const idKey = "PHOTO_ALBUMS_ROOT_FOLDER_ID";
  const auditKey = "PHOTO_ALBUMS_ROOT_LAST_AUDIT";
  const auditInterval = 6 * 60 * 60 * 1000;

  let rootFolder = null;
  const savedId = props.getProperty(idKey);

  // الوصول المباشر للمجلد المحفوظ بدل البحث بالاسم كل مرة.
  if (savedId) {
    try {
      rootFolder = DriveApp.getFolderById(savedId);

      if (
        rootFolder.isTrashed() ||
        rootFolder.getName() !== PHOTO_ALBUMS_FOLDER_NAME
      ) {
        rootFolder = null;
      }
    } catch (error) {
      rootFolder = null;
    }
  }

  // إذا لم يوجد معرّف صالح، نبحث بالاسم ونتحقق من عدم التكرار.
  if (!rootFolder) {
    const folders = DriveApp.getFoldersByName(
      PHOTO_ALBUMS_FOLDER_NAME
    );

    if (!folders.hasNext()) {
      throw new Error(
        "مجلد ألبومات الصور غير موجود في Google Drive: " +
        PHOTO_ALBUMS_FOLDER_NAME
      );
    }

    rootFolder = folders.next();

    if (folders.hasNext()) {
      throw new Error(
        "يوجد أكثر من مجلد باسم ألبومات الصور في Google Drive. " +
        "يرجى مراجعة المجلدات المكررة."
      );
    }

    props.setProperty(idKey, rootFolder.getId());
    props.setProperty(auditKey, String(Date.now()));

    return rootFolder;
  }

  // فحص دوري للتأكد من عدم ظهور مجلد مكرر بالاسم نفسه.
  const lastAudit = Number(
    props.getProperty(auditKey) || 0
  );

  if (!lastAudit || Date.now() - lastAudit >= auditInterval) {
    const folders = DriveApp.getFoldersByName(
      PHOTO_ALBUMS_FOLDER_NAME
    );

    if (!folders.hasNext()) {
      throw new Error(
        "مجلد ألبومات الصور غير موجود في Google Drive."
      );
    }

    const foundFolder = folders.next();

    if (
      folders.hasNext() ||
      foundFolder.getId() !== rootFolder.getId()
    ) {
      throw new Error(
        "تم اكتشاف مجلد مكرر أو تغير المجلد الرئيسي للمعرض. " +
        "يرجى مراجعة مجلدات Google Drive."
      );
    }

    props.setProperty(auditKey, String(Date.now()));
  }

  return rootFolder;
}



/**
 * الوصول إلى مجلد ألبوم محدد باستخدام معرفه في Google Drive.
 */




function getPhotoAlbumFolder(albumId) {
  const startedAt = Date.now();

  const timings = {
    getFolderById: 0,
    isTrashed: 0,
    getRootFolder: 0,
    getParents: 0,
    parentLookup: 0,
    categoryValidation: 0,
    total: 0
  };

  const diagnostic = {
    albumId: String(albumId || "").trim(),
    albumType: "unknown",
    parentId: "",
    parentTrashed: null,
    parentCheckExecuted: false,
    parentInsideRoot: null,
    categoryMetadataRead: false,
    categoryMetadataFound: null,
    success: false,
    error: ""
  };

  try {
    const id = String(albumId || "").trim();

    if (!id || id.length > 200) {
      throw new Error("معرّف الألبوم غير صالح.");
    }

    let stage = Date.now();
    let albumFolder;

    try {
      albumFolder = DriveApp.getFolderById(id);
    } catch (error) {
      throw new Error("تعذر العثور على مجلد الألبوم المحدد.");
    }

    timings.getFolderById = Date.now() - stage;

    stage = Date.now();

    if (albumFolder.isTrashed()) {
      throw new Error("مجلد الألبوم موجود في سلة المهملات.");
    }

    timings.isTrashed = Date.now() - stage;

    const props = PropertiesService.getScriptProperties();
    const idKey = "PHOTO_ALBUMS_ROOT_FOLDER_ID";
    const auditKey = "PHOTO_ALBUMS_ROOT_LAST_AUDIT";
    const auditInterval = 6 * 60 * 60 * 1000;

    let rootId = props.getProperty(idKey);
    const lastAudit = Number(props.getProperty(auditKey) || 0);

    const needsFullAudit =
      !rootId ||
      !lastAudit ||
      Date.now() - lastAudit >= auditInterval;

    if (needsFullAudit) {
      stage = Date.now();

      const root = getPhotoAlbumsFolder();
      rootId = root.getId();

      timings.getRootFolder = Date.now() - stage;

      props.setProperty(idKey, rootId);
      props.setProperty(auditKey, String(Date.now()));
    }

    if (!rootId) {
      throw new Error("تعذر تحديد المجلد الرئيسي للمعرض.");
    }

    stage = Date.now();

    const parents = albumFolder.getParents();

    timings.getParents = Date.now() - stage;

    stage = Date.now();

    if (!parents.hasNext()) {
      throw new Error("مجلد الألبوم لا يتبع معرض الصور.");
    }

    const parent = parents.next();
    const parentId = parent.getId();

    diagnostic.parentId = parentId;

    timings.parentLookup = Date.now() - stage;

    stage = Date.now();

    const isLegacyAlbum = parentId === rootId;
    let isCategorizedAlbum = false;

    if (isLegacyAlbum) {
      diagnostic.albumType = "legacy";
    } else {
      diagnostic.albumType = "categorized";

      diagnostic.parentCheckExecuted = true;
      diagnostic.parentTrashed = parent.isTrashed();

      if (!diagnostic.parentTrashed) {
        const insideRoot = isFolderInsideFolder(
          parent,
          rootId
        );

        diagnostic.parentInsideRoot = insideRoot;

        if (insideRoot) {
          diagnostic.categoryMetadataRead = true;

          isCategorizedAlbum =
            !!getPhotoAlbumCategoryMetadata_(parent);

          diagnostic.categoryMetadataFound =
            isCategorizedAlbum;
        }
      }
    }

    timings.categoryValidation = Date.now() - stage;

    if (!isLegacyAlbum && !isCategorizedAlbum) {
      throw new Error(
        "مجلد الألبوم لا يتبع معرض الصور أو أحد تصنيفاته."
      );
    }

    diagnostic.success = true;

    return albumFolder;

  } catch (error) {
    diagnostic.error = String(
      error && error.message ? error.message : error
    );

    throw error;

  } finally {
    timings.total = Date.now() - startedAt;

    console.log(
      "PHOTO_ALBUM_FOLDER_VALIDATION " +
      JSON.stringify(timings)
    );

    console.log(
      "PHOTO_ALBUM_VALIDATION_DIAGNOSTIC " +
      JSON.stringify(diagnostic)
    );
  }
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

/* =========================================================
   IMPORTANT SERVICES — PUBLIC WEBSITE PREVIEW
   ========================================================= */


function importantServicePreviewHost_(url) {
  var match = String(url || "").match(/^https:\/\/([^\/?#]+)/i);

  if (!match) {
    throw new Error("رابط المعاينة غير صالح.");
  }

  var authority = match[1].toLowerCase();
  var hostMatch = authority.match(/^([a-z0-9.-]+)(?::443)?$/i);

  if (!hostMatch) {
    throw new Error("اسم نطاق الموقع غير صالح.");
  }

  var host = hostMatch[1];

  // رفض عناوين IP المباشرة والأسماء الرقمية.
  if (/^\d+(?:\.\d+){3}$/.test(host) || /^\d+$/.test(host)) {
    throw new Error("لا يمكن معاينة عناوين IP مباشرة.");
  }

  // رفض أسماء النطاقات المحلية أو المحجوزة.
  var blockedSuffixes = [
    ".localhost",
    ".local",
    ".internal",
    ".home.arpa",
    ".test",
    ".example",
    ".invalid",
    ".onion",
    ".lan",
    ".corp"
  ];

  if (
    host === "localhost" ||
    host.indexOf(".") < 0 ||
    host.charAt(host.length - 1) === "." ||
    blockedSuffixes.some(function(suffix) {
      return host === suffix.substring(1) ||
        host.slice(-suffix.length) === suffix;
    })
  ) {
    throw new Error("لا يمكن معاينة نطاق محلي أو محجوز.");
  }

  return host;
}


function importantServiceIsPublicIPv4_(ip) {
  var p = String(ip || "").split(".");
  if (p.length !== 4) return false;

  var n = p.map(Number);
  if (n.some(function(x) {
    return !Number.isInteger(x) || x < 0 || x > 255;
  })) return false;

  var a = n[0], b = n[1], c = n[2];

  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && (b === 168 || (b === 0 && c === 0) ||
      (b === 0 && c === 2) || (b === 88 && c === 99) ||
      (b === 168))) return false;
  if (a === 198 && (b === 18 || b === 19 ||
      (b === 51 && c === 100))) return false;
  if (a === 203 && b === 0 && c === 113) return false;

  return true;
}


function importantServiceIsPublicIPv6_(ip) {
  var value = String(ip || "").toLowerCase().trim();

  if (!value || value.indexOf(":") < 0 || value.indexOf(".") >= 0) {
    return false;
  }

  // لا نقبل أكثر من علامة اختصار واحدة.
  var doubleColon = value.indexOf("::");
  if (doubleColon !== value.lastIndexOf("::")) {
    return false;
  }

  var groups;

  if (doubleColon >= 0) {
    var halves = value.split("::");
    var left = halves[0] ? halves[0].split(":") : [];
    var right = halves[1] ? halves[1].split(":") : [];

    var missing = 8 - left.length - right.length;
    if (missing < 1) return false;

    groups = left.concat(
      Array(missing).fill("0"),
      right
    );
  } else {
    groups = value.split(":");
    if (groups.length !== 8) return false;
  }

  if (groups.length !== 8) return false;

  for (var i = 0; i < groups.length; i++) {
    if (!/^[0-9a-f]{1,4}$/.test(groups[i])) return false;
  }

  var first = parseInt(groups[0], 16);
  var second = parseInt(groups[1], 16);

  // السماح فقط بنطاق Global Unicast 2000::/3.
  if (first < 0x2000 || first > 0x3fff) return false;

  // استبعاد نطاقات خاصة ومحجوزة.
  if (first === 0x2000) return false;
  if (first === 0x2001 && second <= 0x01ff) return false;
  if (first === 0x2002) return false;
  if (first === 0x3fff && second <= 0x0fff) return false;

  return true;
}


function importantServiceAssertPublicHost_(url) {
  var host = importantServicePreviewHost_(url);

  var aResult = queryEmailDomainDns_(host, "A");
  var aaaaResult = queryEmailDomainDns_(host, "AAAA");

  if (!aResult || !aaaaResult ||
      aResult.Status !== 0 || aaaaResult.Status !== 0) {
    throw new Error("تعذر التحقق من عنوان الموقع عبر DNS.");
  }

  var answers = []
    .concat(Array.isArray(aResult.Answer) ? aResult.Answer : [])
    .concat(Array.isArray(aaaaResult.Answer) ? aaaaResult.Answer : []);

  var addresses = answers.filter(function(record) {
    return Number(record.type) === 1 || Number(record.type) === 28;
  });

  if (!addresses.length) {
    throw new Error("لم يتم العثور على عنوان عام صالح للموقع.");
  }

  addresses.forEach(function(record) {
    var ip = String(record.data || "").trim();
    var valid = Number(record.type) === 1
      ? importantServiceIsPublicIPv4_(ip)
      : importantServiceIsPublicIPv6_(ip);

    if (!valid) {
      throw new Error("تم رفض الموقع لأن عنوانه لا يبدو عنوانًا عامًا آمنًا.");
    }
  });

  return host;
}

function importantServiceResolveRedirect_(baseUrl, location) {
  var target = String(location || "").trim();

  if (!target || /[\u0000-\u0020\\]/.test(target)) {
    throw new Error("عنوان التحويل من الموقع غير صالح.");
  }

  if (/^https:\/\//i.test(target)) return target;
  if (/^\/\//.test(target)) return "https:" + target;

  var base = String(baseUrl).match(
    /^(https:\/\/[^\/?#]+)(\/[^?#]*)?(\?[^#]*)?(?:#.*)?$/i
  );

  if (!base) throw new Error("تعذر تحليل عنوان التحويل.");

  var origin = base[1];
  var path = base[2] || "/";

  if (target.charAt(0) === "#") {
    return origin + path + (base[3] || "") + target;
  }
  if (target.charAt(0) === "?") {
    return origin + path + target;
  }
  if (target.charAt(0) === "/") {
    return origin + target;
  }

  var directory = path.substring(0, path.lastIndexOf("/") + 1);
  var combined = directory + target;
  var suffixIndex = combined.search(/[?#]/);
  var suffix = suffixIndex >= 0 ? combined.substring(suffixIndex) : "";
  var pathname = suffixIndex >= 0 ? combined.substring(0, suffixIndex) : combined;

  var segments = [];
  pathname.split("/").forEach(function(part) {
    if (!part || part === ".") return;
    if (part === "..") segments.pop();
    else segments.push(part);
  });

  return origin + "/" + segments.join("/") + suffix;
}

function importantServiceDecodeHtml_(value) {
  return String(value || "")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, function(all, code) {
      var n = Number(code);
      return n > 0 && n <= 65535 ? String.fromCharCode(n) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, function(all, code) {
      var n = parseInt(code, 16);
      return n > 0 && n <= 65535 ? String.fromCharCode(n) : "";
    })
    .replace(/\s+/g, " ")
    .trim();
}

function importantServiceExtractAttributes_(tag) {
  var attrs = {};
  var pattern = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
  var match;

  while ((match = pattern.exec(tag)) !== null) {
    attrs[String(match[1]).toLowerCase()] =
      match[2] !== undefined ? match[2] :
      match[3] !== undefined ? match[3] : match[4];
  }
  return attrs;
}

function importantServiceResolveImageUrl_(imageUrl, pageUrl) {
  var raw = String(imageUrl || "").trim();
  if (!raw) return "";

  try {
    var resolved = importantServiceResolveRedirect_(pageUrl, raw);
    resolved = validateImportantServicesUrl_(resolved, false);
    importantServiceAssertPublicHost_(resolved);
    return resolved.slice(0, 1000);
  } catch (error) {
    // لا نفشل المعاينة كلها إذا كانت صورة الموقع غير صالحة.
    return "";
  }
}

function importantServiceExtractPreview_(html, pageUrl) {
  var result = {
    title: "",
    description: "",
    image: ""
  };

  var metaTags = String(html || "").match(/<meta\b[^>]*>/gi) || [];
  var values = {};

  metaTags.forEach(function(tag) {
    var attrs = importantServiceExtractAttributes_(tag);
    var key = String(attrs.property || attrs.name || attrs.itemprop || "")
      .toLowerCase();
    var content = importantServiceDecodeHtml_(attrs.content || "");

    if (key && content && !values[key]) values[key] = content;
  });

  result.title =
    values["og:title"] ||
    values["twitter:title"] ||
    "";

  result.description =
    values["og:description"] ||
    values["twitter:description"] ||
    values["description"] ||
    "";

  var image =
    values["og:image"] ||
    values["og:image:secure_url"] ||
    values["twitter:image"] ||
    "";

  if (!result.title) {
    var titleMatch = String(html || "").match(
      /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i
    );
    if (titleMatch) {
      result.title = importantServiceDecodeHtml_(
        titleMatch[1].replace(/<[^>]*>/g, " ")
      );
    }
  }

  result.image = importantServiceResolveImageUrl_(image, pageUrl);
  result.title = String(result.title || "").slice(0, 240);
  result.description = String(result.description || "").slice(0, 500);

  return result;
}

function previewImportantService_(p) {
  p = p || {};

  try {
    // نفس حماية الإدارة والجلسة المستخدمة في حفظ الخدمات.
    validateImportantServicesAdminRequest_(p);

    // الواجهة الحالية ترسل الرابط داخل settings كـ JSON.
    var raw = String(p.settings || "");
    if (!raw || raw.length > 3000) {
      throw new Error("بيانات رابط المعاينة غير صالحة.");
    }

    var requestData;
    try {
      requestData = JSON.parse(raw);
    } catch (error) {
      throw new Error("تعذر قراءة رابط المعاينة.");
    }

    var url = validateImportantServicesUrl_(
      requestData && requestData.url,
      false
    );

    if (!url) throw new Error("أدخل رابط الموقع أولًا.");

    var currentUrl = url;
    var response = null;
    var maxRedirects = 4;

    for (var i = 0; i <= maxRedirects; i++) {
      // فحص DNS لكل عنوان قبل طلبه.
      importantServiceAssertPublicHost_(currentUrl);

      response = UrlFetchApp.fetch(currentUrl, {
        method: "get",
        followRedirects: false,
        muteHttpExceptions: true,
        validateHttpsCertificates: true,
        timeoutSeconds: 12,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; SchoolLinkPreview/1.0)",
          "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
          "Accept-Language": "ar,en;q=0.8"
        }
      });

      var status = response.getResponseCode();

      if ([301, 302, 303, 307, 308].indexOf(status) >= 0) {
        if (i === maxRedirects) {
          throw new Error("تجاوز الموقع الحد المسموح للتحويلات.");
        }

        var headers = response.getAllHeaders();
        var location = "";

        Object.keys(headers || {}).some(function(key) {
          if (String(key).toLowerCase() === "location") {
            var value = headers[key];
            location = Array.isArray(value) ? value[0] : value;
            return true;
          }
          return false;
        });

        currentUrl = validateImportantServicesUrl_(
          importantServiceResolveRedirect_(currentUrl, location),
          false
        );
        continue;
      }

      if (status < 200 || status >= 300) {
        throw new Error("الموقع لم يسمح بجلب المعاينة (HTTP " + status + ").");
      }

      break;
    }

    var responseHeaders = response.getAllHeaders() || {};
    var contentType = "";

    Object.keys(responseHeaders).some(function(key) {
      if (String(key).toLowerCase() === "content-type") {
        contentType = String(responseHeaders[key] || "").toLowerCase();
        return true;
      }
      return false;
    });

    if (contentType &&
        contentType.indexOf("text/html") < 0 &&
        contentType.indexOf("application/xhtml+xml") < 0) {
      throw new Error("الموقع لا يعرض صفحة HTML قابلة للمعاينة.");
    }

    var contentLength = 0;
    Object.keys(responseHeaders).some(function(key) {
      if (String(key).toLowerCase() === "content-length") {
        contentLength = Number(responseHeaders[key]) || 0;
        return true;
      }
      return false;
    });

    if (contentLength > 1024 * 1024) {
      throw new Error("صفحة الموقع أكبر من الحد المسموح للمعاينة.");
    }

    var html = response.getContentText("UTF-8");
    html = String(html || "").slice(0, 512 * 1024);

    var preview = importantServiceExtractPreview_(html, currentUrl);
    var hasData = !!(preview.title || preview.description || preview.image);

    return importantServicesPostMessage_(p, {
      success: true,
      preview: hasData ? preview : null,
      message: hasData
        ? "تم جلب معاينة الموقع."
        : "لم يوفر الموقع بيانات معاينة قابلة للقراءة؛ يمكنك حفظ الرابط كرابط عادي."
    });

  } catch (error) {
    return importantServicesPostMessage_(p, {
      success: false,
      message: error && error.message
        ? error.message
        : "تعذر جلب معاينة الموقع."
    });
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

/* =====================================================
   إدارة جداول الامتحانات عبر Google Drive
   الصف الأول والصف الثاني الثانوي
===================================================== */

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


/* الوصول إلى مجلد الصف المحدد */
function getExamScheduleGradeFolder_(grade) {
  const key = String(grade || "").trim();
  const config = EXAM_SCHEDULE_GRADE_FOLDERS_[key];

  if (!config) {
    throw new Error("الصف المحدد غير مسموح به.");
  }

  let folder;

  try {
    folder = DriveApp.getFolderById(config.id);
  } catch (error) {
    throw new Error(
      "تعذر الوصول إلى مجلد " + config.name +
      ". راجع معرّف المجلد وصلاحيات حساب Apps Script."
    );
  }

  if (folder.isTrashed() || folder.getName() !== config.name) {
    throw new Error(
      "مجلد الصف المحدد غير صالح أو تم نقله إلى سلة المهملات."
    );
  }

  return folder;
}


/* قراءة صورة الجدول الخاصة بكل صف */
function getExamScheduleImagesForGrade_(grade) {
  const folder = getExamScheduleGradeFolder_(grade);
  const files = folder.getFiles();
  const images = [];

  while (files.hasNext()) {
    const file = files.next();
    const mimeType = String(file.getMimeType() || "").toLowerCase();

    if (file.isTrashed() || !isImageMimeType(mimeType)) {
      continue;
    }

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

  // صورة واحدة فقط لكل صف.
  return images.slice(0, 1);
}


/* تجهيز جداول الامتحانات للعرض داخل الموقع */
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
      schedules: {
        first: [],
        second: []
      },
      message: error && error.message
        ? error.message
        : "تعذر قراءة جداول الامتحانات."
    };
  }
}


/* التحقق من مصدر الطلب */
function assertExamScheduleOrigin_(p) {
  const origin = String(p && p.origin || "");

  if (!ALLOWED_PAGE_ORIGINS.includes(origin)) {
    throw new Error("مصدر الطلب غير مسموح.");
  }
}


/* إرسال نتيجة العملية إلى واجهة الإدارة */
function examSchedulePostMessage_(p, result) {
  p = p || {};

  const requestedOrigin = String(p.origin || "");

  const allowedOrigin = ALLOWED_PAGE_ORIGINS.includes(requestedOrigin)
    ? requestedOrigin
    : "";

  if (!allowedOrigin) {
    return jsonOutput({
      success: false,
      message: "مصدر الطلب غير مسموح."
    });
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


/* التأكد من أن الملف صورة داخل مجلد الصف الصحيح */
function isExamScheduleFile_(file, folder) {
  return !!file &&
    !file.isTrashed() &&
    isFileInsideFolder(file, folder.getId()) &&
    isImageMimeType(
      String(file.getMimeType() || "").toLowerCase()
    );
}


/* تنظيف الصور القديمة والإبقاء على الصورة المحددة */
function cleanupExamScheduleImages_(folder, keepFileId) {
  const files = folder.getFiles();
  let failed = 0;

  while (files.hasNext()) {
    const file = files.next();

    if (
      file.isTrashed() ||
      file.getId() === String(keepFileId || "")
    ) {
      continue;
    }

    if (!isImageMimeType(
      String(file.getMimeType() || "").toLowerCase()
    )) {
      continue;
    }

    try {
      file.setTrashed(true);

      if (!file.isTrashed()) {
        failed++;
      }

    } catch (error) {
      failed++;

      console.error(
        "تعذر نقل صورة جدول قديمة إلى المهملات: " +
        error.message
      );
    }
  }

  return failed;
}


/* رفع صورة جدول جديدة */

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

    const fileName = getSafeFileName(
      p.fileName || "exam-schedule"
    );

    const mimeType = String(p.mimeType || "").toLowerCase();
    const data = String(p.data || "");

    if (!data) {
      throw new Error("لم يتم إرسال صورة الجدول.");
    }

    const bytes = decodeImageData(data, mimeType);
    const blob = Utilities.newBlob(bytes, mimeType, fileName);

    createdFile = folder.createFile(blob);

    setPublicImage(createdFile);

    const saved = DriveApp.getFileById(createdFile.getId());

    if (
      !isExamScheduleFile_(saved, folder) ||
      saved.getSize() !== bytes.length ||
      saved.getSharingAccess() !== DriveApp.Access.ANYONE_WITH_LINK
    ) {
      throw new Error(
        "لم يكتمل التحقق من حفظ صورة الجدول وصلاحية عرضها."
      );
    }

    const cleanupFailures = cleanupExamScheduleImages_(
      folder,
      saved.getId()
    );

    // إنشاء الإشعار بعد نجاح حفظ الصورة والتحقق منها.
    publishNotificationSafely_({
      idempotencyKey: "exam-schedule:" + saved.getId(),
      title: "جدول امتحانات جديد",
      description: "تم نشر جدول امتحانات جديد للصف " + grade + ".",
      contentType: "exam",
      target: {
        tabId: "exam-schedules",
        grade: grade,
        elementId: grade === "second"
          ? "exam-second-grade-images"
          : "exam-first-grade-images"
      }
    });

    return examSchedulePostMessage_(p, {
      success: true,

      message: cleanupFailures
        ? "تم رفع الجدول، لكن تعذر تنظيف بعض الصور القديمة."
        : "تم رفع جدول الامتحانات بنجاح.",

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
      try {
        createdFile.setTrashed(true);
      } catch (cleanupError) {
        console.error(
          "تعذر تنظيف ملف الجدول بعد فشل التحقق: " +
          cleanupError.message
        );
      }
    }

    return examSchedulePostMessage_(p, {
      success: false,
      message: error && error.message
        ? error.message
        : "تعذر رفع جدول الامتحانات."
    });
  }
}


/* استبدال صورة الجدول القديمة بصورة جديدة */
function replaceExamScheduleImage(p) {
  p = p || {};
  let newFile = null;

  try {
    assertExamScheduleOrigin_(p);

    if (!isPhotoAlbumAdminAuthorized(p)) {
      throw new Error("غير مصرح لك باستبدال جداول الامتحانات.");
    }

    const grade = String(p.grade || "").trim();

    const oldFileId = String(
      p.imageId || p.fileId || ""
    ).trim();

    if (!oldFileId) {
      throw new Error(
        "لم يتم تحديد صورة الجدول المراد استبدالها."
      );
    }

    const folder = getExamScheduleGradeFolder_(grade);
    const oldFile = DriveApp.getFileById(oldFileId);

    if (!isExamScheduleFile_(oldFile, folder)) {
      throw new Error(
        "الصورة القديمة ليست صورة صالحة داخل مجلد الصف المحدد."
      );
    }

    const fileName = getSafeFileName(
      p.fileName || "exam-schedule"
    );

    const mimeType = String(p.mimeType || "").toLowerCase();
    const data = String(p.data || "");

    if (!data) {
      throw new Error("لم يتم إرسال صورة الجدول الجديدة.");
    }

    const bytes = decodeImageData(data, mimeType);

    newFile = folder.createFile(
      Utilities.newBlob(bytes, mimeType, fileName)
    );

    setPublicImage(newFile);

    const saved = DriveApp.getFileById(newFile.getId());

    if (
      !isExamScheduleFile_(saved, folder) ||
      saved.getSize() !== bytes.length ||
      saved.getSharingAccess() !== DriveApp.Access.ANYONE_WITH_LINK
    ) {
      throw new Error(
        "لم يكتمل التحقق من صورة الجدول الجديدة."
      );
    }

    // حذف الصورة القديمة بعد التأكد من نجاح الصورة الجديدة.
    oldFile.setTrashed(true);

    if (!oldFile.isTrashed()) {
      throw new Error(
        "تم حفظ الصورة الجديدة، لكن تعذر تأكيد حذف الصورة القديمة. راجع القائمة قبل إعادة المحاولة."
      );
    }

    const cleanupFailures = cleanupExamScheduleImages_(
      folder,
      saved.getId()
    );

    return examSchedulePostMessage_(p, {
      success: true,

      message: cleanupFailures
        ? "تم استبدال الجدول، لكن تعذر تنظيف بعض الصور القديمة."
        : "تم استبدال جدول الامتحانات بنجاح.",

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
    if (newFile) {
      try {
        const oldId = String(
          p.imageId || p.fileId || ""
        ).trim();

        const oldStillExists =
          oldId && !DriveApp.getFileById(oldId).isTrashed();

        if (oldStillExists) {
          newFile.setTrashed(true);
        }

      } catch (cleanupError) {
        console.error(
          "تعذر تنظيف صورة الجدول الجديدة بعد فشل الاستبدال: " +
          cleanupError.message
        );
      }
    }

    return examSchedulePostMessage_(p, {
      success: false,
      message: error && error.message
        ? error.message
        : "تعذر استبدال جدول الامتحانات."
    });
  }
}


/* حذف صورة جدول الصف */
function deleteExamScheduleImage(p) {
  p = p || {};

  try {
    assertExamScheduleOrigin_(p);

    if (!isPhotoAlbumAdminAuthorized(p)) {
      throw new Error("غير مصرح لك بحذف جداول الامتحانات.");
    }

    const grade = String(p.grade || "").trim();

    const fileId = String(
      p.imageId || p.fileId || ""
    ).trim();

    if (!fileId) {
      throw new Error(
        "لم يتم تحديد صورة الجدول المراد حذفها."
      );
    }

    const folder = getExamScheduleGradeFolder_(grade);
    const file = DriveApp.getFileById(fileId);

    if (!isExamScheduleFile_(file, folder)) {
      throw new Error(
        "الصورة المحددة لا تتبع مجلد الصف المختار."
      );
    }

    const cleanupFailures = cleanupExamScheduleImages_(
      folder,
      ""
    );

    if (cleanupFailures) {
      throw new Error(
        "تعذر حذف كل صور الجدول. راجع مجلد الصف وحاول مرة أخرى."
      );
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
      message: error && error.message
        ? error.message
        : "تعذر حذف جدول الامتحانات."
    });
  }
}


function diagnoseExamScheduleFolders() {
  var folders = {
    first: {
      id: "1cHJ7p2mVTJBWDlqEcBlKXxYjypO8J6no",
      expectedName: "جدول امتحانات الصف الأول الثانوي"
    },
    second: {
      id: "1hf796yeindiWagBDwX7exz8xqewrDQgs",
      expectedName: "جدول امتحانات الصف الثاني الثانوي"
    }
  };

  var results = {};

  Object.keys(folders).forEach(function (grade) {
    var config = folders[grade];

    try {
      var folder = DriveApp.getFolderById(config.id);
      var actualName = folder.getName();

      results[grade] = {
        accessible: true,
        idMatches: folder.getId() === config.id,
        actualName: actualName,
        expectedName: config.expectedName,
        nameMatches: actualName === config.expectedName,
        isTrashed: folder.isTrashed()
      };

    } catch (error) {
      results[grade] = {
        accessible: false,
        error: String(error)
      };
    }
  });

  Logger.log(JSON.stringify(results, null, 2));
  return results;
}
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

function importantServicesDefaults_() {
  return {
    title: "الروابط والخدمات الإلكترونية الهامة",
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

  // تحليل الرابط دون استخدام URL أو URLSearchParams
  // لأنهما غير متاحين في Apps Script V8.
  var match = url.match(/^https:\/\/([^\/?#]+)(\/[^?#]*)?(\?[^#]*)?(#.*)?$/i);

  if (!match) {
    throw new Error("أحد روابط الخدمات غير صالح؛ يجب استخدام HTTPS.");
  }

  var authority = match[1];
  var path = match[2] || "/";
  var hostMatch = authority.match(/^([a-z0-9.-]+)(?::([0-9]{1,5}))?$/i);

  if (!hostMatch) {
    throw new Error("أحد روابط الخدمات غير صالح.");
  }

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
    host === "forms.office.com" ||
    host.endsWith(".forms.office.com") ||
    host === "forms.cloud.microsoft";
    var microsoftFormsPath =
      /^\/Pages\/ResponsePage\.aspx$/i.test(path);

    var parameter = "";

    if (googleForms) {
      parameter = "embedded";
    } else if (microsoftFormsHost && microsoftFormsPath) {
      parameter = "embed";
    } else {
      throw new Error(
        "التضمين مسموح فقط برابط عرض Google Forms أو Microsoft Forms المباشر."
      );
    }

    var hashIndex = url.indexOf("#");
    var fragment = hashIndex >= 0 ? url.substring(hashIndex) : "";
    var base = hashIndex >= 0 ? url.substring(0, hashIndex) : url;

    var parameterPattern = new RegExp(
      "([?&])" + parameter + "=[^&]*",
      "i"
    );

    if (parameterPattern.test(base)) {
      base = base.replace(parameterPattern, "$1" + parameter + "=true");
    } else {
      base += (base.indexOf("?") >= 0 ? "&" : "?") +
        parameter + "=true";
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

    let preview = null;

    if (item.preview && typeof item.preview === "object" &&
        !Array.isArray(item.preview)) {

      const previewTitle = String(item.preview.title || "")
        .trim().slice(0, 240);

      const previewDescription = String(item.preview.description || "")
        .trim().slice(0, 500);

      const previewImage = validateImportantServicesUrl_(
        item.preview.image || "",
        false
      );

      if (previewTitle || previewDescription || previewImage) {
        preview = {
          title: previewTitle,
          description: previewDescription,
          image: previewImage
        };
      }
    }

    // التحقق من الصورة اليدوية: رابط خارجي أو ملف داخل مجلد صور الخدمات.
    let customImage = null;

    if (item.customImage != null && item.customImage !== "") {
      if (typeof item.customImage !== "object" ||
          Array.isArray(item.customImage)) {
        throw new Error("بيانات الصورة اليدوية لإحدى الخدمات غير صالحة.");
      }

      const source = String(item.customImage.source || "");

      if (source === "external") {
        const imageUrl = validateImportantServicesUrl_(
          item.customImage.url || "",
          false
        );

        if (!imageUrl) {
          throw new Error("رابط الصورة اليدوية غير صالح.");
        }

        customImage = {
          source: "external",
          url: imageUrl
        };

      } else if (source === "drive") {
        const fileId = String(item.customImage.fileId || "").trim();

        if (!/^[A-Za-z0-9_-]{20,}$/.test(fileId)) {
          throw new Error("معرّف صورة الخدمة غير صالح.");
        }

        getImportantServicesImageFile_(fileId);

        customImage = {
          source: "drive",
          fileId: fileId,
          url: "https://drive.google.com/uc?export=view&id=" +
            encodeURIComponent(fileId)
        };

      } else {
        throw new Error("مصدر الصورة اليدوية غير معروف.");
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

    if (!itemTitle || itemTitle.length > 120 ||
        description.length > 500 ||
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
      order: Math.max(
        0,
        Math.min(
          1000,
          Number.isInteger(Number(item.order)) ? Number(item.order) : index
        )
      )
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
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      throw new Error("تعذر قراءة بيانات الخدمات المرسلة.");
    }

    const validated = validateImportantServicesSettings_(parsed);

    const isGoogleFormUrl_ = function(url) {
      return /^https:\/\/(?:forms\.gle\/|docs\.google\.com\/forms(?:\/|$)|forms\.google\.com\/)/i.test(
        String(url || "").trim()
      );
    };

    // مقارنة الروابط المنشورة السابقة بالجديدة.
    // لا إشعار بسبب الترتيب أو الوصف أو الحذف.
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);

    let newlyPublishedForms = [];
    let newlyPublishedLinks = [];

    try {
      const file = getImportantServicesStoreFile_();
      const nextJson = JSON.stringify(validated);

      const previousJson = String(
        file.getBlob().getDataAsString("UTF-8") || ""
      );

      let previousItems = [];

      try {
        const previousSettings = previousJson
          ? JSON.parse(previousJson)
          : null;

        previousItems =
          previousSettings && Array.isArray(previousSettings.items)
            ? previousSettings.items
            : [];
      } catch (_) {
        previousItems = [];
      }

      const previousVisible = new Map();

      previousItems.forEach(function(item) {
        if (item && item.visible === true && item.id) {
          previousVisible.set(String(item.id), {
            category: String(item.category || ""),
            url: String(item.url || "")
          });
        }
      });

      newlyPublishedForms = validated.items.filter(function(item) {
        if (!item || item.visible !== true || !item.url) {
          return false;
        }

        const isForm =
          item.category === "forms" ||
          isGoogleFormUrl_(item.url);

        if (!isForm) return false;

        const old = previousVisible.get(String(item.id));

        const wasForm =
          old &&
          (
            old.category === "forms" ||
            isGoogleFormUrl_(old.url)
          );

        return !wasForm || old.url !== String(item.url);
      });

      newlyPublishedLinks = validated.items.filter(function(item) {
        if (
          !item ||
          item.category !== "links" ||
          item.visible !== true ||
          !item.url ||
          isGoogleFormUrl_(item.url)
        ) {
          return false;
        }

        const old = previousVisible.get(String(item.id));

        return (
          !old ||
          old.category !== "links" ||
          old.url !== String(item.url)
        );
      });

      // حفظ البيانات أولًا.
      file.setContent(nextJson);

    } finally {
      if (lock.hasLock()) {
        lock.releaseLock();
      }
    }

    // إشعارات النماذج الإلكترونية الجديدة أو التي تغير رابطها.
    newlyPublishedForms.forEach(function(item) {
      const formFingerprint = Utilities.base64EncodeWebSafe(
        Utilities.computeDigest(
          Utilities.DigestAlgorithm.SHA_256,
          String(p.nonce) + "|" +
            String(item.id) + "|" +
            String(item.url),
          Utilities.Charset.UTF_8
        )
      ).replace(/=+$/g, "");

      publishNotificationSafely_({
        idempotencyKey: "published-form:" + formFingerprint,
        title:
          "نموذج إلكتروني جديد: " +
          String(item.title || "نموذج المدرسة").slice(0, 85),
        description:
          "تم نشر نموذج إلكتروني جديد بالمدرسة. اضغط على الإشعار لفتح النموذج.",
        contentType: "form",
        target: {
          url: item.url
        }
      });
    });

    // إشعارات روابط الخدمات الجديدة أو التي تغير رابطها.
    newlyPublishedLinks.forEach(function(item) {
      const linkFingerprint = Utilities.base64EncodeWebSafe(
        Utilities.computeDigest(
          Utilities.DigestAlgorithm.SHA_256,
          String(p.nonce) + "|" +
            String(item.id) + "|" +
            String(item.url),
          Utilities.Charset.UTF_8
        )
      ).replace(/=+$/g, "");

      publishNotificationSafely_({
        idempotencyKey: "published-service-link:" + linkFingerprint,
        title:
          "رابط خدمة جديد: " +
          String(item.title || "خدمة المدرسة").slice(0, 85),
        description:
          "تم نشر رابط خدمة إلكترونية جديد. اضغط للانتقال إليه داخل الموقع.",
        contentType: "service",
        target: {
          tabId: "important-services",
          serviceId: String(item.id),
          elementId: "important-service-" + String(item.id)
        }
      });
    });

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


/* ==========================================
   صور الخدمات الإلكترونية - تخزين مستقل
   Google Drive Folder ID:
   1aDtvc2CNxHB2EpDFSOGgSn3qMlv5mLa5
   ========================================== */

// معرّف مجلد صور الخدمات الذي أنشأه المستخدم
const IMPORTANT_SERVICES_IMAGES_FOLDER_ID_ =
  "1aDtvc2CNxHB2EpDFSOGgSn3qMlv5mLa5";

// علامة تمييز ملفات صور الخدمات
const IMPORTANT_SERVICES_IMAGE_FILE_MARKER_ =
  "OBK_IMPORTANT_SERVICES_IMAGE_V1";

// الحد الأقصى لحجم الصورة: 2 ميجابايت
const IMPORTANT_SERVICES_IMAGE_MAX_BYTES_ =
  2 * 1024 * 1024;


/**
 * الوصول إلى مجلد صور الخدمات المحدد فقط.
 * لا تنشئ مجلدًا جديدًا ولا تغيّر صلاحيات المجلد.
 */
function getImportantServicesImagesFolder_() {
  let folder;

  try {
    folder = DriveApp.getFolderById(
      IMPORTANT_SERVICES_IMAGES_FOLDER_ID_
    );
  } catch (error) {
    throw new Error(
      "تعذر الوصول إلى مجلد صور الخدمات المحدد في Google Drive."
    );
  }

  if (!folder || folder.isTrashed()) {
    throw new Error(
      "مجلد صور الخدمات غير موجود أو تم حذفه."
    );
  }

  return folder;
}


/**
 * التحقق من أن الصورة موجودة مباشرة داخل
 * مجلد صور الخدمات المعتمد، وأنها صورة سليمة.
 */
function getImportantServicesImageFile_(fileId) {
  fileId = String(fileId || "").trim();

  if (!/^[A-Za-z0-9_-]{20,}$/.test(fileId)) {
    throw new Error("معرّف صورة الخدمة غير صالح.");
  }

  let file;

  try {
    file = DriveApp.getFileById(fileId);
  } catch (error) {
    throw new Error(
      "صورة الخدمة غير موجودة أو لا يمكن الوصول إليها."
    );
  }

  const folder = getImportantServicesImagesFolder_();

  if (!file || file.isTrashed()) {
    throw new Error("صورة الخدمة محذوفة.");
  }

  // التحقق من وجود الملف داخل المجلد المعتمد مباشرة
  let belongsToFolder = false;
  const parents = file.getParents();

  while (parents.hasNext()) {
    const parent = parents.next();

    if (parent.getId() === folder.getId()) {
      belongsToFolder = true;
      break;
    }
  }

  if (!belongsToFolder) {
    throw new Error(
      "الصورة لا تتبع مجلد صور الخدمات المعتمد."
    );
  }

  // التحقق من علامة الملف
  if (
    String(file.getDescription() || "") !==
    IMPORTANT_SERVICES_IMAGE_FILE_MARKER_
  ) {
    throw new Error(
      "الصورة ليست ملفًا معتمدًا ضمن صور الخدمات."
    );
  }

  // السماح بأنواع الصور المحددة فقط
  if (
    !/^image\/(png|jpeg|webp|gif)$/i.test(
      file.getMimeType()
    )
  ) {
    throw new Error("نوع ملف الصورة غير مسموح.");
  }

  return file;
}


/**
 * رفع صورة تعريفية لخدمة إلكترونية.
 *
 * يستقبل:
 * p.settings = JSON يحتوي على:
 * {
 *   dataUrl: "data:image/png;base64,...",
 *   fileName: "service-image.png"
 * }
 *
 * يشترط وجود جلسة إدارة صحيحة.
 */
function uploadImportantServiceImage_(p) {
  p = p || {};

  try {
    // التحقق من صلاحية المسؤول من الخادم
    validateImportantServicesAdminRequest_(p);

    const raw = String(p.settings || "");

    if (!raw || raw.length > 3000000) {
      throw new Error(
        "بيانات الصورة أكبر من الحد المسموح."
      );
    }

    let input;

    try {
      input = JSON.parse(raw);
    } catch (error) {
      throw new Error(
        "تعذر قراءة بيانات الصورة المرسلة."
      );
    }

    if (
      !input ||
      typeof input !== "object" ||
      Array.isArray(input)
    ) {
      throw new Error("بيانات الصورة غير صالحة.");
    }

    // التحقق من صيغة الصورة
    const match = String(input.dataUrl || "").match(
      /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/i
    );

    if (!match) {
      throw new Error(
        "نوع الصورة غير مسموح. استخدم PNG أو JPG أو WEBP أو GIF."
      );
    }

    const mimeType = match[1].toLowerCase();
    const base64Data = match[2];

    let bytes;

    try {
      bytes = Utilities.base64Decode(base64Data);
    } catch (error) {
      throw new Error("تعذر فك بيانات الصورة.");
    }

    // التحقق من الحجم
    if (
      !bytes ||
      !bytes.length ||
      bytes.length > IMPORTANT_SERVICES_IMAGE_MAX_BYTES_
    ) {
      throw new Error(
        "الحد الأقصى لحجم صورة الخدمة هو 2 ميجابايت."
      );
    }

    // فحص توقيع الملف الفعلي
    const signatures = {
      "image/png":
        bytes.length > 8 &&
        bytes[0] === -119 &&
        bytes[1] === 80 &&
        bytes[2] === 78 &&
        bytes[3] === 71,

      "image/jpeg":
        bytes.length > 3 &&
        bytes[0] === -1 &&
        bytes[1] === -40 &&
        bytes[2] === -1,

      "image/gif":
        bytes.length > 6 &&
        bytes[0] === 71 &&
        bytes[1] === 73 &&
        bytes[2] === 70,

      "image/webp":
        bytes.length > 12 &&
        bytes[0] === 82 &&
        bytes[1] === 73 &&
        bytes[2] === 70 &&
        bytes[8] === 87 &&
        bytes[9] === 69 &&
        bytes[10] === 66 &&
        bytes[11] === 80
    };

    if (!signatures[mimeType]) {
      throw new Error(
        "محتوى الملف لا يطابق نوع الصورة المعلن."
      );
    }

    // تنظيف اسم الملف
    const safeName =
      String(input.fileName || "service-image")
        .replace(/[^A-Za-z0-9._-]/g, "_")
        .slice(0, 80) || "service-image";

    const blob = Utilities.newBlob(
      bytes,
      mimeType,
      safeName
    );

    // استخدام مجلد صور الخدمات المحدد فقط
    const folder = getImportantServicesImagesFolder_();

    // إنشاء ملف الصورة داخل المجلد
    const file = folder.createFile(blob);

    try {
      // تمييز الملف دون تغيير صلاحيات المجلد
      file.setDescription(
        IMPORTANT_SERVICES_IMAGE_FILE_MARKER_
      );
    } catch (error) {
      file.setTrashed(true);

      throw new Error(
        "تعذر تجهيز ملف صورة الخدمة."
      );
    }

    // رابط عرض الصورة
    const imageUrl =
      "https://drive.google.com/uc?export=view&id=" +
      encodeURIComponent(file.getId());

    return importantServicesPostMessage_(p, {
      success: true,
      customImage: {
        source: "drive",
        fileId: file.getId(),
        url: imageUrl
      },
      message: "تم رفع صورة الخدمة بنجاح."
    });

  } catch (error) {
    return importantServicesPostMessage_(p, {
      success: false,
      message:
        error.message || "تعذر رفع صورة الخدمة."
    });
  }
}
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
    return {
      success:false,
      notificationSkipped:true,
      error:String(error && error.message ? error.message : error).slice(0, 240)
    };
  }
}

function getImportantServiceImageForPublic_(fileId) {
  fileId = String(fileId || "").trim();

  if (!/^[A-Za-z0-9_-]{20,}$/.test(fileId)) {
    throw new Error("معرّف صورة الخدمة غير صالح.");
  }

  // لا نُقدّم إلا صورة مرتبطة بخدمة منشورة للزوار حاليًا.
  const publicResult = getImportantServicesPublic_();

  const isPublished = publicResult.settings.items.some(function(item) {
    return item && item.visible === true &&
      item.customImage &&
      item.customImage.source === "drive" &&
      String(item.customImage.fileId || "") === fileId;
  });

  if (!isPublished) {
    throw new Error("الصورة غير مرتبطة بخدمة منشورة.");
  }

  const file = getImportantServicesImageFile_(fileId);

  // استخدم صورة Drive المصغّرة لتقليل حجم النقل،
  // مع الرجوع إلى الأصل إذا لم تتوفر صورة مصغّرة صالحة.
  let blob = null;

  try {
    blob = file.getThumbnail();
  } catch (thumbnailError) {
    blob = null;
  }

  let mimeType = blob
    ? String(blob.getContentType() || "").toLowerCase()
    : "";

  if (!blob || !/^image\/(png|jpeg|webp|gif)$/i.test(mimeType)) {
    blob = file.getBlob();
    mimeType = String(file.getMimeType() || "").toLowerCase();
  }

  const bytes = blob.getBytes();

  if (
    !bytes ||
    !bytes.length ||
    bytes.length > IMPORTANT_SERVICES_IMAGE_MAX_BYTES_ ||
    !/^image\/(png|jpeg|webp|gif)$/i.test(mimeType)
  ) {
    throw new Error("حجم أو نوع صورة الخدمة غير صالح.");
  }

  return {
    success: true,
    mimeType: mimeType,
    data: Utilities.base64Encode(bytes)
  };
}
function uploadPhotoAlbumPdf(p) {
  let created = null;

  try {
    p = p || {};

    if (!isPhotoAlbumAdminAuthorized(p)) {
      throw new Error("غير مصرح لك برفع ملفات PDF.");
    }

    const albumId = String(p.albumId || "").trim();

    if (!albumId) {
      throw new Error("معرّف الألبوم غير موجود.");
    }

    const album = getPhotoAlbumFolder(albumId);

    const mime = String(p.mimeType || "").toLowerCase();
    const data = String(p.data || "");

    const maxBytes = 8 * 1024 * 1024;

    if (
      mime !== "application/pdf" ||
      !data ||
      data.length > Math.ceil(maxBytes * 4 / 3) + 16
    ) {
      throw new Error(
        "يجب اختيار ملف PDF لا يتجاوز حجمه 8 ميجابايت."
      );
    }

    const bytes = Utilities.base64Decode(data);

    if (
      !bytes ||
      bytes.length < 8 ||
      bytes.length > maxBytes ||
      String.fromCharCode(
        bytes[0],
        bytes[1],
        bytes[2],
        bytes[3],
        bytes[4]
      ) !== "%PDF-"
    ) {
      throw new Error(
        "محتوى الملف لا يطابق ملف PDF صالحًا أو يتجاوز الحجم المسموح."
      );
    }

    let fileName = getSafeFileName(
      p.fileName || "school-document.pdf"
    );

    if (!/\.pdf$/i.test(fileName)) {
      fileName += ".pdf";
    }

    const instruction = String(
      p.instruction || ""
    ).trim().slice(0, 500);

    const blob = Utilities.newBlob(
      bytes,
      "application/pdf",
      fileName
    );

    created = album.createFile(blob);

    // حفظ النص الإرشادي مع الملف نفسه.
    created.setDescription(instruction);

    // إتاحة الملف للزوار دون منحهم صلاحية التعديل.
    setPublicImage(created);

    // إعادة قراءة الملف والتحقق من الحفظ والصلاحيات.
    const savedFile = DriveApp.getFileById(
      created.getId()
    );

    if (
      !isFileInsideFolder(savedFile, album.getId()) ||
      String(savedFile.getMimeType()).toLowerCase() !==
        "application/pdf" ||
      savedFile.getSize() !== bytes.length ||
      savedFile.getSharingAccess() !==
        DriveApp.Access.ANYONE_WITH_LINK
    ) {
      throw new Error(
        "لم يكتمل التحقق من حفظ ملف PDF وصلاحية الوصول إليه."
      );
    }

    return photoAlbumPostMessage(p, {
      success: true,

      message: "تم رفع ملف PDF والتحقق من حفظه بنجاح.",

      document: {
        id: savedFile.getId(),
        type: "pdf",
        name: savedFile.getName(),
        instruction: instruction,
        size: savedFile.getSize(),

        downloadUrl:
          "https://drive.google.com/uc?export=download&id=" +
          encodeURIComponent(savedFile.getId())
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
      message: error.message || "تعذر رفع ملف PDF."
    });
  }
}
function deletePhotoAlbumPdf(p) {
  try {
    p = p || {};

    if (!isPhotoAlbumAdminAuthorized(p)) {
      throw new Error("غير مصرح لك بحذف ملفات PDF.");
    }

    const album = getPhotoAlbumFolder(p.albumId);

    const fileId = String(
      p.fileId || p.pdfId || ""
    ).trim();

    if (!fileId || fileId.length > 200) {
      throw new Error("معرّف ملف PDF غير صالح.");
    }

    const file = DriveApp.getFileById(fileId);

    if (
      !isFileInsideFolder(file, album.getId()) ||
      String(file.getMimeType()).toLowerCase() !==
        "application/pdf"
    ) {
      throw new Error(
        "الملف المحدد ليس ملف PDF تابعًا لهذا الألبوم."
      );
    }

    file.setTrashed(true);

    return photoAlbumPostMessage(p, {
      success: true,
      message: "تم حذف ملف PDF من الألبوم.",
      fileId: fileId
    });

  } catch (error) {
    return photoAlbumPostMessage(p, {
      success: false,
      message: error.message || "تعذر حذف ملف PDF."
    });
  }
}
function updatePhotoAlbumPdfInstruction(p) {
  p = p || {};

  try {
    // التحقق من صلاحيات المسؤول
    if (!isPhotoAlbumAdminAuthorized(p)) {
      throw new Error("غير مصرح لك بتنفيذ هذا الإجراء.");
    }

    // التحقق من الألبوم
    const album = getPhotoAlbumFolder(p.albumId);

    if (!album) {
      throw new Error("الألبوم غير موجود.");
    }

    // التحقق من بيانات الملف
    const fileId = String(p.fileId || p.pdfId || "").trim();

    if (!fileId || fileId.length > 200) {
      throw new Error("رقم ملف PDF غير صالح.");
    }

    const instruction = String(p.instruction || "")
      .trim()
      .slice(0, 500);

    // جلب الملف والتحقق من ملكيته للألبوم
    const file = DriveApp.getFileById(fileId);

    if (!isFileInsideFolder(file, album.getId())) {
      throw new Error("الملف لا ينتمي إلى هذا الألبوم.");
    }

    // التأكد من أن الملف PDF
    if (
      String(file.getMimeType()).toLowerCase() !==
      "application/pdf"
    ) {
      throw new Error("الملف المحدد ليس ملف PDF.");
    }

    // الاحتفاظ ببيانات الملف قبل التعديل
    const originalId = file.getId();
    const originalSize = file.getSize();

    // تعديل النص الإرشادي فقط
    file.setDescription(instruction);

    // التحقق بعد الحفظ
    const updatedFile = DriveApp.getFileById(fileId);

    if (
      updatedFile.getId() !== originalId ||
      updatedFile.getMimeType().toLowerCase() !== "application/pdf" ||
      updatedFile.getSize() !== originalSize ||
      updatedFile.getDescription() !== instruction
    ) {
      throw new Error("تعذر التحقق من حفظ التعديل.");
    }

    return photoAlbumPostMessage(p, {
      success: true,
      message: "تم تعديل النص الإرشادي لملف PDF بنجاح.",
      fileId: fileId,
      instruction: instruction
    });

  } catch (error) {
    return photoAlbumPostMessage(p, {
      success: false,
      message: error.message || "حدث خطأ أثناء تعديل النص الإرشادي."
    });
  }
}


function getPhotoAlbumListCache_(cacheKey, buildFn) {
  let cache = null;

  try {
    cache = CacheService.getScriptCache();
  } catch (error) {
    console.warn("PHOTO_ALBUM_CACHE_UNAVAILABLE: " + error);
    return buildFn();
  }

  // 1) محاولة قراءة الكاش
  try {
    const cached = cache.get(cacheKey);

    if (cached) {
      const parsed = JSON.parse(cached);

      if (Array.isArray(parsed)) {
        console.log("PHOTO_ALBUM_CACHE_HIT: " + cacheKey);
        return parsed;
      }
    }
  } catch (error) {
    console.warn("PHOTO_ALBUM_CACHE_READ_ERROR: " + error);
  }

  // 2) الكاش غير موجود أو غير صالح
  console.log("PHOTO_ALBUM_CACHE_MISS: " + cacheKey);

  // 3) إعادة بناء البيانات وقياس الزمن
  const startedAt = Date.now();
  const result = buildFn();
  const buildTime = Date.now() - startedAt;

  console.log(
    "PHOTO_ALBUM_CACHE_BUILD: " +
    cacheKey +
    " | duration=" + buildTime + "ms"
  );

  // 4) تخزين النتيجة
  try {
    const serialized = JSON.stringify(result);

    const bytes = Utilities.newBlob(
      serialized,
      "application/json"
    ).getBytes().length;

    if (bytes <= 90000) {
      cache.put(cacheKey, serialized, 300);

      console.log(
        "PHOTO_ALBUM_CACHE_WRITE_OK: " +
        cacheKey +
        " | bytes=" + bytes
      );
    } else {
      console.warn(
        "PHOTO_ALBUM_CACHE_TOO_LARGE: " +
        cacheKey +
        " | bytes=" + bytes
      );
    }
  } catch (error) {
    console.warn(
      "PHOTO_ALBUM_CACHE_WRITE_ERROR: " + error
    );
  }

  return result;
}

function invalidatePhotoAlbumListCaches_(p, result) {
  if (!result || result.success !== true) return;

  p = p || {};

  const action = String(p.action || "");
  const albumListActions = [
    "createPhotoAlbumCategory",
    "updatePhotoAlbumCategory",
    "deletePhotoAlbumCategory",
    "createPhotoAlbum",
    "updatePhotoAlbum",
    "uploadPhotoAlbumImage",
    "replacePhotoAlbumImage",
    "deletePhotoAlbumImage",
    "updatePhotoAlbumCover",
    "uploadPhotoAlbumVideo",
    "deletePhotoAlbumVideo",
    "uploadPhotoAlbumPdf",
    "deletePhotoAlbumPdf",
    "deletePhotoAlbum"
  ];

  let shouldInvalidate = albumListActions.includes(action);

  if (
    action === "savePhotoContentOrder" &&
    p.scope === "albums"
  ) {
    shouldInvalidate = true;
  }

  if (
    action === "bulkDeletePhotoContent" &&
    (p.scope === "albums" || p.scope === "albumImages")
  ) {
    shouldInvalidate = true;
  }

  if (!shouldInvalidate) return;

  try {
    const cache = CacheService.getScriptCache();
    cache.remove("PHOTO_ALBUMS_LIST_V1");
    cache.remove("PHOTO_ALBUM_CATEGORIES_V1");
  } catch (error) {
    console.warn("PHOTO_ALBUM_LIST_CACHE_INVALIDATION_ERROR: " + error);
  }
}