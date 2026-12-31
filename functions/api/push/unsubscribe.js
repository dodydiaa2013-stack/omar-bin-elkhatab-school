import { json, allowedOrigin, corsHeaders, safeSubscription, sha256Base64Url } from "../../_lib/push.js";

export function onRequestOptions({ request }) {
  return new Response(null, { status: 204, headers: corsHeaders(request.headers.get("origin") || new URL(request.url).origin) });
}

export async function onRequestPost({ request, env }) {
  const origin = request.headers.get("origin") || new URL(request.url).origin;
  if (!allowedOrigin(origin)) return json({ success: false, message: "مصدر الطلب غير مسموح." }, 403);
  if (!env.PUSH_SUBSCRIPTIONS) return json({ success: false, message: "مخزن الاشتراكات غير مربوط." }, 503, corsHeaders(origin));
  try {
    const input = await request.json();
    const subscription = safeSubscription(input.subscription);
    await env.PUSH_SUBSCRIPTIONS.delete("sub:" + await sha256Base64Url(subscription.endpoint));
    return json({ success: true }, 200, corsHeaders(origin));
  } catch (error) {
    return json({ success: false, message: error.message || "تعذر إلغاء الاشتراك." }, 400, corsHeaders(origin));
  }
}
