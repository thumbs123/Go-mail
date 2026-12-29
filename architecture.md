# Architecture - Gomail Broadcast Email

## System Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                        Frontend (Next.js)                       │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐               │
│  │  Auth UI    │  │ Broadcast   │  │  Admin UI   │               │
│  │  (Login/2FA)│  │   Panel     │  │   Panel     │               │
│  └─────────────┘  └─────────────┘  └─────────────┘               │
└─────────────────────────────────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│                      API Routes (Next.js)                       │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐               │
│  │  Auth API   │  │ Broadcast   │  │  User API   │               │
│  │             │  │   API       │  │             │               │
│  └─────────────┘  └─────────────┘  └─────────────┘               │
└─────────────────────────────────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│                    PostgreSQL (RLS Enabled)                     │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐               │
│  │  organisasi_t│ │  user_t     │ │  session_t  │               │
│  │  penerima_t │  │  broadcast_t│ │  log_t      │               │
│  │  sertifikat_t││  template_t │ │  menu_t     │               │
│  │  hakakses_t │  │  ...        │ │             │               │
│  └─────────────┘  └─────────────┘  └─────────────┘               │
└─────────────────────────────────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│                        Docker Container                         │
│  ┌─────────────┐  ┌─────────────┐                               │
│  │   Next.js   │  │  Postgres   │                               │
│  │   App       │  │   DB        │                               │
│  └─────────────┘  └─────────────┘                               │
└─────────────────────────────────────────────────────────────────┘
```

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 14 + TypeScript + Tailwind CSS + shadcn/ui |
| Backend | Next.js API Routes |
| Database | PostgreSQL 15+ with RLS |
| Auth | argon2id (password), TOTP (2FA) |
| Container | Docker + Docker Compose |

## Database Naming Convention

- **Tables**: `namatabel_t` (e.g., `user_t`, `organisasi_t`)
- **Primary Key**: `namatabel_id` (e.g., `user_id`, `organisasi_id`)
- **Foreign Key**: `ref_namatabel_id` (e.g., `ref_user_id`)
- **Timestamps**: `created_at`, `updated_at`, `deleted_at`
- **RLS Column**: `organisasi_id` (on all data tables)

## Authentication Flow

```
1. User enters email + password
2. Backend validates credentials (argon2id)
3. If valid → generate session token
4. Store session in database + HttpOnly cookie
5. For admin accounts → require 2FA (TOTP)
6. Session stored with 5-minute timeout
```

## Rate Limiting

- 3 failed login attempts → 10 minute lockout
- Reset/invite token: 3 minutes expiry

## Security Considerations

- HTTPS only
- HttpOnly, Secure, SameSite cookies
- Input validation on all endpoints
- RLS policies on all tables
- Password hashing with argon2id
- SQL injection prevention via parameterized queries

## Deployment

- Docker containerization
- PostgreSQL with RLS enabled
- Environment-based configuration
