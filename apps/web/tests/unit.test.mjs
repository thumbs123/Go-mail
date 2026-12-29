import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const tmpDir = resolve(process.cwd(), '.tmp-test');

const totp = require(resolve(tmpDir, 'totp.js'));
const auth = require(resolve(tmpDir, 'auth.js'));
const textFormat = require(resolve(tmpDir, 'text-format.js'));
const cryptoSecret = require(resolve(tmpDir, 'crypto-secret.js'));
const rbac = require(resolve(tmpDir, 'rbac.js'));
const spreadsheet = require(resolve(tmpDir, 'spreadsheet.js'));
const qr = require(resolve(tmpDir, 'qr.js'));

test('TOTP: generate secret, kode 6 digit, dan verifikasi valid/invalid', () => {
  const secret = totp.generateTotpSecret();
  assert.match(secret, /^[A-Z2-7]{32}$/);

  const now = Date.now();
  const code = totp.generateTotpCode(secret, now);
  assert.match(code, /^\d{6}$/);
  assert.equal(totp.verifyTotpCode(secret, code, 1, now), true);
  assert.equal(totp.verifyTotpCode(secret, '000000', 0, now + 90_000), false);
  assert.equal(totp.verifyTotpCode(secret, 'abc', 1, now), false);

  const uri = totp.buildOtpAuthUri('admin@gomail.local', secret);
  assert.ok(uri.startsWith('otpauth://totp/Gomail%3Aadmin%40gomail.local'));
});

test('Auth: hashPassword argon2id dan verifyPassword', async () => {
  const hashed = await auth.hashPassword('Rahasia123!');
  assert.ok(hashed.startsWith('$argon2id$'));
  assert.equal(await auth.verifyPassword(hashed, 'Rahasia123!'), true);
  assert.equal(await auth.verifyPassword(hashed, 'SalahPassword'), false);
  assert.equal(await auth.verifyPassword('invalid-hash', 'Rahasia123!'), false);
});

test('CryptoSecret: enkripsi dan dekripsi AES-256-GCM', () => {
  const token = cryptoSecret.encryptSecret({ host: 'smtp.contoh.id', password: 'rahasia-smtp' });
  assert.ok(token.split('.').length === 3);
  assert.ok(!token.includes('rahasia-smtp'));
  const dec = cryptoSecret.decryptSecret(token);
  assert.deepEqual(dec, { host: 'smtp.contoh.id', password: 'rahasia-smtp' });
  assert.equal(cryptoSecret.decryptSecret('rusak'), null);
});

test('RBAC: cekIzin sesuai matriks peran rancangan baru', () => {
  assert.equal(rbac.cekIzin('admin_pusat', 'admin_pusat', 'kelola'), true);
  assert.equal(rbac.cekIzin('admin_pusat', 'kirim', 'lihat'), false);
  assert.equal(rbac.cekIzin('pengirim', 'kirim', 'kelola'), true);
  assert.equal(rbac.cekIzin('desainer', 'kirim', 'lihat'), false);
  assert.equal(rbac.cekIzin('pelihat', 'riwayat', 'lihat'), true);
  assert.equal(rbac.cekIzin('pelihat', 'riwayat', 'kelola'), false);
  assert.equal(rbac.cekIzin('admin_organisasi', 'anggota', 'kelola'), true);
  assert.equal(rbac.cekIzin('pengirim', 'anggota', 'lihat'), false);
  assert.equal(rbac.cekIzin('admin_organisasi', 'admin_pusat', 'lihat'), false);
  assert.equal(rbac.cekIzin('admin_pusat', 'dokumen', 'lihat'), false);
  assert.equal(rbac.cekIzin('admin_pusat', 'riwayat', 'lihat'), false);
});

test('Spreadsheet: parse CSV dan tebak pemetaan kolom otomatis', () => {
  const csv = 'Email,Nama Lengkap,No Sertifikat\nsiti@klinik.id,Siti Rahmawati,SERT-01\ninvalid-mail,Budi,SERT-02\n';
  const parsed = spreadsheet.parseRecipientFile('peserta.csv', Buffer.from(csv, 'utf8'));
  assert.deepEqual(parsed.headers, ['email', 'nama_lengkap', 'no_sertifikat']);
  assert.equal(parsed.rows.length, 2);
  assert.equal(spreadsheet.isValidEmail(parsed.rows[0].email), true);
  assert.equal(spreadsheet.isValidEmail(parsed.rows[1].email), false);
  const map = spreadsheet.autoGuessMapping(parsed.headers);
  assert.equal(map.email, 'email');
  assert.equal(map.nama_lengkap, 'nama');
  assert.equal(map.no_sertifikat, 'nomor');
});

test('TextFormat: konversi teks terformat ke HTML email aman dan bersihkan tag', () => {
  const html = textFormat.plainTextToEmailHtml(
    'Halo **{{nama}}**,\n\n- Poin 1\n- Poin 2\n\n[Tombol: Konfirmasi](https://contoh.id/ok)\n\n<script>x</script>',
    { trackingClickBase: 'https://app.id/api/track/click?k=1&p=2' }
  );
  assert.ok(html.includes('<strong>{{nama}}</strong>'));
  assert.ok(html.includes('<ul'));
  assert.ok(html.includes('api/track/click'));
  assert.ok(html.includes('&lt;script&gt;x&lt;/script&gt;'));

  const vars = textFormat.extractVariables('Halo {{nama}}, no {{nomor}} & {{nama}}');
  assert.deepEqual(vars, ['nama', 'nomor']);
});

test('QR: encodeQrMatrix menghasilkan matriks QR Model 2 ECC M valid', () => {
  const result = qr.encodeQrMatrix('https://gomail.local/verifikasi/abc123');
  assert.ok(result.size >= 21 && result.size <= 177);
  assert.equal(result.matrix.length, result.size);
  assert.equal(result.matrix[0].length, result.size);
  assert.equal(typeof result.matrix[0][0], 'boolean');

  const shortQr = qr.encodeQrMatrix('OK');
  assert.equal(shortQr.size, 21);

  const longText = 'X'.repeat(200);
  const longQr = qr.encodeQrMatrix(longText);
  assert.ok(longQr.size > 21);

  assert.throws(() => qr.encodeQrMatrix('Z'.repeat(300)), /terlalu panjang/);
});
