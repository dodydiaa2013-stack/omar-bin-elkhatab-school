import { json, allowedOrigin, corsHeaders, safeSubscription, sha256Base64Url } from "../../_lib/push.js";

export function onRequestOptions({ request }) {
  return new Response(null, { status: 204, headers: corsHeaders(request.headers.get("origin") || new URL(request.url).origin) });
}

export async function onRequestPost({ request, env }) {
  const origin = request.headers.get("origin") || new URL(request.url).origin;
  if (!allowedOrigin(origin)) return json({ success: false, message: "مصدر الطلب غير مسموح." }, 403);
  if (!env.PUSH_SUBSCRIPTIONS) return json({ success: false, message: "مخزن اشتراكات الإشعارات غير مربوط." }, 503, corsHeaders(origin));
  try {
    const ip = String(request.headers.get("cf-connecting-ip") || "unknown");
    const rateKey = "rate:" + await sha256Base64Url(ip);
    const previousCount = Number(await env.PUSH_SUBSCRIPTIONS.get(rateKey) || 0);
    if (previousCount >= 40) return json({ success: false, message: "تم تجاوز عدد محاولات التفعيل. حاول لاحقًا." }, 429, corsHeaders(origin));
    await env.PUSH_SUBSCRIPTIONS.put(rateKey, String(previousCount + 1), { expirationTtl: 3600 });

    const input = await request.json();
    const subscription = safeSubscription(input.subscription);
    const scope = new URL(String(input.scope || ""));
    if (scope.origin !== origin || !scope.pathname.endsWith("/") || scope.pathname.includes("..")) {
      throw new Error("نطاق التطبيق غير صالح.");
    }
    const key = "sub:" + await sha256Base64Url(subscription.endpoint);
    await env.PUSH_SUBSCRIPTIONS.put(key, JSON.stringify({
      subscription, scope: scope.href, origin,
      createdAt: new Date().toISOString(),
      userAgent: String(request.headers.get("user-agent") || "").slice(0, 240)
    }));
    return json({ success: true }, 200, corsHeaders(origin));
  } catch (error) {
    return json({ success: false, message: error.message || "تعذر حفظ اشتراك الإشعارات." }, 400, corsHeaders(origin));
  }
}
