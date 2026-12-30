import { NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { query, withRls } from '@/lib/db';
import { cekIzin, FiturMenu, PeranPengguna } from '@/lib/rbac';
import { PoolClient } from 'pg';

export interface AuthUser {
  pengguna_id: string;
  organisasi_id: string | null;
  organisasi_nama: string | null;
  domain_utama: string | null;
  email: string;
  nama: string;
  peran: PeranPengguna;
  is_admin_pusat: boolean;
  is_2fa_enabled: boolean;
}

export async function getAuthenticatedUser(): Promise<AuthUser | null> {
  const session = await getSession();
  if (!session) return null;

  const res = await query(
    `SELECT p.pengguna_id, p.email, p.nama, p.is_admin_pusat, p.is_2fa_enabled,
            k.organisasi_id, k.peran,
            o.nama AS organisasi_nama, o.domain_utama, o.status AS organisasi_status
     FROM pengguna p
     LEFT JOIN keanggotaan k
       ON k.pengguna_id = p.pengguna_id
      AND ($2::uuid IS NULL OR k.organisasi_id = $2::uuid)
      AND k.status = 'aktif'
     LEFT JOIN organisasi o
       ON o.organisasi_id = k.organisasi_id
      AND o.deleted_at IS NULL
     WHERE p.pengguna_id = $1 AND p.deleted_at IS NULL
     ORDER BY k.created_at ASC
     LIMIT 1`,
    [session.penggunaId, session.organisasiId]
  );

  if (res.rows.length === 0) return null;
  const row = res.rows[0];

  if (row.is_admin_pusat && !row.organisasi_id) {
    return {
      pengguna_id: row.pengguna_id,
      organisasi_id: null,
      organisasi_nama: 'Platform Gomail',
      domain_utama: null,
      email: row.email,
      nama: row.nama,
      peran: 'admin_pusat',
      is_admin_pusat: true,
      is_2fa_enabled: row.is_2fa_enabled,
    };
  }

  // Admin pusat should not have org membership (defense-in-depth)
  if (row.is_admin_pusat && row.organisasi_id) {
    return null;
  }

  if (!row.organisasi_id || row.organisasi_status === 'nonaktif') {
    return null;
  }

  return {
    pengguna_id: row.pengguna_id,
    organisasi_id: row.organisasi_id,
    organisasi_nama: row.organisasi_nama,
    domain_utama: row.domain_utama,
    email: row.email,
    nama: row.nama,
    peran: row.peran as PeranPengguna,
    is_admin_pusat: false,
    is_2fa_enabled: row.is_2fa_enabled,
  };
}

export async function requireFitur(
  fitur: FiturMenu,
  aksi: 'lihat' | 'kelola' = 'lihat'
): Promise<{ user: AuthUser } | NextResponse> {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: 'Sesi berakhir. Silakan masuk kembali.' }, { status: 401 });
  }

  if (!cekIzin(user.peran, fitur, aksi)) {
    return NextResponse.json(
      { error: 'Anda tidak memiliki izin untuk tindakan ini.' },
      { status: 403 }
    );
  }

  return { user };
}

export async function catatAudit(
  client: PoolClient,
  params: {
    organisasiId: string | null;
    aktorId: string;
    aktorPeran: string;
    aksi: string;
    entitas?: string;
    entitasId?: string;
    ringkasan: string;
    metadata?: Record<string, unknown>;
  }
) {
  await client.query(
    `INSERT INTO audit_log (organisasi_id, aktor_id, aktor_peran, aksi, entitas, entitas_id, ringkasan, metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      params.organisasiId,
      params.aktorId,
      params.aktorPeran,
      params.aksi,
      params.entitas || null,
      params.entitasId || null,
      params.ringkasan,
      JSON.stringify(params.metadata || {}),
    ]
  );
}

export async function runWithUserRls<T>(
  user: AuthUser,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  return withRls(user.organisasi_id, user.pengguna_id, fn, {
    isAdminPusat: user.is_admin_pusat,
  });
}
