import { json, sendOne, appUrlFor } from "../../_lib/push.js";

function tokenMatches(expected, supplied) {
  if (!expected || !supplied) return false;
  const a = new TextEncoder().encode(expected);
  const b = new TextEncoder().encode(supplied);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function onRequestPost({ request, env }) {
  const supplied = String(request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!tokenMatches(String(env.PUSH_ADMIN_TOKEN || ""), supplied)) return json({ success: false, message: "غير مصرح." }, 401);
  if (!env.PUSH_SUBSCRIPTIONS) return json({ success: false, message: "مخزن الاشتراكات غير مربوط." }, 503);
  try {
    const input = await request.json();
    const title = String(input.title || "").trim().slice(0, 120);
    const body = String(input.body || input.description || "").trim().slice(0, 240);
    if (!title || !body) return json({ success: false, message: "العنوان ونص الإشعار مطلوبان." }, 400);
    const target = input.target && typeof input.target === "object" ? input.target : {};
    const tag = String(input.tag || input.id || "school-site-update").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80) || "school-site-update";
    let cursor;
    let sent = 0, removed = 0, failed = 0, total = 0;
    do {
      const page = await env.PUSH_SUBSCRIPTIONS.list({ prefix: "sub:", cursor, limit: 1000 });
      cursor = page.list_complete ? undefined : page.cursor;
      for (const item of page.keys) {
        total++;
        const raw = await env.PUSH_SUBSCRIPTIONS.get(item.name);
        if (!raw) continue;
        let record;
        try { record = JSON.parse(raw); } catch (_) { await env.PUSH_SUBSCRIPTIONS.delete(item.name); removed++; continue; }
        try {
          const response = await sendOne(record.subscription, {
            title, body, tag, url: appUrlFor(record.scope, target), renotify: false
          }, env);
          if (response.status === 201 || response.status === 202) sent++;
          else if (response.status === 404 || response.status === 410) {
            await env.PUSH_SUBSCRIPTIONS.delete(item.name); removed++;
          } else {
            failed++;
            console.warn("Web Push provider rejected delivery", response.status, new URL(record.subscription.endpoint).hostname);
          }
        } catch (error) {
          failed++;
          console.warn("Web Push delivery failed", error && error.message ? error.message : error);
        }
      }
    } while (cursor);
    return json({ success: true, total, sent, removed, failed });
  } catch (error) {
    return json({ success: false, message: error.message || "تعذر إرسال الإشعارات." }, 400);
  }
}
