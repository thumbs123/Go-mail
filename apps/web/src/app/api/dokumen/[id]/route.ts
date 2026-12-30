import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { catatAudit, requireFitur, runWithUserRls } from '@/lib/auth-guard';

const gayaSchema = z.object({
  x: z.number().min(0).max(95),
  y: z.number().min(0).max(95),
  lebarMaksPersen: z.number().min(10).max(100).default(70),
  huruf: z.enum(['Helvetica', 'Times-Roman', 'Courier']).default('Helvetica'),
  ukuranFont: z.number().min(6).max(120).default(20),
  warna: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#1B2230'),
  tebal: z.boolean().default(false),
  miring: z.boolean().default(false),
  kapital: z.boolean().default(false),
  rata: z.enum(['left', 'center', 'right']).default('center'),
  perkecilOtomatis: z.boolean().default(true),
});

const elemenStatisSchema = z.object({
  id: z.string().min(1).max(80),
  teks: z.string().min(1).max(500),
  x: z.number().min(0).max(95),
  y: z.number().min(0).max(95),
  lebarMaksPersen: z.number().min(10).max(100).default(70),
  huruf: z.enum(['Helvetica', 'Times-Roman', 'Courier']).default('Helvetica'),
  ukuranFont: z.number().min(6).max(120).default(16),
  warna: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#1B2230'),
  tebal: z.boolean().default(false),
  miring: z.boolean().default(false),
  kapital: z.boolean().default(false),
  rata: z.enum(['left', 'center', 'right']).default('center'),
});

const variabelSchema = z.object({
  kunci: z.string().trim().min(1).max(60).regex(/^[a-z0-9_]+$/),
  label: z.string().trim().min(1).max(100),
  wajib: z.boolean().default(true),
  gaya: gayaSchema,
});

const barcodeSchema = z.object({
  tujuan: z.enum(['verifikasi', 'absensi', 'identitas']).default('verifikasi'),
  jenis_kode: z.enum(['qr', 'code128']).default('qr'),
  variabel_sumber: z.string().max(80).nullable().optional(),
  x: z.number().min(0).max(95),
  y: z.number().min(0).max(95),
  ukuran: z.number().min(36).max(240).default(82),
});

const patchDokumenSchema = z.object({
  nama: z.string().trim().min(2).max(200),
  mode: z.enum(['simpan', 'terbitkan']).default('simpan'),
  berkas_latar_id: z.string().uuid().nullable().optional(),
  orientasi: z.enum(['mendatar', 'tegak']).default('mendatar'),
  tampilkanKodeBawah: z.boolean().default(true),
  elemenStatis: z.array(elemenStatisSchema).max(30).default([]),
  variabel: z.array(variabelSchema).max(30),
  barcodes: z.array(barcodeSchema).max(5).default([]),
});

