import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedUser } from '@/lib/auth-guard';
import { hashPassword, verifyPassword } from '@/lib/auth';
import { query } from '@/lib/db';

const passwordSchema = z.object({
  current_password: z.string().min(1, 'Kata sandi lama wajib diisi'),
  new_password: z.string().min(8, 'Kata sandi baru minimal 8 karakter'),
});

export async function PATCH(request: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json();
  const parsed = passwordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Input tidak valid' },
      { status: 400 }
    );
  }

  const res = await query(`SELECT password_hash FROM pengguna WHERE pengguna_id = $1`, [
    user.pengguna_id,
  ]);
  const valid = await verifyPassword(res.rows[0]?.password_hash || '', parsed.data.current_password);
  if (!valid) {
    return NextResponse.json({ error: 'Kata sandi lama salah' }, { status: 400 });
  }

  const newHash = await hashPassword(parsed.data.new_password);
  await query(`UPDATE pengguna SET password_hash = $1 WHERE pengguna_id = $2`, [
    newHash,
    user.pengguna_id,
  ]);

  return NextResponse.json({ success: true });
}
