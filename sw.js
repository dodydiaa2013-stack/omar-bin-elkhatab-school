/* Web Push worker for the school PWA. It deliberately does not cache pages or assets. */
self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', event => {
  event.waitUntil((async () => {
    let payload = {};
    try { payload = event.data ? event.data.json() : {}; }
    catch (_) { payload = { body: event.data ? event.data.text() : '' }; }

    const title = String(payload.title || 'مدرسة عمر بن الخطاب الثانوية بنين').slice(0, 120);
    const options = {
      body: String(payload.body || 'يوجد إشعار جديد على موقع المدرسة.').slice(0, 240),
      icon: new URL('./assets/school-entrance-favicon.svg', self.registration.scope).href,
      badge: new URL('./assets/school-entrance-favicon.svg', self.registration.scope).href,
      dir: 'rtl',
      lang: 'ar',
      tag: String(payload.tag || payload.id || 'school-site-update').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80),
      renotify: false,
      data: {
        url: String(payload.url || self.registration.scope),
        notification: payload.notification && typeof payload.notification === 'object' ? payload.notification : null
      }
    };

    await self.registration.showNotification(title, options);
    // Android Chrome generally shows its own app-icon dot for active notifications.
    // Numeric app-icon badges are not supported by Chrome on Android.
    try {
      if (self.navigator && typeof self.navigator.setAppBadge === 'function') {
        await self.navigator.setAppBadge(1);
      }
    } catch (_) {}
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clients) {
      client.postMessage({ type: 'school-push-arrived', notification: options.data.notification });
    }
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetUrl = new URL(data.url || self.registration.scope, self.registration.scope);
  const scopeUrl = new URL(self.registration.scope);
  if (targetUrl.origin !== scopeUrl.origin || !targetUrl.pathname.startsWith(scopeUrl.pathname)) return;

  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clients) {
      const current = new URL(client.url);
      if (current.origin === scopeUrl.origin && current.pathname.startsWith(scopeUrl.pathname)) {
        await client.focus();
        client.postMessage({ type: 'school-push-open', notification: data.notification });
        return;
      }
    }
    await self.clients.openWindow(targetUrl.href);
  })());
});
