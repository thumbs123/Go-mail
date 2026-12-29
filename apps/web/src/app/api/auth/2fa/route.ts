import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth-guard';
import { query } from '@/lib/db';
import { buildOtpAuthUri, generateTotpSecret, verifyTotpCode } from '@/lib/totp';
import { z } from 'zod';

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const secret = generateTotpSecret();
  const uri = buildOtpAuthUri(user.email, secret, 'Gomail');

  return NextResponse.json({
    is_2fa_enabled: user.is_2fa_enabled,
    secret,
    otpauth_uri: uri,
  });
}

const toggleSchema = z.object({
  action: z.enum(['enable', 'disable']),
  secret: z.string().optional(),
  code: z.string().min(6, 'Kode 6 digit wajib diisi'),
});

export async function POST(request: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json();
  const parsed = toggleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Input tidak valid' },
      { status: 400 }
    );
  }

  const { action, secret, code } = parsed.data;

  if (action === 'enable') {
    if (!secret) {
      return NextResponse.json({ error: 'Secret TOTP wajib dikirim' }, { status: 400 });
    }
    if (!verifyTotpCode(secret, code)) {
      return NextResponse.json({ error: 'Kode Authenticator tidak cocok' }, { status: 400 });
    }

    await query(
      `UPDATE pengguna SET is_2fa_enabled = TRUE, totp_secret = $1 WHERE pengguna_id = $2`,
      [secret, user.pengguna_id]
    );
    return NextResponse.json({ success: true, is_2fa_enabled: true });
  }

  const res = await query(`SELECT totp_secret FROM pengguna WHERE pengguna_id = $1`, [
    user.pengguna_id,
  ]);
  const currentSecret = res.rows[0]?.totp_secret;
  if (!currentSecret || !verifyTotpCode(currentSecret, code)) {
    return NextResponse.json({ error: 'Kode Authenticator salah' }, { status: 400 });
  }

  await query(
    `UPDATE pengguna SET is_2fa_enabled = FALSE, totp_secret = NULL WHERE pengguna_id = $1`,
    [user.pengguna_id]
  );
  return NextResponse.json({ success: true, is_2fa_enabled: false });
}
