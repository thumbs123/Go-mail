import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { catatAudit, requireFitur, runWithUserRls } from '@/lib/auth-guard';
import { hashPassword } from '@/lib/auth';

const createOrgSchema = z.object({
  nama: z.string().trim().min(2, 'Nama organisasi minimal 2 karakter').max(200),
  domain_utama: z.string().trim().max(200).optional(),
  paket_id: z.string().uuid().optional(),
  kuota_harian_override: z.number().int().min(50).max(500000).nullable().optional(),
  admin_nama: z.string().trim().min(2, 'Nama admin minimal 2 karakter').max(150),
  admin_email: z.string().trim().email('Email admin tidak valid').max(255),
  admin_password: z.string().min(8, 'Kata sandi minimal 8 karakter').max(128),
});

const patchOrgSchema = z.object({
  organisasi_id: z.string().uuid(),
  status: z.enum(['aktif', 'nonaktif']).optional(),
  paket_id: z.string().uuid().optional(),
  kuota_harian_override: z.number().int().min(50).max(500000).nullable().optional(),
  nama: z.string().trim().min(2).max(200).optional(),
});

function toSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 80);
  return `${base || 'org'}-${Math.floor(100 + Math.random() * 900)}`;
}

// Catatan privasi: Admin pusat hanya menerima data agregat hitungan & log audit.
// Tidak ada kueri ke isi email, subjek, template, atau daftar penerima.
export async function GET() {
  const guard = await requireFitur('admin_pusat', 'lihat');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  const payload = await runWithUserRls(user, async (client) => {
    const paketRes = await client.query(
      `SELECT paket_id, kode, nama, kuota_email_harian, kuota_email_bulanan, maks_pengirim, maks_anggota
       FROM paket
       ORDER BY kuota_email_bulanan ASC`
    );

    const orgRes = await client.query(
      `SELECT o.organisasi_id, o.nama, o.slug, o.domain_utama, o.status, o.paket_id,
              o.kuota_harian_override, o.created_at,
              pk.nama AS paket_nama,
              COALESCE(pk.kuota_email_harian, 2000) AS paket_kuota_harian,
              COALESCE(pk.kuota_email_bulanan, 50000) AS kuota_bulanan,
              (SELECT COUNT(*)::int FROM keanggotaan k WHERE k.organisasi_id = o.organisasi_id AND k.status = 'aktif') AS jumlah_anggota,
              COALESCE(
                (SELECT SUM(h.jumlah_terkirim)::int
                 FROM pengirim_pemakaian_harian h
                 WHERE h.organisasi_id = o.organisasi_id
                   AND h.tanggal >= date_trunc('month', CURRENT_DATE)::date),
                0
              ) AS pemakaian_bulan_ini,
              (SELECT COUNT(*)::int
               FROM dokumen_terbit dt
               WHERE dt.organisasi_id = o.organisasi_id
                 AND dt.created_at >= date_trunc('month', CURRENT_DATE)) AS dokumen_bulan_ini
       FROM organisasi o
       LEFT JOIN paket pk ON pk.paket_id = o.paket_id
       WHERE o.deleted_at IS NULL
       ORDER BY o.created_at DESC`
    );

    const usersRes = await client.query(
      `SELECT p.pengguna_id, p.email, p.nama, p.is_admin_pusat, p.is_2fa_enabled, p.last_login_at,
              COALESCE(
                (SELECT json_agg(json_build_object('organisasi_nama', o.nama, 'peran', k.peran, 'status', k.status))
                 FROM keanggotaan k
                 JOIN organisasi o ON o.organisasi_id = k.organisasi_id
                 WHERE k.pengguna_id = p.pengguna_id),
                '[]'::json
              ) AS keanggotaan
       FROM pengguna p
       WHERE p.deleted_at IS NULL
       ORDER BY p.is_admin_pusat DESC, p.created_at DESC
       LIMIT 100`
    );

    const auditRes = await client.query(
      `SELECT a.audit_id, a.aksi, a.entitas, a.ringkasan, a.aktor_peran, a.created_at,
              o.nama AS organisasi_nama
       FROM audit_log a
       LEFT JOIN organisasi o ON o.organisasi_id = a.organisasi_id
       ORDER BY a.created_at DESC
       LIMIT 50`
    );

    const orgs = orgRes.rows.map((r) => {
      const kuotaBulanan = r.kuota_harian_override
        ? Number(r.kuota_harian_override) * 30
        : Number(r.kuota_bulanan || 50000);
      const pemakaian = Number(r.pemakaian_bulan_ini || 0);
      const rasio = kuotaBulanan > 0 ? pemakaian / kuotaBulanan : 0;
      return {
        ...r,
        kuota_bulanan_efektif: kuotaBulanan,
        mendekati_batas: r.status === 'aktif' && rasio >= 0.8,
      };
    });

    const ringkasan = {
      organisasi_aktif: orgs.filter((o) => o.status === 'aktif').length,
      organisasi_nonaktif: orgs.filter((o) => o.status !== 'aktif').length,
      email_bulan_ini: orgs.reduce((acc, o) => acc + Number(o.pemakaian_bulan_ini || 0), 0),
      dokumen_bulan_ini: orgs.reduce((acc, o) => acc + Number(o.dokumen_bulan_ini || 0), 0),
      mendekati_batas: orgs.filter((o) => o.mendekati_batas).length,
    };

    return {
      ringkasan,
      organisasi: orgs,
      paket: paketRes.rows,
      pengguna: usersRes.rows,
      audit_log: auditRes.rows,
    };
  });

  return NextResponse.json(payload);
}

