import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { z } from 'zod';
import { getClient, query } from '@/lib/db';
import { hashPassword } from '@/lib/auth';
import { createSession } from '@/lib/session';

function hashInviteToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function GET(
  _request: NextRequest,
  { params }: { params: { token: string } }
) {
  const token = params.token?.trim();
  if (!token || token.length < 16) {
    return NextResponse.json({ error: 'Token undangan tidak valid' }, { status: 400 });
  }

  const res = await query(
    `SELECT u.undangan_id, u.email, u.peran, u.kedaluwarsa_pada, u.diterima_pada,
            o.nama AS organisasi_nama, o.status AS organisasi_status, o.deleted_at AS organisasi_deleted,
            EXISTS(SELECT 1 FROM pengguna p WHERE LOWER(p.email) = LOWER(u.email) AND p.deleted_at IS NULL) AS sudah_punya_akun,
            (SELECT p.is_2fa_enabled FROM pengguna p WHERE LOWER(p.email) = LOWER(u.email) AND p.deleted_at IS NULL LIMIT 1) AS requires2fa
     FROM undangan u
     JOIN organisasi o ON o.organisasi_id = u.organisasi_id
     WHERE u.token_hash = $1
     LIMIT 1`,
    [hashInviteToken(token)]
  );

  if (res.rows.length === 0) {
    return NextResponse.json({ error: 'Undangan tidak ditemukan' }, { status: 404 });
  }

  const row = res.rows[0];
  if (row.diterima_pada) {
    return NextResponse.json({ error: 'Undangan ini sudah pernah digunakan' }, { status: 400 });
  }
  if (new Date(row.kedaluwarsa_pada) < new Date()) {
    return NextResponse.json({ error: 'Undangan sudah kedaluwarsa. Minta admin mengirim ulang.' }, { status: 400 });
  }
  if (row.organisasi_status !== 'aktif' || row.organisasi_deleted) {
    return NextResponse.json({ error: 'Organisasi tidak aktif' }, { status: 400 });
  }

  return NextResponse.json({ undangan: row });
}

const acceptSchema = z.object({
  nama: z.string().trim().min(2, 'Nama minimal 2 karakter').max(150).optional(),
  password: z.string().min(8, 'Kata sandi minimal 8 karakter').max(128).optional(),
  totp_code: z.string().length(6).optional(),
});

