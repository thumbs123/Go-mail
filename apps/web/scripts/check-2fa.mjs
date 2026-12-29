import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';

const BASE_URL = process.env.APP_URL || 'http://localhost:3000';
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function totpNow(secret) {
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const ch of secret.toUpperCase()) {
    const idx = ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  const counter = BigInt(Math.floor(Date.now() / 1000 / 30));
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(counter);
  const hmac = createHmac('sha1', Buffer.from(bytes)).update(buf).digest();
  const off = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[off] & 0x7f) << 24) |
    ((hmac[off + 1] & 0xff) << 16) |
    ((hmac[off + 2] & 0xff) << 8) |
    (hmac[off + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

async function run() {
  const loginRes = await fetch(`${BASE_URL}/api/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@gomail.local', password: 'Admin123!' }),
  });
  assert.equal(loginRes.status, 200);
  let cookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];

  const setupRes = await fetch(`${BASE_URL}/api/auth/2fa`, {
    method: 'POST',
    headers: { Cookie: cookie },
  });
  assert.equal(setupRes.status, 200);
  const { secret } = await setupRes.json();
  assert.ok(secret.length >= 16);

  const code = totpNow(secret);
  const enableRes = await fetch(`${BASE_URL}/api/auth/2fa`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ code }),
  });
  assert.equal(enableRes.status, 200);

  const step1 = await fetch(`${BASE_URL}/api/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@gomail.local', password: 'Admin123!' }),
  });
  const step1Json = await step1.json();
  assert.equal(step1Json.requires2fa, true, 'Login harus minta TOTP saat 2FA aktif');

  const step2 = await fetch(`${BASE_URL}/api/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'admin@gomail.local',
      password: 'Admin123!',
      totp_code: totpNow(secret),
    }),
  });
  assert.equal(step2.status, 200);
  cookie = (step2.headers.get('set-cookie') || '').split(';')[0];

  const disableRes = await fetch(`${BASE_URL}/api/auth/2fa`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ code: totpNow(secret) }),
  });
  assert.equal(disableRes.status, 200, 'Cleanup disable 2FA harus 200');

  console.log('Check 2FA TOTP (setup -> enforce login -> disable) lulus.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
