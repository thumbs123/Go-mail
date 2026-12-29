import { cookies } from 'next/headers';
import { randomUUID, createHmac } from 'crypto';
import { query } from '@/lib/db';

interface SessionData {
  penggunaId: string;
  organisasiId: string | null;
  ip?: string;
  userAgent?: string;
}

function hashSessionToken(token: string): string {
  return createHmac('sha256', process.env.SESSION_SECRET || 'secret')
    .update(token)
    .digest('hex');
}

export async function createSession(data: SessionData): Promise<string> {
  const sesiId = randomUUID();
  const token = randomUUID();
  const tokenHash = hashSessionToken(token);
  const expiredAt = new Date(Date.now() + 8 * 60 * 60 * 1000);

  await query(
    `INSERT INTO sesi_pengguna (sesi_id, pengguna_id, organisasi_id, token_hash, ip_address, user_agent, expired_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [sesiId, data.penggunaId, data.organisasiId, tokenHash, data.ip || null, data.userAgent || null, expiredAt]
  );

  return token;
}

export async function getSession(): Promise<{
  penggunaId: string;
  organisasiId: string | null;
} | null> {
  const token = cookies().get('session')?.value;
  if (!token) return null;

  const tokenHash = hashSessionToken(token);
  const result = await query(
    `SELECT s.pengguna_id, s.organisasi_id
     FROM sesi_pengguna s
     JOIN pengguna p ON p.pengguna_id = s.pengguna_id
     WHERE s.token_hash = $1 AND s.expired_at > NOW() AND p.deleted_at IS NULL`,
    [tokenHash]
  );

  if (result.rows.length === 0) return null;

  await query(
    `UPDATE sesi_pengguna SET expired_at = NOW() + INTERVAL '8 hours' WHERE token_hash = $1`,
    [tokenHash]
  );

  return {
    penggunaId: result.rows[0].pengguna_id,
    organisasiId: result.rows[0].organisasi_id,
  };
}

export async function deleteSession() {
  const token = cookies().get('session')?.value;
  if (token) {
    const tokenHash = hashSessionToken(token);
    await query(`DELETE FROM sesi_pengguna WHERE token_hash = $1`, [tokenHash]);
  }
}
