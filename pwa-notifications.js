(() => {
  'use strict';
  const API_BASE = (() => {
    const host = location.hostname;
    if (host === 'omar-bin-elkhatab-school-preview.pages.dev' ||
        host.endsWith('.omar-bin-elkhatab-school-preview.pages.dev')) return location.origin;
    // Stable API host for the eventual GitHub Pages app after this PR is merged.
    return 'https://omar-bin-elkhatab-school-preview.pages.dev';
  })();
  const API = path => API_BASE + '/api/push/' + path;
  const SNOOZE_KEY = 'school_pwa_push_prompt_snooze_until_v1';
  const encoder = new TextEncoder();

  function base64UrlToBytes(value) {
    const normalized = String(value || '').replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4);
    const binary = atob(padded);
    return Uint8Array.from(binary, char => char.charCodeAt(0));
  }

  function isInstalledApp() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      window.navigator.standalone === true;
  }

  async function registerWorker() {
    if (!('serviceWorker' in navigator)) throw new Error('هذا المتصفح لا يدعم تشغيل التطبيق والإشعارات في الخلفية.');
    const scope = new URL('./', location.href);
    const workerUrl = new URL('sw.js', scope);
    return navigator.serviceWorker.register(workerUrl.href, { scope: scope.pathname, updateViaCache: 'none' });
  }

  async function subscribeToPush(registration) {
    if (!('PushManager' in window) || !('Notification' in window)) {
      throw new Error('المتصفح الحالي لا يدعم إشعارات التطبيق.');
    }
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') throw new Error('لم يتم السماح بإشعارات التطبيق. يمكنك تفعيلها من إعدادات الموقع في Chrome.');
    const configResponse = await fetch(API('config'), { method: 'GET', cache: 'no-store' });
    const config = await configResponse.json().catch(() => ({}));
    if (!configResponse.ok || !config.success || !config.publicKey) {
      throw new Error(config.message || 'خدمة إشعارات التطبيق لم تكتمل تهيئتها بعد.');
    }

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: base64UrlToBytes(config.publicKey)
      });
    }
    const response = await fetch(API('subscribe'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ subscription: subscription.toJSON(), scope: registration.scope }),
      cache: 'no-store'
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.message || 'تعذر تسجيل هذا الجهاز لاستقبال الإشعارات.');
    return true;
  }

  function createPrompt() {
    if (!isInstalledApp() || !('Notification' in window)) return;
    const snoozedUntil = Number(localStorage.getItem(SNOOZE_KEY) || 0);
    if (snoozedUntil > Date.now()) return;

    const panel = document.createElement('section');
    panel.id = 'schoolPwaPushPrompt';
    panel.dir = 'rtl';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-live', 'polite');
    panel.style.cssText = 'position:fixed;z-index:12000;inset-inline:14px;bottom:calc(14px + env(safe-area-inset-bottom,0px));max-width:520px;margin-inline:auto;padding:14px;border:1px solid #dbe3ef;border-radius:16px;background:#fff;color:#172033;box-shadow:0 12px 38px rgba(15,23,42,.22);font-family:Cairo,Tahoma,Arial,sans-serif';
    const title = document.createElement('strong');
    title.textContent = 'فعّل إشعارات تطبيق المدرسة';
    title.style.cssText = 'display:block;font-size:15px;margin-bottom:5px';
    const copy = document.createElement('p');
    copy.textContent = 'سيصلك تنبيه على هاتفك عند نشر إشعار جديد في موقع المدرسة، حتى عند إغلاق التطبيق.';
    copy.style.cssText = 'margin:0 0 12px;font-size:12px;line-height:1.7;color:#526071';
    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap';
    const enable = document.createElement('button');
    enable.type = 'button';
    enable.textContent = Notification.permission === 'granted' ? 'استكمال التفعيل' : 'تفعيل الإشعارات';
    enable.style.cssText = 'border:0;border-radius:9px;background:#0b2854;color:#fff;padding:10px 14px;font:700 13px Cairo,Tahoma,Arial,sans-serif;cursor:pointer';
    const later = document.createElement('button');
    later.type = 'button';
    later.textContent = 'لاحقًا';
    later.style.cssText = 'border:1px solid #dbe3ef;border-radius:9px;background:#f8fafc;color:#475569;padding:9px 13px;font:600 12px Cairo,Tahoma,Arial,sans-serif;cursor:pointer';
    const status = document.createElement('span');
    status.setAttribute('role', 'status');
    status.style.cssText = 'display:block;flex-basis:100%;font-size:11px;color:#64748b;line-height:1.6';
    later.addEventListener('click', () => {
      localStorage.setItem(SNOOZE_KEY, String(Date.now() + 7 * 24 * 60 * 60 * 1000));
      panel.remove();
    });
    enable.addEventListener('click', async () => {
      enable.disabled = true;
      enable.textContent = 'جارٍ التفعيل...';
      status.textContent = '';
      try {
        const registration = await registerWorker();
        await subscribeToPush(registration);
        status.textContent = 'تم تفعيل إشعارات التطبيق على هذا الجهاز.';
        enable.textContent = 'تم التفعيل';
        later.textContent = 'إغلاق';
        later.onclick = () => panel.remove();
        enable.disabled = true;
      } catch (error) {
        status.textContent = error && error.message ? error.message : 'تعذر تفعيل الإشعارات الآن.';
        enable.disabled = false;
        enable.textContent = 'إعادة المحاولة';
      }
    });
    actions.append(enable, later, status);
    panel.append(title, copy, actions);
    document.body.appendChild(panel);
  }

  async function dispatchPushOpen(payload) {
    if (!payload || typeof payload !== 'object') return;
    if (payload.id && typeof window.markSiteNotificationReadFromPush === 'function') {
      await window.markSiteNotificationReadFromPush(payload.id);
    }
    if (typeof window.openSiteNotificationTarget === 'function') {
      await window.openSiteNotificationTarget({
        id: payload.id,
        title: payload.title,
        message: payload.body,
        description: payload.body,
        contentType: payload.contentType,
        target: payload.target
      });
    }
  }

  function decodePushParam() {
    const params = new URLSearchParams(location.search);
    const encoded = params.get('schoolPush');
    if (!encoded) return null;
    try {
      const binary = atob(encoded.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - encoded.length % 4) % 4));
      const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (_) { return null; }
  }

  function waitForNotificationClient(payload) {
    let attempts = 0;
    const timer = window.setInterval(async () => {
      attempts++;
      if (typeof window.openSiteNotificationTarget === 'function') {
        window.clearInterval(timer);
        const url = new URL(location.href);
        url.searchParams.delete('schoolPush');
        history.replaceState({}, '', url.pathname + url.search + url.hash);
        await dispatchPushOpen(payload);
      } else if (attempts >= 40) window.clearInterval(timer);
    }, 200);
  }

  async function isPushServiceReady() {
    try {
      const response = await fetch(API('config'), { method: 'GET', cache: 'no-store' });
      const config = await response.json().catch(() => ({}));
      return response.ok && config.success === true && Boolean(config.publicKey);
    } catch (_) { return false; }
  }

  async function init() {
    try { await registerWorker(); } catch (error) { console.warn('[School PWA] Service worker registration failed:', error); }
    if (navigator.serviceWorker) {
      navigator.serviceWorker.addEventListener('message', event => {
        const data = event.data || {};
        if (data.type === 'school-push-open') dispatchPushOpen(data.notification);
        if (data.type === 'school-push-arrived' && data.notification) {
          window.dispatchEvent(new CustomEvent('school:pwa-push-arrived', { detail: data.notification }));
        }
      });
    }
    const fromPush = decodePushParam();
    if (fromPush) waitForNotificationClient(fromPush);
    // لا نطلب إذن الهاتف قبل اكتمال إعداد الخادم حتى لا نطلب موافقة المستخدم ثم نفشل.
    if (isInstalledApp() && await isPushServiceReady()) {
      const show = () => createPrompt();
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show, { once: true });
      else window.setTimeout(show, 900);
    }
  }

  init();
})();
