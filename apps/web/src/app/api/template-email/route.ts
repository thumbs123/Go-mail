import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireFitur, runWithUserRls } from '@/lib/auth-guard';
import { extractVariables } from '@/lib/text-format';

const templateSchema = z.object({
  template_id: z.string().uuid().optional(),
  nama: z.string().min(2, 'Nama template wajib diisi'),
  kategori: z.enum(['undangan', 'pengumuman', 'pengingat', 'sertifikat']).default('undangan'),
  subjek: z.string().min(2, 'Subjek email wajib diisi'),
  isi_teks: z.string().min(3, 'Isi pesan wajib diisi'),
  dokumen_id: z.string().uuid().nullable().optional(),
});

export async function GET(request: NextRequest) {
  const guard = await requireFitur('template', 'lihat');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  const { searchParams } = new URL(request.url);
  const kategori = searchParams.get('kategori');
  const q = searchParams.get('q')?.trim().toLowerCase();

  const rows = await runWithUserRls(user, async (client) => {
    const res = await client.query(
      `SELECT t.template_id, t.nama, t.kategori, t.subjek, t.isi_teks,
              t.variabel_terdeteksi, t.jumlah_dipakai, t.dokumen_id,
              t.created_at, t.updated_at,
              d.nama AS dokumen_nama, d.jenis AS dokumen_jenis
       FROM template_email t
       LEFT JOIN dokumen d ON d.dokumen_id = t.dokumen_id AND d.deleted_at IS NULL
       WHERE t.organisasi_id = $1 AND t.deleted_at IS NULL
       ORDER BY t.updated_at DESC`,
      [user.organisasi_id]
    );
    return res.rows;
  });

  const filtered = rows.filter((row) => {
    if (kategori && kategori !== 'semua') {
      if (kategori === 'lampiran') {
        if (!row.dokumen_id) return false;
      } else if (row.kategori !== kategori) {
        return false;
      }
    }
    if (q) {
      const hay = `${row.nama} ${row.subjek} ${row.isi_teks}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return NextResponse.json({ templates: filtered, total: rows.length });
}

export async function POST(request: NextRequest) {
  const guard = await requireFitur('template', 'kelola');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  const body = await request.json();
  const parsed = templateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Data template tidak valid' },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const variabel = Array.from(
    new Set([...extractVariables(d.subjek), ...extractVariables(d.isi_teks)])
  );

  const created = await runWithUserRls(user, async (client) => {
    if (d.dokumen_id) {
      const dCheck = await client.query(
        `SELECT dokumen_id FROM dokumen WHERE dokumen_id = $1 AND organisasi_id = $2 AND deleted_at IS NULL`,
        [d.dokumen_id, user.organisasi_id]
      );
      if (dCheck.rows.length === 0) {
        throw new Error('Dokumen tidak ditemukan atau bukan milik organisasi Anda');
      }
    }

    const res = await client.query(
      `INSERT INTO template_email (
         organisasi_id, dokumen_id, nama, kategori, subjek, isi_teks,
         variabel_terdeteksi, created_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        user.organisasi_id,
        d.dokumen_id || null,
        d.nama.trim(),
        d.kategori,
        d.subjek.trim(),
        d.isi_teks.trim(),
        variabel,
        user.pengguna_id,
      ]
    );
    return res.rows[0];
  });

  return NextResponse.json({ template: created }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const guard = await requireFitur('template', 'kelola');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  const body = await request.json();
  const parsed = templateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Input template tidak valid' },
      { status: 400 }
    );
  }
  if (!parsed.data.template_id) {
    return NextResponse.json({ error: 'template_id wajib diisi' }, { status: 400 });
  }

  const d = parsed.data;
  const variabel = Array.from(
    new Set([...extractVariables(d.subjek), ...extractVariables(d.isi_teks)])
  );

  const updated = await runWithUserRls(user, async (client) => {
    if (d.dokumen_id) {
      const dCheck = await client.query(
        `SELECT dokumen_id FROM dokumen WHERE dokumen_id = $1 AND organisasi_id = $2 AND deleted_at IS NULL`,
        [d.dokumen_id, user.organisasi_id]
      );
      if (dCheck.rows.length === 0) {
        throw new Error('Dokumen tidak ditemukan atau bukan milik organisasi Anda');
      }
    }

    const res = await client.query(
      `UPDATE template_email
       SET nama = $1, kategori = $2, subjek = $3, isi_teks = $4,
           variabel_terdeteksi = $5, dokumen_id = $6
       WHERE template_id = $7 AND organisasi_id = $8 AND deleted_at IS NULL
       RETURNING *`,
      [
        d.nama.trim(),
        d.kategori,
        d.subjek.trim(),
        d.isi_teks.trim(),
        variabel,
        d.dokumen_id || null,
        d.template_id,
        user.organisasi_id,
      ]
    );
    return res.rows[0] || null;
  });

  if (!updated) {
    return NextResponse.json({ error: 'Template tidak ditemukan' }, { status: 404 });
  }
  return NextResponse.json({ template: updated });
}

export async function DELETE(request: NextRequest) {
  const guard = await requireFitur('template', 'kelola');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id || !z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: 'ID template tidak valid' }, { status: 400 });
  }

  await runWithUserRls(user, async (client) => {
    await client.query(
      `UPDATE template_email SET deleted_at = NOW() WHERE template_id = $1 AND organisasi_id = $2`,
      [id, user.organisasi_id]
    );
  });

  return NextResponse.json({ success: true });
}
