import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { catatAudit, requireFitur, runWithUserRls } from '@/lib/auth-guard';
import { detectImageMetadata, saveOrgFile } from '@/lib/storage';

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

export async function POST(request: NextRequest) {
  const guard = await requireFitur('dokumen', 'kelola');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  if (!user.organisasi_id) {
    return NextResponse.json({ error: 'Organisasi tidak ditemukan' }, { status: 400 });
  }

  const formData = await request.formData();
  const file = formData.get('file');
  if (!file || !(file instanceof File)) {
    return NextResponse.json({ error: 'Pilih file gambar latar terlebih dahulu' }, { status: 400 });
  }

  if (file.size <= 0 || file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: 'Ukuran gambar maksimal 10 MB' },
      { status: 400 }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const meta = detectImageMetadata(buffer);
  if (!meta || (meta.mime !== 'image/png' && meta.mime !== 'image/jpeg')) {
    return NextResponse.json(
      { error: 'Format gambar harus PNG atau JPG agar dapat dicetak ke PDF' },
      { status: 400 }
    );
  }

  const berkasId = randomUUID();
  const relPath = await saveOrgFile(user.organisasi_id, berkasId, meta.ext, buffer);
  const safeName = file.name.slice(0, 200) || `latar${meta.ext}`;

  await runWithUserRls(user, async (client) => {
    await client.query(
      `INSERT INTO berkas (
         berkas_id, organisasi_id, kategori, nama_asli, mime_type, ukuran_byte, path_penyimpanan, created_by
       )
       VALUES ($1, $2, 'latar_dokumen', $3, $4, $5, $6, $7)`,
      [
        berkasId,
        user.organisasi_id,
        safeName,
        meta.mime,
        buffer.length,
        relPath,
        user.pengguna_id,
      ]
    );

    await catatAudit(client, {
      organisasiId: user.organisasi_id,
      aktorId: user.pengguna_id,
      aktorPeran: user.peran,
      aksi: 'unggah_latar_dokumen',
      entitas: 'berkas',
      entitasId: berkasId,
      ringkasan: `Mengunggah gambar latar ${safeName}`,
    });
  });

  return NextResponse.json(
    {
      berkas: {
        berkas_id: berkasId,
        nama_asli: safeName,
        mime_type: meta.mime,
        ukuran_byte: buffer.length,
        width: meta.width,
        height: meta.height,
        url: `/api/berkas/${berkasId}`,
      },
    },
    { status: 201 }
  );
}
