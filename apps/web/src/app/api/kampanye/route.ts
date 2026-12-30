import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireFitur, runWithUserRls } from '@/lib/auth-guard';

const createCampaignSchema = z.object({
  nama: z.string().min(2, 'Nama kampanye wajib diisi').optional(),
  template_id: z.string().uuid().optional(),
});

export async function GET(request: NextRequest) {
  const guard = await requireFitur('riwayat', 'lihat');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  const { searchParams } = new URL(request.url);
  const status = searchParams.get('status') || 'semua';
  const q = searchParams.get('q')?.trim().toLowerCase() || '';

  const result = await runWithUserRls(user, async (client) => {
    const res = await client.query(
      `SELECT k.kampanye_id, k.nama, k.status, k.langkah_terakhir,
              k.subjek, k.pakai_dokumen, k.cara_kirim_dokumen,
              k.total_penerima, k.total_terkirim, k.total_gagal,
              k.total_dibuka, k.total_diklik,
              k.dijadwalkan_pada, k.mulai_pada, k.selesai_pada, k.created_at,
              p.email AS pengirim_email,
              d.nama AS dokumen_nama, d.jenis AS dokumen_jenis
       FROM kampanye k
       LEFT JOIN pengirim p ON p.pengirim_id = k.pengirim_id
       LEFT JOIN dokumen d ON d.dokumen_id = k.dokumen_id
       WHERE k.organisasi_id = $1 AND k.deleted_at IS NULL
       ORDER BY k.created_at DESC`,
      [user.organisasi_id]
    );
    return res.rows;
  });

  const counts = {
    semua: result.length,
    berjalan: result.filter((r) => r.status === 'berjalan').length,
    terjadwal: result.filter((r) => r.status === 'terjadwal').length,
    dijeda: result.filter((r) => r.status === 'dijeda').length,
    selesai: result.filter((r) => r.status === 'selesai').length,
    draf: result.filter((r) => r.status === 'draf').length,
  };

  const filtered = result.filter((r) => {
    if (status !== 'semua' && r.status !== status) return false;
    if (q && !r.nama.toLowerCase().includes(q)) return false;
    return true;
  });

  return NextResponse.json({ kampanye: filtered, counts });
}

export async function POST(request: NextRequest) {
  const guard = await requireFitur('kirim', 'kelola');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  const body = await request.json().catch(() => ({}));
  const parsed = createCampaignSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Input tidak valid' },
      { status: 400 }
    );
  }

  const created = await runWithUserRls(user, async (client) => {
    let templateRow: {
      template_id: string;
      nama: string;
      subjek: string;
      isi_teks: string;
      dokumen_id: string | null;
    } | null = null;

    if (parsed.data.template_id) {
      const tRes = await client.query(
        `SELECT template_id, nama, subjek, isi_teks, dokumen_id
         FROM template_email WHERE template_id = $1 AND organisasi_id = $2 AND deleted_at IS NULL`,
        [parsed.data.template_id, user.organisasi_id]
      );
      templateRow = tRes.rows[0] || null;
    }

    let versiId: string | null = null;
    if (templateRow?.dokumen_id) {
      const dvRes = await client.query(
        `SELECT dv.versi_id FROM dokumen d
         JOIN dokumen_versi dv ON dv.dokumen_id = d.dokumen_id AND dv.nomor_versi = d.versi_aktif
         WHERE d.dokumen_id = $1 AND d.organisasi_id = $2`,
        [templateRow.dokumen_id, user.organisasi_id]
      );
      versiId = dvRes.rows[0]?.versi_id || null;
    }

    const nama =
      parsed.data.nama?.trim() ||
      (templateRow ? `${templateRow.nama}` : 'Kampanye Email Baru');

    const res = await client.query(
      `INSERT INTO kampanye (
         organisasi_id, template_id, dokumen_id, dokumen_versi_id, created_by,
         nama, status, langkah_terakhir, subjek, isi_teks, pakai_dokumen
       )
       VALUES ($1, $2, $3, $4, $5, $6, 'draf', 1, $7, $8, $9)
       RETURNING *`,
      [
        user.organisasi_id,
        templateRow?.template_id || null,
        templateRow?.dokumen_id || null,
        versiId,
        user.pengguna_id,
        nama,
        templateRow?.subjek || '',
        templateRow?.isi_teks || '',
        Boolean(templateRow?.dokumen_id),
      ]
    );
    return res.rows[0];
  });

  return NextResponse.json({ kampanye: created }, { status: 201 });
}
