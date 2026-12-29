# Gomail

Aplikasi broadcast email multi-tenant dengan sertifikat PDF personalisasi, verifikasi QR, absensi kehadiran, dan kontrol akses berbasis peran (RBAC).

## Fitur Utama

- **Multi-tenant** — isolasi data per organisasi dengan Row-Level Security (RLS)
- **Broadcast email** — kirim email massal dengan personalisasi variabel
- **Sertifikat & dokumen PDF** — generate otomatis dengan QR code verifikasi
- **Verifikasi publik** — cek keaslian dokumen via QR atau kode verifikasi
- **Absensi kehadiran** — scan QR di acara untuk catat kehadiran
- **Template email & dokumen** — editor visual dengan variabel dinamis
- **RBAC** — 4 peran organisasi (Admin, Desainer, Pengirim, Pelihat) + Admin Pusat
- **Autentikasi aman** — Argon2id password hashing, 2FA TOTP, session lockout
- **Undangan privat** — onboarding user via token, tanpa registrasi publik

## Stack Teknologi

- **Frontend:** Next.js 14 (App Router), TypeScript, Tailwind CSS, Lucide Icons
- **Backend:** Next.js API Routes, PostgreSQL 15+, Node.js 20+
- **Database:** PostgreSQL 15 dengan Row-Level Security (RLS), UUID primary keys
- **Auth:** Custom session cookies (httpOnly, secure, sameSite), Argon2id, TOTP 2FA
- **Email:** Nodemailer (SMTP), tracking pixel & link
- **PDF:** PDFKit dengan QR code generation
- **Deployment:** Docker Compose (Postgres 15 + Adminer)

## Struktur Direktori

```
gomail/
├── apps/web/               # Next.js 14 app
│   ├── src/
│   │   ├── app/            # App Router pages & API routes
│   │   ├── lib/            # Core libraries (auth, db, mailer, certificate, etc.)
│   │   └── components/     # React components
│   ├── scripts/            # Seed & integration check scripts
│   └── tests/              # Unit & integration tests
├── db/                     # Database schema & seed
│   ├── schema.sql          # PostgreSQL schema dengan RLS
│   └── seed.sql            # Data awal (paket, admin pusat)
├── docker/                 # Docker configs
└── docker-compose.yml      # Postgres + Adminer
```

## Quick Start

### 1. Prerequisites

- Node.js 20+
- npm atau pnpm
- Docker & Docker Compose
- Git

### 2. Clone & Install

```bash
git clone https://github.com/USERNAME/gomail.git
cd gomail
cd apps/web
npm install
```

### 3. Environment Variables

Salin `.env.example` ke `.env.local`:

```bash
cp .env.example .env.local
```

Edit `.env.local` — set minimal:
- `DATABASE_URL` (default: `postgresql://postgres:password@localhost:5434/gomail`)
- `SESSION_SECRET` (generate random 32+ char string)
- `NEXT_PUBLIC_APP_URL` (default: `http://localhost:3000`)
- `CRON_SECRET` (untuk scheduled campaign endpoint)
- `ENCRYPTION_KEY` (32-byte hex untuk encrypt SMTP credentials)

### 4. Start Database

```bash
docker-compose up -d
```

Postgres berjalan di `localhost:5434`, Adminer di `http://localhost:8081`.

### 5. Seed Database

```bash
cd apps/web
npm run seed
```

Default admin pusat: `admin@gomail.local` / `Admin123!`

### 6. Run Development Server

```bash
npm run dev
```

Buka http://localhost:3000

### 7. Run Tests

```bash
npm run test:unit          # Unit tests (lib functions)
npm run test:integration   # Integration tests (API + DB)
```

## Konvensi Kode

### Database Naming

- **Tabel:** singular snake_case (`organisasi`, `kampanye`, `dokumen_terbit`)
- **Primary Key:** `{tabel}_id` UUID (`organisasi_id`, `kampanye_id`)
- **Foreign Key:** sama dengan PK yang direferensi (`organisasi_id`, `paket_id`)
- **Timestamp:** `created_at`, `updated_at`, `deleted_at` (soft delete), `{event}_at` (timestamptz)
- **Composite FK:** `(organisasi_id, foreign_id)` untuk cross-table tenant isolation

### API Routes

- **Auth middleware:** `requireFitur(fitur, aksi)` di `src/lib/auth-guard.ts`
- **Multi-tenant isolation:** semua query filter `organisasi_id = user.organisasi_id` dari session
- **Public routes:** `/api/health`, `/api/verifikasi/[kode]`, `/api/absensi/[token]`, `/api/track/*`
- **Response format:** `{ success: true, data }` atau `{ error: 'pesan' }` (status 4xx/5xx)

### Frontend

- **Komponen:** PascalCase (`DashboardShell.tsx`, `KampanyeCard.tsx`)
- **Hooks:** `use` prefix (`useDashboard`, `useKampanye`)
- **Styling:** Tailwind utility classes, design token di `tailwind.config.js`
- **Icons:** Lucide React

### Security

- **No raw HTML terms to users:** gunakan "teks terformat", "pratinjau", "kotak teks", bukan "HTML"
- **Never log/return secrets:** password, token, `SESSION_SECRET`, `ENCRYPTION_KEY`, SMTP password
- **Input validation:** Zod schemas di API routes
- **SQL injection prevention:** parameterized queries (`$1`, `$2`, ...), no string interpolation
- **XSS prevention:** sanitize user input sebelum render HTML (`text-format.ts`)

## Deployment

### Production Checklist

1. **Environment variables:**
   - Generate strong random `SESSION_SECRET` (32+ chars)
   - Generate `ENCRYPTION_KEY` (64 hex chars: `openssl rand -hex 32`)
   - Generate `CRON_SECRET` untuk scheduled campaigns
   - Set `NEXT_PUBLIC_APP_URL` ke domain produksi (https)
   - Pakai SMTP credentials produksi

2. **Database:**
   - Setup PostgreSQL 15+ dengan RLS enabled
   - Jalankan `db/schema.sql` dan `db/seed.sql`
   - Backup otomatis & retensi

3. **Security headers:**
   - `next.config.js` sudah set CSP, X-Frame-Options, HSTS, dll
   - SSL/TLS certificate via Let's Encrypt atau cloud provider

4. **Rate limiting:**
   - Set `RATE_LIMIT_WINDOW` dan `RATE_LIMIT_MAX` sesuai beban
   - Pertimbangkan Redis untuk distributed rate limit

5. **Monitoring:**
   - Log errors ke external service (Sentry, Datadog, dll)
   - Setup healthcheck (`/api/health`)
   - Alert untuk failed login attempts, quota exhaustion

## License

Proprietary — All rights reserved.

## Kontak

- **Developer:** [Nama Tim/Organisasi]
- **Email:** support@gomail.app
- **Docs:** [Link dokumentasi internal]

---

**Dibuat dengan ❤️ untuk mempermudah broadcast email & sertifikat digital di Indonesia**
