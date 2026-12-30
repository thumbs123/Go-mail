import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';

const TEST_DB_URL = process.env.TEST_DATABASE_URL || 'postgresql://postgres:password@localhost:5434/gomail_test';
const APP_URL = process.env.APP_URL || 'http://localhost:3000';

// Minimal seed: 2 organisasi
async function seedTwoOrgs(client) {
  await client.query('DELETE FROM audit_log');
  await client.query('DELETE FROM kehadiran');
  await client.query('DELETE FROM acara');
  await client.query('DELETE FROM dokumen_terbit');
  await client.query('DELETE FROM percobaan_kirim');
  await client.query('DELETE FROM kampanye_penerima');
  await client.query('DELETE FROM impor_file');
  await client.query('DELETE FROM kampanye');
  await client.query('DELETE FROM dokumen_barcode');
  await client.query('DELETE FROM dokumen_variabel');
  await client.query('DELETE FROM dokumen_versi');
  await client.query('DELETE FROM dokumen');
  await client.query('DELETE FROM template_email');
  await client.query('DELETE FROM pengirim_pemakaian_harian');
  await client.query('DELETE FROM pengirim');
  await client.query('DELETE FROM berkas');
  await client.query('DELETE FROM undangan');
  await client.query('DELETE FROM keanggotaan');
  await client.query('DELETE FROM pengguna WHERE is_admin_pusat = false');
  await client.query('DELETE FROM organisasi');
  await client.query('DELETE FROM paket');

  const pkRes = await client.query(
    `INSERT INTO paket (kode, nama, kuota_email_harian, kuota_email_bulanan, maks_pengirim, maks_anggota)
     VALUES ('starter', 'Starter', 1000, 20000, 5, 10)
     RETURNING paket_id`
  );
  const paketId = pkRes.rows[0].paket_id;

  const orgARes = await client.query(
    `INSERT INTO organisasi (paket_id, nama, slug, status)
     VALUES ($1, 'Organisasi A', 'org-a', 'aktif')
     RETURNING organisasi_id`,
    [paketId]
  );
  const orgAId = orgARes.rows[0].organisasi_id;

  const orgBRes = await client.query(
    `INSERT INTO organisasi (paket_id, nama, slug, status)
     VALUES ($1, 'Organisasi B', 'org-b', 'aktif')
     RETURNING organisasi_id`,
    [paketId]
  );
  const orgBId = orgBRes.rows[0].organisasi_id;

  // User A: admin_organisasi di Org A
  const { hashPassword } = await import('../src/lib/auth.ts');
  const pwHash = await hashPassword('Password123!');
  const uARes = await client.query(
    `INSERT INTO pengguna (email, nama, password_hash)
     VALUES ('usera@test.local', 'User A', $1)
     RETURNING pengguna_id`,
    [pwHash]
  );
  const userAId = uARes.rows[0].pengguna_id;

  await client.query(
    `INSERT INTO keanggotaan (organisasi_id, pengguna_id, peran, status)
     VALUES ($1, $2, 'admin_organisasi', 'aktif')`,
    [orgAId, userAId]
  );

  // User B: admin_organisasi di Org B
  const uBRes = await client.query(
    `INSERT INTO pengguna (email, nama, password_hash)
     VALUES ('userb@test.local', 'User B', $1)
     RETURNING pengguna_id`,
    [pwHash]
  );
  const userBId = uBRes.rows[0].pengguna_id;

  await client.query(
    `INSERT INTO keanggotaan (organisasi_id, pengguna_id, peran, status)
     VALUES ($1, $2, 'admin_organisasi', 'aktif')`,
    [orgBId, userBId]
  );

  // Org A: 1 dokumen, 1 template, 1 kampanye
  const dokARes = await client.query(
    `INSERT INTO dokumen (organisasi_id, nama, jenis, format_keluaran, status, versi_aktif, created_by)
     VALUES ($1, 'Dokumen A', 'desain_bebas', 'pdf', 'siap', 1, $2)
     RETURNING dokumen_id`,
    [orgAId, userAId]
  );
  const dokAId = dokARes.rows[0].dokumen_id;

  await client.query(
    `INSERT INTO dokumen_versi (organisasi_id, dokumen_id, nomor_versi, lebar_pt, tinggi_pt, tata_letak, created_by)
     VALUES ($1, $2, 1, 841.89, 595.28, '{}'::jsonb, $3)`,
    [orgAId, dokAId, userAId]
  );

  const tmpARes = await client.query(
    `INSERT INTO template_email (organisasi_id, nama, kategori, subjek, isi_teks, variabel_terdeteksi, created_by)
     VALUES ($1, 'Template A', 'undangan', 'Subjek A', 'Isi A', '{}', $2)
     RETURNING template_id`,
    [orgAId, userAId]
  );
  const tmpAId = tmpARes.rows[0].template_id;

  const kmpARes = await client.query(
    `INSERT INTO kampanye (organisasi_id, template_id, nama, status, langkah_terakhir, subjek, isi_teks, created_by)
     VALUES ($1, $2, 'Kampanye A', 'draf', 1, 'Subjek', 'Isi', $3)
     RETURNING kampanye_id`,
    [orgAId, tmpAId, userAId]
  );
  const kmpAId = kmpARes.rows[0].kampanye_id;

  // Org B: 1 dokumen, 1 template, 1 kampanye
  const dokBRes = await client.query(
    `INSERT INTO dokumen (organisasi_id, nama, jenis, format_keluaran, status, versi_aktif, created_by)
     VALUES ($1, 'Dokumen B', 'desain_bebas', 'pdf', 'siap', 1, $2)
     RETURNING dokumen_id`,
    [orgBId, userBId]
  );
  const dokBId = dokBRes.rows[0].dokumen_id;

  await client.query(
    `INSERT INTO dokumen_versi (organisasi_id, dokumen_id, nomor_versi, lebar_pt, tinggi_pt, tata_letak, created_by)
     VALUES ($1, $2, 1, 841.89, 595.28, '{}'::jsonb, $3)`,
    [orgBId, dokBId, userBId]
  );

  const tmpBRes = await client.query(
    `INSERT INTO template_email (organisasi_id, nama, kategori, subjek, isi_teks, variabel_terdeteksi, created_by)
     VALUES ($1, 'Template B', 'undangan', 'Subjek B', 'Isi B', '{}', $2)
     RETURNING template_id`,
    [orgBId, userBId]
  );
  const tmpBId = tmpBRes.rows[0].template_id;

  const kmpBRes = await client.query(
    `INSERT INTO kampanye (organisasi_id, template_id, nama, status, langkah_terakhir, subjek, isi_teks, created_by)
     VALUES ($1, $2, 'Kampanye B', 'draf', 1, 'Subjek', 'Isi', $3)
     RETURNING kampanye_id`,
    [orgBId, tmpBId, userBId]
  );
  const kmpBId = kmpBRes.rows[0].kampanye_id;

  return {
    orgAId,
    orgBId,
    userAId,
    userBId,
    dokAId,
    dokBId,
    tmpAId,
    tmpBId,
    kmpAId,
    kmpBId,
  };
}

