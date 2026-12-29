# PRD - Gomail Aplikasi Broadcast Email

## Overview
Aplikasi web untuk broadcast email ke banyak penerima dengan sertifikat.

## User Roles
| Role | Permissions |
|------|-------------|
| Admin | Semua fitur, termasuk manajemen user & organisasi |
| User | Broadcast email, manage template, view stats |

## Core Features

### 1. Authentication & Authorization
- Email + Password login (argon2id hashing)
- 2FA TOTP untuk admin account
- Rate limiting: 3 failed attempts → 10 min lockout
- Session timeout: 5 menit (HttpOnly, Secure cookie)
- Reset token timeout: 3 menit

### 2. Broadcast Email
- Upload CSV/Excel penerima
- Template email (subject, body HTML)
- Schedule broadcast
- Real-time tracking (sent, opened, clicked)

### 3. Sertifikat
- Generate sertifikat otomatis setelah email dikirim
- Format PDF dengan custom branding
- Download sertifikat per penerima
- Relasi 1:M (satu broadcast → banyak sertifikat)

### 4. Template Management
- CRUD template email
- Template variable: `{{nama}}`, `{{email}}`, `{{token}}`
- Template sertifikat (HTML/CSS custom)

### 5. Dashboard & Analytics
- Total email terkirim
- Open rate, click rate
- Top recipient organisasi

## Tech Stack
- Frontend: Next.js 14 + TypeScript + Tailwind CSS + shadcn/ui
- Backend: Next.js API Routes + PostgreSQL
- Auth: NextAuth.js (custom provider)
- Email: Nodemailer
- PDF: pdfkit