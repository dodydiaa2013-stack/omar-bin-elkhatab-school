/* Minimal PWA worker. It deliberately does not cache site pages or assets,
   so the existing live content and performance behavior remain unchanged. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('push', event => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; }
  catch (_) { payload = { body: event.data ? event.data.text() : '' }; }
  const title = String(payload.title || 'مدرسة عمر بن الخطاب الثانوية بنين');
  const options = {
    body: String(payload.body || 'يوجد تحديث جديد على موقع المدرسة.'),
    icon: new URL('./assets/school-entrance-favicon.svg', self.registration.scope).href,
    badge: new URL('./assets/school-entrance-favicon.svg', self.registration.scope).href,
    dir: 'rtl', lang: 'ar',
    tag: String(payload.tag || 'school-site-update'),
    renotify: Boolean(payload.renotify),
    data: { url: String(payload.url || './') }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  let target;
  try { target = new URL(event.notification.data?.url || './', self.registration.scope); }
  catch (_) { target = new URL('./', self.registration.scope); }
  const scopeUrl = new URL(self.registration.scope);
  if (target.origin !== scopeUrl.origin || !target.pathname.startsWith(scopeUrl.pathname)) target = new URL('./', self.registration.scope);
  event.waitUntil(self.clients.openWindow(target.href));
});