async function login(email, password) {
  const res = await fetch(`${APP_URL}/api/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(`Login failed: ${res.status}`);
  const cookie = res.headers.get('set-cookie');
  if (!cookie) throw new Error('No session cookie');
  return cookie.split(';')[0];
}

test('Isolasi multi-tenant: User B tidak bisa akses data Org A', async () => {
  const pool = new pg.Pool({ connectionString: TEST_DB_URL });
  const client = await pool.connect();

  try {
    const ids = await seedTwoOrgs(client);

    // Login as User B
    const sessionB = await login('userb@test.local', 'Password123!');

    // User B coba GET dokumen A via API
    const dokRes = await fetch(`${APP_URL}/api/dokumen/${ids.dokAId}`, {
      headers: { Cookie: sessionB },
    });
    assert.equal(dokRes.status, 404, 'User B harus dapat 404 saat akses dokumen Org A');

    // User B coba GET template A
    const tmpRes = await fetch(`${APP_URL}/api/template-email`, {
      headers: { Cookie: sessionB },
    });
    const tmpData = await tmpRes.json();
    assert.equal(tmpRes.status, 200);
    assert.equal(tmpData.templates.filter((t) => t.template_id === ids.tmpAId).length, 0, 'User B tidak boleh lihat template A');

    // User B coba PATCH kampanye A (save_step)
    const kmpPatch = await fetch(`${APP_URL}/api/kampanye/${ids.kmpAId}`, {
      method: 'PATCH',
      headers: { Cookie: sessionB, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'save_step', nama: 'Hacked by B' }),
    });
    assert.equal(kmpPatch.status, 404, 'User B tidak boleh edit kampanye A');

    // User B coba DELETE dokumen A
    const dokDel = await fetch(`${APP_URL}/api/dokumen/${ids.dokAId}`, {
      method: 'DELETE',
      headers: { Cookie: sessionB },
    });
    assert.equal(dokDel.status, 404, 'User B tidak boleh hapus dokumen A');

    // Verifikasi dokumen A masih ada di DB
    const checkDok = await client.query(
      `SELECT deleted_at FROM dokumen WHERE dokumen_id = $1`,
      [ids.dokAId]
    );
    assert.equal(checkDok.rows[0]?.deleted_at, null, 'Dokumen A harus tetap ada (deleted_at NULL)');

  } finally {
    client.release();
    await pool.end();
  }
});

test('A.1: Existing user harus login (password + 2FA) sebelum terima undangan', async () => {
  const pool = new pg.Pool({ connectionString: TEST_DB_URL });
  const client = await pool.connect();

  try {
    const ids = await seedTwoOrgs(client);

    // User A (existing, punya akun di Org A) dapat undangan dari Org B
    const { randomBytes, createHash } = await import('crypto');
    const rawToken = randomBytes(24).toString('hex');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');

    await client.query(
      `INSERT INTO undangan (organisasi_id, email, peran, token_hash, diundang_oleh, kedaluwarsa_pada)
       VALUES ($1, 'usera@test.local', 'desainer', $2, $3, NOW() + INTERVAL '7 days')`,
      [ids.orgBId, tokenHash, ids.userBId]
    );

    // GET undangan harus return sudah_punya_akun = true
    const getRes = await fetch(`${APP_URL}/api/undangan/${rawToken}`);
    const getJson = await getRes.json();
    assert.equal(getJson.undangan.sudah_punya_akun, true);

    // POST tanpa password harus ditolak
    const noPass = await fetch(`${APP_URL}/api/undangan/${rawToken}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(noPass.status, 400);
    const noPassJson = await noPass.json();
    assert.match(noPassJson.error, /kata sandi wajib/i);

    // POST dengan password salah harus ditolak
    const wrongPass = await fetch(`${APP_URL}/api/undangan/${rawToken}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'WrongPassword!' }),
    });
    assert.equal(wrongPass.status, 401);

    // POST dengan password benar harus berhasil
    const okRes = await fetch(`${APP_URL}/api/undangan/${rawToken}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'Password123!' }),
    });
    assert.equal(okRes.status, 200);
    const okJson = await okRes.json();
    assert.equal(okJson.success, true);

    // Verifikasi keanggotaan dibuat di Org B
    const membership = await client.query(
      `SELECT * FROM keanggotaan WHERE organisasi_id = $1 AND pengguna_id = $2`,
      [ids.orgBId, ids.userAId]
    );
    assert.equal(membership.rows.length, 1);
    assert.equal(membership.rows[0].peran, 'desainer');

  } finally {
    client.release();
    await pool.end();
  }
});

