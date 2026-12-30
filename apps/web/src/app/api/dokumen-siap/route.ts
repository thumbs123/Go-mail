import { NextResponse } from 'next/server';
import { requireFitur, runWithUserRls } from '@/lib/auth-guard';

export async function GET() {
  const guard = await requireFitur('dokumen', 'lihat');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  const docs = await runWithUserRls(user, async (client) => {
    const res = await client.query(
      `SELECT d.dokumen_id, d.nama, d.jenis, d.format_keluaran, d.status, d.versi_aktif,
              dv.versi_id, dv.tata_letak,
              COALESCE(
                (SELECT array_agg(v.kunci ORDER BY v.kunci)
                 FROM dokumen_variabel v WHERE v.versi_id = dv.versi_id),
                ARRAY[]::text[]
              ) AS variabel_kunci,
              EXISTS(
                SELECT 1 FROM dokumen_barcode b WHERE b.versi_id = dv.versi_id
              ) AS punya_qr
       FROM dokumen d
       LEFT JOIN dokumen_versi dv
         ON dv.dokumen_id = d.dokumen_id AND dv.nomor_versi = d.versi_aktif
       WHERE d.organisasi_id = $1 AND d.deleted_at IS NULL
       ORDER BY d.updated_at DESC`,
      [user.organisasi_id]
    );
    return res.rows;
  });

  return NextResponse.json({ dokumen: docs });
}
