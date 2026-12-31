import { json, allowedOrigin, corsHeaders } from "../../_lib/push.js";

export function onRequestOptions({ request }) {
  const origin = request.headers.get("origin") || "";
  return new Response(null, { status: 204, headers: corsHeaders(origin) });
}

export function onRequestGet({ request, env }) {
  const origin = request.headers.get("origin") || "";
  if (!allowedOrigin(origin)) return json({ success: false, message: "مصدر الطلب غير مسموح." }, 403);
  const key = String(env.PUSH_VAPID_PUBLIC_KEY || "");
  if (!key) return json({ success: false, configured: false, message: "لم يتم إعداد مفاتيح الإشعارات بعد." }, 503, corsHeaders(origin));
  return json({ success: true, publicKey: key }, 200, corsHeaders(origin));
}
