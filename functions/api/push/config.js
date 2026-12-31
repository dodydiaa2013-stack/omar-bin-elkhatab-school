import { json, allowedOrigin, corsHeaders } from "../../_lib/push.js";

export function onRequestOptions({ request }) {
  return new Response(null, { status: 204, headers: corsHeaders(request.headers.get("origin") || new URL(request.url).origin) });
}

export function onRequestGet({ request, env }) {
  const origin = request.headers.get("origin") || new URL(request.url).origin;
  if (!allowedOrigin(origin)) return json({ success: false, message: "مصدر الطلب غير مسموح." }, 403);
  const ready = Boolean(env.PUSH_VAPID_PUBLIC_KEY && env.PUSH_VAPID_PRIVATE_KEY &&
    env.PUSH_VAPID_SUBJECT && env.PUSH_ADMIN_TOKEN && env.PUSH_SUBSCRIPTIONS);
  if (!ready) return json({ success: false, configured: false, message: "خدمة إشعارات التطبيق لم تكتمل تهيئتها بعد." }, 503, corsHeaders(origin));
  return json({ success: true, publicKey: String(env.PUSH_VAPID_PUBLIC_KEY) }, 200, corsHeaders(origin));
}
