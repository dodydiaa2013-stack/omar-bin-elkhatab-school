import { json, allowedOrigin, corsHeaders } from "../../_lib/push.js";

export function onRequestOptions({ request }) {
  const origin = request.headers.get("origin") || "";
  return new Response(null, { status: 204, headers: corsHeaders(origin) });
}

export function onRequestGet({ request, env }) {
  const origin = request.headers.get("origin") || "";
  if (!allowedOrigin(origin)) return json({ success: false, message: "مصدر الطلب غير مسموح." }, 403);
  const key = String(env.PUSH_VAPID_PUBLIC_KEY || "");
  if (!key || !env.PUSH_VAPID_PRIVATE_KEY || !env.PUSH_VAPID_SUBJECT || !env.PUSH_ADMIN_TOKEN || !env.PUSH_SUBSCRIPTIONS) {
    return json({ success: false, configured: false, message: "خدمة الإشعارات لم تكتمل تهيئتها على الخادم بعد." }, 503, corsHeaders(origin));
  }
  return json({ success: true, publicKey: key }, 200, corsHeaders(origin));
}
