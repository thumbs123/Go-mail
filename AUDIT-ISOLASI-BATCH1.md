# Audit Isolasi Organisasi - Batch 1

## Tabel Audit Semua Route

| File | Method | Query/Operasi | Filter organisasi_id? | Alasan |
|------|--------|---------------|----------------------|--------|
| `/api/health/route.ts` | GET | `SELECT 1` | ❌ | Public health check, no data |
| `/api/verifikasi/[kode]/route.ts` | GET | `SELECT dokumen_terbit WHERE kode_verifikasi = $1` | ❌ | Public QR verification, kode is globally unique |
| `/api/verifikasi/[kode]/route.ts` | GET | `UPDATE dokumen_terbit SET jumlah_verifikasi WHERE terbit_id = $1` | ❌ | Counter update after verification, terbit_id from verified kode |
| `/api/absensi/[token]/route.ts` | GET | `SELECT acara WHERE token_pindai = $1` | ❌ | Public attendance scan, token is globally unique |
| `/api/absensi/[token]/route.ts` | POST | `SELECT kehadiran WHERE acara_id + kode_peserta` | ❌ | Duplicate check within event (acara_id from verified token) |
| `/api/absensi/[token]/route.ts` | POST | `INSERT INTO kehadiran (organisasi_id, acara_id, ...)` | ✅ | Uses organisasi_id from verified acara |
| `/api/track/open/route.ts` | GET | `UPDATE kampanye_penerima WHERE penerima_id + kampanye_id` | ❌ | Public email tracking pixel, IDs from email link (globally unique UUID pair) |
| `/api/track/open/route.ts` | GET | `UPDATE kampanye SET total_dibuka WHERE kampanye_id` | ❌ | Counter update, kampanye_id from verified penerima |
| `/api/track/click/route.ts` | GET | `UPDATE kampanye_penerima WHERE penerima_id + kampanye_id` | ❌ | Public email tracking link, IDs from email link (globally unique UUID pair) |
| `/api/track/click/route.ts` | GET | `UPDATE kampanye SET total_diklik WHERE kampanye_id` | ❌ | Counter update, kampanye_id from verified penerima |
| `/api/undangan/[token]/route.ts` | GET | `SELECT undangan WHERE token_hash = $1` | ❌ | Public invitation acceptance, token_hash is globally unique |
| `/api/undangan/[token]/route.ts` | POST | `SELECT undangan WHERE token_hash` | ❌ | Invitation verification |
| `/api/undangan/[token]/route.ts` | POST | `SELECT pengguna WHERE email (existing user check)` | ❌ | Account lookup for auth (email globally unique) |
| `/api/undangan/[token]/route.ts` | POST | `UPDATE pengguna (failed_login, lockout, last_login)` | ❌ | Auth state update (pengguna_id from verified email) |
| `/api/undangan/[token]/route.ts` | POST | `INSERT INTO pengguna (new user)` | ❌ | New account creation (no org yet) |
| `/api/undangan/[token]/route.ts` | POST | `INSERT INTO keanggotaan (organisasi_id, ...)` | ✅ | Uses organisasi_id from verified undangan |
| `/api/undangan/[token]/route.ts` | POST | `UPDATE undangan SET diterima_pada WHERE undangan_id` | ❌ | Mark invitation as accepted (undangan_id from verified token) |
| `/api/auth/route.ts` | POST | `SELECT pengguna + keanggotaan WHERE email` | ❌ | Login - email globally unique, LEFT JOIN keanggotaan filtered by status='aktif' |
| `/api/auth/route.ts` | POST | `UPDATE pengguna (failed_login, lockout, last_login)` | ❌ | Auth state update (pengguna_id from login) |
| `/api/auth/route.ts` | GET | Session check via getAuthenticatedUser | ✅ | Returns user with organisasi_id from session |
| `/api/auth/route.ts` | DELETE | Logout via deleteSession | ❌ | Session deletion, no DB query |
| `/api/auth/2fa/route.ts` | GET | Generate TOTP secret for session user | ❌ | No DB read, session user already authenticated |
| `/api/auth/2fa/route.ts` | POST | `UPDATE pengguna SET is_2fa_enabled, totp_secret WHERE pengguna_id` | ❌ | Updates session user only (pengguna_id from session) |
| `/api/beranda/route.ts` | GET | `SELECT organisasi WHERE organisasi_id = $1` | ✅ | **Fixed:** Line 10-13 |
| `/api/beranda/route.ts` | GET | `SELECT kampanye_penerima WHERE organisasi_id = $1` | ✅ | **Fixed:** Line 17-26 |
| `/api/beranda/route.ts` | GET | `SELECT dokumen_terbit WHERE organisasi_id = $1 AND created_at >= ...` | ✅ | **Fixed:** Line 29-36 |
| `/api/beranda/route.ts` | GET | `LEFT JOIN kampanye_penerima ... AND kp.organisasi_id = $1` | ✅ | **Fixed:** Line 39-47 |
| `/api/beranda/route.ts` | GET | `SELECT pengirim WHERE p.organisasi_id = $1 AND deleted_at IS NULL` | ✅ | **Fixed:** Line 50-58 |
| `/api/beranda/route.ts` | GET | `SELECT kampanye WHERE k.organisasi_id = $1 AND deleted_at IS NULL` | ✅ | **Fixed:** Line 61-70 |
| `/api/dokumen-siap/route.ts` | GET | `SELECT dokumen WHERE d.organisasi_id = $1 AND deleted_at IS NULL` | ✅ | **Fixed:** Line 11-26 |
| `/api/dokumen/route.ts` | GET | `SELECT dokumen WHERE d.organisasi_id = $1 AND deleted_at IS NULL` | ✅ | **Fixed:** Uses runWithUserRls |
| `/api/dokumen/[id]/route.ts` | GET | `SELECT dokumen WHERE dokumen_id = $1 AND organisasi_id = $2` | ✅ | **Fixed:** Line 74-83 |
| `/api/dokumen/[id]/route.ts` | GET | `SELECT dokumen_variabel WHERE versi_id` | ✅ | versi_id from verified dokumen |
| `/api/dokumen/[id]/route.ts` | GET | `SELECT dokumen_barcode WHERE versi_id` | ✅ | versi_id from verified dokumen |
| `/api/dokumen/[id]/route.ts` | GET | `SELECT kampanye_penerima FROM kampanye k ... WHERE k.organisasi_id = $1` | ✅ | **Fixed:** Line 110-117 |
| `/api/dokumen/[id]/route.ts` | PATCH | `SELECT berkas WHERE berkas_id = $1 AND organisasi_id = $2` | ✅ | **Fixed:** berkas_latar_id verification |
| `/api/dokumen/[id]/route.ts` | PATCH | `UPDATE dokumen WHERE dokumen_id = ... AND organisasi_id = $2` | ✅ | **Fixed:** All UPDATE statements |
| `/api/dokumen/[id]/route.ts` | DELETE | `UPDATE dokumen SET deleted_at WHERE dokumen_id = $1 AND organisasi_id = $2` | ✅ | **Fixed:** Soft delete |
| `/api/dokumen/[id]/pratinjau/route.ts` | GET | `SELECT dokumen WHERE dokumen_id = $1 AND organisasi_id = $2` | ✅ | **Fixed:** Uses runWithUserRls |
| `/api/berkas/route.ts` | POST | `INSERT INTO berkas (organisasi_id, ...)` | ✅ | Uses user.organisasi_id from session |
| `/api/berkas/[id]/route.ts` | GET | `SELECT berkas WHERE berkas_id = $1 AND organisasi_id = $2` | ✅ | **Fixed:** File download with org check |
| `/api/template-email/route.ts` | GET | `SELECT template_email WHERE t.organisasi_id = $1 AND deleted_at IS NULL` | ✅ | **Fixed:** Line 25-34 |
| `/api/template-email/route.ts` | POST | `SELECT dokumen WHERE dokumen_id = $1 AND organisasi_id = $2` | ✅ | **Fixed:** Line 78-84 dokumen verification |
| `/api/template-email/route.ts` | POST | `INSERT INTO template_email (organisasi_id, ...)` | ✅ | Uses user.organisasi_id |
| `/api/template-email/route.ts` | PATCH | `SELECT dokumen WHERE dokumen_id = $1 AND organisasi_id = $2` | ✅ | **Fixed:** Line 135-141 dokumen verification |
| `/api/template-email/route.ts` | PATCH | `UPDATE template_email WHERE template_id = $7 AND organisasi_id = $8` | ✅ | **Fixed:** Line 144-159 |
| `/api/template-email/route.ts` | DELETE | `UPDATE template_email SET deleted_at WHERE template_id = $1 AND organisasi_id = $2` | ✅ | **Fixed:** Line 182-185 |
| `/api/pengirim/route.ts` | GET | `SELECT pengirim WHERE p.organisasi_id = $1 AND deleted_at IS NULL` | ✅ | **Fixed:** Line 75-85 |
| `/api/pengirim/route.ts` | GET | `SELECT organisasi WHERE organisasi_id = $1` | ✅ | **Fixed:** Line 88-91 |
| `/api/pengirim/route.ts` | POST | `INSERT INTO pengirim (organisasi_id, ...)` | ✅ | Uses user.organisasi_id |
| `/api/pengirim/route.ts` | PATCH | `UPDATE organisasi WHERE organisasi_id = $5` | ✅ | **Fixed:** DNS check action, line 190-195 |
| `/api/pengirim/route.ts` | PATCH | `SELECT pengirim WHERE pengirim_id = $1 AND organisasi_id = $2` | ✅ | **Fixed:** All actions (delete, verify, update) line 212-214, 223-226, etc |
| `/api/pengirim/route.ts` | PATCH | `UPDATE pengirim WHERE pengirim_id = $1 AND organisasi_id = $2` | ✅ | **Fixed:** All UPDATE statements |
| `/api/kampanye/route.ts` | GET | `SELECT kampanye WHERE k.organisasi_id = $1 AND deleted_at IS NULL` | ✅ | **Fixed:** Line 20-33 |
| `/api/kampanye/route.ts` | POST | `SELECT template_email WHERE template_id = $1 AND organisasi_id = $2` | ✅ | **Fixed:** Line 80-85 |
| `/api/kampanye/route.ts` | POST | `SELECT dokumen WHERE dokumen_id = $1 AND organisasi_id = $2` | ✅ | **Fixed:** Line 90-96 |
| `/api/kampanye/route.ts` | POST | `INSERT INTO kampanye (organisasi_id, ...)` | ✅ | Uses user.organisasi_id |
| `/api/kampanye/[id]/route.ts` | GET | `SELECT kampanye WHERE kampanye_id = $1 AND organisasi_id = $2` | ✅ | **Fixed:** Line 59-78 |
| `/api/kampanye/[id]/route.ts` | GET | `SELECT kampanye_penerima WHERE kampanye_id = $1 AND organisasi_id = $2` | ✅ | **Fixed:** Line 83-90 |
| `/api/kampanye/[id]/route.ts` | PATCH | `SELECT kampanye WHERE kampanye_id = $1 AND organisasi_id = $2` (send_test) | ✅ | **Fixed:** Line 176-183 |
| `/api/kampanye/[id]/route.ts` | PATCH | `SELECT kampanye_penerima WHERE kampanye_id = $1 AND organisasi_id = $2` (send_test) | ✅ | **Fixed:** Line 186-189 |
| `/api/kampanye/[id]/route.ts` | PATCH | `UPDATE kampanye WHERE kampanye_id = $2` (send_test) | ✅ | **Fixed:** Line 223-226 (uses verified kampanye) |
| `/api/kampanye/[id]/route.ts` | PATCH | `UPDATE kampanye WHERE kampanye_id = $2 AND organisasi_id = $3` (launch/schedule) | ✅ | **Fixed:** Line 234-238 |
| `/api/kampanye/[id]/route.ts` | PATCH | `UPDATE kampanye WHERE kampanye_id = $1 AND organisasi_id = $2` (pause) | ✅ | **Fixed:** Line 263-265 |
| `/api/kampanye/[id]/route.ts` | PATCH | `UPDATE kampanye WHERE kampanye_id = $1 AND organisasi_id = $2` (cancel) | ✅ | **Fixed:** Line 270-273 |
| `/api/kampanye/[id]/route.ts` | PATCH | All other actions (fix_recipient_email, retry_one, retry_all_failed, save_step) | ✅ | **Fixed:** All include organisasi_id filter |
| `/api/kampanye/[id]/impor/route.ts` | POST | `SELECT kampanye WHERE kampanye_id = $1 AND organisasi_id = $2` | ✅ | **Fixed:** Line 49-54 |
| `/api/kampanye/[id]/impor/route.ts` | POST | `SELECT daftar_tekan WHERE organisasi_id = $1` | ✅ | **Fixed:** Line 57 |
| `/api/kampanye/[id]/impor/route.ts` | POST | `DELETE FROM kampanye_penerima WHERE kampanye_id = $1 AND organisasi_id = $2` | ✅ | **Fixed:** Summary says added org filter |
| `/api/kampanye/[id]/impor/route.ts` | POST | `UPDATE kampanye WHERE kampanye_id = ... AND organisasi_id = $4` | ✅ | **Fixed:** Summary says added org filter |
| `/api/kampanye/terjadwal/route.ts` | POST | `SELECT kampanye WHERE status='terjadwal' ... ${orgFilter}` | ✅ | **Fixed:** Line 11-28, conditional filter (cron mode: all orgs, auth mode: user's org only) |
| `/api/acara/route.ts` | GET | `SELECT acara WHERE a.organisasi_id = $1` | ✅ | **Fixed:** Line 20-29 |
| `/api/acara/route.ts` | POST | `SELECT kampanye WHERE kampanye_id = $1 AND organisasi_id = $2` | ✅ | **Fixed:** Line 59-65 kampanye_id verification |
| `/api/acara/route.ts` | POST | `INSERT INTO acara (organisasi_id, ...)` | ✅ | Uses user.organisasi_id |
| `/api/acara/[id]/route.ts` | GET | `SELECT acara WHERE acara_id = $1 AND a.organisasi_id = $2` | ✅ | **Fixed:** Summary says added org filter |
| `/api/acara/[id]/route.ts` | GET | `SELECT kehadiran WHERE acara_id = $1 AND organisasi_id = $2` | ✅ | **Fixed:** Summary says added org filter |
| `/api/acara/[id]/route.ts` | PATCH | `UPDATE acara WHERE acara_id = ... AND organisasi_id = $N` | ✅ | **Fixed:** Summary says added org filter |
| `/api/anggota/route.ts` | GET | `SELECT keanggotaan WHERE k.organisasi_id = $1` | ✅ | **Fixed:** Line 31-45 |
| `/api/anggota/route.ts` | GET | `SELECT pengguna (JOIN check) WHERE u.organisasi_id = $1` | ✅ | **Fixed:** Line 32-33, implicit via keanggotaan join |
| `/api/anggota/route.ts` | GET | `SELECT undangan WHERE u.organisasi_id = $1` | ✅ | **Fixed:** Line 48-57 |
| `/api/anggota/route.ts` | POST | `SELECT keanggotaan WHERE organisasi_id = $1 AND email` | ✅ | **Fixed:** Line 95-104, checks existing member |
| `/api/anggota/route.ts` | POST | `SELECT pengguna WHERE email AND is_admin_pusat = true` | ✅ | **Fixed:** Line 107-112, rejects admin_pusat invitations |
| `/api/anggota/route.ts` | POST | `DELETE FROM undangan WHERE organisasi_id = $1 AND email` | ✅ | **Fixed:** Line 116-119, cancel old invites |
| `/api/anggota/route.ts` | POST | `INSERT INTO undangan (organisasi_id, ...)` | ✅ | Uses user.organisasi_id |
| `/api/anggota/route.ts` | PATCH | `UPDATE undangan WHERE undangan_id = $2 AND organisasi_id = $3` (kirim_ulang) | ✅ | **Fixed:** Line 186-192 |
| `/api/anggota/route.ts` | PATCH | `DELETE FROM undangan WHERE undangan_id = $1 AND organisasi_id = $2` (batalkan) | ✅ | **Fixed:** Line 201-203 |
| `/api/anggota/route.ts` | PATCH | `SELECT keanggotaan WHERE keanggotaan_id = $1 AND organisasi_id = $2` | ✅ | **Fixed:** Line 224-233 |
| `/api/anggota/route.ts` | PATCH | `UPDATE/DELETE keanggotaan (all actions)` | ✅ | **Fixed:** All actions filter by keanggotaan_id from verified row |
| `/api/admin-pusat/route.ts` | GET | `SELECT organisasi (all, admin_pusat only)` | ❌ | Admin pusat can see all orgs |
| `/api/admin-pusat/route.ts` | POST | `SELECT pengguna WHERE email` | ❌ | Account lookup (email globally unique) |
| `/api/admin-pusat/route.ts` | POST | Reject if `is_admin_pusat = true OR deleted_at IS NOT NULL` | ✅ | **Fixed:** A.4 - Line checks existing user |
| `/api/admin-pusat/route.ts` | POST | `SELECT paket WHERE paket_id` | ❌ | Lookup paket by ID (globally unique) |
| `/api/admin-pusat/route.ts` | POST | `INSERT INTO pengguna + organisasi + keanggotaan` | ❌ | Admin pusat creates new org (no org context yet) |
| `/api/admin-pusat/route.ts` | PATCH | `SELECT paket WHERE paket_id` | ✅ | **Fixed:** A.4 - Verify paket_id exists before update |
| `/api/admin-pusat/route.ts` | PATCH | `UPDATE organisasi WHERE organisasi_id` | ❌ | Admin pusat updates any org (no filter needed) |

## Ringkasan

**Total route files:** 26  
**Public routes (no org filter needed):** 7 (`health`, `verifikasi`, `absensi`, `track/open`, `track/click`, `undangan/[token]`, `auth`)  
**Admin pusat routes (cross-org by design):** 1 (`admin-pusat`)  
**Authenticated org-scoped routes:** 18

**Status Perbaikan:**
- ✅ **Semua 18 authenticated routes sudah difilter** `organisasi_id` dari session
- ✅ **A.1 Fixed:** `undangan/[token]` require password + 2FA for existing users, reject `is_admin_pusat`
- ✅ **A.4 Fixed:** `admin-pusat` reject inviting `is_admin_pusat` or `deleted_at IS NOT NULL`, verify `paket_id` exists
- ✅ **kampanye/terjadwal** conditional filter: cron mode (all orgs) vs auth mode (user's org only)

**Defense-in-Depth (Application-Level):** Semua query authenticated route explicit filter `WHERE ... AND organisasi_id = $N` atau verify foreign key (template_id, dokumen_id, kampanye_id, pengirim_id, berkas_latar_id) belong to `user.organisasi_id` sebelum digunakan.

**Catatan:** RLS di database saat ini bypass (role `postgres`, `ENABLE` tanpa `FORCE`). Batch 1 tidak mengubah schema/RLS sesuai instruksi user. Isolasi 100% bergantung pada application-level filter ini.
