-- Gomail Database Schema (Overhaul sesuai RANCANGAN.md)
-- PostgreSQL 15+ dengan Row-Level Security (RLS) & Composite Foreign Keys

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- =====================================================
-- 1. PAKET & ORGANISASI & AKSES
-- =====================================================
CREATE TABLE paket (
    paket_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    kode VARCHAR(50) NOT NULL UNIQUE,
    nama VARCHAR(100) NOT NULL,
    kuota_email_harian INTEGER NOT NULL DEFAULT 2000,
    kuota_email_bulanan INTEGER NOT NULL DEFAULT 50000,
    maks_pengirim INTEGER NOT NULL DEFAULT 10,
    maks_anggota INTEGER NOT NULL DEFAULT 25,
    retensi_hari_default INTEGER NOT NULL DEFAULT 180,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE organisasi (
    organisasi_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    paket_id UUID REFERENCES paket(paket_id),
    nama VARCHAR(255) NOT NULL,
    slug VARCHAR(120) NOT NULL UNIQUE,
    domain_utama VARCHAR(255),
    alamat TEXT,
    kota VARCHAR(100),
    telepon VARCHAR(30),
    email VARCHAR(255),
    logo_url TEXT,
    status VARCHAR(30) NOT NULL DEFAULT 'aktif', -- 'aktif', 'nonaktif'
    kuota_harian_override INTEGER,
    retensi_hari INTEGER NOT NULL DEFAULT 180,
    spf_valid BOOLEAN DEFAULT FALSE,
    dkim_valid BOOLEAN DEFAULT FALSE,
    dmarc_valid BOOLEAN DEFAULT FALSE,
    dns_dicek_pada TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE TABLE pengguna (
    pengguna_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(255) NOT NULL UNIQUE,
    nama VARCHAR(255) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    is_admin_pusat BOOLEAN NOT NULL DEFAULT FALSE,
    is_2fa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    totp_secret VARCHAR(255),
    failed_login_count INTEGER NOT NULL DEFAULT 0,
    session_lockout_until TIMESTAMPTZ,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE INDEX idx_pengguna_email ON pengguna(email);

CREATE TABLE keanggotaan (
    keanggotaan_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organisasi_id UUID NOT NULL REFERENCES organisasi(organisasi_id) ON DELETE CASCADE,
    pengguna_id UUID NOT NULL REFERENCES pengguna(pengguna_id) ON DELETE CASCADE,
    peran VARCHAR(40) NOT NULL, -- 'admin_organisasi', 'desainer', 'pengirim', 'pelihat'
    status VARCHAR(30) NOT NULL DEFAULT 'aktif', -- 'aktif', 'nonaktif'
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organisasi_id, pengguna_id)
);

CREATE INDEX idx_keanggotaan_org ON keanggotaan(organisasi_id);
CREATE INDEX idx_keanggotaan_pengguna ON keanggotaan(pengguna_id);

CREATE TABLE undangan (
    undangan_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organisasi_id UUID NOT NULL REFERENCES organisasi(organisasi_id) ON DELETE CASCADE,
    email VARCHAR(255) NOT NULL,
    peran VARCHAR(40) NOT NULL,
    token_hash VARCHAR(255) NOT NULL UNIQUE,
    diundang_oleh UUID REFERENCES pengguna(pengguna_id),
    kedaluwarsa_pada TIMESTAMPTZ NOT NULL,
    diterima_pada TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_undangan_org ON undangan(organisasi_id);

CREATE TABLE sesi_pengguna (
    sesi_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    pengguna_id UUID NOT NULL REFERENCES pengguna(pengguna_id) ON DELETE CASCADE,
    organisasi_id UUID REFERENCES organisasi(organisasi_id) ON DELETE CASCADE,
    token_hash VARCHAR(255) NOT NULL UNIQUE,
    ip_address INET,
    user_agent TEXT,
    expired_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_sesi_pengguna ON sesi_pengguna(pengguna_id);
CREATE INDEX idx_sesi_token ON sesi_pengguna(token_hash);

-- =====================================================
-- 2. PENGIRIM
-- =====================================================
CREATE TABLE pengirim (
    pengirim_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organisasi_id UUID NOT NULL REFERENCES organisasi(organisasi_id) ON DELETE CASCADE,
    email VARCHAR(255) NOT NULL,
    nama_tampil VARCHAR(255) NOT NULL,
    jenis VARCHAR(40) NOT NULL, -- 'smtp', 'gmail_pribadi', 'google_workspace'
    status VARCHAR(40) NOT NULL DEFAULT 'belum_diverifikasi', -- 'aktif', 'belum_diverifikasi', 'hubungkan_ulang', 'nonaktif'
    kuota_harian INTEGER NOT NULL DEFAULT 500,
    jeda_detik INTEGER NOT NULL DEFAULT 3,
    smtp_host VARCHAR(255),
    smtp_port INTEGER DEFAULT 587,
    smtp_secure BOOLEAN DEFAULT FALSE,
    smtp_user VARCHAR(255),
    rahasia_terenkripsi TEXT, -- AES-256-GCM JSON terenkripsi (password SMTP / token OAuth), tidak pernah dikembalikan API
    terverifikasi_pada TIMESTAMPTZ,
    terakhir_uji_pada TIMESTAMPTZ,
    created_by UUID REFERENCES pengguna(pengguna_id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ,
    UNIQUE (organisasi_id, pengirim_id),
    UNIQUE (organisasi_id, email)
);

CREATE INDEX idx_pengirim_org ON pengirim(organisasi_id);

CREATE TABLE pengirim_pemakaian_harian (
    pemakaian_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organisasi_id UUID NOT NULL,
    pengirim_id UUID NOT NULL,
    tanggal DATE NOT NULL DEFAULT CURRENT_DATE,
    jumlah_terkirim INTEGER NOT NULL DEFAULT 0,
    jumlah_gagal INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (pengirim_id, tanggal),
    FOREIGN KEY (organisasi_id, pengirim_id) REFERENCES pengirim(organisasi_id, pengirim_id) ON DELETE CASCADE
);

CREATE INDEX idx_pemakaian_org_tgl ON pengirim_pemakaian_harian(organisasi_id, tanggal);

-- =====================================================
-- 3. TEMPLATE EMAIL, DOKUMEN, PENOMORAN, FONT, BERKAS
-- =====================================================
CREATE TABLE berkas (
    berkas_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organisasi_id UUID NOT NULL REFERENCES organisasi(organisasi_id) ON DELETE CASCADE,
    kategori VARCHAR(50) NOT NULL, -- 'impor_penerima', 'latar_dokumen', 'template_word', 'font', 'dokumen_hasil'
    nama_asli VARCHAR(255) NOT NULL,
    mime_type VARCHAR(120) NOT NULL,
    ukuran_byte BIGINT NOT NULL DEFAULT 0,
    path_penyimpanan TEXT NOT NULL,
    created_by UUID REFERENCES pengguna(pengguna_id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organisasi_id, berkas_id)
);

CREATE INDEX idx_berkas_org ON berkas(organisasi_id);

CREATE TABLE font (
    font_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organisasi_id UUID NOT NULL REFERENCES organisasi(organisasi_id) ON DELETE CASCADE,
    berkas_id UUID,
    nama VARCHAR(120) NOT NULL,
    gaya VARCHAR(40) NOT NULL DEFAULT 'normal', -- 'normal', 'bold', 'italic'
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organisasi_id, font_id),
    FOREIGN KEY (organisasi_id, berkas_id) REFERENCES berkas(organisasi_id, berkas_id) ON DELETE SET NULL
);

CREATE TABLE penomoran (
    penomoran_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organisasi_id UUID NOT NULL REFERENCES organisasi(organisasi_id) ON DELETE CASCADE,
    nama VARCHAR(120) NOT NULL,
    pola VARCHAR(255) NOT NULL, -- contoh: 'SERT/K3/{urut}/{bulan}/{tahun}'
    urutan_terakhir INTEGER NOT NULL DEFAULT 0,
    reset_per VARCHAR(20) NOT NULL DEFAULT 'tahun', -- 'tidak', 'bulan', 'tahun'
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organisasi_id, penomoran_id)
);

CREATE TABLE dokumen (
    dokumen_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organisasi_id UUID NOT NULL REFERENCES organisasi(organisasi_id) ON DELETE CASCADE,
    penomoran_id UUID,
    nama VARCHAR(255) NOT NULL,
    jenis VARCHAR(30) NOT NULL DEFAULT 'desain_bebas', -- 'desain_bebas', 'template_word'
    format_keluaran VARCHAR(20) NOT NULL DEFAULT 'pdf', -- 'pdf', 'docx', 'keduanya'
    status VARCHAR(30) NOT NULL DEFAULT 'siap', -- 'draf', 'siap'
    versi_aktif INTEGER NOT NULL DEFAULT 1,
    created_by UUID REFERENCES pengguna(pengguna_id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ,
    UNIQUE (organisasi_id, dokumen_id),
    FOREIGN KEY (organisasi_id, penomoran_id) REFERENCES penomoran(organisasi_id, penomoran_id) ON DELETE SET NULL
);

CREATE INDEX idx_dokumen_org ON dokumen(organisasi_id);

CREATE TABLE dokumen_versi (
    versi_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organisasi_id UUID NOT NULL,
    dokumen_id UUID NOT NULL,
    nomor_versi INTEGER NOT NULL DEFAULT 1,
    berkas_latar_id UUID,
    lebar_pt NUMERIC(10,2) NOT NULL DEFAULT 841.89, -- A4 landscape default
    tinggi_pt NUMERIC(10,2) NOT NULL DEFAULT 595.28,
    tata_letak JSONB NOT NULL DEFAULT '{}'::jsonb, -- judul, subjudul, warna, elemen teks & posisi
    created_by UUID REFERENCES pengguna(pengguna_id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organisasi_id, versi_id),
    UNIQUE (dokumen_id, nomor_versi),
    FOREIGN KEY (organisasi_id, dokumen_id) REFERENCES dokumen(organisasi_id, dokumen_id) ON DELETE CASCADE,
    FOREIGN KEY (organisasi_id, berkas_latar_id) REFERENCES berkas(organisasi_id, berkas_id) ON DELETE SET NULL
);

CREATE TABLE dokumen_variabel (
    variabel_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organisasi_id UUID NOT NULL,
    versi_id UUID NOT NULL,
    kunci VARCHAR(80) NOT NULL, -- contoh: 'nama', 'nomor', 'instansi'
    label VARCHAR(120) NOT NULL,
    wajib BOOLEAN NOT NULL DEFAULT TRUE,
    gaya JSONB NOT NULL DEFAULT '{}'::jsonb, -- x, y, fontSize, color, align, fontId
    FOREIGN KEY (organisasi_id, versi_id) REFERENCES dokumen_versi(organisasi_id, versi_id) ON DELETE CASCADE
);

CREATE TABLE dokumen_barcode (
    barcode_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organisasi_id UUID NOT NULL,
    versi_id UUID NOT NULL,
    tujuan VARCHAR(30) NOT NULL DEFAULT 'verifikasi', -- 'verifikasi', 'absensi', 'identitas'
    jenis_kode VARCHAR(20) NOT NULL DEFAULT 'qr', -- 'qr', 'code128'
    variabel_sumber VARCHAR(80), -- untuk tujuan identitas
    x NUMERIC(10,2) NOT NULL DEFAULT 60,
    y NUMERIC(10,2) NOT NULL DEFAULT 60,
    ukuran NUMERIC(10,2) NOT NULL DEFAULT 90,
    FOREIGN KEY (organisasi_id, versi_id) REFERENCES dokumen_versi(organisasi_id, versi_id) ON DELETE CASCADE
);

CREATE TABLE template_email (
    template_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organisasi_id UUID NOT NULL REFERENCES organisasi(organisasi_id) ON DELETE CASCADE,
    dokumen_id UUID,
    nama VARCHAR(255) NOT NULL,
    kategori VARCHAR(50) NOT NULL DEFAULT 'undangan', -- 'undangan', 'pengumuman', 'pengingat', 'sertifikat'
    subjek VARCHAR(500) NOT NULL,
    isi_teks TEXT NOT NULL, -- Format teks terstruktur (tanpa HTML mentah untuk pengguna non-IT)
    blok_isi JSONB NOT NULL DEFAULT '[]'::jsonb, -- Blok paragraf/daftar/tombol/tautan untuk editor visual
    variabel_terdeteksi TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    jumlah_dipakai INTEGER NOT NULL DEFAULT 0,
    created_by UUID REFERENCES pengguna(pengguna_id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ,
    UNIQUE (organisasi_id, template_id),
    FOREIGN KEY (organisasi_id, dokumen_id) REFERENCES dokumen(organisasi_id, dokumen_id) ON DELETE SET NULL
);

CREATE INDEX idx_template_email_org ON template_email(organisasi_id);

-- =====================================================
-- 4. IMPOR, KAMPANYE, PENERIMA, PERCOBAAN KIRIM, DAFTAR TEKAN
-- =====================================================
CREATE TABLE daftar_tekan (
    tekan_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organisasi_id UUID NOT NULL REFERENCES organisasi(organisasi_id) ON DELETE CASCADE,
    email VARCHAR(255) NOT NULL,
    alasan VARCHAR(100) NOT NULL DEFAULT 'keluhan', -- 'pantul_keras', 'keluhan', 'berhenti_langganan', 'manual'
    catatan TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organisasi_id, email)
);

CREATE INDEX idx_daftar_tekan_org_email ON daftar_tekan(organisasi_id, email);

CREATE TABLE impor_file (
    impor_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organisasi_id UUID NOT NULL REFERENCES organisasi(organisasi_id) ON DELETE CASCADE,
    berkas_id UUID,
    nama_file VARCHAR(255) NOT NULL,
    total_baris INTEGER NOT NULL DEFAULT 0,
    jumlah_kolom INTEGER NOT NULL DEFAULT 0,
    jumlah_valid INTEGER NOT NULL DEFAULT 0,
    jumlah_format_salah INTEGER NOT NULL DEFAULT 0,
    jumlah_duplikat INTEGER NOT NULL DEFAULT 0,
    jumlah_ditekan INTEGER NOT NULL DEFAULT 0,
    kolom_header TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    pemetaan_kolom JSONB NOT NULL DEFAULT '{}'::jsonb, -- {"kolom_file": "nama_variabel"}
    contoh_baris JSONB NOT NULL DEFAULT '[]'::jsonb,
    baris_dilewati JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_by UUID REFERENCES pengguna(pengguna_id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organisasi_id, impor_id),
    FOREIGN KEY (organisasi_id, berkas_id) REFERENCES berkas(organisasi_id, berkas_id) ON DELETE SET NULL
);

CREATE TABLE kampanye (
    kampanye_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organisasi_id UUID NOT NULL REFERENCES organisasi(organisasi_id) ON DELETE CASCADE,
    impor_id UUID,
    pengirim_id UUID,
    template_id UUID,
    dokumen_id UUID,
    dokumen_versi_id UUID,
    created_by UUID REFERENCES pengguna(pengguna_id),
    nama VARCHAR(255) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'draf', -- 'draf', 'terjadwal', 'berjalan', 'dijeda', 'selesai', 'dibatalkan'
    langkah_terakhir INTEGER NOT NULL DEFAULT 1,
    nama_tampil_pengirim VARCHAR(255),
    balas_ke VARCHAR(255),
    subjek VARCHAR(500),
    isi_teks TEXT,
    blok_isi JSONB NOT NULL DEFAULT '[]'::jsonb,
    pakai_dokumen BOOLEAN NOT NULL DEFAULT FALSE,
    pola_nama_lampiran VARCHAR(255) DEFAULT 'Dokumen_{{nama}}.pdf',
    cara_kirim_dokumen VARCHAR(30) DEFAULT 'lampiran', -- 'lampiran', 'tautan'
    email_uji_terakhir VARCHAR(255),
    email_uji_dikirim_pada TIMESTAMPTZ,
    dijadwalkan_pada TIMESTAMPTZ,
    mulai_pada TIMESTAMPTZ,
    selesai_pada TIMESTAMPTZ,
    total_penerima INTEGER NOT NULL DEFAULT 0,
    total_terkirim INTEGER NOT NULL DEFAULT 0,
    total_gagal INTEGER NOT NULL DEFAULT 0,
    total_dibuka INTEGER NOT NULL DEFAULT 0,
    total_diklik INTEGER NOT NULL DEFAULT 0,
    retensi_sampai TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ,
    UNIQUE (organisasi_id, kampanye_id),
    FOREIGN KEY (organisasi_id, impor_id) REFERENCES impor_file(organisasi_id, impor_id) ON DELETE SET NULL,
    FOREIGN KEY (organisasi_id, pengirim_id) REFERENCES pengirim(organisasi_id, pengirim_id) ON DELETE SET NULL,
    FOREIGN KEY (organisasi_id, template_id) REFERENCES template_email(organisasi_id, template_id) ON DELETE SET NULL,
    FOREIGN KEY (organisasi_id, dokumen_id) REFERENCES dokumen(organisasi_id, dokumen_id) ON DELETE SET NULL,
    FOREIGN KEY (organisasi_id, dokumen_versi_id) REFERENCES dokumen_versi(organisasi_id, versi_id) ON DELETE SET NULL
);

CREATE INDEX idx_kampanye_org_status ON kampanye(organisasi_id, status);

CREATE TABLE kampanye_penerima (
    penerima_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organisasi_id UUID NOT NULL,
    kampanye_id UUID NOT NULL,
    nomor_baris INTEGER NOT NULL DEFAULT 1,
    email VARCHAR(255) NOT NULL,
    nama VARCHAR(255) NOT NULL DEFAULT '',
    data_variabel JSONB NOT NULL DEFAULT '{}'::jsonb,
    status VARCHAR(30) NOT NULL DEFAULT 'menunggu', -- 'menunggu', 'terkirim', 'gagal', 'dilewati'
    alasan_status TEXT,
    jumlah_coba INTEGER NOT NULL DEFAULT 0,
    terkirim_pada TIMESTAMPTZ,
    dibuka_pada TIMESTAMPTZ,
    diklik_pada TIMESTAMPTZ,
    jumlah_dibuka INTEGER NOT NULL DEFAULT 0,
    jumlah_diklik INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organisasi_id, penerima_id),
    FOREIGN KEY (organisasi_id, kampanye_id) REFERENCES kampanye(organisasi_id, kampanye_id) ON DELETE CASCADE
);

CREATE INDEX idx_kp_kampanye_status ON kampanye_penerima(kampanye_id, status);
CREATE INDEX idx_kp_org ON kampanye_penerima(organisasi_id);

CREATE TABLE percobaan_kirim (
    percobaan_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organisasi_id UUID NOT NULL,
    kampanye_id UUID NOT NULL,
    penerima_id UUID NOT NULL,
    pengirim_id UUID,
    percobaan_ke INTEGER NOT NULL DEFAULT 1,
    status VARCHAR(30) NOT NULL, -- 'berhasil', 'gagal_sementara', 'gagal_permanen'
    kode_smtp VARCHAR(40),
    pesan_hasil TEXT,
    message_id VARCHAR(255),
    simulasi BOOLEAN NOT NULL DEFAULT FALSE,
    dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    FOREIGN KEY (organisasi_id, kampanye_id) REFERENCES kampanye(organisasi_id, kampanye_id) ON DELETE CASCADE,
    FOREIGN KEY (organisasi_id, penerima_id) REFERENCES kampanye_penerima(organisasi_id, penerima_id) ON DELETE CASCADE,
    FOREIGN KEY (organisasi_id, pengirim_id) REFERENCES pengirim(organisasi_id, pengirim_id) ON DELETE SET NULL
);

CREATE INDEX idx_percobaan_kampanye ON percobaan_kirim(kampanye_id);

-- =====================================================
-- 5. VERIFIKASI DOKUMEN TERBIT, ABSENSI ACARA, AUDIT LOG
-- =====================================================
CREATE TABLE dokumen_terbit (
    terbit_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organisasi_id UUID NOT NULL,
    kampanye_id UUID,
    penerima_id UUID,
    dokumen_id UUID,
    versi_id UUID,
    kode_verifikasi VARCHAR(80) NOT NULL UNIQUE,
    nomor_dokumen VARCHAR(150) NOT NULL,
    nama_penerima VARCHAR(255) NOT NULL,
    nama_kegiatan VARCHAR(255) NOT NULL,
    nama_penerbit VARCHAR(255) NOT NULL,
    tanggal_terbit DATE NOT NULL DEFAULT CURRENT_DATE,
    status VARCHAR(30) NOT NULL DEFAULT 'sah', -- 'sah', 'dicabut'
    berkas_id UUID,
    jumlah_verifikasi INTEGER NOT NULL DEFAULT 0,
    terakhir_diverifikasi_pada TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organisasi_id, terbit_id),
    FOREIGN KEY (organisasi_id) REFERENCES organisasi(organisasi_id) ON DELETE CASCADE,
    FOREIGN KEY (organisasi_id, kampanye_id) REFERENCES kampanye(organisasi_id, kampanye_id) ON DELETE SET NULL,
    FOREIGN KEY (organisasi_id, penerima_id) REFERENCES kampanye_penerima(organisasi_id, penerima_id) ON DELETE SET NULL,
    FOREIGN KEY (organisasi_id, dokumen_id) REFERENCES dokumen(organisasi_id, dokumen_id) ON DELETE SET NULL,
    FOREIGN KEY (organisasi_id, versi_id) REFERENCES dokumen_versi(organisasi_id, versi_id) ON DELETE SET NULL,
    FOREIGN KEY (organisasi_id, berkas_id) REFERENCES berkas(organisasi_id, berkas_id) ON DELETE SET NULL
);

CREATE INDEX idx_dokumen_terbit_kode ON dokumen_terbit(kode_verifikasi);
CREATE INDEX idx_dokumen_terbit_org ON dokumen_terbit(organisasi_id);

CREATE TABLE acara (
    acara_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organisasi_id UUID NOT NULL REFERENCES organisasi(organisasi_id) ON DELETE CASCADE,
    kampanye_id UUID,
    nama VARCHAR(255) NOT NULL,
    lokasi VARCHAR(255),
    mulai_pada TIMESTAMPTZ,
    selesai_pada TIMESTAMPTZ,
    token_pindai VARCHAR(120) NOT NULL UNIQUE,
    status VARCHAR(30) NOT NULL DEFAULT 'aktif',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organisasi_id, acara_id),
    FOREIGN KEY (organisasi_id, kampanye_id) REFERENCES kampanye(organisasi_id, kampanye_id) ON DELETE SET NULL
);

CREATE TABLE kehadiran (
    kehadiran_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organisasi_id UUID NOT NULL,
    acara_id UUID NOT NULL,
    penerima_id UUID,
    kode_peserta VARCHAR(120) NOT NULL,
    nama_peserta VARCHAR(255) NOT NULL,
    dipindai_oleh UUID REFERENCES pengguna(pengguna_id),
    dipindai_pada TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (acara_id, kode_peserta),
    FOREIGN KEY (organisasi_id, acara_id) REFERENCES acara(organisasi_id, acara_id) ON DELETE CASCADE,
    FOREIGN KEY (organisasi_id, penerima_id) REFERENCES kampanye_penerima(organisasi_id, penerima_id) ON DELETE SET NULL
);

CREATE TABLE audit_log (
    audit_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organisasi_id UUID REFERENCES organisasi(organisasi_id) ON DELETE SET NULL,
    aktor_id UUID REFERENCES pengguna(pengguna_id) ON DELETE SET NULL,
    aktor_peran VARCHAR(50),
    aksi VARCHAR(120) NOT NULL,
    entitas VARCHAR(80),
    entitas_id UUID,
    ringkasan TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_org_created ON audit_log(organisasi_id, created_at DESC);
CREATE INDEX idx_audit_created ON audit_log(created_at DESC);

-- =====================================================
-- ROW LEVEL SECURITY (RLS)
-- =====================================================
ALTER TABLE organisasi ENABLE ROW LEVEL SECURITY;
ALTER TABLE keanggotaan ENABLE ROW LEVEL SECURITY;
ALTER TABLE undangan ENABLE ROW LEVEL SECURITY;
ALTER TABLE sesi_pengguna ENABLE ROW LEVEL SECURITY;
ALTER TABLE pengirim ENABLE ROW LEVEL SECURITY;
ALTER TABLE pengirim_pemakaian_harian ENABLE ROW LEVEL SECURITY;
ALTER TABLE berkas ENABLE ROW LEVEL SECURITY;
ALTER TABLE font ENABLE ROW LEVEL SECURITY;
ALTER TABLE penomoran ENABLE ROW LEVEL SECURITY;
ALTER TABLE dokumen ENABLE ROW LEVEL SECURITY;
ALTER TABLE dokumen_versi ENABLE ROW LEVEL SECURITY;
ALTER TABLE dokumen_variabel ENABLE ROW LEVEL SECURITY;
ALTER TABLE dokumen_barcode ENABLE ROW LEVEL SECURITY;
ALTER TABLE template_email ENABLE ROW LEVEL SECURITY;
ALTER TABLE daftar_tekan ENABLE ROW LEVEL SECURITY;
ALTER TABLE impor_file ENABLE ROW LEVEL SECURITY;
ALTER TABLE kampanye ENABLE ROW LEVEL SECURITY;
ALTER TABLE kampanye_penerima ENABLE ROW LEVEL SECURITY;
ALTER TABLE percobaan_kirim ENABLE ROW LEVEL SECURITY;
ALTER TABLE dokumen_terbit ENABLE ROW LEVEL SECURITY;
ALTER TABLE acara ENABLE ROW LEVEL SECURITY;
ALTER TABLE kehadiran ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;

-- Helper inline expression: current_setting('app.organisasi_id', true) atau admin pusat
CREATE POLICY org_select ON organisasi
    USING (
        organisasi_id = NULLIF(current_setting('app.organisasi_id', true), '')::UUID
        OR current_setting('app.is_admin_pusat', true) = 'true'
    );

CREATE POLICY keanggotaan_rls ON keanggotaan
    USING (organisasi_id = NULLIF(current_setting('app.organisasi_id', true), '')::UUID);

CREATE POLICY undangan_rls ON undangan
    USING (organisasi_id = NULLIF(current_setting('app.organisasi_id', true), '')::UUID);

CREATE POLICY sesi_rls ON sesi_pengguna
    USING (pengguna_id = NULLIF(current_setting('app.current_user_id', true), '')::UUID);

CREATE POLICY pengirim_rls ON pengirim
    USING (organisasi_id = NULLIF(current_setting('app.organisasi_id', true), '')::UUID);

CREATE POLICY pengirim_pemakaian_rls ON pengirim_pemakaian_harian
    USING (organisasi_id = NULLIF(current_setting('app.organisasi_id', true), '')::UUID);

CREATE POLICY berkas_rls ON berkas
    USING (organisasi_id = NULLIF(current_setting('app.organisasi_id', true), '')::UUID);

CREATE POLICY font_rls ON font
    USING (organisasi_id = NULLIF(current_setting('app.organisasi_id', true), '')::UUID);

CREATE POLICY penomoran_rls ON penomoran
    USING (organisasi_id = NULLIF(current_setting('app.organisasi_id', true), '')::UUID);

CREATE POLICY dokumen_rls ON dokumen
    USING (organisasi_id = NULLIF(current_setting('app.organisasi_id', true), '')::UUID);

CREATE POLICY dokumen_versi_rls ON dokumen_versi
    USING (organisasi_id = NULLIF(current_setting('app.organisasi_id', true), '')::UUID);

CREATE POLICY dokumen_variabel_rls ON dokumen_variabel
    USING (organisasi_id = NULLIF(current_setting('app.organisasi_id', true), '')::UUID);

CREATE POLICY dokumen_barcode_rls ON dokumen_barcode
    USING (organisasi_id = NULLIF(current_setting('app.organisasi_id', true), '')::UUID);

CREATE POLICY template_email_rls ON template_email
    USING (organisasi_id = NULLIF(current_setting('app.organisasi_id', true), '')::UUID);

CREATE POLICY daftar_tekan_rls ON daftar_tekan
    USING (organisasi_id = NULLIF(current_setting('app.organisasi_id', true), '')::UUID);

CREATE POLICY impor_file_rls ON impor_file
    USING (organisasi_id = NULLIF(current_setting('app.organisasi_id', true), '')::UUID);

CREATE POLICY kampanye_rls ON kampanye
    USING (organisasi_id = NULLIF(current_setting('app.organisasi_id', true), '')::UUID);

CREATE POLICY kampanye_penerima_rls ON kampanye_penerima
    USING (organisasi_id = NULLIF(current_setting('app.organisasi_id', true), '')::UUID);

CREATE POLICY percobaan_kirim_rls ON percobaan_kirim
    USING (organisasi_id = NULLIF(current_setting('app.organisasi_id', true), '')::UUID);

CREATE POLICY dokumen_terbit_rls ON dokumen_terbit
    USING (organisasi_id = NULLIF(current_setting('app.organisasi_id', true), '')::UUID);

CREATE POLICY acara_rls ON acara
    USING (organisasi_id = NULLIF(current_setting('app.organisasi_id', true), '')::UUID);

CREATE POLICY kehadiran_rls ON kehadiran
    USING (organisasi_id = NULLIF(current_setting('app.organisasi_id', true), '')::UUID);

CREATE POLICY audit_log_rls ON audit_log
    USING (
        organisasi_id = NULLIF(current_setting('app.organisasi_id', true), '')::UUID
        OR current_setting('app.is_admin_pusat', true) = 'true'
    );

-- =====================================================
-- TRIGGER UPDATED_AT
-- =====================================================
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE 'plpgsql';

CREATE TRIGGER trg_paket_updated BEFORE UPDATE ON paket FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_organisasi_updated BEFORE UPDATE ON organisasi FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_pengguna_updated BEFORE UPDATE ON pengguna FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_keanggotaan_updated BEFORE UPDATE ON keanggotaan FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_pengirim_updated BEFORE UPDATE ON pengirim FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_penomoran_updated BEFORE UPDATE ON penomoran FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_dokumen_updated BEFORE UPDATE ON dokumen FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_template_email_updated BEFORE UPDATE ON template_email FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_kampanye_updated BEFORE UPDATE ON kampanye FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_kampanye_penerima_updated BEFORE UPDATE ON kampanye_penerima FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
