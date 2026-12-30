import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireFitur, runWithUserRls } from '@/lib/auth-guard';

export async function GET(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  const guard = await requireFitur('absensi', 'lihat');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  if (!z.string().uuid().safeParse(params.id).success) {
    return NextResponse.json({ error: 'ID acara tidak valid' }, { status: 400 });
  }

  const data = await runWithUserRls(user, async (client) => {
    const acaraRes = await client.query(
      `SELECT a.*, k.nama AS kampanye_nama
       FROM acara a
       LEFT JOIN kampanye k ON k.kampanye_id = a.kampanye_id
       WHERE a.acara_id = $1 AND a.organisasi_id = $2`,
      [params.id, user.organisasi_id]
    );

    if (acaraRes.rows.length === 0) return null;

    const kehadiranRes = await client.query(
      `SELECT kehadiran_id, kode_peserta, nama_peserta, dipindai_oleh, dipindai_pada
       FROM kehadiran
       WHERE acara_id = $1 AND organisasi_id = $2
       ORDER BY dipindai_pada DESC`,
      [params.id, user.organisasi_id]
    );

    return {
      acara: acaraRes.rows[0],
      kehadiran: kehadiranRes.rows,
    };
  });

  if (!data) {
    return NextResponse.json({ error: 'Acara tidak ditemukan' }, { status: 404 });
  }

  return NextResponse.json(data);
}

const updateAcaraSchema = z.object({
  status: z.enum(['aktif', 'selesai']).optional(),
  nama: z.string().trim().min(3).max(200).optional(),
  lokasi: z.string().trim().max(200).optional(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const guard = await requireFitur('absensi', 'kelola');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  if (!z.string().uuid().safeParse(params.id).success) {
    return NextResponse.json({ error: 'ID acara tidak valid' }, { status: 400 });
  }

  const body = await request.json().catch(() => ({}));
  const parsed = updateAcaraSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Data tidak valid' },
      { status: 400 }
    );
  }

  const updated = await runWithUserRls(user, async (client) => {
    const fields: string[] = [];
    const values: unknown[] = [];
    let idx = 1;

    if (parsed.data.nama !== undefined) {
      fields.push(`nama = $${idx++}`);
      values.push(parsed.data.nama);
    }
    if (parsed.data.lokasi !== undefined) {
      fields.push(`lokasi = $${idx++}`);
      values.push(parsed.data.lokasi);
    }
    if (parsed.data.status !== undefined) {
      fields.push(`status = $${idx++}`);
      values.push(parsed.data.status);
    }

    if (fields.length === 0) {
      return null;
    }

    values.push(params.id);
    values.push(user.organisasi_id);
    const res = await client.query(
      `UPDATE acara SET ${fields.join(', ')} WHERE acara_id = $${idx} AND organisasi_id = $${idx + 1} RETURNING *`,
      values
    );

    return res.rows[0] || null;
  });

  if (!updated) {
    return NextResponse.json({ error: 'Acara tidak ditemukan' }, { status: 404 });
  }

  return NextResponse.json({ acara: updated });
}
