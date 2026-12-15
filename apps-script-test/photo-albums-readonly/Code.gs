// Read-only isolated test service for Photo Albums lazy-loading endpoints.

// No doPost handler and no write operations are included.

const PHOTO_ALBUMS_FOLDER_NAME = "ألبومات معرض مدرسة عمر بن الخطاب ث بنين";

const PHOTO_ALBUM_CATEGORY_PREFIX_ = "PHOTO_ALBUM_CATEGORY_V1:";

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

function isFolderInsideFolder(folder, parentFolderId) {
  const parents = folder.getParents();

  while (parents.hasNext()) {
    if (parents.next().getId() === parentFolderId) {
      return true;
    }
  }

  return false;
}

function isImageMimeType(mimeType) {
  return /^image\/(jpeg|png|webp|gif)$/.test(mimeType);
}

function getImageUrl(fileId) {
  return "https://drive.google.com/thumbnail?id=" +
    fileId + "&sz=w1200";
}

function getPhotoContentOrderKey_(scope, albumId) {
  const prefix = "PHOTO_CONTENT_ORDER_V1_";

  if (scope === "albumImages") {
    return prefix + "albumImages_" + encodeURIComponent(String(albumId));
  }

  return prefix + scope;
}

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

function getPhotoAlbumsSummary_() {
  const root = getPhotoAlbumsFolder();
  const topFolders = root.getFolders();
  const albums = [];

  function appendAlbumSummary_(folder, category) {
    const metadata = getPhotoAlbumMetadata(folder);
    const files = folder.getFiles();
    let imageCount = 0;
    let videoCount = 0;

    while (files.hasNext()) {
      const file = files.next();
      const mime = String(file.getMimeType() || "").toLowerCase();
      const id = file.getId();
      if (isImageMimeType(mime)) {
        if (id !== metadata.coverFileId) imageCount++;
      } else if (mime === "video/mp4") {
        videoCount++;
      }
    }

    albums.push({
      id: folder.getId(),
      title: metadata.title,
      description: metadata.description,
      categoryId: category ? category.id : "legacy",
      categoryTitle: category ? category.title : "ألبومات سابقة",
      coverFileId: metadata.coverFileId || "",
      coverUrl: metadata.coverFileId ? getImageUrl(metadata.coverFileId) : "",
      imageCount: imageCount,
      videoCount: videoCount,
      updatedAt: metadata.updatedAt
    });
  }

  while (topFolders.hasNext()) {
    const folder = topFolders.next();
    const category = getPhotoAlbumCategoryMetadata_(folder);
    if (category) {
      const children = folder.getFolders();
      while (children.hasNext()) appendAlbumSummary_(children.next(), category);
    } else {
      appendAlbumSummary_(folder, null);
    }
  }

  return applySavedPhotoContentOrder_(albums, "albums", "");
}

function getPhotoAlbumById_(albumId) {
  const folder = getPhotoAlbumFolder(albumId);
  const metadata = getPhotoAlbumMetadata(folder);
  const root = getPhotoAlbumsFolder();
  const parents = folder.getParents();
  const parent = parents.hasNext() ? parents.next() : null;
  const category = parent && parent.getId() !== root.getId()
    ? getPhotoAlbumCategoryMetadata_(parent)
    : null;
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

  const orderedImages = applySavedPhotoContentOrder_(images, "albumImages", folder.getId());
  const imageById = new Map(orderedImages.map(function(item) { return [String(item.id), item]; }));
  const orderedMedia = media.filter(function(item) {
    return item.type === "video" || imageById.has(String(item.id));
  });

  return {
    id: folder.getId(),
    title: metadata.title,
    description: metadata.description,
    categoryId: category ? category.id : "legacy",
    categoryTitle: category ? category.title : "ألبومات سابقة",
    coverFileId: metadata.coverFileId || "",
    coverUrl: coverUrl || (metadata.coverFileId ? getImageUrl(metadata.coverFileId) : ""),
    imageCount: orderedImages.length,
    videoCount: media.filter(function(item) { return item.type === "video"; }).length,
    images: orderedImages,
    media: orderedMedia,
    updatedAt: metadata.updatedAt
  };
}

function doGet(e) {

  const params = (e && e.parameter) || {};

  const action = String(params.action || "");

  const callback = String(params.callback || "");

  let payload;

  try {

    if (action === "photoAlbumsSummary") payload = { success: true, albums: getPhotoAlbumsSummary_() };

    else if (action === "photoAlbum") payload = { success: true, album: getPhotoAlbumById_(params.albumId) };

    else if (action === "health") payload = { success: true, service: "photo-albums-readonly-test" };

    else payload = { success: false, message: "إجراء الاختبار غير معروف." };

  } catch (error) {

    payload = { success: false, message: String(error && error.message ? error.message : error) };

  }

  const json = JSON.stringify(payload);

  if (callback && /^[a-zA-Z_$][\\w.$]*$/.test(callback)) {

    return ContentService.createTextOutput(callback + "(" + json + ");").setMimeType(ContentService.MimeType.JAVASCRIPT);

  }

  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);

}

function runPhotoAlbumsReadOnlySmokeTest() {

  const started = Date.now();

  const summaryStarted = Date.now();

  const albums = getPhotoAlbumsSummary_();

  const summaryMs = Date.now() - summaryStarted;

  const summaryBytes = Utilities.newBlob(JSON.stringify({ success: true, albums: albums })).getBytes().length;

  let detailMs = null, detailBytes = null, firstAlbumId = null, imageCount = null, videoCount = null;

  if (albums.length) {

    firstAlbumId = String(albums[0].id);

    const detailStarted = Date.now();

    const album = getPhotoAlbumById_(firstAlbumId);

    detailMs = Date.now() - detailStarted;

    detailBytes = Utilities.newBlob(JSON.stringify({ success: true, album: album })).getBytes().length;

    imageCount = album.imageCount;

    videoCount = album.videoCount;

  }

  const report = { service: "photo-albums-readonly-test", readOnly: true, albumCount: albums.length, summaryMs: summaryMs, summaryPayloadBytes: summaryBytes, firstAlbumId: firstAlbumId, firstAlbumDetailMs: detailMs, firstAlbumPayloadBytes: detailBytes, firstAlbumImageCount: imageCount, firstAlbumVideoCount: videoCount, totalMs: Date.now() - started, measuredAt: new Date().toISOString() };

  Logger.log(JSON.stringify(report, null, 2));

  return report;

}