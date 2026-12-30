import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireFitur, runWithUserRls } from '@/lib/auth-guard';
import { readStoredFile } from '@/lib/storage';

export async function GET(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  const guard = await requireFitur('dokumen', 'lihat');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  if (!z.string().uuid().safeParse(params.id).success) {
    return NextResponse.json({ error: 'ID berkas tidak valid' }, { status: 400 });
  }

  const row = await runWithUserRls(user, async (client) => {
    const res = await client.query(
      `SELECT berkas_id, nama_asli, mime_type, path_penyimpanan
       FROM berkas
       WHERE berkas_id = $1 AND organisasi_id = $2`,
      [params.id, user.organisasi_id]
    );
    return res.rows[0] || null;
  });

  if (!row) {
    return NextResponse.json({ error: 'Berkas tidak ditemukan' }, { status: 404 });
  }

  try {
    const buf = await readStoredFile(row.path_penyimpanan);
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        'Content-Type': row.mime_type || 'application/octet-stream',
        'Content-Disposition': `inline; filename="${encodeURIComponent(row.nama_asli)}"`,
        'Cache-Control': 'private, max-age=3600',
      },
    });
  } catch {
    return NextResponse.json({ error: 'File fisik tidak ditemukan di penyimpanan' }, { status: 404 });
  }
}
