import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { catatAudit, requireFitur, runWithUserRls } from '@/lib/auth-guard';

const createDokumenSchema = z.object({
  nama: z.string().trim().min(2, 'Nama dokumen minimal 2 karakter').max(200),
  jenis: z.enum(['desain_bebas', 'template_word']).default('desain_bebas'),
  orientasi: z.enum(['mendatar', 'tegak']).default('mendatar'),
});

export async function GET() {
  const guard = await requireFitur('dokumen', 'lihat');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  const dokumen = await runWithUserRls(user, async (client) => {
    const res = await client.query(
      `SELECT d.dokumen_id, d.nama, d.jenis, d.format_keluaran, d.status, d.versi_aktif,
              d.created_at, d.updated_at,
              dv.versi_id, dv.berkas_latar_id, dv.lebar_pt, dv.tinggi_pt,
              (SELECT COUNT(*)::int FROM dokumen_variabel v WHERE v.versi_id = dv.versi_id) AS jumlah_variabel,
              COALESCE(
                (SELECT json_agg(json_build_object('tujuan', b.tujuan, 'jenis_kode', b.jenis_kode))
                 FROM dokumen_barcode b WHERE b.versi_id = dv.versi_id),
                '[]'::json
              ) AS barcodes
       FROM dokumen d
       LEFT JOIN dokumen_versi dv
         ON dv.dokumen_id = d.dokumen_id AND dv.nomor_versi = d.versi_aktif
       WHERE d.organisasi_id = $1 AND d.deleted_at IS NULL
       ORDER BY d.updated_at DESC`,
      [user.organisasi_id]
    );
    return res.rows;
  });

  return NextResponse.json({ dokumen });
}

export async function POST(request: NextRequest) {
  const guard = await requireFitur('dokumen', 'kelola');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  if (!user.organisasi_id) {
    return NextResponse.json({ error: 'Organisasi tidak ditemukan' }, { status: 400 });
  }

  const body = await request.json().catch(() => ({}));
  const parsed = createDokumenSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Data dokumen tidak valid' },
      { status: 400 }
    );
  }

  if (parsed.data.jenis === 'template_word') {
    return NextResponse.json(
      { error: 'Template Word (.docx) dijadwalkan pada tahap lanjutan. Gunakan Desain bebas terlebih dahulu.' },
      { status: 400 }
    );
  }

  const isLandscape = parsed.data.orientasi === 'mendatar';
  const lebarPt = isLandscape ? 841.89 : 595.28;
  const tinggiPt = isLandscape ? 595.28 : 841.89;

  const defaultTataLetak = {
    orientasi: parsed.data.orientasi,
    warnaAksen: '#0f766e',
    warnaTeks: '#1B2230',
    tampilkanKodeBawah: true,
    elemenStatis: [
      {
        id: 'teks_judul',
        teks: 'SERTIFIKAT',
        x: 15,
        y: 16,
        lebarMaksPersen: 70,
        huruf: 'Helvetica',
        ukuranFont: 30,
        warna: '#0F766E',
        tebal: true,
        miring: false,
        kapital: true,
        rata: 'center',
      },
      {
        id: 'teks_subjudul',
        teks: 'Diberikan kepada',
        x: 20,
        y: 30,
        lebarMaksPersen: 60,
        huruf: 'Helvetica',
        ukuranFont: 14,
        warna: '#475569',
        tebal: false,
        miring: false,
        kapital: false,
        rata: 'center',
      },
    ],
  };

  const created = await runWithUserRls(user, async (client) => {
    const dokRes = await client.query(
      `INSERT INTO dokumen (
         organisasi_id, nama, jenis, format_keluaran, status, versi_aktif, created_by
       )
       VALUES ($1, $2, 'desain_bebas', 'pdf', 'draf', 1, $3)
       RETURNING *`,
      [user.organisasi_id, parsed.data.nama, user.pengguna_id]
    );
    const dokumen = dokRes.rows[0];

    const verRes = await client.query(
      `INSERT INTO dokumen_versi (
         organisasi_id, dokumen_id, nomor_versi, lebar_pt, tinggi_pt, tata_letak, created_by
       )
       VALUES ($1, $2, 1, $3, $4, $5::jsonb, $6)
       RETURNING *`,
      [
        user.organisasi_id,
        dokumen.dokumen_id,
        lebarPt,
        tinggiPt,
        JSON.stringify(defaultTataLetak),
        user.pengguna_id,
      ]
    );
    const versi = verRes.rows[0];

    await client.query(
      `INSERT INTO dokumen_variabel (organisasi_id, versi_id, kunci, label, wajib, gaya)
       VALUES
         ($1, $2, 'nama', 'Nama peserta', true, $3::jsonb),
         ($1, $2, 'nomor', 'Nomor sertifikat', true, $4::jsonb),
         ($1, $2, 'instansi', 'Instansi', false, $5::jsonb)`,
      [
        user.organisasi_id,
        versi.versi_id,
        JSON.stringify({
          x: 15,
          y: 41,
          lebarMaksPersen: 70,
          huruf: 'Helvetica',
          ukuranFont: 28,
          warna: '#1B2230',
          tebal: true,
          miring: false,
          kapital: false,
          rata: 'center',
          perkecilOtomatis: true,
        }),
        JSON.stringify({
          x: 8,
          y: 79,
          lebarMaksPersen: 40,
          huruf: 'Helvetica',
          ukuranFont: 11,
          warna: '#64748B',
          tebal: false,
          miring: false,
          kapital: false,
          rata: 'left',
          perkecilOtomatis: false,
        }),
        JSON.stringify({
          x: 15,
          y: 53,
          lebarMaksPersen: 70,
          huruf: 'Helvetica',
          ukuranFont: 13,
          warna: '#475569',
          tebal: false,
          miring: false,
          kapital: false,
          rata: 'center',
          perkecilOtomatis: true,
        }),
      ]
    );

    await client.query(
      `INSERT INTO dokumen_barcode (
         organisasi_id, versi_id, tujuan, jenis_kode, variabel_sumber, x, y, ukuran
       )
       VALUES ($1, $2, 'verifikasi', 'qr', null, 80, 66, 82)`,
      [user.organisasi_id, versi.versi_id]
    );

    await catatAudit(client, {
      organisasiId: user.organisasi_id,
      aktorId: user.pengguna_id,
      aktorPeran: user.peran,
      aksi: 'buat_dokumen',
      entitas: 'dokumen',
      entitasId: dokumen.dokumen_id,
      ringkasan: `Membuat dokumen desain bebas "${dokumen.nama}"`,
    });

    return dokumen;
  });

  return NextResponse.json({ dokumen: created }, { status: 201 });
}
