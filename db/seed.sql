-- Seed data awal Gomail (Paket & Organisasi Demo)
-- Akun pengguna, pengirim, template, dan kampanye contoh dibuat lewat:
--   cd apps/web && npm run seed

INSERT INTO paket (paket_id, kode, nama, kuota_email_harian, kuota_email_bulanan, maks_pengirim, maks_anggota, retensi_hari_default)
VALUES
  ('00000000-0000-0000-0000-000000000101', 'dasar', 'Dasar', 1000, 20000, 3, 10, 90),
  ('00000000-0000-0000-0000-000000000102', 'pro', 'Organisasi Pro', 5000, 100000, 15, 50, 365)
ON CONFLICT (kode) DO NOTHING;

INSERT INTO organisasi (
  organisasi_id, paket_id, nama, slug, domain_utama, email, kota, status,
  spf_valid, dkim_valid, dmarc_valid, dns_dicek_pada
)
VALUES (
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000102',
  'Klinik Contoh',
  'klinik-contoh',
  'klinikcontoh.id',
  'info@klinikcontoh.id',
  'Malang',
  'aktif',
  true,
  true,
  false,
  NOW()
)
ON CONFLICT (organisasi_id) DO NOTHING;
