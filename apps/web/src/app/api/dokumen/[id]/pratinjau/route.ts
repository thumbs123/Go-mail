import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireFitur, runWithUserRls } from '@/lib/auth-guard';
import { generateCertificatePdf } from '@/lib/certificate';
import { readStoredFile } from '@/lib/storage';

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const guard = await requireFitur('dokumen', 'lihat');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  if (!z.string().uuid().safeParse(params.id).success) {
    return NextResponse.json({ error: 'ID dokumen tidak valid' }, { status: 400 });
  }

  const sp = request.nextUrl.searchParams;
  const sampleName = sp.get('nama') || 'Siti Rahmawati, S.Kep';
  const sampleNomor = sp.get('nomor') || 'SERT/K3/0142/2026';
  const sampleInstansi = sp.get('instansi') || 'RSUD Harapan Bangsa';

  const data = await runWithUserRls(user, async (client) => {
    const dokRes = await client.query(
      `SELECT d.nama, dv.versi_id, dv.lebar_pt, dv.tinggi_pt, dv.tata_letak,
              b.path_penyimpanan AS latar_path
       FROM dokumen d
       JOIN dokumen_versi dv
         ON dv.dokumen_id = d.dokumen_id AND dv.nomor_versi = d.versi_aktif
       LEFT JOIN berkas b ON b.berkas_id = dv.berkas_latar_id
       WHERE d.dokumen_id = $1 AND d.organisasi_id = $2 AND d.deleted_at IS NULL`,
      [params.id, user.organisasi_id]
    );
    if (dokRes.rows.length === 0) return null;
    const dok = dokRes.rows[0];

    const varRes = await client.query(
      `SELECT kunci, label, wajib, gaya FROM dokumen_variabel WHERE versi_id = $1`,
      [dok.versi_id]
    );
    const barRes = await client.query(
      `SELECT tujuan, jenis_kode, variabel_sumber, x, y, ukuran FROM dokumen_barcode WHERE versi_id = $1`,
      [dok.versi_id]
    );
    return { dok, variabel: varRes.rows, barcodes: barRes.rows };
  });

  if (!data) {
    return NextResponse.json({ error: 'Dokumen tidak ditemukan' }, { status: 404 });
  }

  let bgBuf: Buffer | null = null;
  if (data.dok.latar_path) {
    try {
      bgBuf = await readStoredFile(data.dok.latar_path);
    } catch {
      bgBuf = null;
    }
  }

  const appUrl = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
  const sampleCode = 'CONTOH-QR-9F4A21';

  const pdfBuffer = await generateCertificatePdf({
    serialNumber: sampleNomor,
    recipientName: sampleName,
    recipientEmail: 'contoh@penerima.id',
    broadcastTitle: data.dok.nama,
    organisationName: user.organisasi_nama || 'Gomail',
    issuedAt: new Date(),
    pageWidthPt: Number(data.dok.lebar_pt || 841.89),
    pageHeightPt: Number(data.dok.tinggi_pt || 595.28),
    backgroundImage: bgBuf,
    verificationCode: sampleCode,
    verificationUrl: `${appUrl}/verifikasi/${sampleCode}`,
    layout: data.dok.tata_letak || undefined,
    variabel: data.variabel,
    barcodes: data.barcodes,
    variables: {
      nama: sampleName,
      nomor: sampleNomor,
      instansi: sampleInstansi,
    },
  });

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="pratinjau-${params.id}.pdf"`,
    },
  });
}
