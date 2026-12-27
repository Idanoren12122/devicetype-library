// Usage: node scripts/gen-vapid.mjs [--all]
// Prints a VAPID key pair for Web Push; --all adds random PEPPER and SETUP_CODE values.
import { randomBytes, webcrypto } from 'node:crypto';

const { publicKey, privateKey } = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const raw = Buffer.from(await webcrypto.subtle.exportKey('raw', publicKey)).toString('base64url');
const { d } = await webcrypto.subtle.exportKey('jwk', privateKey);

if (process.argv.includes('--all')) {
  console.log(`PEPPER=${randomBytes(32).toString('base64url')}`);
  console.log(`SETUP_CODE=${randomBytes(12).toString('base64url')}`);
}
console.log(`VAPID_PUBLIC_KEY=${raw}`);
console.log(`VAPID_PRIVATE_KEY=${d}`);