test('A.4: Admin pusat tidak boleh diundang ke organisasi', async () => {
  const pool = new pg.Pool({ connectionString: TEST_DB_URL });
  const client = await pool.connect();

  try {
    const ids = await seedTwoOrgs(client);

    // Buat admin pusat
    const { hashPassword } = await import('../src/lib/auth.ts');
    const pwHash = await hashPassword('AdminPass123!');
    await client.query(
      `INSERT INTO pengguna (email, nama, password_hash, is_admin_pusat)
       VALUES ('admin@pusat.local', 'Admin Pusat', $1, true)`,
      [pwHash]
    );

    // Login as User A (admin Org A)
    const sessionA = await login('usera@test.local', 'Password123!');

    // User A coba undang admin pusat
    const inviteRes = await fetch(`${APP_URL}/api/anggota`, {
      method: 'POST',
      headers: { Cookie: sessionA, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@pusat.local', peran: 'desainer' }),
    });
    assert.equal(inviteRes.status, 400);
    const inviteJson = await inviteRes.json();
    assert.match(inviteJson.error, /admin pusat tidak dapat diundang/i);

    // Verifikasi tidak ada undangan dibuat
    const checkInv = await client.query(
      `SELECT * FROM undangan WHERE LOWER(email) = 'admin@pusat.local'`
    );
    assert.equal(checkInv.rows.length, 0);

  } finally {
    client.release();
    await pool.end();
  }
});
