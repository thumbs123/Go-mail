import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { catatAudit, requireFitur, runWithUserRls } from '@/lib/auth-guard';
import { randomBytes } from 'crypto';

const createAcaraSchema = z.object({
  kampanye_id: z.string().uuid().optional(),
  nama: z.string().trim().min(3).max(200),
  lokasi: z.string().trim().max(200).optional(),
  mulai_pada: z.string().datetime().optional(),
  selesai_pada: z.string().datetime().optional(),
});

export async function GET() {
  const guard = await requireFitur('absensi', 'lihat');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  const acara = await runWithUserRls(user, async (client) => {
    const res = await client.query(
      `SELECT a.acara_id, a.kampanye_id, a.nama, a.lokasi, a.mulai_pada, a.selesai_pada,
              a.token_pindai, a.status, a.created_at,
              k.nama AS kampanye_nama,
              (SELECT COUNT(*)::int FROM kehadiran kh WHERE kh.acara_id = a.acara_id) AS jumlah_hadir
       FROM acara a
       LEFT JOIN kampanye k ON k.kampanye_id = a.kampanye_id
       WHERE a.organisasi_id = $1
       ORDER BY a.created_at DESC`,
      [user.organisasi_id]
    );
    return res.rows;
  });

  return NextResponse.json({ acara });
}

export async function POST(request: NextRequest) {
  const guard = await requireFitur('absensi', 'kelola');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  if (!user.organisasi_id) {
    return NextResponse.json({ error: 'Organisasi tidak ditemukan' }, { status: 400 });
  }

  const body = await request.json().catch(() => ({}));
  const parsed = createAcaraSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Data acara tidak valid' },
      { status: 400 }
    );
  }

  const tokenPindai = randomBytes(16).toString('hex');

  const created = await runWithUserRls(user, async (client) => {
    if (parsed.data.kampanye_id) {
      const kCheck = await client.query(
        `SELECT kampanye_id FROM kampanye WHERE kampanye_id = $1 AND organisasi_id = $2 AND deleted_at IS NULL`,
        [parsed.data.kampanye_id, user.organisasi_id]
      );
      if (kCheck.rows.length === 0) {
        throw new Error('Kampanye tidak ditemukan atau bukan milik organisasi Anda');
      }
    }

    const res = await client.query(
      `INSERT INTO acara (
         organisasi_id, kampanye_id, nama, lokasi, mulai_pada, selesai_pada, token_pindai, status
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'aktif')
       RETURNING *`,
      [
        user.organisasi_id,
        parsed.data.kampanye_id || null,
        parsed.data.nama,
        parsed.data.lokasi || null,
        parsed.data.mulai_pada || null,
        parsed.data.selesai_pada || null,
        tokenPindai,
      ]
    );

    await catatAudit(client, {
      organisasiId: user.organisasi_id,
      aktorId: user.pengguna_id,
      aktorPeran: user.peran,
      aksi: 'buat_acara',
      entitas: 'acara',
      entitasId: res.rows[0].acara_id,
      ringkasan: `Membuat acara absensi "${parsed.data.nama}"`,
    });

    return res.rows[0];
  });

  return NextResponse.json({ acara: created }, { status: 201 });
}