export async function POST(request: NextRequest) {
  const guard = await requireFitur('admin_pusat', 'kelola');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  const body = await request.json().catch(() => ({}));
  const parsed = createOrgSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Data organisasi tidak valid' },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const adminEmail = d.admin_email.toLowerCase();
  const pwHash = await hashPassword(d.admin_password);

  const result = await runWithUserRls(user, async (client) => {
    let paketId = d.paket_id || null;
    if (!paketId) {
      const pk = await client.query(`SELECT paket_id FROM paket ORDER BY kuota_email_bulanan ASC LIMIT 1`);
      paketId = pk.rows[0]?.paket_id || null;
    }

    const orgRes = await client.query(
      `INSERT INTO organisasi (
         paket_id, nama, slug, domain_utama, email, status, kuota_harian_override
       )
       VALUES ($1, $2, $3, $4, $5, 'aktif', $6)
       RETURNING *`,
      [
        paketId,
        d.nama,
        toSlug(d.nama),
        d.domain_utama || null,
        adminEmail,
        d.kuota_harian_override ?? null,
      ]
    );
    const org = orgRes.rows[0];

    const existingU = await client.query(
      `SELECT pengguna_id, is_admin_pusat, deleted_at FROM pengguna WHERE LOWER(email) = $1 LIMIT 1`,
      [adminEmail]
    );
    let adminUserId: string;
    if (existingU.rows.length > 0) {
      const existing = existingU.rows[0];
      if (existing.is_admin_pusat) {
        throw new Error('Akun admin pusat tidak dapat ditambahkan sebagai anggota organisasi');
      }
      if (existing.deleted_at) {
        throw new Error('Akun pengguna sudah dihapus');
      }
      adminUserId = existing.pengguna_id;
      // Existing user: ignore admin_password (they keep their own password)
    } else {
      const uRes = await client.query(
        `INSERT INTO pengguna (email, nama, password_hash)
         VALUES ($1, $2, $3)
         RETURNING pengguna_id`,
        [adminEmail, d.admin_nama, pwHash]
      );
      adminUserId = uRes.rows[0].pengguna_id;
    }

    await client.query(
      `INSERT INTO keanggotaan (organisasi_id, pengguna_id, peran, status)
       VALUES ($1, $2, 'admin_organisasi', 'aktif')
       ON CONFLICT (organisasi_id, pengguna_id) DO UPDATE SET peran = 'admin_organisasi', status = 'aktif'`,
      [org.organisasi_id, adminUserId]
    );

    await catatAudit(client, {
      organisasiId: org.organisasi_id,
      aktorId: user.pengguna_id,
      aktorPeran: 'admin_pusat',
      aksi: 'tambah_organisasi',
      entitas: 'organisasi',
      entitasId: org.organisasi_id,
      ringkasan: `Admin Pusat membuat organisasi "${org.nama}" dengan admin ${adminEmail}`,
    });

    return org;
  });

  return NextResponse.json({ organisasi: result }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const guard = await requireFitur('admin_pusat', 'kelola');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  const body = await request.json().catch(() => ({}));
  const parsed = patchOrgSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Data perubahan organisasi tidak valid' },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const updated = await runWithUserRls(user, async (client) => {
    const curRes = await client.query(
      `SELECT organisasi_id, nama, status FROM organisasi WHERE organisasi_id = $1 AND deleted_at IS NULL`,
      [d.organisasi_id]
    );
    if (curRes.rows.length === 0) return null;
    const cur = curRes.rows[0];

    const fields: string[] = [];
    const values: unknown[] = [];
    let idx = 1;

    if (d.nama !== undefined) {
      fields.push(`nama = $${idx++}`);
      values.push(d.nama);
    }
    if (d.status !== undefined) {
      fields.push(`status = $${idx++}`);
      values.push(d.status);
    }
    if (d.paket_id !== undefined) {
      const pkCheck = await client.query(
        `SELECT paket_id FROM paket WHERE paket_id = $1`,
        [d.paket_id]
      );
      if (pkCheck.rows.length === 0) {
        throw new Error('Paket tidak ditemukan');
      }
      fields.push(`paket_id = $${idx++}`);
      values.push(d.paket_id);
    }
    if (d.kuota_harian_override !== undefined) {
      fields.push(`kuota_harian_override = $${idx++}`);
      values.push(d.kuota_harian_override);
    }

    if (fields.length === 0) return cur;

    values.push(d.organisasi_id);
    const upRes = await client.query(
      `UPDATE organisasi SET ${fields.join(', ')} WHERE organisasi_id = $${idx} RETURNING *`,
      values
    );

    const changes: string[] = [];
    if (d.status !== undefined && d.status !== cur.status) {
      changes.push(d.status === 'aktif' ? 'mengaktifkan' : 'menonaktifkan');
    }
    if (d.kuota_harian_override !== undefined || d.paket_id !== undefined) {
      changes.push('memperbarui kuota/paket');
    }
    if (d.nama !== undefined && d.nama !== cur.nama) {
      changes.push(`mengubah nama menjadi ${d.nama}`);
    }

    await catatAudit(client, {
      organisasiId: d.organisasi_id,
      aktorId: user.pengguna_id,
      aktorPeran: 'admin_pusat',
      aksi: 'kelola_organisasi',
      entitas: 'organisasi',
      entitasId: d.organisasi_id,
      ringkasan: `Admin Pusat ${changes.join(' & ') || 'memperbarui'} organisasi ${cur.nama}`,
    });

    return upRes.rows[0];
  });

  if (!updated) {
    return NextResponse.json({ error: 'Organisasi tidak ditemukan' }, { status: 404 });
  }

  return NextResponse.json({ organisasi: updated });
}
