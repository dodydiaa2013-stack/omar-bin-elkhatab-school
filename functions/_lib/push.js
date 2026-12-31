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
    const u = new URL(origin);
    if (u.protocol !== "https:") return false;
    return u.hostname === "dodydiaa2013-stack.github.io" ||
      u.hostname === "omar-bin-elkhatab-school-preview.pages.dev" ||
      u.hostname.endsWith(".omar-bin-elkhatab-school-preview.pages.dev");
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
  const u = new URL(endpoint);
  const allowedHosts = [
    "fcm.googleapis.com", "updates.push.services.mozilla.com",
    "push.services.mozilla.com", "web.push.apple.com"
  ];
  const hostAllowed = allowedHosts.some(host => u.hostname === host || u.hostname.endsWith("." + host)) ||
    u.hostname.endsWith(".notify.windows.com");
  if (u.protocol !== "https:" || !hostAllowed || endpoint.length > 3000) throw new Error("عنوان خدمة الإشعارات غير مسموح.");
  const p256dh = String(input.keys?.p256dh || "");
  const auth = String(input.keys?.auth || "");
  if (decodeBase64Url(p256dh).length !== 65 || decodeBase64Url(auth).length !== 16) throw new Error("مفاتيح اشتراك الإشعارات غير مكتملة.");
  return { endpoint, keys: { p256dh, auth } };
}

async function hmac(keyBytes, dataBytes) {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, dataBytes));
}

async function hkdfExpand(prk, info, length) {
  const infoBytes = typeof info === "string" ? encoder.encode(info) : info;
  let previous = new Uint8Array(0);
  const output = [];
  let counter = 1;
  while (output.reduce((n, part) => n + part.length, 0) < length) {
    const input = new Uint8Array(previous.length + infoBytes.length + 1);
    input.set(previous, 0);
    input.set(infoBytes, previous.length);
    input[input.length - 1] = counter++;
    previous = await hmac(prk, input);
    output.push(previous);
  }
  const result = new Uint8Array(length);
  let offset = 0;
  for (const part of output) {
    const take = Math.min(part.length, length - offset);
    result.set(part.subarray(0, take), offset);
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
  if (!publicKey || !privateKey) throw new Error("مفاتيح VAPID غير مضبوطة في Cloudflare.");
  const audience = new URL(endpoint).origin;
  const encode = value => encodeBase64Url(encoder.encode(JSON.stringify(value)));
  const unsigned = encode({ typ: "JWT", alg: "ES256" }) + "." +
    encode({ aud: audience, exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60, sub: String(env.PUSH_VAPID_SUBJECT || "mailto:school-admin@example.invalid") });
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

export function appUrlFor(scope, target) {
  const base = new URL(scope);
  const tab = String(target?.tabId || target?.sectionId || "alerts");
  const allowed = new Set(["home","about-school","results","leaders","tablet","schedules","exam-schedules","alerts","student-queries","important-services"]);
  base.hash = allowed.has(tab) ? tab : "alerts";
  return base.href;
}
