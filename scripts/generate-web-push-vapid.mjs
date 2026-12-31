import { generateKeyPairSync, randomBytes } from 'node:crypto';

const { publicKey, privateKey } = generateKeyPairSync('ec', {
  namedCurve: 'prime256v1',
  publicKeyEncoding: { type: 'spki', format: 'der' },
  privateKeyEncoding: { type: 'pkcs8', format: 'der' }
});
const toBase64Url = value => Buffer.from(value).toString('base64url');
const publicBytes = publicKey.subarray(publicKey.length - 65);
if (publicBytes.length !== 65 || publicBytes[0] !== 4) throw new Error('Unexpected P-256 public key encoding.');

process.stdout.write(JSON.stringify({
  PUSH_VAPID_PUBLIC_KEY: toBase64Url(publicBytes),
  PUSH_VAPID_PRIVATE_KEY: toBase64Url(privateKey),
  PUSH_ADMIN_TOKEN: randomBytes(32).toString('base64url')
}, null, 2) + '\n');
