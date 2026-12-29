import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';

export async function GET(
  _request: NextRequest,
  { params }: { params: { kode: string } }
) {
  const kode = params.kode?.trim();
  if (!kode || kode.length < 8) {
    return NextResponse.json(
      { error: 'Kode verifikasi tidak valid', status: 'invalid' },
      { status: 400 }
    );
  }

  try {
    const res = await query(
      `SELECT dt.terbit_id, dt.kode_verifikasi, dt.nomor_dokumen, dt.nama_penerima,
              dt.nama_kegiatan, dt.nama_penerbit, dt.tanggal_terbit, dt.status,
              dt.jumlah_verifikasi, dt.terakhir_diverifikasi_pada,
              o.nama AS organisasi_nama
       FROM dokumen_terbit dt
       JOIN organisasi o ON o.organisasi_id = dt.organisasi_id
       WHERE dt.kode_verifikasi = $1
       LIMIT 1`,
      [kode]
    );

    if (res.rows.length === 0) {
      return NextResponse.json({
        status: 'tidak_ditemukan',
        kode,
        pesan: 'Kode verifikasi tidak ditemukan di sistem kami.',
      });
    }

    const doc = res.rows[0];

    // Update counter verifikasi
    await query(
      `UPDATE dokumen_terbit
       SET jumlah_verifikasi = jumlah_verifikasi + 1,
           terakhir_diverifikasi_pada = NOW()
       WHERE terbit_id = $1`,
      [doc.terbit_id]
    );

    const now = new Date();
    const verified = {
      status: doc.status === 'sah' ? 'sah' : 'dicabut',
      kode: doc.kode_verifikasi,
      nomor_dokumen: doc.nomor_dokumen,
      nama_penerima: doc.nama_penerima,
      nama_kegiatan: doc.nama_kegiatan,
      nama_penerbit: doc.nama_penerbit || doc.organisasi_nama,
      tanggal_terbit: doc.tanggal_terbit,
      waktu_verifikasi: now.toISOString(),
      jumlah_verifikasi: Number(doc.jumlah_verifikasi) + 1,
    };

    return NextResponse.json(verified);
  } catch (err) {
    console.error('Verifikasi error:', err);
    return NextResponse.json(
      { error: 'Terjadi kesalahan saat memeriksa kode verifikasi', status: 'error' },
      { status: 500 }
    );
  }
}
