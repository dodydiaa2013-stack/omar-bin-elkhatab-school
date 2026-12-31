/* عامل خدمة خفيف للتثبيت فقط؛ لا يخزن الصفحات أو الصور ولا يعالج Push. */
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});