export async function POST(
  request: NextRequest,
  { params }: { params: { token: string } }
) {
  const token = params.token?.trim();
  if (!token || token.length < 16) {
    return NextResponse.json({ error: 'Token undangan tidak valid' }, { status: 400 });
  }

  const body = await request.json().catch(() => ({}));
  const parsed = acceptSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Data tidak valid' },
      { status: 400 }
    );
  }

  const tokenHash = hashInviteToken(token);
  const client = await getClient();

  let outcome:
    | { error: string; status: 400 | 401 | 404 | 429 }
    | { penggunaId: string; organisasiId: string };

  try {
    await client.query('BEGIN');
    const invRes = await client.query(
      `SELECT u.undangan_id, u.organisasi_id, u.email, u.peran, u.kedaluwarsa_pada, u.diterima_pada
       FROM undangan u
       WHERE u.token_hash = $1
       LIMIT 1`,
      [tokenHash]
    );
    if (invRes.rows.length === 0) {
      await client.query('ROLLBACK');
      outcome = { error: 'Undangan tidak ditemukan', status: 404 };
    } else {
      const inv = invRes.rows[0];
      if (inv.diterima_pada) {
        await client.query('ROLLBACK');
        outcome = { error: 'Undangan sudah pernah diterima', status: 400 };
      } else if (new Date(inv.kedaluwarsa_pada) < new Date()) {
        await client.query('ROLLBACK');
        outcome = { error: 'Undangan sudah kedaluwarsa', status: 400 };
      } else {
        await client.query(`SELECT set_config('app.organisasi_id', $1, true)`, [inv.organisasi_id]);

        const userRes = await client.query(
          `SELECT pengguna_id, email, nama, password_hash, is_2fa_enabled, totp_secret,
                  failed_login_count, session_lockout_until, is_admin_pusat
           FROM pengguna
           WHERE LOWER(email) = LOWER($1) AND deleted_at IS NULL
           LIMIT 1`,
          [inv.email]
        );

        let penggunaId: string;
        let namaUser: string;

        if (userRes.rows.length > 0) {
          const existingUser = userRes.rows[0];

          // Reject admin_pusat from accepting org invitations
          if (existingUser.is_admin_pusat) {
            await client.query('ROLLBACK');
            return NextResponse.json(
              { error: 'Akun admin pusat tidak dapat bergabung ke organisasi' },
              { status: 400 }
            );
          }

          // Existing user MUST authenticate (password + 2FA if enabled)
          if (!parsed.data.password) {
            await client.query('ROLLBACK');
            return NextResponse.json(
              { error: 'Kata sandi wajib diisi untuk akun yang sudah ada' },
              { status: 400 }
            );
          }

          // Check lockout
          if (existingUser.session_lockout_until && new Date(existingUser.session_lockout_until) > new Date()) {
            await client.query('ROLLBACK');
            return NextResponse.json(
              { error: 'Akun terkunci sementara karena terlalu banyak percobaan gagal' },
              { status: 429 }
            );
          }

          // Verify password
          const { verifyPassword } = await import('@/lib/auth');
          const pwValid = await verifyPassword(existingUser.password_hash || '', parsed.data.password);
          if (!pwValid) {
            await client.query(
              `UPDATE pengguna SET failed_login_count = failed_login_count + 1,
               session_lockout_until = CASE WHEN failed_login_count + 1 >= 5 THEN NOW() + INTERVAL '15 minutes' ELSE session_lockout_until END
               WHERE pengguna_id = $1`,
              [existingUser.pengguna_id]
            );
            await client.query('ROLLBACK');
            return NextResponse.json(
              { error: 'Kata sandi salah' },
              { status: 401 }
            );
          }

          // Verify 2FA if enabled
          if (existingUser.is_2fa_enabled) {
            const totpCode = body.totp_code?.trim();
            if (!totpCode) {
              await client.query('ROLLBACK');
              return NextResponse.json(
                { error: '2FA aktif. Kode autentikator wajib diisi' },
                { status: 400 }
              );
            }
            const { verifyTotpCode } = await import('@/lib/totp');
            const totpValid = verifyTotpCode(existingUser.totp_secret || '', totpCode, 1);
            if (!totpValid) {
              await client.query('ROLLBACK');
              return NextResponse.json(
                { error: 'Kode 2FA salah' },
                { status: 401 }
              );
            }
          }

          // Reset failed attempts
          await client.query(
            `UPDATE pengguna SET failed_login_count = 0, session_lockout_until = NULL, last_login_at = NOW() WHERE pengguna_id = $1`,
            [existingUser.pengguna_id]
          );

          penggunaId = existingUser.pengguna_id;
          namaUser = existingUser.nama;
        } else {
          if (!parsed.data.nama || !parsed.data.password) {
            await client.query('ROLLBACK');
            return NextResponse.json(
              { error: 'Nama lengkap dan kata sandi wajib diisi untuk akun baru' },
              { status: 400 }
            );
          }
          const pwHash = await hashPassword(parsed.data.password);
          const newU = await client.query(
            `INSERT INTO pengguna (email, nama, password_hash, last_login_at)
             VALUES ($1, $2, $3, NOW())
             RETURNING pengguna_id, nama`,
            [inv.email.toLowerCase(), parsed.data.nama, pwHash]
          );
          penggunaId = newU.rows[0].pengguna_id;
          namaUser = newU.rows[0].nama;
        }

        await client.query(
          `INSERT INTO keanggotaan (organisasi_id, pengguna_id, peran, status)
           VALUES ($1, $2, $3, 'aktif')
           ON CONFLICT (organisasi_id, pengguna_id) DO UPDATE
             SET peran = EXCLUDED.peran, status = 'aktif'`,
          [inv.organisasi_id, penggunaId, inv.peran]
        );

        await client.query(
          `UPDATE undangan SET diterima_pada = NOW() WHERE undangan_id = $1`,
          [inv.undangan_id]
        );

        await client.query(
          `INSERT INTO audit_log (organisasi_id, aktor_id, aktor_peran, aksi, entitas, entitas_id, ringkasan)
           VALUES ($1, $2, $3, 'terima_undangan', 'keanggotaan', $2, $4)`,
          [inv.organisasi_id, penggunaId, inv.peran, `${namaUser} (${inv.email}) bergabung sebagai ${inv.peran}`]
        );

        await client.query('COMMIT');
        outcome = { penggunaId, organisasiId: inv.organisasi_id };
      }
    }
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  if ('error' in outcome) {
    return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  }

  const sessionToken = await createSession({
    penggunaId: outcome.penggunaId,
    organisasiId: outcome.organisasiId,
    ip: request.headers.get('x-forwarded-for')?.split(',')[0].trim() || undefined,
    userAgent: request.headers.get('user-agent') || undefined,
  });

  const response = NextResponse.json({ ok: true });
  response.cookies.set('session', sessionToken, {
    httpOnly: true,
    secure: (process.env.APP_URL || '').startsWith('https://'),
    sameSite: 'lax',
    maxAge: 8 * 60 * 60,
    path: '/',
  });
  return response;
}
