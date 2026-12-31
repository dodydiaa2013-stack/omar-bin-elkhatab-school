#!/usr/bin/env node
import { generateKeyPairSync } from "node:crypto";

const { publicKey, privateKey } = generateKeyPairSync("ec", {
  namedCurve: "prime256v1",
  publicKeyEncoding: { type: "spki", format: "der" },
  privateKeyEncoding: { type: "pkcs8", format: "der" }
});

// Web Push requires the uncompressed P-256 point (04 || X || Y).
const spki = Buffer.from(publicKey);
const rawPublicKey = spki.subarray(spki.length - 65);
const b64url = value => Buffer.from(value).toString("base64url");

console.log("PUSH_VAPID_PUBLIC_KEY=" + b64url(rawPublicKey));
console.log("PUSH_VAPID_PRIVATE_KEY=" + b64url(privateKey));
console.log("PUSH_VAPID_SUBJECT=mailto:school-admin@example.com");
console.error("احتفظ بالمفتاح الخاص سرًا، ولا تضعه في ملفات الموقع أو GitHub.");
