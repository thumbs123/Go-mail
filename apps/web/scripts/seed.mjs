import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { Pool } from 'pg';
import argon2 from 'argon2';
import { createCipheriv, createHash, randomBytes } from 'crypto';

if (!process.env.DATABASE_URL && existsSync('.env.local')) {
  for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].trim();
    }
  }
}

const DATABASE_URL =
  process.env.DATABASE_URL || 'postgresql://postgres:password@localhost:5434/gomail';

function encryptSeedSecret(payload) {
  const raw =
    process.env.SENDER_SECRET_KEY ||
    process.env.SESSION_SECRET ||
    'gomail-dev-sender-secret-key-32b';
  const key = createHash('sha256').update(raw).digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}.${tag.toString('base64')}.${encrypted.toString('base64')}`;
}

const ORG_ID = '00000000-0000-0000-0000-000000000001';

const SEED_USERS = [
  {
    id: '20000000-0000-0000-0000-000000000001',
    email: 'adminpusat@gomail.local',
    nama: 'Admin Pusat Platform',
    password: 'AdminPusat123!',
    isAdminPusat: true,
    peran: null,
  },
  {
    id: '20000000-0000-0000-0000-000000000002',
    email: 'admin@klinikcontoh.id',
    nama: 'Admin Klinik Contoh',
    password: 'Admin123!',
    isAdminPusat: false,
    peran: 'admin_organisasi',
  },
  {
    id: '20000000-0000-0000-0000-000000000003',
    email: 'desainer@klinikcontoh.id',
    nama: 'Desainer Dokumen',
    password: 'Desainer123!',
    isAdminPusat: false,
    peran: 'desainer',
  },
  {
    id: '20000000-0000-0000-0000-000000000004',
    email: 'pengirim@klinikcontoh.id',
    nama: 'Staf Pengirim',
    password: 'Pengirim123!',
    isAdminPusat: false,
    peran: 'pengirim',
  },
  {
    id: '20000000-0000-0000-0000-000000000005',
    email: 'pelihat@klinikcontoh.id',
    nama: 'Pemantau Laporan',
    password: 'Pelihat123!',
    isAdminPusat: false,
    peran: 'pelihat',
  },
];

const pool = new Pool({ connectionString: DATABASE_URL });

async function main() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const sqlPath = resolve('..', '..', 'db', 'seed.sql');
    if (existsSync(sqlPath)) {
      await client.query(readFileSync(sqlPath, 'utf8'));
    }

    for (const u of SEED_USERS) {
      const hash = await argon2.hash(u.password, {
        type: argon2.argon2id,
        timeCost: 3,
        memoryCost: 65536,
        parallelism: 1,
      });

      await client.query(
        `INSERT INTO pengguna (pengguna_id, email, nama, password_hash, is_admin_pusat)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (email) DO UPDATE
           SET nama = EXCLUDED.nama,
               password_hash = EXCLUDED.password_hash,
               is_admin_pusat = EXCLUDED.is_admin_pusat,
               deleted_at = NULL`,
        [u.id, u.email, u.nama, hash, u.isAdminPusat]
      );

      if (!u.isAdminPusat && u.peran) {
        await client.query(
          `INSERT INTO keanggotaan (organisasi_id, pengguna_id, peran, status)
           VALUES ($1, $2, $3, 'aktif')
           ON CONFLICT (organisasi_id, pengguna_id) DO UPDATE
             SET peran = EXCLUDED.peran, status = 'aktif'`,
          [ORG_ID, u.id, u.peran]
        );
      }
    }

    // Seed 3 akun pengirim contoh
    const senders = [
      {
        id: '30000000-0000-0000-0000-000000000001',
        email: 'info@klinikcontoh.id',
        nama_tampil: 'Klinik Contoh',
        jenis: 'smtp',
        status: 'aktif',
        kuota_harian: 2000,
        jeda_detik: 3,
        terpakai: 42,
      },
      {
        id: '30000000-0000-0000-0000-000000000002',
        email: 'sertifikat@klinikcontoh.id',
        nama_tampil: 'Klinik Contoh Sertifikat',
        jenis: 'smtp',
        status: 'aktif',
        kuota_harian: 1000,
        jeda_detik: 3,
        terpakai: 18,
      },
      {
        id: '30000000-0000-0000-0000-000000000003',
        email: 'acara@klinikcontoh.id',
        nama_tampil: 'Panitia Acara',
        jenis: 'smtp',
        status: 'belum_diverifikasi',
        kuota_harian: 500,
        jeda_detik: 4,
        terpakai: 0,
      },
    ];

    for (const s of senders) {
      const rahasia = encryptSeedSecret({ smtp_password: 'simulasi-dev-only' });
      await client.query(
        `INSERT INTO pengirim (
           pengirim_id, organisasi_id, email, nama_tampil, jenis, status,
           kuota_harian, jeda_detik, smtp_host, smtp_port, smtp_user, rahasia_terenkripsi,
           terverifikasi_pada, created_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'smtp.contoh.local', 587, $3, $9, $10, $11)
         ON CONFLICT (organisasi_id, email) DO NOTHING`,
        [
          s.id,
          ORG_ID,
          s.email,
          s.nama_tampil,
          s.jenis,
          s.status,
          s.kuota_harian,
          s.jeda_detik,
          rahasia,
          s.status === 'aktif' ? new Date() : null,
          '20000000-0000-0000-0000-000000000002',
        ]
      );

      if (s.terpakai > 0) {
        await client.query(
          `INSERT INTO pengirim_pemakaian_harian (organisasi_id, pengirim_id, tanggal, jumlah_terkirim)
           VALUES ($1, $2, CURRENT_DATE, $3)
           ON CONFLICT (pengirim_id, tanggal) DO NOTHING`,
          [ORG_ID, s.id, s.terpakai]
        );
      }
    }

    // Seed dokumen desain bebas contoh
    await client.query(
      `INSERT INTO dokumen (dokumen_id, organisasi_id, nama, jenis, format_keluaran, status, versi_aktif, created_by)
       VALUES
         ('40000000-0000-0000-0000-000000000001', $1, 'Sertifikat Seminar K3', 'desain_bebas', 'pdf', 'siap', 1, $2)
       ON CONFLICT (dokumen_id) DO NOTHING`,
      [ORG_ID, '20000000-0000-0000-0000-000000000003']
    );

    await client.query(
      `INSERT INTO dokumen_versi (versi_id, organisasi_id, dokumen_id, nomor_versi, tata_letak, created_by)
       VALUES (
         '41000000-0000-0000-0000-000000000001', $1, '40000000-0000-0000-0000-000000000001', 1,
         $2::jsonb, $3
       )
       ON CONFLICT (dokumen_id, nomor_versi) DO NOTHING`,
      [
        ORG_ID,
        JSON.stringify({
          judul: 'SERTIFIKAT',
          subjudul: 'diberikan kepada',
          keterangan: 'sebagai peserta Seminar K3 dari {{instansi}}',
          warnaAksen: '#0f766e',
          warnaTeks: '#18181b',
        }),
        '20000000-0000-0000-0000-000000000003',
      ]
    );

    await client.query(
      `INSERT INTO dokumen_variabel (variabel_id, organisasi_id, versi_id, kunci, label, wajib)
       VALUES
         ('42000000-0000-0000-0000-000000000001', $1, '41000000-0000-0000-0000-000000000001', 'nama', 'Nama Lengkap', true),
         ('42000000-0000-0000-0000-000000000002', $1, '41000000-0000-0000-0000-000000000001', 'nomor', 'Nomor Sertifikat', true),
         ('42000000-0000-0000-0000-000000000003', $1, '41000000-0000-0000-0000-000000000001', 'instansi', 'Instansi', false)
       ON CONFLICT (variabel_id) DO NOTHING`,
      [ORG_ID]
    );

    // Seed 3 template email contoh (tanpa HTML mentah)
    const templates = [
      {
        id: '50000000-0000-0000-0000-000000000001',
        nama: 'Undangan pelatihan',
        kategori: 'undangan',
        dokumenId: null,
        subjek: 'Undangan Seminar Kesehatan Kerja untuk {{nama}}',
        isiTeks:
          'Yth. {{nama}},\n\nKami mengundang Anda dari {{instansi}} untuk hadir pada Seminar Kesehatan Kerja yang diselenggarakan oleh Klinik Contoh.\n\nHari dan tanggal: {{tanggal}}\nTempat: Aula Klinik Contoh, Malang\n\nMohon konfirmasi kehadiran dengan membalas email ini.\n\nHormat kami,\nPanitia Seminar K3',
        variabel: ['nama', 'instansi', 'tanggal'],
        dipakai: 8,
      },
      {
        id: '50000000-0000-0000-0000-000000000002',
        nama: 'Sertifikat peserta webinar',
        kategori: 'sertifikat',
        dokumenId: '40000000-0000-0000-0000-000000000001',
        subjek: 'Sertifikat {{kegiatan}} a.n. {{nama}}',
        isiTeks:
          'Halo {{nama}},\n\nTerima kasih telah mengikuti kegiatan {{kegiatan}} bersama {{instansi}}.\n\nTerlampir sertifikat resmi dengan nomor {{nomor}}. Simpan dokumen ini sebagai arsip Anda.\n\nSalam hangat,\nKlinik Contoh',
        variabel: ['nama', 'kegiatan', 'instansi', 'nomor'],
        dipakai: 6,
      },
      {
        id: '50000000-0000-0000-0000-000000000003',
        nama: 'Pengingat jadwal layanan',
        kategori: 'pengingat',
        dokumenId: null,
        subjek: 'Pengingat {{jenis}} di {{lokasi}}',
        isiTeks:
          'Yth. {{nama}},\n\nKami mengingatkan jadwal {{jenis}} Anda di {{lokasi}} pada {{tanggal}}.\n\nHarap hadir 15 menit lebih awal.\n\nTerima kasih,\nKlinik Contoh',
        variabel: ['nama', 'jenis', 'lokasi', 'tanggal'],
        dipakai: 4,
      },
    ];

    for (const t of templates) {
      await client.query(
        `INSERT INTO template_email (
           template_id, organisasi_id, dokumen_id, nama, kategori, subjek, isi_teks,
           variabel_terdeteksi, jumlah_dipakai, created_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (template_id) DO NOTHING`,
        [
          t.id,
          ORG_ID,
          t.dokumenId,
          t.nama,
          t.kategori,
          t.subjek,
          t.isiTeks,
          t.variabel,
          t.dipakai,
          '20000000-0000-0000-0000-000000000003',
        ]
      );
    }

    await client.query('COMMIT');
    console.log('Seed berhasil! Akun siap pakai:');
    for (const u of SEED_USERS) {
      console.log(`- [${u.isAdminPusat ? 'admin_pusat' : u.peran}] ${u.email} / ${u.password}`);
    }
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Seed gagal:', err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

main();
