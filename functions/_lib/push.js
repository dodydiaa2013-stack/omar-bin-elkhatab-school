const encoder = new TextEncoder();

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers }
  });
}

export function allowedOrigin(origin) {
  if (!origin) return false;
  try {
    const url = new URL(origin);
    if (url.protocol !== "https:") return false;
    return url.hostname === "dodydiaa2013-stack.github.io" ||
      url.hostname === "omar-bin-elkhatab-school-preview.pages.dev" ||
      url.hostname.endsWith(".omar-bin-elkhatab-school-preview.pages.dev");
  } catch (_) { return false; }
}

export function corsHeaders(origin) {
  if (!allowedOrigin(origin)) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type, authorization",
    "access-control-max-age": "86400",
    "vary": "Origin"
  };
}

export function decodeBase64Url(value) {
  const normalized = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}

export function encodeBase64Url(bytes) {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

export async function sha256Base64Url(value) {
  return encodeBase64Url(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}

export function safeSubscription(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("بيانات الاشتراك غير صالحة.");
  const endpoint = String(input.endpoint || "");
  const url = new URL(endpoint);
  const allowedHosts = [
    "fcm.googleapis.com", "updates.push.services.mozilla.com",
    "push.services.mozilla.com", "web.push.apple.com"
  ];
  const hostAllowed = allowedHosts.some(host => url.hostname === host || url.hostname.endsWith("." + host)) ||
    url.hostname.endsWith(".notify.windows.com");
  if (url.protocol !== "https:" || !hostAllowed || endpoint.length > 3000) throw new Error("عنوان خدمة الإشعارات غير مسموح.");
  const p256dh = String(input.keys?.p256dh || "");
  const auth = String(input.keys?.auth || "");
  const publicBytes = decodeBase64Url(p256dh);
  const authBytes = decodeBase64Url(auth);
  if (publicBytes.length !== 65 || publicBytes[0] !== 4 || authBytes.length !== 16) throw new Error("مفاتيح اشتراك الإشعارات غير مكتملة.");
  return { endpoint, keys: { p256dh, auth } };
}

async function hmac(keyBytes, dataBytes) {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, dataBytes));
}

async function hkdfExpand(prk, info, length) {
  const infoBytes = typeof info === "string" ? encoder.encode(info) : info;
  let previous = new Uint8Array(0);
  const chunks = [];
  let total = 0;
  let counter = 1;
  while (total < length) {
    const input = new Uint8Array(previous.length + infoBytes.length + 1);
    input.set(previous, 0);
    input.set(infoBytes, previous.length);
    input[input.length - 1] = counter++;
    previous = await hmac(prk, input);
    chunks.push(previous);
    total += previous.length;
  }
  const result = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    const take = Math.min(chunk.length, length - offset);
    result.set(chunk.subarray(0, take), offset);
    offset += take;
    if (offset >= length) break;
  }
  return result;
}

async function hkdfExtract(salt, ikm) {
  return hmac(salt, ikm);
}

async function encryptPayload(subscription, payload) {
  const uaPublic = decodeBase64Url(subscription.keys.p256dh);
  const authSecret = decodeBase64Url(subscription.keys.auth);
  const receiverKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ephemeral = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", ephemeral.publicKey));
  const sharedSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: receiverKey }, ephemeral.privateKey, 256));
  const authPrk = await hkdfExtract(authSecret, sharedSecret);
  const keyInfo = new Uint8Array(14 + uaPublic.length + asPublic.length);
  keyInfo.set(encoder.encode("WebPush: info\0"), 0);
  keyInfo.set(uaPublic, 14);
  keyInfo.set(asPublic, 14 + uaPublic.length);
  const ikm = await hkdfExpand(authPrk, keyInfo, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hkdfExtract(salt, ikm);
  const cek = await hkdfExpand(prk, "Content-Encoding: aes128gcm\0", 16);
  const nonce = await hkdfExpand(prk, "Content-Encoding: nonce\0", 12);
  const plain = encoder.encode(JSON.stringify(payload));
  const record = new Uint8Array(plain.length + 1);
  record.set(plain);
  record[plain.length] = 2;
  const aesKey = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, tagLength: 128 }, aesKey, record));
  const header = new Uint8Array(16 + 4 + 1 + asPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096, false);
  header[20] = asPublic.length;
  header.set(asPublic, 21);
  const body = new Uint8Array(header.length + ciphertext.length);
  body.set(header);
  body.set(ciphertext, header.length);
  return body;
}

async function createVapidAuthorization(endpoint, env) {
  const publicKey = String(env.PUSH_VAPID_PUBLIC_KEY || "");
  const privateKey = String(env.PUSH_VAPID_PRIVATE_KEY || "");
  const subject = String(env.PUSH_VAPID_SUBJECT || "");
  if (!publicKey || !privateKey || !subject) throw new Error("إعدادات VAPID غير مكتملة في Cloudflare.");
  const audience = new URL(endpoint).origin;
  const encode = value => encodeBase64Url(encoder.encode(JSON.stringify(value)));
  const unsigned = encode({ typ: "JWT", alg: "ES256" }) + "." +
    encode({ aud: audience, exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60, sub: subject });
  const key = await crypto.subtle.importKey("pkcs8", decodeBase64Url(privateKey), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, encoder.encode(unsigned));
  return "vapid t=" + unsigned + "." + encodeBase64Url(signature) + ", k=" + publicKey;
}

export async function sendOne(subscription, payload, env) {
  const body = await encryptPayload(subscription, payload);
  const authorization = await createVapidAuthorization(subscription.endpoint, env);
  return fetch(subscription.endpoint, {
    method: "POST",
    headers: {
      "authorization": authorization,
      "content-encoding": "aes128gcm",
      "content-type": "application/octet-stream",
      "ttl": "86400",
      "urgency": "normal"
    },
    body
  });
}

function safeTarget(input) {
  const target = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const allowedTabs = new Set(["home","about-school","results","leaders","tablet","schedules","exam-schedules","alerts","student-queries","important-services"]);
  const tabId = String(target.tabId || target.sectionId || "alerts");
  const safe = { tabId: allowedTabs.has(tabId) ? tabId : "alerts" };
  for (const key of ["elementId","anchorId","pageEditId","albumId","mediaId","imageId","categoryId","serviceId"]) {
    const value = String(target[key] || "");
    if (/^[A-Za-z0-9_-]{1,200}$/.test(value)) safe[key] = value;
  }
  const className = String(target.className || "");
  if (/^[12]\/[1-8]$/.test(className)) safe.className = className;
  const grade = String(target.grade || "");
  if (grade === "first" || grade === "second") safe.grade = grade;
  const external = String(target.url || "");
  if (/^https:\/\/[^\s"'<>]{1,1500}$/i.test(external)) safe.url = external;
  return safe;
}

export function appUrlFor(scope, notification) {
  const url = new URL(scope);
  const target = safeTarget(notification && notification.target);
  url.hash = target.tabId;
  const payload = {
    id: String(notification && notification.id || ""),
    title: String(notification && notification.title || "إشعار جديد").slice(0, 120),
    body: String(notification && (notification.body || notification.description || notification.message) || "").slice(0, 240),
    contentType: String(notification && notification.contentType || "announcement").slice(0, 40),
    target
  };
  url.searchParams.set("schoolPush", encodeBase64Url(encoder.encode(JSON.stringify(payload))));
  return url.href;
}
