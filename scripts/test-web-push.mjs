import test from 'node:test';
import assert from 'node:assert/strict';
import { allowedOrigin, safeSubscription, appUrlFor, encodeBase64Url } from '../functions/_lib/push.js';

test('only the school site and its preview are allowed origins', () => {
  assert.equal(allowedOrigin('https://dodydiaa2013-stack.github.io'), true);
  assert.equal(allowedOrigin('https://pwa-push-test-20261231.omar-bin-elkhatab-school-preview.pages.dev'), true);
  assert.equal(allowedOrigin('https://evil.example'), false);
  assert.equal(allowedOrigin('http://dodydiaa2013-stack.github.io'), false);
});

test('push target is encoded into the school app route', () => {
  const target = { tabId: 'about-school', elementId: 'content-about-school' };
  const url = new URL(appUrlFor('https://dodydiaa2013-stack.github.io/omar-bin-elkhatab-school/', {
    id: 'n-1', title: 'اختبار', body: 'رسالة', target
  }));
  assert.equal(url.hash, '#about-school');
  const encoded = url.searchParams.get('schoolPush').replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(encoded + '='.repeat((4 - encoded.length % 4) % 4));
  const payload = JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, c => c.charCodeAt(0))));
  assert.equal(payload.id, 'n-1');
  assert.equal(payload.target.elementId, 'content-about-school');
});

test('subscription endpoints must be HTTPS and have valid key lengths', () => {
  const b64 = bytes => encodeBase64Url(bytes);
  assert.throws(() => safeSubscription({ endpoint: 'http://fcm.googleapis.com/x', keys: {} }));
  assert.throws(() => safeSubscription({ endpoint: 'https://evil.example/x', keys: {} }));
  const publicKey = new Uint8Array(65); publicKey[0] = 4;
  assert.doesNotThrow(() => safeSubscription({
    endpoint: 'https://fcm.googleapis.com/x',
    keys: { p256dh: b64(publicKey), auth: b64(new Uint8Array(16)) }
  }));
});