export async function GET(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  const guard = await requireFitur('dokumen', 'lihat');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  if (!z.string().uuid().safeParse(params.id).success) {
    return NextResponse.json({ error: 'ID dokumen tidak valid' }, { status: 400 });
  }

  const detail = await runWithUserRls(user, async (client) => {
    const dokRes = await client.query(
      `SELECT d.*, dv.versi_id, dv.nomor_versi, dv.berkas_latar_id, dv.lebar_pt, dv.tinggi_pt,
              dv.tata_letak,
              b.nama_asli AS latar_nama, b.mime_type AS latar_mime
       FROM dokumen d
       LEFT JOIN dokumen_versi dv
         ON dv.dokumen_id = d.dokumen_id AND dv.nomor_versi = d.versi_aktif
       LEFT JOIN berkas b ON b.berkas_id = dv.berkas_latar_id
       WHERE d.dokumen_id = $1 AND d.organisasi_id = $2 AND d.deleted_at IS NULL`,
      [params.id, user.organisasi_id]
    );

    if (dokRes.rows.length === 0) return null;
    const row = dokRes.rows[0];

    const varRes = row.versi_id
      ? await client.query(
          `SELECT variabel_id, kunci, label, wajib, gaya
           FROM dokumen_variabel
           WHERE versi_id = $1
           ORDER BY variabel_id ASC`,
          [row.versi_id]
        )
      : { rows: [] };

    const barRes = row.versi_id
      ? await client.query(
          `SELECT barcode_id, tujuan, jenis_kode, variabel_sumber, x, y, ukuran
           FROM dokumen_barcode
           WHERE versi_id = $1
           ORDER BY barcode_id ASC`,
          [row.versi_id]
        )
      : { rows: [] };

    // Ambil contoh baris penerima dari kampanye terbaru (untuk fitur "Penerima 1 dari N" & "Lihat nama terpanjang")
    const sampRes = await client.query(
      `SELECT kp.nama, kp.email, kp.data_variabel
       FROM kampanye_penerima kp
       JOIN kampanye k ON k.kampanye_id = kp.kampanye_id
       WHERE k.organisasi_id = $1 AND k.deleted_at IS NULL
       ORDER BY kp.created_at DESC
       LIMIT 30`,
      [user.organisasi_id]
    );

    return {
      dokumen: row,
      variabel: varRes.rows,
      barcodes: barRes.rows,
      contoh_penerima: sampRes.rows,
    };
  });

  if (!detail) {
    return NextResponse.json({ error: 'Dokumen tidak ditemukan' }, { status: 404 });
  }

  return NextResponse.json(detail);
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const guard = await requireFitur('dokumen', 'kelola');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  if (!z.string().uuid().safeParse(params.id).success) {
    return NextResponse.json({ error: 'ID dokumen tidak valid' }, { status: 400 });
  }

  const body = await request.json().catch(() => ({}));
  const parsed = patchDokumenSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Pengaturan desain tidak valid' },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const isLandscape = d.orientasi === 'mendatar';
  const lebarPt = isLandscape ? 841.89 : 595.28;
  const tinggiPt = isLandscape ? 595.28 : 841.89;

  const tataLetak = {
    orientasi: d.orientasi,
    tampilkanKodeBawah: d.tampilkanKodeBawah,
    elemenStatis: d.elemenStatis,
  };

  const updated = await runWithUserRls(user, async (client) => {
    const dokRes = await client.query(
      `SELECT d.dokumen_id, d.status, d.versi_aktif, dv.versi_id
       FROM dokumen d
       LEFT JOIN dokumen_versi dv
         ON dv.dokumen_id = d.dokumen_id AND dv.nomor_versi = d.versi_aktif
       WHERE d.dokumen_id = $1 AND d.organisasi_id = $2 AND d.deleted_at IS NULL`,
      [params.id, user.organisasi_id]
    );
    if (dokRes.rows.length === 0) return null;
    const current = dokRes.rows[0];

    if (d.berkas_latar_id) {
      const bCheck = await client.query(
        `SELECT berkas_id FROM berkas WHERE berkas_id = $1 AND organisasi_id = $2`,
        [d.berkas_latar_id, user.organisasi_id]
      );
      if (bCheck.rows.length === 0) {
        throw new Error('Berkas latar tidak ditemukan atau bukan milik organisasi Anda');
      }
    }

    // Buat versi baru bila sebelumnya sudah diterbitkan dan sekarang diterbitkan lagi,
    // atau gunakan versi aktif yang masih draf untuk auto-save tanpa mengotori riwayat versi.
    const shouldBumpVersion =
      d.mode === 'terbitkan' && current.status === 'siap' && Boolean(current.versi_id);

    let targetVersiId = current.versi_id as string | null;
    let nextVersiNum = Number(current.versi_aktif || 1);

    if (!targetVersiId || shouldBumpVersion) {
      nextVersiNum = targetVersiId ? nextVersiNum + 1 : 1;
      const newVer = await client.query(
        `INSERT INTO dokumen_versi (
           organisasi_id, dokumen_id, nomor_versi, berkas_latar_id, lebar_pt, tinggi_pt, tata_letak, created_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
         RETURNING versi_id`,
        [
          user.organisasi_id,
          params.id,
          nextVersiNum,
          d.berkas_latar_id || null,
          lebarPt,
          tinggiPt,
          JSON.stringify(tataLetak),
          user.pengguna_id,
        ]
      );
      targetVersiId = newVer.rows[0].versi_id;
    } else {
      await client.query(
        `UPDATE dokumen_versi
         SET berkas_latar_id = $1,
             lebar_pt = $2,
             tinggi_pt = $3,
             tata_letak = $4::jsonb
         WHERE versi_id = $5`,
        [d.berkas_latar_id || null, lebarPt, tinggiPt, JSON.stringify(tataLetak), targetVersiId]
      );
      await client.query(`DELETE FROM dokumen_variabel WHERE versi_id = $1`, [targetVersiId]);
      await client.query(`DELETE FROM dokumen_barcode WHERE versi_id = $1`, [targetVersiId]);
    }

    for (const v of d.variabel) {
      await client.query(
        `INSERT INTO dokumen_variabel (organisasi_id, versi_id, kunci, label, wajib, gaya)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
        [user.organisasi_id, targetVersiId, v.kunci, v.label, v.wajib, JSON.stringify(v.gaya)]
      );
    }

    for (const b of d.barcodes) {
      await client.query(
        `INSERT INTO dokumen_barcode (
           organisasi_id, versi_id, tujuan, jenis_kode, variabel_sumber, x, y, ukuran
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          user.organisasi_id,
          targetVersiId,
          b.tujuan,
          b.jenis_kode,
          b.variabel_sumber || null,
          b.x,
          b.y,
          b.ukuran,
        ]
      );
    }

    const nextStatus = d.mode === 'terbitkan' ? 'siap' : current.status;
    await client.query(
      `UPDATE dokumen
       SET nama = $1,
           status = $2,
           versi_aktif = $3,
           updated_at = NOW()
       WHERE dokumen_id = $4`,
      [d.nama, nextStatus, nextVersiNum, params.id]
    );

    if (d.mode === 'terbitkan') {
      await catatAudit(client, {
        organisasiId: user.organisasi_id,
        aktorId: user.pengguna_id,
        aktorPeran: user.peran,
        aksi: 'terbitkan_dokumen',
        entitas: 'dokumen',
        entitasId: params.id,
        ringkasan: `Menerbitkan dokumen "${d.nama}" (versi ${nextVersiNum})`,
      });
    }

    return {
      dokumen_id: params.id,
      versi_id: targetVersiId,
      versi_aktif: nextVersiNum,
      status: nextStatus,
    };
  });

  if (!updated) {
    return NextResponse.json({ error: 'Dokumen tidak ditemukan' }, { status: 404 });
  }

  return NextResponse.json(updated);
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  const guard = await requireFitur('dokumen', 'kelola');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  if (!z.string().uuid().safeParse(params.id).success) {
    return NextResponse.json({ error: 'ID dokumen tidak valid' }, { status: 400 });
  }

  const deleted = await runWithUserRls(user, async (client) => {
    const res = await client.query(
      `UPDATE dokumen
       SET deleted_at = NOW(), updated_at = NOW()
       WHERE dokumen_id = $1 AND organisasi_id = $2 AND deleted_at IS NULL
       RETURNING dokumen_id, nama`,
      [params.id, user.organisasi_id]
    );
    if (res.rows.length === 0) return null;
    await catatAudit(client, {
      organisasiId: user.organisasi_id,
      aktorId: user.pengguna_id,
      aktorPeran: user.peran,
      aksi: 'hapus_dokumen',
      entitas: 'dokumen',
      entitasId: params.id,
      ringkasan: `Menghapus dokumen "${res.rows[0].nama}"`,
    });
    return res.rows[0];
  });

  if (!deleted) {
    return NextResponse.json({ error: 'Dokumen tidak ditemukan' }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
