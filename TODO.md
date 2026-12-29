# TODO - Gomail Project

## Setup & Infrastructure
- [x] Struktur folder sesuai arsitektur (`apps/web/`, `db/`, `docker/`)
- [x] Initialize Next.js project dengan TypeScript di `apps/web/`
- [x] Setup Tailwind CSS
- [x] Setup Docker & Docker Compose
- [x] Setup PostgreSQL database schema & RLS

## Database
- [x] Setup schema.sql dengan naming convention
- [x] Setup RLS policies
- [x] Setup seed data (`db/seed.sql`)

## Authentication & Authorization
- [x] Implement email + password auth (argon2id) + login/dashboard UI (tanpa register publik)
- [x] Akun seed `superadmin` (akses semua menu), `admin`, `operator`, `validator` (`apps/web/scripts/seed.mjs`)
- [x] Implement 2FA (TOTP) untuk admin (`/api/auth/2fa`, login & settings UI)
- [x] Session management (HttpOnly cookie, 5 menit timeout)
- [x] Rate limiting (3 failed attempts → 10 menit lockout)

## Core Features
- [x] Organisation management (multi-tenant, khusus `superadmin`)
- [x] User management dengan roles (`superadmin`, `admin`, `operator`, `validator`)
- [x] Dynamic menu structure (`menu_t` dengan `menuinduk_id`)
- [x] Permission system (`hakakses_t` per user/menu + bypass `superadmin`)

## Email Broadcast
- [x] Email template management (`/dashboard/template`)
- [x] Recipient management (`/dashboard/penerima` + impor CSV)
- [x] Certificate management (`sertifikat_t` - 1:M relasi + unduh PDF)
- [x] Email sending logic (`nodemailer` + fallback simulasi dev)
- [x] Email log & tracking (`/api/track/open`, `/api/track/click`, `log_t`)

## Admin Panel
- [x] Dashboard (`/dashboard` analytics ringkasan, grafik 7 hari, broadcast terbaru)
- [x] Audit log (`/api/analytics` & tabel log event email di dashboard)
- [x] Settings (`/dashboard/settings` + `/api/profile` profil, ganti password, status SMTP, 2FA)
- [x] Scheduled broadcast (`/api/broadcast/scheduled` + jadwal kirim di UI)

## Testing
- [x] Unit tests (`tests/unit.test.mjs`: TOTP, argon2id, mailer, pdfkit via `node:test`)
- [x] Integration tests (`tests/integration.test.mjs` + `scripts/check-*.mjs`)
- [x] E2E tests (`tests/e2e.spec.ts` Playwright alur browser penuh)

## Deployment
- [x] Docker image build (`docker/Dockerfile`, `docker-compose.yml`, `/api/health`)
- [x] CI/CD setup (`.github/workflows/ci.yml` + `.eslintrc.json`)
- [ ] Production deployment