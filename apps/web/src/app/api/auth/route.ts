import { NextRequest, NextResponse } from 'next/server';
import { verifyPassword } from '@/lib/auth';
import { createSession, deleteSession } from '@/lib/session';
import { getAuthenticatedUser } from '@/lib/auth-guard';
import { query } from '@/lib/db';
import { verifyTotpCode } from '@/lib/totp';
import { z } from 'zod';

const loginSchema = z.object({
  email: z.string().email('Format email tidak valid'),
  password: z.string().min(1, 'Kata sandi wajib diisi'),
  totp_code: z.string().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Input tidak valid' },
        { status: 400 }
      );
    }

    const { email, password, totp_code } = parsed.data;
    const res = await query(
      `SELECT p.pengguna_id, p.email, p.nama, p.password_hash, p.is_admin_pusat,
              p.is_2fa_enabled, p.totp_secret, p.failed_login_count, p.session_lockout_until,
              k.organisasi_id, k.peran
       FROM pengguna p
       LEFT JOIN keanggotaan k ON k.pengguna_id = p.pengguna_id AND k.status = 'aktif'
       WHERE p.email = $1 AND p.deleted_at IS NULL
       ORDER BY k.created_at ASC
       LIMIT 1`,
      [email.toLowerCase().trim()]
    );

    if (res.rows.length === 0) {
      return NextResponse.json({ error: 'Email atau kata sandi salah' }, { status: 401 });
    }

    const user = res.rows[0];
    if (user.session_lockout_until && new Date(user.session_lockout_until) > new Date()) {
      return NextResponse.json(
        { error: 'Akun terkunci sementara karena gagal masuk berulang. Coba lagi nanti.' },
        { status: 423 }
      );
    }

    const valid = await verifyPassword(user.password_hash, password);
    if (!valid) {
      const nextCount = (user.failed_login_count || 0) + 1;
      const lockoutUntil = nextCount >= 5 ? new Date(Date.now() + 10 * 60 * 1000) : null;
      await query(
        `UPDATE pengguna SET failed_login_count = $1, session_lockout_until = $2 WHERE pengguna_id = $3`,
        [nextCount, lockoutUntil, user.pengguna_id]
      );
      return NextResponse.json({ error: 'Email atau kata sandi salah' }, { status: 401 });
    }

    if (user.is_2fa_enabled && user.totp_secret) {
      if (!totp_code) {
        return NextResponse.json({ success: false, requires2fa: true }, { status: 200 });
      }
      if (!verifyTotpCode(user.totp_secret, totp_code)) {
        return NextResponse.json(
          { error: 'Kode verifikasi 2 langkah tidak valid', requires2fa: true },
          { status: 401 }
        );
      }
    }

    await query(
      `UPDATE pengguna SET failed_login_count = 0, session_lockout_until = NULL, last_login_at = NOW() WHERE pengguna_id = $1`,
      [user.pengguna_id]
    );

    const orgId = user.is_admin_pusat ? null : user.organisasi_id || null;
    if (!user.is_admin_pusat && !orgId) {
      return NextResponse.json(
        { error: 'Akun Anda belum tergabung ke organisasi aktif.' },
        { status: 403 }
      );
    }

    const token = await createSession({
      penggunaId: user.pengguna_id,
      organisasiId: orgId,
      ip: request.headers.get('x-forwarded-for')?.split(',')[0].trim() || undefined,
      userAgent: request.headers.get('user-agent') || undefined,
    });

    const response = NextResponse.json({
      success: true,
      user: {
        pengguna_id: user.pengguna_id,
        organisasi_id: orgId,
        email: user.email,
        nama: user.nama,
        peran: user.is_admin_pusat ? 'admin_pusat' : user.peran,
      },
    });

    response.cookies.set('session', token, {
      httpOnly: true,
      secure: (process.env.APP_URL || '').startsWith('https://'),
      sameSite: 'lax',
      maxAge: 8 * 60 * 60,
      path: '/',
    });

    return response;
  } catch (error) {
    console.error('Login error:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  return NextResponse.json({ authenticated: true, user });
}

export async function DELETE() {
  await deleteSession();
  const response = NextResponse.json({ success: true });
  response.cookies.delete('session');
  return response;
}
